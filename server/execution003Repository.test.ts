import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const forbidden = [".env.production", ".env.test", "runtime-env.json", ".project-config.json"];
describe("Execution003 repository hardening", () => {
  for (const name of forbidden) {
    it(`ignores ${name} at root and nested runtime paths without opening values`, () => {
      const paths = [name, `nested/private/${name}`];
      const output = execFileSync("git", ["check-ignore", "--no-index", "--stdin"], {cwd: root, input: paths.join("\n") + "\n", encoding: "utf8"});
      expect(output.trim().split("\n")).toEqual(paths);
    });
  }
  it("does not track current sensitive configuration names", () => {
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
    expect(tracked.filter(path => forbidden.includes(path.split("/").at(-1)!))).toEqual([]);
  });
  it("keeps example configuration deliverable", () => {
    expect(() => execFileSync("git", ["check-ignore", "--no-index", ".env.example"], {cwd: root, stdio: "pipe"})).toThrow();
  });
});
