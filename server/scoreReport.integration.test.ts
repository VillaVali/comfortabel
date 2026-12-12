import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mysql from "mysql2/promise";
import type { Pool } from "mysql2/promise";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import type { Server } from "node:http";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { createTRPCProxyClient, httpLink } from "@trpc/client";
import superjson from "superjson";
import { assertIsolatedTestDatabaseUrl, createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { creditPeriodKey, CREDIT_PRICES } from "../shared/credits";
import type { SessionUser } from "./context";
import type { scoreReportRouter } from "./scoreReportRouter";

// This file is deliberately opt-in. Never use a production DATABASE_URL fallback.
// The runner must provide only TEST_DATABASE_URL; service getDb() receives that
// same URL only AFTER the project's guard has accepted it.
const fixtureAvailable = process.env.TEST_ISOLATED === "true" && !!process.env.TEST_DATABASE_URL;
const A = 910001;
const B = 910002;
const PA = 920001;
const PB = 920002;
const IA = 930001;
const IB = 930002;
const CONCEPT = 930003;
const ITEM = 940001;
const AUDIT_ACTION = "inspection.score_report.download";

it("NEG-01: production DSNs are rejected before mysql.createPool or network", () => {
  const spy = vi.spyOn(mysql, "createPool");
  const previous = { node: process.env.NODE_ENV, isolated: process.env.TEST_ISOLATED, database: process.env.DATABASE_URL, drizzle: process.env.DRIZZLE_DATABASE_URL };
  try {
    process.env.NODE_ENV = "test";
    process.env.TEST_ISOLATED = "true";
    delete process.env.DATABASE_URL;
    delete process.env.DRIZZLE_DATABASE_URL;
    expect(() => createIsolatedTestPool("mysql://synthetic@gateway06.us-east-1.prod.aws.tidbcloud.com:4000/a8mtKNzoQHQb2xC9nTShme")).toThrow(/127\.0\.0\.1|TiDB/);
    expect(() => createIsolatedTestPool("mysql://synthetic@127.0.0.1:3308/a8mtKNzoQHQb2xC9nTShme")).toThrow(/production project database/);
    expect(spy).not.toHaveBeenCalled();
    process.env.DATABASE_URL = "mysql://synthetic@example.invalid/production";
    expect(() => createIsolatedTestPool(process.env.TEST_DATABASE_URL)).toThrow(/must not inherit/);
    expect(spy).not.toHaveBeenCalled();
  } finally {
    for (const [key, value] of [["NODE_ENV", previous.node], ["TEST_ISOLATED", previous.isolated], ["DATABASE_URL", previous.database], ["DRIZZLE_DATABASE_URL", previous.drizzle]] as const) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    spy.mockRestore();
  }
});

// No fake database and no mocked service/credit dependency in this suite.
describe.skipIf(!fixtureAvailable)("score report genuine isolated MariaDB integration", () => {
  let pool: Pool;
  let db: any;
  let service: typeof import("./scoreReport");
  let router: typeof scoreReportRouter;
  let userA: SessionUser;
  let userB: SessionUser;
  let server: Server | undefined;
  let serverPort: number | undefined;

  async function sql(statement: string, values: any[] = []) { return pool.query(statement, values); }
  async function ledger() {
    const [accounts] = await sql("SELECT userId,availableCredits,reservedCredits,lastGrantedPeriod FROM creditAccounts ORDER BY userId");
    const [transactions] = await sql("SELECT userId,type,amount,actionType,referenceKey FROM creditTransactions ORDER BY id");
    const [audits] = await sql("SELECT actorUserId,action,entityType,entityId,newValue FROM auditLog ORDER BY id");
    return { accounts, transactions, audits } as any;
  }
  async function expectLedger(balance: number, commits: number, audits = commits) {
    const state = await ledger();
    expect(state.accounts.find((r: any) => r.userId === A).availableCredits).toBe(balance);
    expect(state.accounts.find((r: any) => r.userId === B).availableCredits).toBe(20);
    expect(state.accounts.every((r: any) => r.reservedCredits === 0)).toBe(true);
    expect(state.transactions).toHaveLength(commits);
    for (const row of state.transactions) expect(row).toMatchObject({ userId: A, type: "commit", amount: 4, actionType: "inspection_report_download" });
    expect(state.audits).toHaveLength(audits);
    for (const row of state.audits) expect(row).toMatchObject({ actorUserId: A, action: AUDIT_ACTION, entityType: "inspection", entityId: IA });
    return state;
  }
  async function input(requestId = randomUUID()) {
    const quote = await service.quoteScoreReport(db, userA, PA, IA);
    return { propertyId: PA, inspectionId: IA, sourceHash: quote.sourceHash, requestId, confirmedCredits: 4 as const };
  }
  function caller(user: SessionUser | null = userA) { return router.createCaller({ user, req: {} as any, res: {} as any }); }
  async function startHttp(discardFirstResponse = false) {
    const app = express();
    let discarded = false;
    app.use("/trpc", (req, res, next) => {
      if (discardFirstResponse && !discarded && req.path === "/download") {
        discarded = true;
        // Discard transport output only. The real procedure has already committed
        // when its response is written; retry must find the existing debit.
        res.write = (() => true) as typeof res.write;
        res.end = (() => { res.destroy(); return res; }) as typeof res.end;
      }
      next();
    }, createExpressMiddleware({ router, createContext: ({ req, res }) => ({ req, res, user: userA }) }));
    server = await new Promise<Server>((resolve, reject) => {
      const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
      listening.once("error", reject);
    });
    serverPort = (server.address() as any).port;
    return createTRPCProxyClient<typeof scoreReportRouter>({ links: [httpLink({ url: `http://127.0.0.1:${serverPort}/trpc`, transformer: superjson })] });
  }

  beforeAll(async () => {
    const validated = assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL);
    expect(validated.host).toBe("127.0.0.1");
    expect(validated.database).toMatch(/^comfortabel_score_report_test_/);
    // Validate again through the factory, and prove actual MariaDB connectivity.
    const guardPool = createIsolatedTestPool(validated.url);
    try {
      const [rows] = await guardPool.query("SELECT DATABASE() AS db, VERSION() AS version, @@port AS port");
      expect((rows as any)[0].db).toBe(validated.database);
      expect((rows as any)[0].version).toContain("MariaDB");
      console.log(`ACTUAL_DB=MariaDB; host=127.0.0.1; port=${(rows as any)[0].port}; database=synthetic-only`);
    } finally { await guardPool.end(); }
    process.env.DATABASE_URL = validated.url;
    service = await import("./scoreReport");
    router = (await import("./scoreReportRouter")).scoreReportRouter;
    db = await service.scoreReportDb();
    pool = db.$client as Pool;
    expect(pool).toBeDefined();
  }, 30000);

  beforeEach(async () => {
    await sql("DROP TRIGGER IF EXISTS score_report_test_fail_audit");
    for (const table of ["auditLog", "creditTransactions", "creditAccounts", "maintenanceIssues", "inspectionItems", "inspections", "propertyMembers", "properties", "customers", "users"]) await sql(`DELETE FROM \`${table}\``);
    await sql("INSERT INTO users(id,name,email,role,isActive) VALUES (?, 'Synthetic owner A','score-a@example.test','user',1),(?, 'Synthetic owner B','score-b@example.test','user',1)", [A, B]);
    await sql("INSERT INTO customers(id,userId,email,firstName,lastName) VALUES (900001,?,'score-a@example.test','Synthetic','A'),(900002,?,'score-b@example.test','Synthetic','B')", [A, B]);
    await sql("INSERT INTO properties(id,customerId,street,houseNumber,postalCode,city,normalizedAddressKey,status,subscriptionType,isActive) VALUES (?,900001,'Synthetische Teststraat','1','1000AA','Teststad','1000AA-1','gevalideerd','basis',1),(?,900002,'Synthetische Teststraat','2','1000AB','Teststad','1000AB-2','gevalideerd','basis',1)", [PA, PB]);
    await sql("INSERT INTO propertyMembers(propertyId,userId,role,status) VALUES (?,?,'owner','active'),(?,?,'owner','active')", [PA, A, PB, B]);
    await sql("INSERT INTO inspections(id,propertyId,status,type,inspectionDate,updatedAt,scoreInstallaties,scoreBouwkundig,scoreVeiligheid,scoreVochtVentilatie,scoreEnergie,totalScore,internalNotes,pdfUrl) VALUES (?,?,'afgerond','nulmeting','2026-12-01 12:00:00','2026-12-02 12:00:00',80,70,90,60,75,75,'NEVER EXPORT INTERNAL','https://example.invalid/private.pdf'),(?,?,'afgerond','nulmeting','2026-12-01 12:00:00','2026-12-02 12:00:00',70,70,70,70,70,70,NULL,NULL),(?,?,'concept','tussentijds','2026-12-01 12:00:00','2026-12-02 12:00:00',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)", [IA, PA, IB, PB, CONCEPT, PA]);
    await sql("INSERT INTO inspectionItems(id,inspectionId,category,subcategory,question,answer,notes,sortOrder) VALUES (?,?,'energie','Dak','Synthetische opgeslagen dakvraag','goed','Synthetische bevinding A',1),(940002,?,'veiligheid','Meterkast','Synthetische opgeslagen veiligheidsvraag','aandacht','Synthetische bevinding B',2),(940003,?,'energie','Dak','FOREIGN QUESTION B','urgent','FOREIGN NOTES B',1)", [ITEM, IA, IA, IB]);
    await sql("INSERT INTO creditAccounts(userId,subscriptionType,availableCredits,reservedCredits,lastGrantedPeriod) VALUES (?,'basis',20,0,?),(?,'basis',20,0,?)", [A, creditPeriodKey(), B, creditPeriodKey()]);
    await sql("UPDATE inspections SET summary='Synthetische opgeslagen inspectiesamenvatting',woningGrade='B',updatedAt='2026-12-02 12:00:00' WHERE id=?", [IA]);
    const [rows] = await sql("SELECT * FROM users ORDER BY id");
    userA = (rows as any)[0]; userB = (rows as any)[1];
  });

  afterEach(async () => {
    await sql("DROP TRIGGER IF EXISTS score_report_test_fail_audit");
    if (server) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server!.close(err => err ? reject(err) : resolve()));
      console.log(`HTTP_FIXTURE_CLEANUP=closed; port=${serverPort}`);
      server = undefined;
    }
  });
  afterAll(async () => { if (pool) await pool.end(); delete process.env.DATABASE_URL; });

  it("uses the real DB helper and shared exact four-credit price", async () => {
    expect(await service.scoreReportDb()).toBe(db);
    expect(service.REPORT_CREDIT_PRICE).toBe(4);
    expect(CREDIT_PRICES.inspection_report_download).toBe(4);
    await expectLedger(20, 0);
  });

  it("foreign property is denied for quote and download; both owners remain uncharged", async () => {
    await expect(service.quoteScoreReport(db, userA, PB, IB)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const own = await input();
    await expect(service.downloadScoreReport(db, userA, { ...own, propertyId: PB, inspectionId: IB })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.quoteScoreReport(db, userB, PA, IA)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expectLedger(20, 0);
  });

  it("an inspection belonging to another property is denied without charging", async () => {
    await expect(service.quoteScoreReport(db, userA, PA, IB)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(service.downloadScoreReport(db, userA, { ...await input(), inspectionId: IB })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expectLedger(20, 0);
  });

  it("concept inspection is denied for quote and download without charging", async () => {
    await expect(service.quoteScoreReport(db, userA, PA, CONCEPT)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(service.downloadScoreReport(db, userA, { ...await input(), inspectionId: CONCEPT })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expectLedger(20, 0);
  });

  it("wacht_op_validatie passport blocks both quote and download", async () => {
    const request = await input();
    await sql("UPDATE properties SET status='wacht_op_validatie' WHERE id=?", [PA]);
    await expect(service.quoteScoreReport(db, userA, PA, IA)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(service.downloadScoreReport(db, userA, request)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expectLedger(20, 0);
  });

  it("free subscription retains existing score entitlement and quote never charges", async () => {
    await sql("UPDATE properties SET subscriptionType='free' WHERE id=?", [PA]);
    await expect(service.quoteScoreReport(db, userA, PA, IA)).resolves.toMatchObject({ propertyId: PA, inspectionId: IA, price: 4 });
    await expectLedger(20, 0);
  });

  it("validated free subscription may download with sufficient credits and pays exactly four", async () => {
    const request = await input();
    await sql("UPDATE properties SET subscriptionType='free' WHERE id=?", [PA]);
    await expect(service.downloadScoreReport(db, userA, request)).resolves.toMatchObject({ creditsCharged: 4, idempotent: false });
    await expectLedger(16, 1);
  });

  it("digital allows four-credit download without jaarlijksRapport and preserves known credit account tier", async () => {
    await sql("UPDATE properties SET subscriptionType='digital' WHERE id=?", [PA]);
    const quote = await service.quoteScoreReport(db, userA, PA, IA);
    expect(quote.price).toBe(4);
    const result = await service.downloadScoreReport(db, userA, { propertyId: PA, inspectionId: IA, sourceHash: quote.sourceHash, requestId: randomUUID(), confirmedCredits: 4 });
    expect(result).toMatchObject({ creditsCharged: 4, idempotent: false });
    await expectLedger(16, 1);
    const [rows] = await sql("SELECT subscriptionType FROM creditAccounts WHERE userId=?", [A]);
    expect((rows as any)[0].subscriptionType).toBe("basis");
  });

  it("pending/revoked membership cannot use the legacy customer ownership bridge", async () => {
    const request = await input();
    for (const status of ["pending", "revoked"]) {
      await sql("UPDATE propertyMembers SET status=? WHERE propertyId=? AND userId=?", [status, PA, A]);
      await expect(service.quoteScoreReport(db, userA, PA, IA)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(service.downloadScoreReport(db, userA, request)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expectLedger(20, 0);
  });

  it("quote is read-only even when no credit account exists", async () => {
    await sql("DELETE FROM creditAccounts WHERE userId=?", [A]);
    const before = await ledger();
    const quote = await service.quoteScoreReport(db, userA, PA, IA);
    expect(quote).toMatchObject({ propertyId: PA, inspectionId: IA, price: 4 });
    expect(quote.sourceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await ledger()).toEqual(before);
  });

  it("malformed renderer result and thrown rendering error never debit or audit", async () => {
    const request = await input();
    const before = await ledger();
    await expect(service.downloadScoreReport(db, userA, request, { render: async () => Buffer.from("not a PDF") })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    await expect(service.downloadScoreReport(db, userA, request, { render: async () => { throw new Error("Synthetic render failure"); } })).rejects.toThrow("Synthetic render failure");
    expect(await ledger()).toEqual(before);
  });

  it("source changes between quote and download conflict before rendering/debit", async () => {
    const request = await input();
    await sql("UPDATE inspectionItems SET answer='urgent',notes='Synthetische gewijzigde bron' WHERE id=?", [ITEM]);
    const render = vi.fn(async () => Buffer.from("%PDF- synthetic %%EOF"));
    await expect(service.downloadScoreReport(db, userA, request, { render })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(render).not.toHaveBeenCalled();
    await expectLedger(20, 0);
  });

  it.each([
    ["summary", "Synthetische gewijzigde samenvatting"],
    ["woningGrade", "D"],
    ["totalScore", 20],
    ["updatedAt", "2026-12-03 12:00:00"],
  ])("saved inspection %s alone changes hash and conflicts before rendering/debit", async (field, value) => {
    const request = await input();
    // Pin updatedAt for other mutations so the assertion proves the individual
    // summary/grade/score source field itself, not only timestamp freshness.
    const updates = field === "updatedAt" ? "updatedAt=?" : `\`${field}\`=?,updatedAt='2026-12-02 12:00:00'`;
    await sql(`UPDATE inspections SET ${updates} WHERE id=?`, [value, IA]);
    const quote = await service.quoteScoreReport(db, userA, PA, IA);
    expect(quote.sourceHash).not.toBe(request.sourceHash);
    const render = vi.fn(async () => Buffer.from("%PDF- synthetic %%EOF"));
    await expect(service.downloadScoreReport(db, userA, request, { render })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(render).not.toHaveBeenCalled();
    await expectLedger(20, 0);
  });

  it("three available credits fail without charging; real ensureCreditAccount does not refill this period", async () => {
    await sql("UPDATE creditAccounts SET availableCredits=3 WHERE userId=?", [A]);
    await expect(service.downloadScoreReport(db, userA, await input())).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expectLedger(3, 0);
  });

  it("valid download produces a genuine PDF and exactly one four-credit commit plus audit", async () => {
    const request = await input();
    const result = await service.downloadScoreReport(db, userA, request);
    expect(result).toMatchObject({ creditsCharged: 4, idempotent: false, mimeType: "application/pdf", sourceHash: request.sourceHash, propertyId: PA, inspectionId: IA });
    const pdf = Buffer.from(result.base64, "base64");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.includes(Buffer.from("%%EOF"))).toBe(true);
    expect(pdf.toString("latin1")).not.toContain("NEVER EXPORT INTERNAL");
    expect(pdf.toString("latin1")).not.toContain("FOREIGN QUESTION B");
    const extracted = spawnSync("pdftotext", ["-", "-"], { input: pdf, encoding: "utf8" });
    expect(extracted.status).toBe(0);
    expect(extracted.stdout).toContain("Synthetische opgeslagen inspectiesamenvatting");
    expect(extracted.stdout).toContain("Inspectieklasse: B");
    expect(extracted.stdout).toContain("Synthetische opgeslagen dakvraag");
    expect(extracted.stdout).toContain("Synthetische opgeslagen veiligheidsvraag");
    expect(extracted.stdout).toContain("Synthetische bevinding A");
    expect(extracted.stdout).not.toMatch(/NEVER EXPORT INTERNAL|FOREIGN QUESTION B|FOREIGN NOTES B|private\.pdf/);
    const state = await expectLedger(16, 1);
    expect(JSON.parse(state.audits[0].newValue)).toMatchObject({ propertyId: PA, inspectionId: IA, sourceHash: request.sourceHash, requestId: request.requestId, credits: 4 });
  });

  it("two concurrent same-UUID/same-hash downloads serialize to one four-credit debit", async () => {
    const request = await input();
    const results = await Promise.all([service.downloadScoreReport(db, userA, request), service.downloadScoreReport(db, userA, request)]);
    expect(results.map(r => r.creditsCharged).sort()).toEqual([0, 4]);
    expect(results.map(r => r.idempotent).sort()).toEqual([false, true]);
    await expectLedger(16, 1);
  });

  it("a retry of the same UUID succeeds at zero credits even after balance falls below price", async () => {
    await sql("UPDATE creditAccounts SET availableCredits=4 WHERE userId=?", [A]);
    const request = await input();
    await service.downloadScoreReport(db, userA, request);
    const retry = await service.downloadScoreReport(db, userA, request);
    expect(retry).toMatchObject({ creditsCharged: 0, idempotent: true });
    await expectLedger(0, 1);
  });

  it("a different UUID explicitly charges four again for the same source", async () => {
    const request = await input();
    await service.downloadScoreReport(db, userA, request);
    const second = await service.downloadScoreReport(db, userA, { ...request, requestId: randomUUID() });
    expect(second).toMatchObject({ creditsCharged: 4, idempotent: false });
    const state = await expectLedger(12, 2);
    expect(new Set(state.transactions.map((r: any) => r.referenceKey)).size).toBe(2);
  });

  it("critical audit failure rolls back both debit and ledger commit in real MariaDB", async () => {
    const request = await input();
    const before = await ledger();
    await sql("CREATE TRIGGER score_report_test_fail_audit BEFORE INSERT ON auditLog FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic score report audit failure'");
    let failure: any;
    try { await service.downloadScoreReport(db, userA, request); } catch (error) { failure = error; }
    expect(failure).toBeDefined();
    const cause = failure.cause ?? failure;
    expect(cause.sqlState).toBe("45000");
    expect(await ledger()).toEqual(before);
    await sql("DROP TRIGGER score_report_test_fail_audit");
    // The failed request UUID is not poisoned: a genuine later retry charges once.
    const retry = await service.downloadScoreReport(db, userA, request);
    expect(retry).toMatchObject({ creditsCharged: 4, idempotent: false });
    await expectLedger(16, 1);
  });

  it("tRPC boundary denies unauthenticated/inactive contexts and malformed confirmation/UUID", async () => {
    const request = await input();
    await expect(caller(null).quote({ propertyId: PA, inspectionId: IA })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller({ ...userA, isActive: false }).download(request)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller().download({ ...request, confirmedCredits: 3 } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().download({ ...request, requestId: "not-a-uuid" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expectLedger(20, 0);
  });

  it("actual loopback HTTP response-loss retry with same UUID never charges twice", async () => {
    const client = await startHttp(true);
    const quote = await client.quote.query({ propertyId: PA, inspectionId: IA });
    const request = { propertyId: PA, inspectionId: IA, sourceHash: quote.sourceHash, requestId: randomUUID(), confirmedCredits: 4 as const };
    await expect(client.download.mutate(request)).rejects.toThrow();
    await expectLedger(16, 1);
    const retry = await client.download.mutate(request);
    expect(retry).toMatchObject({ creditsCharged: 0, idempotent: true });
    await expectLedger(16, 1);
  }, 15000);
});
