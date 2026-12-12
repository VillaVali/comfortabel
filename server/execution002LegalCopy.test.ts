import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { createServer } from "node:http";
import express from "express";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as legalConfig from "../shared/legalConfig";
import * as registrationContract from "../shared/registrationContract";
import * as featureGates from "./featureGates";

const mocks = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue({ data: { id: "rel05-mock-only" }, error: null }), getDb: vi.fn() }));
vi.mock("resend", () => ({ Resend: vi.fn().mockImplementation(() => ({ emails: { send: mocks.send } })) }));
vi.mock("./db", () => ({ getDb: mocks.getDb }));
import { renderRevocationConfirmationEmail, sendInvitationEmail, sendRevocationConfirmationEmail } from "./email";
import { clearMockRevocations, getMockRevocations, revocationRouter } from "./revocation";

const project = resolve(import.meta.dirname, "..");
const evidence = resolve(import.meta.dirname, "test/fixtures/execution002-legal");
const read = (path: string) => readFileSync(resolve(project, path), "utf8");
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const nodeRequire = createRequire(import.meta.url);
const paths = ["client/src/pages/Register.tsx", "server/email.ts", "client/src/pages/client/PrivacyRequests.tsx", "client/src/pages/Revocation.tsx"];
const sourceFile = (path: string, text: string) => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

// Product TSX is rendered through real ReactDOMServer; auth/state/layout/API dependencies are explicit test doubles.
function renderPage(path: string, states: unknown[] = [], search = "?invite=rel05-synthetic-invite"): string {
  let stateIndex = 0;
  const exports: Record<string, any> = {};
  const passthrough = ({ children, ...props }: any) => React.createElement("div", props, children);
  const react = { ...React, useEffect: () => undefined, useState: (initial: unknown) => [stateIndex < states.length ? states[stateIndex++] : (stateIndex++, initial), () => undefined] };
  const require = (id: string): any => {
    if (id === "react") return react;
    if (id === "react/jsx-runtime") return nodeRequire(id);
    if (id.endsWith("/legalConfig")) return legalConfig;
    if (id.endsWith("/registrationContract")) return registrationContract;
    if (id === "@/hooks/useAuth") return { useAuth: () => ({ register: vi.fn(), isAuthenticated: false, user: null, loading: false }) };
    if (id === "wouter") return { Link: ({ href, children, ...props }: any) => React.createElement("a", { href, ...props }, children) };
    if (id === "lucide-react") return new Proxy({}, { get: () => () => null });
    if (id === "sonner") return { toast: { success: vi.fn(), error: vi.fn() } };
    if (id === "@/lib/trpc") return { trpc: { useUtils: () => ({}), privacy: { listMine: { useQuery: () => ({ data: [{ id: 50005, kind: "erasure", status: "blocked_storage", createdAt: "2026-12-10T12:00:00Z" }], isLoading: false }) }, submit: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) } } } };
    if (id === "@/components/ClientLayout") return { __esModule: true, default: passthrough };
    if (id === "@/components/ui/button") return { Button: ({ children, ...props }: any) => React.createElement("button", props, children) };
    if (id === "@/components/ui/label") return { Label: ({ children, ...props }: any) => React.createElement("label", props, children) };
    if (id === "@/components/ui/textarea") return { Textarea: (props: any) => React.createElement("textarea", props) };
    throw new Error(`Niet-toegestane testdependency: ${id}`);
  };
  const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  runInNewContext(code, { exports, require, window: { location: { search } }, URLSearchParams, console });
  return renderToStaticMarkup(React.createElement(exports.default));
}

function segment(path: string, text: string, name: string): string {
  const ast = sourceFile(path, text);
  let found: ts.Node | undefined;
  function walk(node: ts.Node) {
    if ((ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) && node.name?.getText(ast) === name) found = node;
    ts.forEachChild(node, walk);
  }
  walk(ast);
  if (!found) throw new Error(`Bronsegment ontbreekt: ${path}:${name}`);
  return found.getText(ast);
}

