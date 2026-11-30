import express from "express";
import { createServer } from "http";
import path from "path";
import { fileURLToPath } from "url";
import * as trpcExpress from "@trpc/server/adapters/express";
import { appRouter } from "./routers";
import { createContext, getSessionSigningKey } from "./context";
import cookieParser from "cookie-parser";
import { authRouter } from "./auth";
import { pdfRouter } from "./pdf";
import { uploadRouter } from "./upload";
import { chatRouter } from "./chat";
import { getDb } from "./db";
import { activatePaidDigitalCheckout, moneybirdConfig, paidInvoiceEvent, verifyMoneybirdSignature } from "./lib/moneybird";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  getSessionSigningKey();
  const app = express();
  const server = createServer(app);
  const isDev = process.env.NODE_ENV === "development";

  const moneybirdWebhook = "/api/webhooks/moneybird";
  app.get(moneybirdWebhook, (_req, res) => res.sendStatus(200));
  app.post(moneybirdWebhook, express.raw({ type: "application/json", limit: "1mb" }), async (req, res) => {
    const config = moneybirdConfig();
    if (!config) return res.sendStatus(503);
    const signature = req.get("Moneybird-Signature");
    if (!signature || !Buffer.isBuffer(req.body) ||
        !verifyMoneybirdSignature(req.body, signature, config.webhookSecret)) {
      return res.sendStatus(401);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.sendStatus(400);
    }
    const event = paidInvoiceEvent.safeParse(payload);
    if (!event.success) return res.sendStatus(200);
    try {
      const db = await getDb();
      if (!db) return res.sendStatus(503);
      await activatePaidDigitalCheckout(db, config, event.data.entity_id);
      return res.sendStatus(200);
    } catch {
      console.error("[Moneybird] Unable to reconcile paid invoice");
      return res.sendStatus(503);
    }
  });

  app.use(express.json());
  app.use(cookieParser());

  // Auth routes (email+password) — must be before Vite middleware
  app.use("/api/auth", authRouter);

  // PDF/report routes
  app.use("/api/reports", pdfRouter);

  // Document upload route
  app.use("/api/upload", uploadRouter);

  // AI Huismeester chat (streaming SSE)
  app.use("/api/chat", chatRouter);

  // tRPC — must be before Vite middleware
  app.use(
    "/api/trpc",
    trpcExpress.createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );

  if (isDev) {
    // In development: use Vite as middleware so everything runs on port 3000
    // This ensures /api/oauth/callback is handled by Express, not Vite
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, "../vite.config.ts"),
      server: {
        middlewareMode: true,
        // Disable the proxy since Express handles /api directly
        proxy: undefined,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // In production: serve built static files
    const staticPath = path.resolve(__dirname, "public");
    app.use(express.static(staticPath));
    // Handle client-side routing — serve index.html for all non-API routes
    app.get(/^(?!\/api).*/, (_req, res) => {
      const indexPath = path.join(staticPath, "index.html");
      res.sendFile(indexPath, (err) => {
        if (err) {
          res.status(404).send("Not found");
        }
      });
    });
  }

  const port = process.env.PORT ? Number(process.env.PORT) : 3000;
  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
