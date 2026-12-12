import { and, desc, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { getDb } from "./db";
import { creditAccounts, creditReservations, creditTransactions } from "../drizzle/schema";
import {
  CREDIT_PRICES,
  MONTHLY_CREDIT_ALLOWANCE_BY_TIER,
  creditPeriodKey,
  type CreditActionType,
} from "../shared/credits";
import type { SubscriptionTier } from "../shared/const";

export class CreditError extends Error {
  readonly code: "INSUFFICIENT_CREDITS" | "CREDIT_RESERVATION_NOT_FOUND" | "CREDIT_RESERVATION_CLOSED";

  constructor(code: CreditError["code"], message: string) {
    super(message);
    this.name = "CreditError";
    this.code = code;
  }
}

export type CreditSummary = {
  accountId: number;
  userId: number;
  subscriptionType: SubscriptionTier;
  availableCredits: number;
  reservedCredits: number;
  totalCredits: number;
  monthlyAllowance: number;
  period: string;
};

function monthlyAllowanceFor(tier: SubscriptionTier): number {
  return MONTHLY_CREDIT_ALLOWANCE_BY_TIER[tier];
}

async function lockAccountRow(tx: any, accountId: number): Promise<void> {
  // FakeDb intentionally exposes only Drizzle's query surface. Real MySQL
  // transactions additionally use a row lock to prevent concurrent debits.
  if (typeof tx.execute === "function") {
    await tx.execute(sql`SELECT id FROM creditAccounts WHERE id = ${accountId} FOR UPDATE`);
  }
}

/**
 * Creates the account lazily and grants at most once per calendar month.
 * The grant and account creation happen in the same transaction as the row
 * lock, so a double page load cannot double-credit an account.
 */
export async function ensureCreditAccount(
  userId: number,
  subscriptionType: SubscriptionTier = "free",
): Promise<CreditSummary> {
  const db = await getDb();
  if (!db) throw new Error("Database niet beschikbaar");
  const period = creditPeriodKey();
  const allowance = monthlyAllowanceFor(subscriptionType);

  return db.transaction(async (tx: any) => {
    if (typeof tx.execute === "function") {
      await tx.execute(sql`
        INSERT IGNORE INTO creditAccounts
          (userId, subscriptionType, availableCredits, reservedCredits, lastGrantedPeriod)
        VALUES (${userId}, ${subscriptionType}, 0, 0, NULL)
      `);
    } else {
      const [existing] = await tx.select().from(creditAccounts).where(eq(creditAccounts.userId, userId)).limit(1);
      if (!existing) {
        await tx.insert(creditAccounts).values({ userId, subscriptionType, availableCredits: 0, reservedCredits: 0 });
      }
    }

    const [rows] = await tx
      .select()
      .from(creditAccounts)
      .where(eq(creditAccounts.userId, userId))
      .limit(1);
    if (!rows) throw new Error("Creditaccount kon niet worden aangemaakt");

    // Lock the account row before deciding whether this period was granted.
    await lockAccountRow(tx, rows.id);
    const [locked] = await tx
      .select()
      .from(creditAccounts)
      .where(eq(creditAccounts.id, rows.id))
      .limit(1);
    if (!locked) throw new Error("Creditaccount kon niet worden gelezen");

    const tierChanged = locked.subscriptionType !== subscriptionType;
    if (tierChanged) {
      await tx.update(creditAccounts).set({ subscriptionType }).where(eq(creditAccounts.id, locked.id));
    }

    if (locked.lastGrantedPeriod !== period) {
      await tx
        .update(creditAccounts)
        .set({ availableCredits: locked.availableCredits + allowance, lastGrantedPeriod: period })
        .where(eq(creditAccounts.id, locked.id));
      await tx.insert(creditTransactions).values({
        accountId: locked.id,
        userId,
        type: "grant",
        amount: allowance,
        note: `Maandelijkse credittoekenning ${period}`,
      });
      locked.availableCredits += allowance;
      locked.lastGrantedPeriod = period;
    }

    return {
      accountId: locked.id,
      userId,
      subscriptionType,
      availableCredits: locked.availableCredits,
      reservedCredits: locked.reservedCredits,
      totalCredits: locked.availableCredits + locked.reservedCredits,
      monthlyAllowance: allowance,
      period,
    };
  });
}

export async function getCreditSummary(userId: number, subscriptionType: SubscriptionTier = "free") {
  return ensureCreditAccount(userId, subscriptionType);
}

export async function listCreditHistory(userId: number, limit = 50) {
  const db = await getDb();
  if (!db) throw new Error("Database niet beschikbaar");
  const safeLimit = Math.min(Math.max(limit, 1), 100);
  return db
    .select({
      id: creditTransactions.id,
      type: creditTransactions.type,
      amount: creditTransactions.amount,
      actionType: creditTransactions.actionType,
      note: creditTransactions.note,
      createdAt: creditTransactions.createdAt,
    })
    .from(creditTransactions)
    .where(eq(creditTransactions.userId, userId))
    .orderBy(desc(creditTransactions.createdAt))
    .limit(safeLimit);
}

export async function reserveCredits(params: {
  userId: number;
  subscriptionType: SubscriptionTier;
  actionType: CreditActionType;
  idempotencyKey: string;
}) {
  const amount = CREDIT_PRICES[params.actionType];
  if (!amount) throw new Error("Onbekende creditactie");
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(params.idempotencyKey)) {
    throw new Error("Ongeldige idempotency key");
  }
  const db = await getDb();
  if (!db) throw new Error("Database niet beschikbaar");

  // Lazily create/grant before entering the reservation transaction.
  const account = await ensureCreditAccount(params.userId, params.subscriptionType);

  return db.transaction(async (tx: any) => {
    await lockAccountRow(tx, account.accountId);
    const [existing] = await tx
      .select()
      .from(creditReservations)
      .where(eq(creditReservations.idempotencyKey, params.idempotencyKey))
      .limit(1);
    if (existing) {
      if (existing.userId !== params.userId) throw new Error("Idempotency key is al in gebruik");
      if (existing.status === "released") throw new CreditError("CREDIT_RESERVATION_CLOSED", "Deze creditreservering is al vrijgegeven.");
      return { reservationId: existing.id, amount: existing.amount, status: existing.status, idempotent: true };
    }

    const [locked] = await tx
      .select()
      .from(creditAccounts)
      .where(eq(creditAccounts.id, account.accountId))
      .limit(1);
    if (!locked || locked.availableCredits < amount) {
      throw new CreditError("INSUFFICIENT_CREDITS", `Onvoldoende credits. Nodig: ${amount}. Beschikbaar: ${locked?.availableCredits ?? 0}.`);
    }

    const inserted = await tx.insert(creditReservations).values({
      accountId: account.accountId,
      userId: params.userId,
      actionType: params.actionType,
      amount,
      idempotencyKey: params.idempotencyKey,
      status: "reserved",
    });
    const reservationId = Number(inserted[0]?.insertId);
    await tx.update(creditAccounts).set({
      availableCredits: locked.availableCredits - amount,
      reservedCredits: locked.reservedCredits + amount,
    }).where(eq(creditAccounts.id, account.accountId));
    await tx.insert(creditTransactions).values({
      accountId: account.accountId,
      userId: params.userId,
      type: "reserve",
      amount,
      actionType: params.actionType,
      reservationId,
      referenceKey: `reserve:${params.idempotencyKey}`,
      note: "Credit gereserveerd voor een dienst",
    });
    return { reservationId, amount, status: "reserved" as const, idempotent: false };
  });
}