function receiptText(emailStatus?: string): string {
  const path = "client/src/pages/Revocation.tsx";
  const ast = sourceFile(path, read(path));
  let expression: string | undefined;
  function walk(node: ts.Node) {
    if (ts.isConditionalExpression(node) && node.condition.getText(ast) === 'receipt.emailStatus === "mocked"') expression = node.getText(ast);
    ts.forEachChild(node, walk);
  }
  walk(ast);
  if (!expression) throw new Error("Mockstatus-copy ontbreekt");
  return runInNewContext(expression, { receipt: { emailStatus } });
}

afterEach(() => {
  vi.restoreAllMocks();
  mocks.send.mockClear();
  mocks.getDb.mockClear();
  clearMockRevocations();
});

describe("REL-05 juridische publicatie en behouden bronnen", () => {
  it("bevestigt privacy v1.7 uit actueel config en byte-identieke gepubliceerde Markdown", () => {
    expect(legalConfig.LEGAL_DOCUMENT_DRAFTS.privacy).toMatchObject({ version: "privacy-1.7-2026-11-27", approvalState: "approved", publicationState: "published", documentHash: "4becdb402addb15974c64162f51baebf57eaa9983418421b421dd9b26e92c594", sourceDocumentId: "COMF-PRIV-2026-001" });
    expect(hash(readFileSync(resolve(project, "client/public/legal/privacyverklaring-v1.7.md")))).toBe(legalConfig.LEGAL_DOCUMENT_DRAFTS.privacy.documentHash);
  });

  it("bevestigt consumenten v1.3, goedkeuring en exact PDF-releaseartefact", () => {
    expect(legalConfig.LEGAL_DOCUMENT_DRAFTS.platform_terms).toMatchObject({ version: "consumer-terms-2026-11-25-v1.3", approvalState: "approved", publicationState: "published", approvalRecordedBy: "Patrick Valpoort", documentHash: "a50ebe3c508757e702c3f1f2a5fba8ad8c5c6704b38df48eba47fb5ff27e1a1d" });
    expect(hash(readFileSync(resolve(project, "client/public/legal/algemene-voorwaarden-v1.3.pdf")))).toBe("bdd600daf0e5ca475b0ee1c30f7a8c7f11cd6f809a9df302263492339671c32f");
  });

  it("behoudt juridische inhoud, registry, consent, gates en bestaande pilot/A-B-bewijzen byte-identiek", () => {
    for (const line of readFileSync(resolve(evidence, "protected-before.sha256"), "utf8").trim().split("\n")) {
      const [expected, path] = line.split("  ");
      if (path.startsWith("/")) {
        const external = JSON.parse(readFileSync(resolve(evidence, "external-preservation.json"), "utf8")).files[path];
        expect(external, path).toEqual({ sha256: expected, preserved: true });
      } else expect(hash(readFileSync(resolve(project, path))), path).toBe(expected);
    }
    expect(legalConfig.LEGAL_REGISTRATION_GATE.isOpen).toBe(false);
    expect(registrationContract.REGISTRATION_PRIVACY_VERSION).toBe("privacy-1.7-2026-11-27");
    expect(registrationContract.REGISTRATION_TERMS_VERSION).toBe("consumer-terms-2026-11-25-v1.3");
  });

  it("bevestigt dat registry approved/published en versiehash uit de bestaande definitie overneemt", () => {
    const registry = read("server/legalRegistry.ts");
    expect(registry).toContain("approvalState: definition.approvalState");
    expect(registry).toContain("publicationState: definition.publicationState");
    expect(registry).toContain("contentHash: legalDocumentHash(key)");
  });

  it("verwijdert uitsluitend verouderde publicatie- en previewvrijgaveclaims op toegewezen surfaces", () => {
    for (const path of paths) expect(read(path), path).not.toMatch(/concept privacyverklaring|documenten zijn momenteel concepten|huidige versies zijn nog niet|In deze preview|e-mailvrijgave/i);
  });
});

