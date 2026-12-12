import { promises as fs } from "node:fs";
import path from "node:path";
import { assertCanonicalPath, fail, PrivacyRestoreError } from "./privacyRestoreJournal";

export type FileDeleteReceipt = { status: "absent"; scope: "provider" | "local-test"; code: string };
export interface PrivacyFileDeleteAdapter {
  readonly scope: "provider" | "local-test" | "unavailable";
  deleteAndVerify(objectKey: string): Promise<FileDeleteReceipt>;
  verifyAbsent(objectKey: string): Promise<FileDeleteReceipt>;
}
export const unavailablePrivacyFileDeleteAdapter: PrivacyFileDeleteAdapter = {
  scope: "unavailable",
  async deleteAndVerify() { return fail("PROVIDER_FILE_DELETE_UNAVAILABLE"); },
  async verifyAbsent() { return fail("PROVIDER_FILE_DELETE_UNAVAILABLE"); },
};

/** Physical unlink of synthetic namespace only. Never a production/provider,
 * media secure-erase, object-version or backup-deletion claim. The canonical
 * root and every ancestor must be owned by this isolated test; no other process
 * may mutate its directories during execution (no race-safe provider semantics).
 */
export class LocalTestPrivacyFileAdapter implements PrivacyFileDeleteAdapter {
  readonly scope = "local-test" as const;
  constructor(readonly root: string) {
    this.guard();
    if (!path.isAbsolute(root) || path.resolve(root) !== root || !root.startsWith("/home/ubuntu/execution-003-20261210/privacy/") || !root.endsWith("/objects")) fail("LOCAL_FILE_TEST_ROOT_REQUIRED");
  }
  private guard() {
    if (process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true" || process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL) fail("LOCAL_FILE_TEST_ONLY");
  }
  private async target(key: string): Promise<string> {
    this.guard();
    if (!/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_.-]+)+$/.test(key) || key.includes("..")) fail("UNSAFE_LOCAL_OBJECT_KEY");
    await assertCanonicalPath(this.root);
    const rootStat = await fs.stat(this.root);
    if ((rootStat.mode & 0o077) !== 0 || rootStat.uid !== process.getuid?.()) fail("LOCAL_FILE_ROOT_PERMISSIONS");
    const target = path.resolve(this.root, key);
    if (!target.startsWith(this.root + path.sep)) fail("UNSAFE_LOCAL_OBJECT_KEY");
    let current = this.root;
    const parts = key.split("/");
    for (let i = 0; i < parts.length; i++) {
      current = path.join(current, parts[i]);
      try {
        const stat = await fs.lstat(current);
        if (stat.isSymbolicLink()) fail("SYMLINK_PATH_BLOCKED");
        if (stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) fail("LOCAL_FILE_PERMISSIONS");
        if (i < parts.length - 1 && !stat.isDirectory()) fail("LOCAL_FILE_NOT_DIRECTORY");
        if (i === parts.length - 1 && (!stat.isFile() || stat.nlink !== 1)) fail("LOCAL_FILE_TYPE_BLOCKED");
      } catch (e: any) { if (e.code === "ENOENT") return target; throw e; }
    }
    return target;
  }
  async verifyAbsent(key: string): Promise<FileDeleteReceipt> {
    const target = await this.target(key);
    try { await fs.lstat(target); return fail("PRIVATE_FILE_STILL_PRESENT"); }
    catch (e: any) {
      if (e instanceof PrivacyRestoreError || e.code !== "ENOENT") throw e;
      return { status: "absent", scope: "local-test", code: "LOCAL_NAMESPACE_ABSENT" };
    }
  }
  async deleteAndVerify(key: string): Promise<FileDeleteReceipt> {
    const target = await this.target(key);
    try { await fs.unlink(target); } catch (e: any) { if (e.code !== "ENOENT") throw e; }
    return this.verifyAbsent(key);
  }
}