export async function commitCredits(reservationId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database niet beschikbaar");
  return db.transaction(async (tx: any) => {
    const [reservation] = await tx.select().from(creditReservations).where(eq(creditReservations.id, reservationId)).limit(1);
    if (!reservation) throw new CreditError("CREDIT_RESERVATION_NOT_FOUND", "Creditreservering niet gevonden.");
    if (reservation.status === "committed") return { reservationId, status: "committed" as const, idempotent: true };
    if (reservation.status === "released") throw new CreditError("CREDIT_RESERVATION_CLOSED", "Deze creditreservering is al vrijgegeven.");

    await lockAccountRow(tx, reservation.accountId);
    await tx.update(creditReservations).set({ status: "committed", resolvedAt: new Date() }).where(eq(creditReservations.id, reservationId));
    await tx.update(creditAccounts).set({ reservedCredits: sql`${creditAccounts.reservedCredits} - ${reservation.amount}` }).where(eq(creditAccounts.id, reservation.accountId));
    await tx.insert(creditTransactions).values({
      accountId: reservation.accountId,
      userId: reservation.userId,
      type: "commit",
      amount: reservation.amount,
      actionType: reservation.actionType,
      reservationId,
      referenceKey: `commit:${reservationId}`,
      note: "Credit definitief gebruikt",
    });
    return { reservationId, status: "committed" as const, idempotent: false };
  });
}

export async function releaseCredits(reservationId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database niet beschikbaar");
  return db.transaction(async (tx: any) => {
    const [reservation] = await tx.select().from(creditReservations).where(eq(creditReservations.id, reservationId)).limit(1);
    if (!reservation) throw new CreditError("CREDIT_RESERVATION_NOT_FOUND", "Creditreservering niet gevonden.");
    if (reservation.status === "released") return { reservationId, status: "released" as const, idempotent: true };
    if (reservation.status === "committed") return { reservationId, status: "committed" as const, idempotent: true };

    await lockAccountRow(tx, reservation.accountId);
    await tx.update(creditReservations).set({ status: "released", resolvedAt: new Date() }).where(eq(creditReservations.id, reservationId));
    await tx.update(creditAccounts).set({
      availableCredits: sql`${creditAccounts.availableCredits} + ${reservation.amount}`,
      reservedCredits: sql`${creditAccounts.reservedCredits} - ${reservation.amount}`,
    }).where(eq(creditAccounts.id, reservation.accountId));
    await tx.insert(creditTransactions).values({
      accountId: reservation.accountId,
      userId: reservation.userId,
      type: "release",
      amount: reservation.amount,
      actionType: reservation.actionType,
      reservationId,
      referenceKey: `release:${reservationId}`,
      note: "Credit vrijgegeven na mislukte dienst",
    });
    return { reservationId, status: "released" as const, idempotent: false };
  });
}