describe("REL-05 productrendering met expliciete state/API-mocks, geen browser", () => {
  it("toont geldig activatieformulier met gepubliceerde documenten en ongewijzigde toestemmingskeuzes", () => {
    const html = renderPage(paths[0], ["REL05 Test", "rel05@example.invalid", "", "", false, false, false, "", false, false, false, "valid"]);
    expect(html).toContain("De privacyverklaring en platformvoorwaarden zijn gepubliceerd.");
    expect(html).toContain("is afzonderlijke informatie over de verwerking van mijn");
    expect(html).toContain('id="registration-terms"');
    expect(html).toContain('id="registration-marketing"');
    expect(html).not.toContain("nog niet");
    expect(html).not.toContain("checked=");
  });

  it("behoudt de gesloten openbare registratie zonder publicatiestatus te verwarren", () => {
    const html = renderPage(paths[0], [], "");
    expect(html).toContain("Accountactivatie via uitnodiging");
    expect(html).toContain("Nieuwe accountregistratie blijft gesloten");
    expect(html).not.toContain('id="registration-terms"');
  });

  it("toont gepubliceerde privacyverklaring naast onveranderde blocked_storage-verwerking", () => {
    const html = renderPage(paths[2], ["erasure", "", false]);
    expect(html).toContain("Bekijk de gepubliceerde privacyverklaring");
    expect(html).toContain('href="/privacy"');
    expect(html).toContain("Geblokkeerd: opslagcontrole vereist");
    expect(html).toContain("niet als verwijdering uitgevoerd");
  });

  it("toont in mockmodus uitsluitend testontvangst en geen daadwerkelijke afhandeling of mail", () => {
    const html = renderPage(paths[3], [undefined, { reference: "REL05-TEST-50005", receivedAt: "2026-12-10T12:00:00Z", status: "received", receiptMode: "on_screen", emailStatus: "mocked" }]);
    expect(html).toContain("Dit is een testontvangstbewijs.");
    expect(html).toContain("Er wordt geen echte e-mail verzonden");
    expect(html).toContain("geen daadwerkelijke afhandeling");
    expect(html).not.toContain("preview");
    expect(html).not.toContain("e-mailvrijgave");
  });

  it.each(["not_sent", "pending", "sent", "failed", undefined])("geeft bij emailStatus=%s geen testclaim of claim van externe verzending", status => {
    const text = receiptText(status);
    expect(text).toContain("Dit scherm is je directe ontvangstbewijs.");
    expect(text).toContain("ook als je geen e-mail ontvangt");
    expect(text).not.toMatch(/testontvangst|preview|vrijgave|is verzonden|hebben.*verstuurd/i);
  });
});

describe("REL-05 functionele invarianten via AST/bronsegmenten", () => {
  it.each([
    [paths[0], "handleSubmit"], [paths[0], "passwordStrength"],
    [paths[1], "sendEmail"], [paths[1], "sendInvitationEmail"], [paths[1], "sendPasswordResetEmail"], [paths[1], "renderRevocationConfirmationEmail"], [paths[1], "sendRevocationConfirmationEmail"],
    [paths[2], "OPTIONS"], [paths[2], "statusLabel"], [paths[2], "submit"], [paths[2], "needsStopAcknowledgement"],
    [paths[3], "handleSubmit"], [paths[3], "update"], [paths[3], "initialForm"],
  ])("behoudt executable bronsegment %s:%s exact", (path, name) => {
    const before = readFileSync(resolve(evidence, "before", path + ".txt"), "utf8");
    expect(segment(path, read(path), name)).toBe(segment(path, before, name));
  });

  it("verandert Register/Privacy uitsluitend in JSX-tekst, email uitsluitend wrapperliteral", () => {
    for (const path of [paths[0], paths[2]]) {
      const shape = (text: string): string => {
        const ast = sourceFile(path, text);
        function nodeShape(node: ts.Node): unknown {
          if (ts.isJsxText(node)) return [node.kind, "COPY"];
          const children: unknown[] = [];
          ts.forEachChild(node, child => { children.push(nodeShape(child)); });
          return [node.kind, children.length ? children : node.getText(ast)];
        }
        return JSON.stringify(nodeShape(ast));
      };
      expect(shape(read(path)), path).toBe(shape(readFileSync(resolve(evidence, "before", path + ".txt"), "utf8")));
    }
    const beforeEmail = readFileSync(resolve(evidence, "before", paths[1] + ".txt"), "utf8");
    expect(read(paths[1])).toBe(beforeEmail.replace("Juridische documenten zijn momenteel concepten en niet gepubliceerd.", "De privacyverklaring en algemene voorwaarden zijn gepubliceerd."));
  });
});

