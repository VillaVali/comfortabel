import { Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import { getDb } from "./db";
import { users } from "../drizzle/schema";
import { eq } from "drizzle-orm";

function sessionSecret(): Uint8Array {
  // WebDev reserves JWT_SECRET as a platform-managed setting. A project may
  // therefore provide a separate, stable session secret without weakening the
  // fail-closed guarantee or introducing a source-code fallback.
  const configuredProjectSecret = process.env.COMFORTABEL_SESSION_SECRET;
  const value = configuredProjectSecret || process.env.JWT_SECRET;
  if (!value || value.trim().length < 32) {
    throw new Error("COMFORTABEL_SESSION_SECRET of JWT_SECRET ontbreekt of voldoet niet aan de minimale sterkte-eis.");
  }
  return new TextEncoder().encode(value);
}

/** Exported for startup/readiness tests; never returns the secret itself. */
export function assertSessionConfiguration(): void {
  void sessionSecret();
}

export const COOKIE_NAME = "mc_session";

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: "user" | "comfortabel_employee" | "manager" | "admin";
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastSignedIn: Date | null;
  onboardingCompletedAt?: Date | null;
};

export type TrpcContext = {
  req: Request;
  res: Response;
  user: SessionUser | null;
};

export async function verifySessionToken(token: string): Promise<{ userId: number } | null> {
  try {
    const { payload } = await jwtVerify(token, sessionSecret(), { algorithms: ["HS256"] });
    const userId = Number(payload.sub);
    if (!Number.isSafeInteger(userId) || userId <= 0) return null;
    return { userId };
  } catch {
    return null;
  }
}

/** Resolve a valid token to an active account for all Express and tRPC routes. */
export async function resolveActiveSessionUser(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const parsed = await verifySessionToken(token);
  if (!parsed) return null;
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      lastSignedIn: users.lastSignedIn,
      onboardingCompletedAt: users.onboardingCompletedAt,
    })
    .from(users)
    .where(eq(users.id, parsed.userId))
    .limit(1);
  return result[0]?.isActive ? result[0] as SessionUser : null;
}

export async function createContext({
  req,
  res,
}: {
  req: Request;
  res: Response;
}): Promise<TrpcContext> {
  let user: SessionUser | null = null;

  try {
    user = await resolveActiveSessionUser(req.cookies?.[COOKIE_NAME]);
  } catch {
    // Invalid or expired token — ignore
  }

  return { req, res, user };
}

export async function createSessionToken(userId: number): Promise<string> {
  return new SignJWT({ sub: String(userId) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(sessionSecret());
}
