import express from "express";
import { createServer } from "http";
import path from "path";
import { fileURLToPath } from "url";
import * as trpcExpress from "@trpc/server/adapters/express";
import { appRouter } from "./routers";
import { createContext } from "./context";
import cookieParser from "cookie-parser";
import { authRouter } from "./auth";
import { pdfRouter } from "./pdf";
import { uploadRouter } from "./upload";
import { invoercentrumEvidenceRouter } from "./invoercentrumEvidenceUpload";
import { invoercentrumVideoRouter } from "./invoercentrumVideoUpload";
import { invoercentrumPartnerApiRouter } from "./invoercentrumPartnerApi";
import { chatRouter } from "./chat";
import { founding100Router } from "./founding100";
import { revocationRouter } from "./revocation";
import { publicDataRouter } from "./publicData";
import { inspectionMediaRouter, inspectionReportRouter } from "./inspectionMedia";
import { createLocalRateLimit, securityHeaders } from "./securityMiddleware";
import { createBuildInfoRouter } from "./buildInfo";
import { moneybirdRouter } from "./moneybird";
import { configurePrivacyRestoreRuntime, privacyRestoreRuntime, type PrivacyRestoreService, type RestoreMode } from "./privacyRestore";
import { createPrivacyRestoreAdminRouter, createPrivacyRestoreMiddleware, PRIVACY_RESTORE_ADMIN_OPERATIONS } from "./privacyRestoreMiddleware";
import { createQuickActivateRouter, type QuickActivateRouterOptions } from "./quickActivate";
import { getQuickActivatePreviewAdapters } from "./quickActivatePreview";
import { createAcquisitionRouter, type AcquisitionRouterOptions } from "./acquisition";
import { handleQuickActivateAcquisitionEvent } from "./acquisitionLifecycle";
import { getLandingPage } from "../shared/landingPages";
import { createLandingSeoHandler, type LandingSeoContent } from "./landingSeo";
import { readFile } from "node:fs/promises";
import { getDb } from "./db";
import { COOKIE_NAME, resolveActiveSessionUser } from "./context";
import { createQuickActivateRetentionCallbackHandler, createQuickActivateWithdrawalHandler } from "./quickActivateRetentionHttp";
import type { QuickActivateRetentionExecution } from "./quickActivateRetention";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Injectable trusted adapters make the actual API mount testable. No request can
 * supply a journal, trusted head, mode, storage adapter or administrative Origin. */
