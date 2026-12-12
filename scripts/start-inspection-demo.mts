import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import { assertLocalInspectionRuntime } from "../server/inspectionWorkflow";
const runtime = JSON.parse(await fs.readFile("/home/ubuntu/nulmeting-demo/demo-runtime.secret.json", "utf8"));
const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "test", PORT: "3100", DATABASE_URL: runtime.databaseUrl, DRIZZLE_DATABASE_URL: runtime.databaseUrl, COMFORTABEL_SESSION_SECRET: runtime.sessionSecret, COMFORTABEL_INSPECTION_TEST_MODE: "synthetic", COMFORTABEL_INSPECTION_PORTAL_ORIGIN: "https://3100-i1de53e23xm9be1u9qfi8-831e601f.us1.manus.computer" };
for (const key of Object.keys(env)) if (/RESEND_API_KEY|BUILT_IN_FORGE_API_KEY|VITE_FRONTEND_FORGE_API_KEY|COMFORTABEL_LIMITED_RELEASE|LEAD_NOTIFICATION_EMAIL/.test(key)) delete env[key];
// The existing SDK constructor requires a nonempty string at import time.
// This is deliberately NOT a credential; the email gate remains closed.
env.RESEND_API_KEY = "SYNTHETIC_UNUSED_NO_EXTERNAL_AUTHORITY";
process.env.DATABASE_URL = runtime.databaseUrl; process.env.NODE_ENV = "test"; process.env.COMFORTABEL_INSPECTION_TEST_MODE = "synthetic"; assertLocalInspectionRuntime();
console.log("Synthetic inspection demo; loopback MySQL; all external capabilities closed; port 3100");
const child = spawn(process.execPath, ["dist/index.js"], { env, stdio: "inherit" });
process.on("SIGTERM", () => child.kill("SIGTERM")); process.on("SIGINT", () => child.kill("SIGINT"));
child.on("exit", code => process.exit(code ?? 0));
