import type { MySql2Database } from "drizzle-orm/mysql2";
import { auditLog } from "../../drizzle/schema";

/**
 * Write an audit-log entry. ALL mutations in the 1.0 model should call this so
 * that "who did what, when, on which entity, old → new value" is always traceable.
 *
 * Never throws: an audit failure must not break the underlying business action,
 * but it is logged to the server console for monitoring.
 */
export async function writeAudit(
  db: MySql2Database,
  entry: {
    actorUserId?: number | null;
    action: string; // e.g. "property.create", "member.confirm", "field.update", "passport.merge"
    entityType: string; // e.g. "property", "propertyMember", "user", "changeRequest"
    entityId?: number | null;
    previousValue?: unknown;
    newValue?: unknown;
    ipAddress?: string | null;
  },
): Promise<void> {
  try {
    await db.insert(auditLog).values({
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      previousValue:
        entry.previousValue === undefined ? null : JSON.stringify(entry.previousValue),
      newValue: entry.newValue === undefined ? null : JSON.stringify(entry.newValue),
      ipAddress: entry.ipAddress ?? null,
    });
  } catch (err) {
    console.warn("[audit] failed to write audit entry:", entry.action, err);
  }
}

/**
 * Required for authorization-, privacy- and security-sensitive mutations.
 * Call this inside the same transaction as the mutation; a failed audit write
 * propagates so the sensitive mutation cannot be committed without evidence.
 */
export async function writeCriticalAudit(
  db: any,
  entry: {
    actorUserId?: number | null;
    action: string;
    entityType: string;
    entityId?: number | null;
    previousValue?: unknown;
    newValue?: unknown;
    ipAddress?: string | null;
  },
): Promise<void> {
  await db.insert(auditLog).values({
    actorUserId: entry.actorUserId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    previousValue: entry.previousValue === undefined ? null : JSON.stringify(entry.previousValue),
    newValue: entry.newValue === undefined ? null : JSON.stringify(entry.newValue),
    ipAddress: entry.ipAddress ?? null,
  });
}

/** Extract a best-effort client IP from an Express-style request. */
export function clientIp(req: {
  headers?: Record<string, unknown>;
  ip?: string;
  socket?: { remoteAddress?: string };
}): string | null {
  // Without a configured trusted-proxy policy, forwarded headers are attacker
  // controlled and must not be recorded as authoritative client addresses.
  return req.ip ?? req.socket?.remoteAddress ?? null;
}