export function createApplication(options: {
  privacyRestoreService?: PrivacyRestoreService;
  restoreMode?: RestoreMode;
  restoreAdminOrigin?: string;
  quickActivate?: QuickActivateRouterOptions;
  acquisition?: AcquisitionRouterOptions;
  retention?: {
    db?: () => Promise<any>;
    authentication?: Parameters<typeof createQuickActivateRetentionCallbackHandler>[0]["authentication"];
    execution?: QuickActivateRetentionExecution;
  };
} = {}) {
  const app = express();
  app.disable("x-powered-by");
  // Preserve existing auth/cookie proxy semantics. The one-hop assumption is
  // NOT proof of trusted ingress; deployment must close direct backend access
  // and overwrite forwarding headers before Quick Activate can be released.
  app.set("trust proxy", 1);
  app.use(securityHeaders);
  app.use(cookieParser());
  // Only non-sensitive GET build metadata precedes the quarantine boundary.
  app.use("/api/build-info", createBuildInfoRouter(__filename));
  const service = options.privacyRestoreService ?? privacyRestoreRuntime();
  if (service) configurePrivacyRestoreRuntime(service);
  const mode = options.restoreMode ?? (process.env.PRIVACY_RESTORE_MODE || "normal") as RestoreMode;
  const origin = options.restoreAdminOrigin ?? process.env.PRIVACY_RESTORE_ADMIN_ORIGIN;
  const adminPaths = service && origin ? PRIVACY_RESTORE_ADMIN_OPERATIONS.map(operation => `/privacy-restore-admin/${operation}`) : [];
  app.use("/api", createPrivacyRestoreMiddleware({ service, mode, restoreAdminPaths: adminPaths }));
  if (service && origin) {
    // Bounded parser only here: never consume the signed Moneybird raw bytes.
    app.use("/api/privacy-restore-admin", express.json({ limit: "1kb", strict: true }), createPrivacyRestoreAdminRouter(service, { allowedOrigin: origin }));
  }
  // These route-owned parsers remain before the global JSON parser.
  app.use("/api/partner", invoercentrumPartnerApiRouter);
  app.use("/api/webhooks/moneybird", moneybirdRouter);
  app.use("/api/acquisition", createAcquisitionRouter(options.acquisition));
  app.use("/api/quick-activate", createQuickActivateRouter({
    ...getQuickActivatePreviewAdapters(), ...options.quickActivate,
    onAcquisitionEvent: options.quickActivate?.onAcquisitionEvent ?? (event => handleQuickActivateAcquisitionEvent(event, options.acquisition?.db)),
  }));
  app.use(express.json({ limit: "256kb" }));
  const retentionDatabase = options.retention?.db ?? getDb;
  app.post("/api/scheduled/quick-activate-retention", createQuickActivateRetentionCallbackHandler({
    db: retentionDatabase, authentication: options.retention?.authentication, execution: options.retention?.execution,
  }));
  app.post("/api/quick-activate/withdraw", createLocalRateLimit({ windowMs: 60_000, max: 10 }),
    createQuickActivateWithdrawalHandler({ db: retentionDatabase,
      resolveSession: req => resolveActiveSessionUser(req.cookies?.[COOKIE_NAME]),
      appOrigin: process.env.QUICK_ACTIVATE_APP_ORIGIN ?? "", execution: options.retention?.execution,
    }));
  app.use("/api/founding-100", founding100Router);
  app.use("/api/herroepen", revocationRouter);
  app.use("/api/public-data", publicDataRouter);
  app.use("/api/auth/login", createLocalRateLimit({ windowMs: 60_000, max: 10 }));
  app.use("/api/auth", authRouter);
  app.use("/api/reports", pdfRouter);
  app.use("/api/inspection-media", inspectionMediaRouter);
  app.use("/api/inspection-reports", inspectionReportRouter);
  app.use("/api/upload", uploadRouter);
  app.use("/api/invoercentrum", invoercentrumEvidenceRouter);
  app.use("/api/invoercentrum", invoercentrumVideoRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api/trpc", trpcExpress.createExpressMiddleware({ router: appRouter, createContext }));
  return app;
}

async function startServer() {
  const app = createApplication();
  const server = createServer(app);
  const isDev = process.env.NODE_ENV === "development";
  const lookupLanding = (pathname: string): LandingSeoContent | undefined => {
    const slug = pathname === "/activeer" ? "free-passport" : pathname.slice("/lp/".length);
    const page = getLandingPage(slug, { preview: process.env.QUICK_ACTIVATE_PREVIEW === "true", environment: isDev ? "development" : "production" });
    if (!page) return undefined;
    return { title: page.title ?? page.seo.title, subtitle: page.subtitle ?? page.seo.description,
      cta: page.cta.label, usps: page.usps, seo: page.seo, path: page.path };
  };
  if (isDev) {
    process.env.MANUS_EMBEDDED_SERVER = "1";
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, "../vite.config.ts"),
      server: { middlewareMode: true, hmr: { server }, proxy: {} },
      appType: "spa",
    });
    app.use(createLandingSeoHandler({ lookup: lookupLanding,
      template: async url => vite.transformIndexHtml(url, await readFile(path.resolve(__dirname, "../client/index.html"), "utf8")),
      publicOrigin: process.env.LANDING_PUBLIC_ORIGIN, indexable: false }));
    app.use(vite.middlewares);
  } else {
    const staticPath = path.resolve(__dirname, "public");
    app.use(createLandingSeoHandler({ lookup: lookupLanding,
      template: async () => readFile(path.join(staticPath, "index.html"), "utf8"),
      // This candidate only supports a closed participant pilot, never indexing.
      publicOrigin: process.env.LANDING_PUBLIC_ORIGIN, indexable: false }));
    app.use(express.static(staticPath));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(staticPath, "index.html"), err => {
        if (err) res.status(404).send("Not found");
      });
    });
  }
  const port = process.env.PORT ? Number(process.env.PORT) : 3000;
  server.listen(port, () => console.log(`Server running on http://localhost:${port}/`));
}

// Importing the actual app for local acceptance must not start a second server.
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) startServer().catch(console.error);