describe("REL-05 e-mailtemplates: productcode met provider-double, nooit providerbewijs", () => {
  it("rendert ontvangstmail met correcte publicatiecopy zonder verzending", () => {
    const result = renderRevocationConfirmationEmail({ name: "<REL05>", reference: "REL05-50005", receivedAt: "10-12-2026" });
    expect(result.html).toContain("De privacyverklaring en algemene voorwaarden zijn gepubliceerd.");
    expect(result.html).toContain("&lt;REL05&gt;");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("behoudt echte gate: herroepingsmail wordt vóór het provider-double geblokkeerd", async () => {
    const result = await sendRevocationConfirmationEmail({ to: "rel05-blocked@example.invalid", name: "REL05", reference: "REL05-50005", receivedAt: "10-12-2026" });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/niet beschikbaar|geblokkeerd|gesloten/i);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("controleert uitnodigingswrapper met uitsluitend expliciet test-gate- en provider-double", async () => {
    vi.spyOn(featureGates, "assertCapabilityOpen").mockImplementation(() => undefined);
    mocks.send.mockResolvedValue({ data: { id: "rel05-mock-only" }, error: null });
    const result = await sendInvitationEmail({ to: "rel05-invite@example.invalid", name: "REL05", inviteUrl: "http://127.0.0.1/registreren?invite=rel05-only" });
    expect(result.success).toBe(true); // Mock-resultaat, geen aflever- of productie-PASS.
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const payload = mocks.send.mock.calls[0][0];
    expect(payload.to).toBe("rel05-invite@example.invalid");
    expect(payload.html).toContain("De privacyverklaring en algemene voorwaarden zijn gepubliceerd.");
    expect(payload.html).not.toContain("concepten");
  });
});

describe("REL-05 loopback-HTTP met mockopslag, geen DB", () => {
  it("registreert eigen synthetische herroeping en herhaling met eerlijk mocked-status zonder DB/mail", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api/herroepen", revocationRouter);
    const server = createServer(app);
    await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Loopbackadres ontbreekt");
      const url = `http://127.0.0.1:${address.port}/api/herroepen`;
      const payload = { name: "REL05 Unieke Fixture", email: "rel05-exec002-50005@example.invalid", contractReference: "REL05-EXEC002-50005", reason: "Test-only", company: "" };
      const first = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const receipt = await first.json() as any;
      expect(first.status).toBe(201);
      expect(receipt).toMatchObject({ success: true, status: "received", receiptMode: "on_screen", emailStatus: "mocked", emailConfirmation: "mocked" });
      const repeat = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      expect(repeat.status).toBe(200);
      expect(await repeat.json()).toMatchObject({ reference: receipt.reference, replayed: true, emailStatus: "mocked" });
      expect(getMockRevocations()).toHaveLength(1);
      expect(mocks.getDb).not.toHaveBeenCalled();
      expect(mocks.send).not.toHaveBeenCalled();
    } finally {
      server.closeAllConnections();
      await new Promise<void>(done => server.close(() => done()));
    }
  });
});
