import { useMemo, useState } from "react";
import AdminLayout from "../../components/AdminLayout";
import HistoricalImportCard from "../../components/admin/HistoricalImportCard";
import { trpc } from "../../lib/trpc";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FileJson,
  FileUp,
  Home,
  ImagePlus,
  Loader2,
  LockKeyhole,
  ListChecks,
  RefreshCw,
  RotateCcw,
  Play,
  Pause,
  ShieldCheck,
  UploadCloud,
  Video,
  X,
} from "lucide-react";

const TEST_BATCH_KEY = "cto-verify-2026-10-17" as const;
const SPRINT3_VIDEO_BATCH_KEY = "sprint3-video-verify-2026-10-17" as const;
const SPRINT4_BATCH_KEY = "sprint4-batch-verify-2026-10-17" as const;
const SPRINT5_QUEUE_BATCH_KEY = "sprint5-queue-verify-2026-10-17" as const;
const SPRINT6_PARTNER_BATCH_KEY = "sprint6-partner-intake-verify-2026-10-17" as const;
const SPRINT7A_ONBOARDING_BATCH_KEY = "sprint7a-historical-onboarding-verify-2026-10-17" as const;
const SYNTHETIC_MARKER = "COMFORTABEL_SYNTHETIC_EVIDENCE_V1";

const offerFixture = JSON.stringify({
  fixture: true,
  source: "moneybird_simulated",
  administrationId: "DEMO-ADMIN-001",
  sourceRecordId: "TEST-OFFER-0001",
  sourceVersion: "1",
  offerNumber: "TEST-2026-001",
  offerState: "accepted",
  acceptanceMethod: "simulated_customer_signature",
  acceptedAt: "2026-10-15T12:00:00+02:00",
  acceptanceEvidence: { mode: "synthetic", verifiedWithLiveProvider: false },
  workSite: { street: "Fictievestraat", houseNumber: "12", addition: "A", postalCode: "1234 AB", city: "Testdorp", isSynthetic: true, status: "SIMULATED_VERIFIED_FOR_TEST_ONLY" },
  billingAddressMatchesWorkSite: false,
  customerIdentity: null,
  personalDataEnabled: false,
  userAccessEnabled: false,
  subscriptionActive: false,
  workItems: [
    { component: "dak", scope: "Aanbrengen van nieuwe dakbedekking op een fictieve berging", scopeEvidence: "TEST-OFFER-0001", executionStatus: "NOT_CONFIRMED", completedAt: null },
    { component: "elektra", scope: "Aanbrengen van twee fictieve wandcontactdozen", scopeEvidence: "TEST-OFFER-0001", executionStatus: "NOT_CONFIRMED", completedAt: null },
  ],
  expectedResult: { conceptStatus: "DRAFT_INACTIVE", confirmedExecutionCount: 0, activeUserCount: 0, invitationCount: 0, customerFacingChanges: 0 },
}, null, 2);

const partnerCsvFixture = `partnerId,sourceRecordId,sourceVersion,evidenceType,externalProjectId,propertyIdentifier,worksiteAddress,component,eventDate,workStatus,observation
partner-demo,ROW-001,v1,manual,PROJECT-1,1544AA-10,1544AA-10,dak,2026-10-10,accepted,Losse dakpan gemeld
partner-demo,ROW-001,v1,manual,PROJECT-1,1544AA-10,1544AA-10,dak,2026-10-10,accepted,Dubbele bronregel
partner-demo,ROW-002,v1,photo,PROJECT-1,1544AA-99,1544AA-10,gevel,2026-10-10,unknown,Adresconflict voor review`;

type EvidenceKind = "document" | "photo";

function syntheticFile(kind: EvidenceKind): File {
  if (kind === "document") {
    const body = `%PDF-1.4\n% ${SYNTHETIC_MARKER}\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`;
    return new File([body], "synthetic-sprint2-evidence.pdf", { type: "application/pdf" });
  }
  const marker = new TextEncoder().encode(`\n${SYNTHETIC_MARKER}\n`);
  const bytes = new Uint8Array(marker.length + 5);
  bytes.set([0xff, 0xd8, 0xff], 0);
  bytes.set(marker, 3);
  bytes.set([0xff, 0xd9], marker.length + 3);
  return new File([bytes], "synthetic-sprint2-photo.jpg", { type: "image/jpeg" });
}

async function uploadPrivateEvidence(file: File, evidenceType: EvidenceKind, passportDraftId?: number) {
  const form = new FormData();
  form.set("testBatchKey", TEST_BATCH_KEY);
  form.set("evidenceType", evidenceType);
  if (passportDraftId) form.set("passportDraftId", String(passportDraftId));
  form.set("file", file, file.name);
  const response = await fetch("/api/invoercentrum/evidence", { method: "POST", credentials: "include", body: form });
  const body = await response.json().catch(() => ({})) as { error?: string; duplicate?: boolean; evidenceId?: number; checksum?: string };
  if (!response.ok) throw new Error(body.error ?? "Privébewijs kon niet worden verwerkt.");
  return body;
}

async function videoRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/invoercentrum/video${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) },
    ...options,
  });
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "Synthetische videoactie kon niet worden uitgevoerd.");
  return body;
}

export default function Invoercentrum() {
  const utils = trpc.useUtils();
  const { data, isLoading, refetch } = trpc.invoercentrum.dashboard.useQuery({ testBatchKey: TEST_BATCH_KEY });
  const { data: videoData, isLoading: videoLoading } = trpc.invoercentrum.videoDashboard.useQuery({ testBatchKey: SPRINT3_VIDEO_BATCH_KEY });
  const { data: sprint4Data, isLoading: sprint4Loading } = trpc.invoercentrum.sprint4Dashboard.useQuery({ testBatchKey: SPRINT4_BATCH_KEY, cursor: 0 });
  const { data: sprint5Data, isLoading: sprint5Loading } = trpc.invoercentrum.sprint5Dashboard.useQuery({ testBatchKey: SPRINT5_QUEUE_BATCH_KEY, cursor: 0 });
  const { data: sprint6Data, isLoading: sprint6Loading } = trpc.invoercentrum.sprint6PartnerDashboard.useQuery({ testBatchKey: SPRINT6_PARTNER_BATCH_KEY });
  const { data: sprint7aData, isLoading: sprint7aLoading } = trpc.invoercentrum.sprint7aOnboardingDashboard.useQuery({ testBatchKey: SPRINT7A_ONBOARDING_BATCH_KEY });
  const { data: legalConfigData, isLoading: legalConfigLoading } = trpc.legalConfig.status.useQuery();
  const exportReport = trpc.invoercentrum.exportSyntheticTestReport.useQuery({ testBatchKey: TEST_BATCH_KEY }, { enabled: false });
  const [offerText, setOfferText] = useState(offerFixture);
  const [csvText, setCsvText] = useState(partnerCsvFixture);
  const [evidenceType, setEvidenceType] = useState<EvidenceKind>("document");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidenceUploading, setEvidenceUploading] = useState(false);
  const [selectedDraftId, setSelectedDraftId] = useState<number | undefined>();
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoSessionKey, setVideoSessionKey] = useState<string | null>(null);
  const [videoTimestampMs, setVideoTimestampMs] = useState("1000");
  const [videoObservation, setVideoObservation] = useState("Synthetische, handmatig gemelde observatie; uitvoering niet bevestigd.");

  const refresh = () => void utils.invoercentrum.dashboard.invalidate();
  const offerPreview = trpc.invoercentrum.previewMoneybirdOffer.useMutation({
    onSuccess: (result) => { toast.success(result.duplicate ? "Dezelfde fictieve bronversie is al verwerkt; er is niets gedupliceerd." : result.status === "unbound_review_required" ? "Bron staat als UNBOUND_REVIEW_REQUIRED klaar; er is geen conceptpaspoort gemaakt." : "Fictieve offerte staat als inactief concept klaar voor review."); refresh(); },
    onError: (error) => toast.error(error.message),
  });
  const partnerPreview = trpc.invoercentrum.previewPartnerCsv.useMutation({ onError: (error) => toast.error(error.message) });
  const review = trpc.invoercentrum.reviewObservation.useMutation({
    onSuccess: () => { toast.success("Review opgeslagen. Het actieve WoningPaspoort is niet gewijzigd."); refresh(); },
    onError: (error) => toast.error(error.message),
  });
  const evidenceReview = trpc.invoercentrum.reviewEvidence.useMutation({
    onSuccess: () => { toast.success("Bewijsreview opgeslagen. Er is niets gepubliceerd."); refresh(); },
    onError: (error) => toast.error(error.message),
  });
  const reset = trpc.invoercentrum.resetSyntheticTestBatch.useMutation({
    onSuccess: (result) => { toast.success(`Synthetische testbatch gereset: ${result.removed.sourceImports} bron(nen), ${result.removed.drafts} concept(en).`); setSelectedDraftId(undefined); refresh(); },
    onError: (error) => toast.error(error.message),
  });
  const reviewVideoTimeline = trpc.invoercentrum.reviewVideoTimeline.useMutation({
    onSuccess: () => { toast.success("Videotijdlijnreview opgeslagen. Er is niets gepubliceerd."); void utils.invoercentrum.videoDashboard.invalidate(); },
    onError: (error) => toast.error(error.message),
  });
  const resetVideo = trpc.invoercentrum.resetSprint3VideoBatch.useMutation({
    onSuccess: () => { toast.success("Alleen de synthetische videobatch is gereset."); setVideoSessionKey(null); void utils.invoercentrum.videoDashboard.invalidate(); },
    onError: (error) => toast.error(error.message),
  });
  const refreshSprint4 = () => void utils.invoercentrum.sprint4Dashboard.invalidate();
  const runSprint4 = trpc.invoercentrum.runSprint4Batch.useMutation({
    onSuccess: (result) => { toast.success(result.batch?.state === "interrupted" ? "Sprint 4 is gecontroleerd onderbroken; hervatten kan zonder dubbele bronnen." : "Sprint 4-batch verwerkt. Alleen conceptdata is gewijzigd."); refreshSprint4(); },
    onError: (error) => toast.error(error.message),
  });
  const reviewSprint4Exception = trpc.invoercentrum.reviewSprint4Exception.useMutation({
    onSuccess: () => { toast.success("Uitzonderingsreview opgeslagen. Er is niets gepubliceerd."); refreshSprint4(); },
    onError: (error) => toast.error(error.message),
  });
  const resetSprint4 = trpc.invoercentrum.resetSprint4Batch.useMutation({
    onSuccess: () => { toast.success("Alleen de Sprint 4-testbatch is gereset."); refreshSprint4(); },
    onError: (error) => toast.error(error.message),
  });
  const refreshSprint5 = () => void utils.invoercentrum.sprint5Dashboard.invalidate();
  const runSprint5 = trpc.invoercentrum.runSprint5Queue.useMutation({
    onSuccess: (result) => { toast.success(result.metrics?.terminal === 5_000 ? "Sprint 5 verwerkt: uitsluitend synthetische queue-, retry- en auditdata is getest." : "Sprint 5-queue is veilig onderbroken; hervatten gebruikt de database-checkpoints."); refreshSprint5(); },
    onError: (error) => toast.error(error.message),
  });
  const resetSprint5 = trpc.invoercentrum.resetSprint5Queue.useMutation({
    onSuccess: () => { toast.success("Alleen de Sprint 5-testqueue en haar synthetische conceptafgeleiden zijn gereset."); refreshSprint5(); },
    onError: (error) => toast.error(error.message),
  });
  const refreshSprint6 = () => void utils.invoercentrum.sprint6PartnerDashboard.invalidate();
  const seedSprint6 = trpc.invoercentrum.seedSprint6Partners.useMutation({
    onSuccess: () => { toast.success("Drie fictieve, tenantgescheiden partnercredentials zijn lokaal gezaaid. Secrets blijven verborgen."); refreshSprint6(); },
    onError: (error) => toast.error(error.message),
  });
  const submitSprint6 = trpc.invoercentrum.submitSprint6Synthetic.useMutation({
    onSuccess: (result) => { toast.success(result.status === "review_required" ? "Partnerbron staat veilig in review; automatische woningkoppeling is geblokkeerd." : "Synthetische partnerbron is ontvangen als inactief concept voor review."); refreshSprint6(); },
    onError: (error) => toast.error(error.message),
  });
  const reviewSprint6 = trpc.invoercentrum.reviewSprint6PartnerAssertion.useMutation({
    onSuccess: () => { toast.success("Menselijke partnerreview opgeslagen. Er is niets gepubliceerd."); refreshSprint6(); },
    onError: (error) => toast.error(error.message),
  });
  const revokeSprint6 = trpc.invoercentrum.revokeSprint6PartnerCredential.useMutation({
    onSuccess: () => { toast.success("Synthetische partnercredential ingetrokken."); refreshSprint6(); },
    onError: (error) => toast.error(error.message),
  });
  const resetSprint6 = trpc.invoercentrum.resetSprint6PartnerData.useMutation({
    onSuccess: () => { toast.success("Alleen Sprint 6-partnerconcepten, metadata en testcredentials zijn gereset."); refreshSprint6(); },
    onError: (error) => toast.error(error.message),
  });
  const refreshSprint7a = () => void utils.invoercentrum.sprint7aOnboardingDashboard.invalidate();
  const seedSprint7a = trpc.invoercentrum.seedSprint7aOnboarding.useMutation({
    onSuccess: (result) => { toast.success(result.seeded ? "Vijf fictieve onboardingdossiers zijn als inactieve stagingdata klaargezet." : "De vijf vaste fictieve onboardingdossiers bestaan al; niets gedupliceerd."); refreshSprint7a(); },
    onError: (error) => toast.error(error.message),
  });
  const reviewSprint7a = trpc.invoercentrum.reviewSprint7aOnboarding.useMutation({
    onSuccess: () => { toast.success("Conceptreview opgeslagen. Er is niets gepubliceerd of geactiveerd."); refreshSprint7a(); },
    onError: (error) => toast.error(error.message),
  });
  const authorizeSprint7a = trpc.invoercentrum.authorizeSprint7aSeparateRelease.useMutation({
    onSuccess: () => { toast.success("Afzonderlijke testvrijgave geregistreerd. Productieactivatie blijft technisch uitgeschakeld."); refreshSprint7a(); },
    onError: (error) => toast.error(error.message),
  });
  const readinessSprint7a = trpc.invoercentrum.checkSprint7aActivationReadiness.useMutation({
    onSuccess: () => { toast.success("Alleen readiness gesimuleerd; klantactivatie, mail en publicatie zijn niet uitgevoerd."); refreshSprint7a(); },
    onError: (error) => toast.error(error.message),
  });
  const resetSprint7a = trpc.invoercentrum.resetSprint7aOnboarding.useMutation({
    onSuccess: () => { toast.success("Alleen de vijf Sprint 7A-fictieve stagingdossiers zijn gereset."); refreshSprint7a(); },
    onError: (error) => toast.error(error.message),
  });
  const refreshLegalConfig = () => void utils.legalConfig.status.invalidate();
  const initializeLegalDraft = trpc.legalConfig.initializeCurrentDraft.useMutation({
    onSuccess: () => { toast.success("Juridische conceptconfiguratie is versieerbaar geregistreerd. Publicatie blijft uitgeschakeld."); refreshLegalConfig(); },
    onError: (error) => toast.error(error.message),
  });

  const parsedOffer = useMemo(() => { try { return JSON.parse(offerText); } catch { return null; } }, [offerText]);
  const submitOffer = () => { if (!parsedOffer) { toast.error("De offerte-preview bevat geen geldige JSON."); return; } offerPreview.mutate({ testBatchKey: TEST_BATCH_KEY, offer: parsedOffer }); };
  const submitEvidence = async () => {
    if (!evidenceFile) { toast.error("Kies of genereer eerst een synthetisch testbestand."); return; }
    setEvidenceUploading(true);
    try {
      const result = await uploadPrivateEvidence(evidenceFile, evidenceType, selectedDraftId);
      toast.success(result.duplicate ? "Exact dezelfde bytes bestaan al; bestaand privébewijs hergebruikt." : `Privébewijs opgeslagen met SHA-256 ${result.checksum?.slice(0, 12)}…`);
      setEvidenceFile(null);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Privébewijs kon niet worden verwerkt.");
    } finally { setEvidenceUploading(false); }
  };
  const runSyntheticVideo = async () => {
    setVideoBusy(true);
    try {
      const session = await videoRequest<{ sessionKey: string; expectedChunks: number }>("/sessions", {
        method: "POST",
        body: JSON.stringify({ testBatchKey: SPRINT3_VIDEO_BATCH_KEY, fixtureId: "video-fixture-3chunk-v1" }),
      });
      setVideoSessionKey(session.sessionKey);
      for (let chunkIndex = 0; chunkIndex < session.expectedChunks; chunkIndex += 1) {
        await videoRequest(`/sessions/${encodeURIComponent(session.sessionKey)}/chunks/${chunkIndex}`, { method: "POST", body: JSON.stringify({}) });
      }
      const result = await videoRequest<{ transcriptionStatus: string }>(`/sessions/${encodeURIComponent(session.sessionKey)}/finalize`, { method: "POST", body: JSON.stringify({}) });
      toast.success(result.transcriptionStatus === "transcription_unavailable" ? "Videoketen afgerond: transcriptie is bewust niet beschikbaar; menselijke review blijft vereist." : "Videoketen afgerond.");
      void utils.invoercentrum.videoDashboard.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Synthetische videoketen kon niet worden afgerond.");
    } finally { setVideoBusy(false); }
  };
  const addVideoTimeline = async () => {
    if (!videoSessionKey) { toast.error("Draai eerst de synthetische videoketen."); return; }
    setVideoBusy(true);
    try {
      await videoRequest(`/sessions/${encodeURIComponent(videoSessionKey)}/timeline`, {
        method: "POST",
        body: JSON.stringify({ timestampMs: Number(videoTimestampMs), component: "badkamer", observation: videoObservation }),
      });
      toast.success("Handmatig videotijdlijnvoorstel toegevoegd. Uitvoering blijft niet bevestigd.");
      void utils.invoercentrum.videoDashboard.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Videotijdlijnvoorstel kon niet worden toegevoegd.");
    } finally { setVideoBusy(false); }
  };
  const downloadReport = async () => {
    const result = await exportReport.refetch();
    if (!result.data) { toast.error("Testrapport kon niet worden samengesteld."); return; }
    const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "cto-synthetisch-invoercentrum-testrapport.json"; link.click(); URL.revokeObjectURL(url); toast.success("Synthetisch testrapport gedownload.");
  };

  const csvResult = partnerPreview.data;
  return <AdminLayout title="Invoercentrum"><div className="max-w-7xl space-y-6">
    <header className="brand-panel rounded-2xl bg-brand-blue p-5 text-white shadow-sm lg:p-7"><div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between"><div className="max-w-3xl"><div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-brand-heading"><ShieldCheck className="h-4 w-4" /> Afgeschermde CTO-testomgeving</div><h2 className="text-2xl font-semibold tracking-tight lg:text-3xl">Van fictieve bron naar concept-WoningPaspoort</h2><p className="mt-3 text-sm leading-6 text-white">Testbatch <code>{TEST_BATCH_KEY}</code>. Alleen synthetische brondata en gemarkeerde testbestanden; een geaccepteerde offerte bewijst uitsluitend overeengekomen scope, nooit uitvoering.</p></div><div className="rounded-xl border border-white/15 bg-white/10 p-4 text-sm lg:min-w-[300px]"><p className="flex items-center gap-2 font-semibold"><LockKeyhole className="h-4 w-4 text-brand-heading" /> Side-effects uitgeschakeld</p><ul className="mt-2 space-y-1 text-xs text-white"><li>• nul persoonsgegevens of accounts</li><li>• nul mails, uitnodigingen of abonnementsmutaties</li><li>• nul actieve WoningPaspoorten</li><li>• nul live Moneybird-aanroepen of publicaties</li></ul></div></div></header>
    <HistoricalImportCard />

    <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4"><SourceCard icon={<FileJson className="h-5 w-5" />} title="Fictieve offerte" description="Exacte CTO-fixture met bronversie en idempotency." accent="gold" /><SourceCard icon={<Video className="h-5 w-5" />} title="Video-nulmeting" description="Sprint 3: serverfixture, private chunks en menselijke tijdlijnreview." accent="blue" /><SourceCard icon={<ImagePlus className="h-5 w-5" />} title="Foto’s / PDF" description="SHA-256, private opslag en menselijke review." accent="purple" /><SourceCard icon={<UploadCloud className="h-5 w-5" />} title="Partnerimport" description="CSV-preview zonder import." accent="green" /></section>

    <LegalConfigurationPanel data={legalConfigData} loading={legalConfigLoading} busy={initializeLegalDraft.isPending} onInitialize={() => initializeLegalDraft.mutate()} />

    <Sprint5QueuePanel data={sprint5Data} loading={sprint5Loading} busy={runSprint5.isPending || resetSprint5.isPending} onRun={(interruptAfter?: number) => runSprint5.mutate({ testBatchKey: SPRINT5_QUEUE_BATCH_KEY, concurrency: 4, ...(interruptAfter ? { interruptAfter } : {}) })} onReset={() => { if (window.confirm("Reset uitsluitend de synthetische Sprint 5-queue? Actieve klantdata blijft buiten bereik.")) resetSprint5.mutate({ testBatchKey: SPRINT5_QUEUE_BATCH_KEY }); }} />

    <Sprint6PartnerPanel data={sprint6Data} loading={sprint6Loading} busy={seedSprint6.isPending || submitSprint6.isPending || reviewSprint6.isPending || revokeSprint6.isPending || resetSprint6.isPending} onSeed={() => seedSprint6.mutate({ testBatchKey: SPRINT6_PARTNER_BATCH_KEY })} onSubmit={(organizationId: "S6-CSV-Delta" | "S6-JSON-Echo" | "S6-API-Foxtrot", channel: "csv" | "json" | "api_json" | "api_csv", missingWorkAddress: boolean, completionClaimed: boolean) => submitSprint6.mutate({ testBatchKey: SPRINT6_PARTNER_BATCH_KEY, organizationId, channel, missingWorkAddress, completionClaimed })} onReview={(assertionId: number, decision: "accepted" | "rejected" | "needs_more_evidence") => reviewSprint6.mutate({ testBatchKey: SPRINT6_PARTNER_BATCH_KEY, assertionId, decision })} onRevoke={(credentialId: number) => revokeSprint6.mutate({ testBatchKey: SPRINT6_PARTNER_BATCH_KEY, credentialId })} onReset={() => { if (window.confirm("Reset uitsluitend de synthetische Sprint 6-partnerdata? Actieve klantdata blijft buiten bereik.")) resetSprint6.mutate({ testBatchKey: SPRINT6_PARTNER_BATCH_KEY }); }} />

    <Sprint7aOnboardingPanel data={sprint7aData} loading={sprint7aLoading} busy={seedSprint7a.isPending || reviewSprint7a.isPending || authorizeSprint7a.isPending || readinessSprint7a.isPending || resetSprint7a.isPending} onSeed={() => seedSprint7a.mutate({ testBatchKey: SPRINT7A_ONBOARDING_BATCH_KEY })} onReview={(caseKey: "001" | "002" | "003" | "004" | "005", decision: "approved" | "rejected" | "needs_more_evidence") => reviewSprint7a.mutate({ testBatchKey: SPRINT7A_ONBOARDING_BATCH_KEY, caseKey, decision })} onAuthorize={(caseKey: "001" | "002" | "003" | "004" | "005") => authorizeSprint7a.mutate({ testBatchKey: SPRINT7A_ONBOARDING_BATCH_KEY, caseKey })} onReadiness={(caseKey: "001" | "002" | "003" | "004" | "005") => readinessSprint7a.mutate({ testBatchKey: SPRINT7A_ONBOARDING_BATCH_KEY, caseKey })} onReset={() => { if (window.confirm("Reset uitsluitend de vijf fictieve Sprint 7A-onboardingdossiers? Actieve klantdata blijft buiten bereik.")) resetSprint7a.mutate({ testBatchKey: SPRINT7A_ONBOARDING_BATCH_KEY }); }} />

    <Sprint4BatchPanel data={sprint4Data} loading={sprint4Loading} busy={runSprint4.isPending || resetSprint4.isPending || reviewSprint4Exception.isPending} onRun={(interruptAfter?: number) => runSprint4.mutate({ testBatchKey: SPRINT4_BATCH_KEY, ...(interruptAfter ? { interruptAfter } : {}) })} onReset={() => { if (window.confirm("Reset uitsluitend de synthetische Sprint 4-batch? Actieve klantdata blijft buiten bereik.")) resetSprint4.mutate({ testBatchKey: SPRINT4_BATCH_KEY }); }} onReview={(id: number, decision: "resolved" | "rejected") => reviewSprint4Exception.mutate({ testBatchKey: SPRINT4_BATCH_KEY, id, decision })} />

    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2"><section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6"><SectionHeading icon={<FileJson className="h-5 w-5" />} title="Fictieve offerte-preview" label="Exacte CTO-fixture · geen connector" /><p className="mb-4 text-sm leading-6 text-slate-500">De expliciet geverifieerde, fictieve werkadresstatus maakt één <strong>DRAFT_INACTIVE</strong>-concept. Ontbreekt die status, dan volgt uitsluitend <strong>UNBOUND_REVIEW_REQUIRED</strong>.</p><textarea value={offerText} onChange={(event) => setOfferText(event.target.value)} className="min-h-[360px] w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700 outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/10" aria-label="Fictieve Moneybird-offerte JSON" /><button onClick={submitOffer} disabled={offerPreview.isPending} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-brand-blue px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50">{offerPreview.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Verwerk als synthetisch concept</button></section><section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6"><SectionHeading icon={<UploadCloud className="h-5 w-5" />} title="Partner CSV — validatie-preview" label="Geen import" /><p className="mb-4 text-sm leading-6 text-slate-500">Validatie gebruikt <code>partnerId + sourceRecordId + sourceVersion</code>. De preview wijzigt geen woning, klant of partnerrechten.</p><textarea value={csvText} onChange={(event) => setCsvText(event.target.value)} className="min-h-[360px] w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700 outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/10" aria-label="Partner CSV" /><button onClick={() => partnerPreview.mutate({ testBatchKey: TEST_BATCH_KEY, csv: csvText })} disabled={partnerPreview.isPending} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-brand-blue/20 px-4 py-2 text-sm font-semibold text-brand-blue transition hover:bg-brand-blue/5 disabled:opacity-50">{partnerPreview.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Valideer CSV-preview</button>{csvResult && <CsvResults result={csvResult} />}</section></div>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6"><SectionHeading icon={<FileUp className="h-5 w-5" />} title="Foto / PDF — privébewijs" label="SHA-256 · private objectreferentie · review vereist" /><div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><strong>Alleen synthetische testbestanden.</strong> De server accepteert uitsluitend gemarkeerde Sprint 2-fixtures. Bestandsbytes gaan naar private opslag; objectkeys en permanente URLs blijven verborgen.</div><div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[180px_1fr_auto] md:items-end"><label className="text-sm font-medium text-slate-700">Bronsoort<select value={evidenceType} onChange={(event) => { setEvidenceType(event.target.value as EvidenceKind); setEvidenceFile(null); }} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="document">PDF</option><option value="photo">Foto</option></select></label><div className="text-sm text-slate-700"><p className="font-medium">Synthetische fixture</p><button onClick={() => setEvidenceFile(syntheticFile(evidenceType))} className="mt-1 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-brand-blue/20 px-3 text-sm font-semibold text-brand-blue hover:bg-brand-blue/5"><FileUp className="h-4 w-4" /> Genereer {evidenceType === "photo" ? "synthetische foto" : "synthetische PDF"}</button><p className="mt-1 text-xs text-slate-500">{evidenceFile ? `${evidenceFile.name} · ${(evidenceFile.size / 1024).toFixed(1)} KB` : "Nog geen testbestand gekozen"}</p></div><button onClick={submitEvidence} disabled={!evidenceFile || evidenceUploading} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-brand-blue px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50">{evidenceUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />} Privé opslaan</button></div></section>

    <section className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm lg:p-6"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><SectionHeading icon={<Video className="h-5 w-5" />} title="Video-nulmeting — synthetische keten" label="Serverfixture · hervatbare private chunks · geen camera of galerij" /><button onClick={() => { if (window.confirm("Reset uitsluitend de synthetische Sprint 3-videobatch? Actieve klantdata blijft buiten bereik.")) resetVideo.mutate({ testBatchKey: SPRINT3_VIDEO_BATCH_KEY }); }} disabled={resetVideo.isPending} className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" /> Reset video</button></div><div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950"><strong>Geen echte media.</strong> Deze proef verwerkt uitsluitend een servergegenereerde fixture via afzonderlijke chunks met SHA-256. Er is geen camera-, galerij-, transcriptie- of AI-analyseprovider aangesloten. De expliciete uitkomst is <code>transcription_unavailable</code>; alleen een mens kan daarna een tijdgebonden voorstel reviewen.</div><div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end"><div className="flex-1"><p className="text-sm font-semibold text-slate-800">Fixture: video-fixture-3chunk-v1</p><p className="mt-1 text-xs leading-5 text-slate-500">De server genereert 3 private testchunks. Onderbreking kan veilig hervat worden via het sessiemanifest; objectkeys blijven verborgen.</p></div><button onClick={runSyntheticVideo} disabled={videoBusy} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-brand-blue px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50">{videoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />} Draai synthetische videoketen</button></div>{videoSessionKey && <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 md:grid-cols-[130px_1fr_auto]"><label className="text-xs font-semibold text-slate-700">Tijdstip (ms)<input value={videoTimestampMs} onChange={(event) => setVideoTimestampMs(event.target.value)} inputMode="numeric" className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" /></label><label className="text-xs font-semibold text-slate-700">Handmatige observatie<textarea value={videoObservation} onChange={(event) => setVideoObservation(event.target.value)} className="mt-1 min-h-[70px] w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" /></label><button onClick={addVideoTimeline} disabled={videoBusy} className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full border border-brand-blue/20 px-3 text-xs font-semibold text-brand-blue hover:bg-brand-blue/5 disabled:opacity-50"><FileUp className="h-3.5 w-3.5" /> Voeg voorstel toe</button></div>}<VideoSprintReview loading={videoLoading} data={videoData} pending={reviewVideoTimeline.isPending} onReview={(id: number, decision: "accepted" | "rejected" | "needs_more_evidence") => reviewVideoTimeline.mutate({ testBatchKey: SPRINT3_VIDEO_BATCH_KEY, id, decision })} /></section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><SectionHeading icon={<Home className="h-5 w-5" />} title="Concepten en review" label={data ? `${data.imports.length} bron(nen) · ${data.drafts.length} concept(en) · ${data.evidence.length} bewijsrecord(s)` : "Laden"} /><div className="flex flex-wrap gap-2"><button onClick={downloadReport} disabled={exportReport.isFetching} className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:border-slate-300 disabled:opacity-50"><Download className="h-3.5 w-3.5" /> Exporteer testrapport</button><button onClick={() => { if (window.confirm("Reset uitsluitend de synthetische CTO-testbatch? Actieve klantdata blijft buiten bereik.")) reset.mutate({ testBatchKey: TEST_BATCH_KEY }); }} disabled={reset.isPending} className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" /> Reset testdata</button><button onClick={() => void refetch()} className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:border-slate-300"><RefreshCw className="h-3.5 w-3.5" /> Vernieuwen</button></div></div>{isLoading ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : !data || (data.imports.length === 0 && data.evidence.length === 0) ? <EmptyState /> : <><EvidenceReview evidence={data.evidence} pending={evidenceReview.isPending} onReview={(id, decision) => evidenceReview.mutate({ testBatchKey: TEST_BATCH_KEY, id, decision })} />{data.imports.length > 0 && <DraftReview data={data} selectedDraftId={selectedDraftId} onSelect={setSelectedDraftId} onReview={(id, decision) => review.mutate({ testBatchKey: TEST_BATCH_KEY, id, decision })} reviewPending={review.isPending} />}</>}</section>
  </div></AdminLayout>;
}

function SourceCard({ icon, title, description, accent }: { icon: React.ReactNode; title: string; description: string; accent: "gold" | "blue" | "purple" | "green" }) { const colors = { gold: "bg-amber-50 text-amber-600", blue: "bg-blue-50 text-blue-600", purple: "bg-purple-50 text-purple-600", green: "bg-emerald-50 text-emerald-600" }; return <div className="rounded-xl border border-slate-200 bg-white p-4"><div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${colors[accent]}`}>{icon}</div><h3 className="font-semibold text-brand-heading">{title}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{description}</p></div>; }
function SectionHeading({ icon, title, label }: { icon: React.ReactNode; title: string; label: string }) { return <div className="mb-2 flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-blue/10 text-brand-blue">{icon}</div><div><h2 className="font-semibold text-brand-heading">{title}</h2><p className="text-xs text-slate-500">{label}</p></div></div>; }
function LegalConfigurationPanel({ data, loading, busy, onInitialize }: { data: any; loading: boolean; busy: boolean; onInitialize: () => void }) {
  const registry = data?.registry;
  const canonical = data?.canonical;
  return <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm lg:p-6">
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"><SectionHeading icon={<ShieldCheck className="h-5 w-5" />} title="Juridische identiteit & merkconfiguratie" label="Versieerbaar concept · publicatie en rechtsvormovergang uitgeschakeld" /><button onClick={onInitialize} disabled={busy || registry?.entityPresent} className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full border border-brand-blue/20 px-3 text-xs font-semibold text-brand-blue hover:bg-brand-blue/5 disabled:opacity-50">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}{registry?.entityPresent ? "Conceptconfiguratie geregistreerd" : "Registreer alleen conceptconfiguratie"}</button></div>
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><strong>Geen publicatie of entiteitwissel.</strong> De app gebruikt nu uitsluitend Villa Vali Projects B.V. (KvK 99533162) als huidige exploitant. Privacy en voorwaarden blijven concepten tot formele Manon/CLO-goedkeuring. Een toekomstige Comfortabel B.V.-overgang heeft geen actieve route.</div>
    {loading ? <Loader2 className="mt-4 h-5 w-5 animate-spin text-slate-400" /> : <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4"><Metric label="Exploitant" value={canonical?.entity?.legalName ?? "niet geladen"} /><Metric label="KvK" value={canonical?.entity?.chamberOfCommerceNumber ?? "—"} /><Metric label="Release" value={registry?.releaseStatus ?? "nog niet geregistreerd"} /><Metric label="Toekomstige BV" value={registry?.futureEntityTransition ?? "disabled"} /></div>}
    {registry?.documentVersions?.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{registry.documentVersions.map((document: any) => <span key={document.key} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700">{document.key}: {document.version} · {document.publicationState}</span>)}</div>}
    <p className="mt-4 text-xs leading-5 text-slate-500">Nieuwe accountregistratie is server-side gepauzeerd zolang de documentversies niet formeel zijn vrijgegeven. Historische bewijsstukken worden niet door deze configuratie aangepast.</p>
  </section>;
}
function Sprint7aOnboardingPanel({ data, loading, busy, onSeed, onReview, onAuthorize, onReadiness, onReset }: {
  data: any; loading: boolean; busy: boolean; onSeed: () => void;
  onReview: (caseKey: "001" | "002" | "003" | "004" | "005", decision: "approved" | "rejected" | "needs_more_evidence") => void;
  onAuthorize: (caseKey: "001" | "002" | "003" | "004" | "005") => void;
  onReadiness: (caseKey: "001" | "002" | "003" | "004" | "005") => void; onReset: () => void;
}) {
  const cases = data?.cases ?? [];
  const isCaseKey = (value: string): value is "001" | "002" | "003" | "004" | "005" => ["001", "002", "003", "004", "005"].includes(value);
  return <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm lg:p-6">
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"><SectionHeading icon={<ListChecks className="h-5 w-5" />} title="Sprint 7A — gecontroleerde praktijkonboarding" label="5 fictieve historische dossiers · aparte review en vrijgave · geen actieve klantmutatie" /><div className="flex flex-wrap gap-2"><button onClick={onSeed} disabled={busy} className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-brand-blue/20 px-3 text-xs font-semibold text-brand-blue hover:bg-brand-blue/5 disabled:opacity-50"><Play className="h-3.5 w-3.5" /> Initialiseer 001–005</button><button onClick={onReset} disabled={busy || cases.length === 0} className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" /> Reset S7A</button></div></div>
    <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950"><strong>Vrijgavepoort is hard gescheiden.</strong> Bronreview, objectcontrole, bewijscompleetheid, inactief concept, conceptreview en vrijgave-autorisatie zijn afzonderlijke stappen. Ook na autorisatie is alleen een <em>gesimuleerde readinesscheck</em> beschikbaar — publicatie, klantactivatie, e-mail en uitnodigingen blijven uitgeschakeld.</div>
    {loading ? <Loader2 className="mt-4 h-5 w-5 animate-spin text-slate-400" /> : <>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"><Metric label="Dossiers" value={data?.metrics?.total ?? 0} /><Metric label="Geblokkeerd" value={data?.metrics?.blocked ?? 0} /><Metric label="Apart vrijgegeven" value={data?.metrics?.readyForSeparateRelease ?? 0} /><Metric label="Publicatie" value="uit" /></div>
      {cases.length === 0 ? <div className="mt-4 rounded-xl border border-dashed border-slate-300 py-7 text-center text-sm text-slate-500">Initialiseer uitsluitend de vaste fictieve dossiers 001–005 om de gated onboardingketen te testen.</div> : <div className="mt-5 grid grid-cols-1 gap-3 xl:grid-cols-2">{cases.map((item: any) => <article key={item.caseKey} className="rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-slate-800">Dossier {item.caseKey}</p><p className="mt-1 text-xs text-slate-500">{item.label}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.releaseStatus === "ready_for_separate_release" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{item.releaseStatus === "ready_for_separate_release" ? "apart vrijgegeven" : item.releaseStatus.replace("blocked_", "geblokkeerd: ")}</span></div>
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-slate-600"><p>Bron: <strong>{item.sourceStatus}</strong></p><p>Object: <strong>{item.objectVerificationStatus}</strong></p><p>Bewijs: <strong>{item.evidenceStatus}</strong></p><p>Concept: <strong>{item.conceptStatus}</strong></p><p>Review: <strong>{item.reviewStatus}</strong></p><p>Vrijgave: <strong>{item.authorizationStatus}</strong></p></div>{item.redactedReason && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs leading-5 text-amber-950">{item.redactedReason}</p>}
        <div className="mt-4 flex flex-wrap gap-2">{isCaseKey(item.caseKey) && item.conceptStatus === "inactive_concept" && item.reviewStatus === "pending" && <><button onClick={() => onReview(item.caseKey, "approved")} disabled={busy} className="rounded-full bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Concept goedkeuren</button><button onClick={() => onReview(item.caseKey, "needs_more_evidence")} disabled={busy} className="rounded-full border border-amber-300 px-2.5 py-1.5 text-xs font-semibold text-amber-800 disabled:opacity-50">Meer bewijs</button><button onClick={() => onReview(item.caseKey, "rejected")} disabled={busy} className="rounded-full border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50">Afwijzen</button></>}{isCaseKey(item.caseKey) && item.reviewStatus === "approved" && item.authorizationStatus === "not_granted" && <button onClick={() => onAuthorize(item.caseKey)} disabled={busy} className="rounded-full border border-brand-blue px-2.5 py-1.5 text-xs font-semibold text-brand-blue disabled:opacity-50">Autoriseer apart</button>}{isCaseKey(item.caseKey) && item.releaseStatus === "ready_for_separate_release" && <button onClick={() => onReadiness(item.caseKey)} disabled={busy} className="rounded-full border border-indigo-300 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 disabled:opacity-50">Simuleer readiness</button>}</div>
      </article>)}</div>}
    </>}
  </section>;
}
function Sprint6PartnerPanel({ data, loading, busy, onSeed, onSubmit, onReview, onRevoke, onReset }: {
  data: any; loading: boolean; busy: boolean; onSeed: () => void;
  onSubmit: (organizationId: "S6-CSV-Delta" | "S6-JSON-Echo" | "S6-API-Foxtrot", channel: "csv" | "json" | "api_json" | "api_csv", missingWorkAddress: boolean, completionClaimed: boolean) => void;
  onReview: (assertionId: number, decision: "accepted" | "rejected" | "needs_more_evidence") => void;
  onRevoke: (credentialId: number) => void; onReset: () => void;
}) {
  const [organizationId, setOrganizationId] = useState<"S6-CSV-Delta" | "S6-JSON-Echo" | "S6-API-Foxtrot">("S6-JSON-Echo");
  const [missingAddress, setMissingAddress] = useState(false);
  const [completionClaimed, setCompletionClaimed] = useState(false);
  const organizations = data?.organizations ?? [];
  const assertions = data?.assertions ?? [];
  const exceptions = data?.exceptions ?? [];
  const channel = organizationId === "S6-CSV-Delta" ? "csv" : organizationId === "S6-JSON-Echo" ? "json" : "api_json";
  return <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm lg:p-6">
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"><SectionHeading icon={<ShieldCheck className="h-5 w-5" />} title="Sprint 6 — universele partnerinvoer" label="Tenantgescheiden contract v1 · credentials · quota · review · geen actieve publicatie" /><div className="flex flex-wrap gap-2"><button onClick={onSeed} disabled={busy} className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-brand-blue/20 px-3 text-xs font-semibold text-brand-blue hover:bg-brand-blue/5 disabled:opacity-50"><KeyRoundFallback /> Initialiseer testpartners</button><button onClick={onReset} disabled={busy || organizations.length === 0} className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" /> Reset Sprint 6</button></div></div>
    <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950"><strong>Strikte contractgrens.</strong> De credential is leidend voor tenant en partner. CSV, JSON en API gebruiken dezelfde keten: bron → inactief concept → bewijsmetadata → uitzondering/review. Object- en adresgegevens worden nooit automatisch aan een klant of actieve woning gekoppeld.</div>
    {loading ? <Loader2 className="mt-4 h-5 w-5 animate-spin text-slate-400" /> : <>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_auto] md:items-end"><label className="text-xs font-semibold text-slate-700">Fictieve partner<select value={organizationId} onChange={(event) => setOrganizationId(event.target.value as typeof organizationId)} className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="S6-CSV-Delta">Delta — CSV</option><option value="S6-JSON-Echo">Echo — JSON</option><option value="S6-API-Foxtrot">Foxtrot — API</option></select></label><label className="flex min-h-[42px] items-center gap-2 text-xs font-medium text-slate-700"><input type="checkbox" checked={missingAddress} onChange={(event) => setMissingAddress(event.target.checked)} /> Test ontbrekend werkadres</label><label className="flex min-h-[42px] items-center gap-2 text-xs font-medium text-slate-700"><input type="checkbox" checked={completionClaimed} onChange={(event) => setCompletionClaimed(event.target.checked)} /> Test completion claim</label></div>
      <button onClick={() => onSubmit(organizationId, channel, missingAddress, completionClaimed)} disabled={busy || organizations.length === 0} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-brand-blue px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Verwerk synthetische partnerbron</button>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"><Metric label="Partners" value={organizations.length} /><Metric label="Submissions" value={data?.submissions?.length ?? 0} /><Metric label="Bewerkingen" value={assertions.length} /><Metric label="Uitzonderingen" value={exceptions.length} /></div>
      {organizations.length > 0 && <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-3">{organizations.map((partner: any) => <div key={partner.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-sm font-semibold text-slate-800">{partner.displayName}</p><p className="mt-1 text-xs text-slate-500">tenant: {partner.tenantKey} · kanalen: {partner.channels.join(", ")}</p><p className="mt-1 text-xs text-slate-500">status: {partner.status}</p></div>)}</div>}
      {assertions.length > 0 && <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4"><h3 className="font-semibold text-brand-heading">Menselijke partnerreview</h3><p className="mt-1 text-xs text-slate-600">Offered, accepted en completed blijven gescheiden. Een completion claim wordt pas <code>completed_verified</code> na passende bewijsrol én review.</p><div className="mt-3 space-y-2">{assertions.slice(0, 6).map((item: any) => <div key={item.id} className="rounded-lg border border-slate-200 bg-white p-3"><p className="text-sm font-semibold text-slate-800">{item.componentLabel} · betrouwbaarheid {item.reliabilityScore}/100</p><p className="mt-1 text-xs text-slate-600">aanbod: {item.offerState} · acceptatie: {item.acceptanceState} · uitvoering: {item.completionState} · review: {item.reviewStatus}</p><div className="mt-2 flex flex-wrap gap-2"><button onClick={() => onReview(item.id, "accepted")} disabled={busy} className="rounded-full bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Accepteer</button><button onClick={() => onReview(item.id, "needs_more_evidence")} disabled={busy} className="rounded-full border border-amber-300 px-2.5 py-1.5 text-xs font-semibold text-amber-700 disabled:opacity-50">Meer bewijs</button><button onClick={() => onReview(item.id, "rejected")} disabled={busy} className="rounded-full border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50">Afwijzen</button></div></div>)}</div></div>}
      {exceptions.length > 0 && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><strong>Uitzonderingsbak:</strong> {exceptions.slice(0, 4).map((item: any) => <span key={item.id} className="ml-2 inline-block rounded bg-white px-2 py-1 text-xs">{item.code}</span>)}</div>}
      {data?.credentials?.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{data.credentials.filter((credential: any) => !credential.revokedAt).map((credential: any) => <button key={credential.id} onClick={() => onRevoke(credential.id)} disabled={busy} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><X className="h-3.5 w-3.5" /> Trek {credential.keyId} in</button>)}</div>}
    </>}
  </section>;
}
function KeyRoundFallback() { return <LockKeyhole className="h-3.5 w-3.5" />; }
function CsvResults({ result }: { result: { rows: Array<{ result: string; rowNumber: number; reason?: string }> } }) { const counts = result.rows.reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.result]: (acc[row.result] ?? 0) + 1 }), {}); return <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="mb-2 flex flex-wrap gap-2">{Object.entries(counts).map(([key, count]) => <span key={key} className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600">{key}: {count}</span>)}</div><div className="space-y-1 text-xs text-slate-600">{result.rows.map((row) => <p key={row.rowNumber}><strong>Rij {row.rowNumber}:</strong> {row.result}{row.reason ? ` — ${row.reason}` : ""}</p>)}</div></div>; }
function EmptyState() { return <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center"><AlertTriangle className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-2 text-sm text-slate-500">Nog geen synthetische concepten of privébewijs in deze testbatch.</p></div>; }
function EvidenceReview({ evidence, pending, onReview }: { evidence: Array<any>; pending: boolean; onReview: (id: number, decision: "accepted" | "rejected" | "needs_more_evidence") => void }) { const reviewable = evidence.filter((item) => item.sourceSystem === "synthetic_private_upload"); if (reviewable.length === 0) return null; return <div className="mb-5 rounded-xl border border-violet-200 bg-violet-50 p-4"><h3 className="font-semibold text-violet-950">Privébewijs — menselijke review</h3><p className="mt-1 text-xs text-violet-800">SHA-256 en private opslag zijn server-side vastgesteld. Een review publiceert niets naar een actief WoningPaspoort.</p><div className="mt-3 space-y-3">{reviewable.map((item) => <div key={item.id} className="rounded-xl border border-violet-100 bg-white p-3"><div className="flex flex-col justify-between gap-2 sm:flex-row"><div><p className="text-sm font-semibold text-slate-800">{item.evidenceType === "photo" ? "Foto" : "PDF"} · versie {item.sourceVersion}</p><p className="mt-1 break-all text-xs text-slate-500">SHA-256: {item.checksum} · {item.sizeBytes} bytes · {item.storage}</p></div><span className="h-fit rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{item.status}</span></div><div className="mt-3 flex flex-wrap gap-2"><button onClick={() => onReview(item.id, "accepted")} disabled={pending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-emerald-600 px-3 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5" /> Accepteren</button><button onClick={() => onReview(item.id, "needs_more_evidence")} disabled={pending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-amber-300 px-3 text-xs font-semibold text-amber-700 disabled:opacity-50"><AlertTriangle className="h-3.5 w-3.5" /> Meer bewijs</button><button onClick={() => onReview(item.id, "rejected")} disabled={pending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 disabled:opacity-50"><X className="h-3.5 w-3.5" /> Afwijzen</button></div></div>)}</div></div>; }
function VideoSprintReview({ loading, data, pending, onReview }: { loading: boolean; data: any; pending: boolean; onReview: (id: number, decision: "accepted" | "rejected" | "needs_more_evidence") => void }) { if (loading) return <Loader2 className="mt-4 h-5 w-5 animate-spin text-slate-400" />; const sessions = data?.sessions ?? []; const proposals = data?.proposals ?? []; return <div className="mt-5 space-y-3"><div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">{sessions.length} videosessie(s)</span><span className="rounded-full bg-sky-100 px-2.5 py-1 font-semibold text-sky-700">transcript: {data?.transcript ?? "onbekend"}</span></div>{sessions.map((session: any) => <div key={session.id} className="rounded-xl border border-sky-100 bg-sky-50/50 p-3"><p className="text-sm font-semibold text-slate-800">{session.fixtureId} · {session.status}</p><p className="mt-1 text-xs text-slate-600">Chunks: {session.receivedChunks}/{session.expectedChunks} · SHA-256: {session.manifestChecksum ? `${session.manifestChecksum.slice(0, 12)}…` : "nog niet gefinaliseerd"} · privé opgeslagen</p></div>)}{proposals.map((proposal: any) => <div key={proposal.id} className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-sm font-semibold text-slate-800">{proposal.component} · {proposal.timestampMs} ms</p><p className="mt-1 text-sm text-slate-600">{proposal.observation}</p><p className="mt-1 text-xs text-slate-500">{proposal.extractionStatus} · uitvoering: {proposal.executionStatus} · review: {proposal.reviewStatus}</p><div className="mt-3 flex flex-wrap gap-2"><button onClick={() => onReview(proposal.id, "accepted")} disabled={pending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-emerald-600 px-3 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5" /> Accepteren</button><button onClick={() => onReview(proposal.id, "needs_more_evidence")} disabled={pending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-amber-300 px-3 text-xs font-semibold text-amber-700 disabled:opacity-50"><AlertTriangle className="h-3.5 w-3.5" /> Meer bewijs</button><button onClick={() => onReview(proposal.id, "rejected")} disabled={pending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 disabled:opacity-50"><X className="h-3.5 w-3.5" /> Afwijzen</button></div></div>)}</div>; }
function DraftReview({ data, selectedDraftId, onSelect, onReview, reviewPending }: { data: { imports: Array<any>; drafts: Array<any>; evidence: Array<any>; proposals: Array<any> }; selectedDraftId?: number; onSelect: (id: number) => void; onReview: (id: number, decision: "accepted" | "rejected" | "needs_more_evidence") => void; reviewPending: boolean }) { const selected = selectedDraftId ? data.drafts.find((draft) => draft.id === selectedDraftId) : data.drafts[0]; const proposals = data.proposals.filter((proposal) => proposal.passportDraftId === selected?.id); const source = data.imports.find((entry) => entry.id === selected?.sourceImportId); const unbound = data.imports.filter((entry) => entry.status === "unbound_review_required"); return <div className="space-y-4">{unbound.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"><strong>UNBOUND_REVIEW_REQUIRED:</strong> {unbound.length} bron(nen) zonder bevestigd fictief werkadres; er is hiervoor geen concept-WoningPaspoort gemaakt.</div>}<div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]"><div className="space-y-2">{data.drafts.map((draft) => <button key={draft.id} onClick={() => onSelect(draft.id)} className={`w-full rounded-xl border p-3 text-left transition ${draft.id === selected?.id ? "border-brand-blue bg-brand-blue/5" : "border-slate-200 hover:border-slate-300"}`}><p className="truncate text-sm font-semibold text-slate-800">{draft.sourceSummary}</p><p className="mt-1 text-xs text-slate-500">#{draft.id} · {draft.status} · privacy {draft.privacyStatus}</p></button>)}</div><div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><h3 className="font-semibold text-brand-heading">{selected?.sourceSummary}</h3><p className="mt-1 text-xs text-slate-500">Objectmatch: {selected?.matchStatus} · klantkoppeling: {selected?.customerLinkStatus}</p></div><span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-700">DRAFT_INACTIVE · REVIEW_REQUIRED</span></div>{source && <dl className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 sm:grid-cols-2"><div><dt className="font-semibold text-slate-800">Bron-ID</dt><dd>{source.externalRecordId} · versie {source.sourceVersion}</dd></div><div><dt className="font-semibold text-slate-800">Geaccepteerd</dt><dd>{new Date(source.acceptedAt).toLocaleDateString("nl-NL")} · {source.acceptanceMethod}</dd></div><div><dt className="font-semibold text-slate-800">Werkadresstatus</dt><dd>{source.worksiteStatus}</dd></div><div><dt className="font-semibold text-slate-800">Bronintegriteit</dt><dd>{source.sourceIntegrityStatus}</dd></div></dl>}{proposals.length === 0 ? <p className="py-6 text-sm text-slate-500">Geen voorstellen; er is alleen bronmetadata geregistreerd.</p> : <div className="mt-4 space-y-3">{proposals.map((proposal) => <div key={proposal.id} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between"><div><p className="text-sm font-semibold text-slate-800">{proposal.component} <span className="font-normal text-slate-500">· overeengekomen scope</span></p><p className="mt-1 text-sm text-slate-600">{proposal.rawObservation}</p><p className="mt-2 text-xs text-slate-500">Bronplek: {proposal.evidenceLocation} · scope: {proposal.workStatus} · uitvoering: <strong>NOT_CONFIRMED</strong> · verificatie: {proposal.verificationStatus}</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">{proposal.reviewStatus}</span></div><div className="mt-3 flex flex-wrap gap-2"><button onClick={() => onReview(proposal.id, "accepted")} disabled={reviewPending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-emerald-600 px-3 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5" /> Accepteren</button><button onClick={() => onReview(proposal.id, "needs_more_evidence")} disabled={reviewPending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-amber-300 px-3 text-xs font-semibold text-amber-700 disabled:opacity-50"><AlertTriangle className="h-3.5 w-3.5" /> Meer bewijs</button><button onClick={() => onReview(proposal.id, "rejected")} disabled={reviewPending} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 disabled:opacity-50"><X className="h-3.5 w-3.5" /> Afwijzen</button></div></div>)}</div>}</div></div></div>; }


function Sprint4BatchPanel({ data, loading, busy, onRun, onReset, onReview }: { data: any; loading: boolean; busy: boolean; onRun: (interruptAfter?: number) => void; onReset: () => void; onReview: (id: number, decision: "resolved" | "rejected") => void }) {
  const [showAllExceptions, setShowAllExceptions] = useState(false);
  const batch = data?.batch;
  const metrics = data?.metrics;
  const exceptions = data?.exceptions ?? [];
  const visibleExceptions = showAllExceptions ? exceptions : exceptions.slice(0, 6);
  const isInterrupted = batch?.state === "interrupted";
  const metricItems = [
    ["Aangeboden", metrics?.offered ?? 100, "bg-slate-100 text-slate-700"],
    ["Verwerkt", metrics?.processed ?? 0, "bg-emerald-100 text-emerald-800"],
    ["Duplicaten", metrics?.duplicates ?? 0, "bg-blue-100 text-blue-800"],
    ["Review", metrics?.reviewRequired ?? 0, "bg-amber-100 text-amber-800"],
    ["Afgewezen", metrics?.rejected ?? 0, "bg-red-100 text-red-800"],
    ["Technische fout", metrics?.technicalFailures ?? 0, "bg-violet-100 text-violet-800"],
  ] as const;
  return <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm lg:p-6">
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"><SectionHeading icon={<ListChecks className="h-5 w-5" />} title="Sprint 4 — 100 synthetische bronnen" label="Hervatbare batch · uitzonderingsbak · geen actieve publicatie" /><div className="flex flex-wrap gap-2"><button onClick={() => onRun(50)} disabled={busy || batch?.state === "completed"} className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-amber-300 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"><Pause className="h-3.5 w-3.5" /> Onderbreek na 50</button><button onClick={() => onRun()} disabled={busy || batch?.state === "completed"} className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-brand-blue px-3 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50">{loading || busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}{isInterrupted ? "Hervat batch" : "Start batch"}</button><button onClick={onReset} disabled={busy || !batch} className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" /> Reset Sprint 4</button></div></div>
    <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-950"><strong>Strikte testgrens.</strong> Deze batch gebruikt alleen de vaste serverbronset. Een geaccepteerde offerte is géén bewijs van uitvoering; concepten blijven inactief en niets wordt naar klanten, woningen, score, mail of abonnementen gepubliceerd.</div>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{metricItems.map(([label, value, color]) => <div key={label} className={`rounded-xl p-3 ${color}`}><p className="text-xs font-medium">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></div>)}</div>
    <div className="mt-4 grid grid-cols-1 gap-3 text-sm md:grid-cols-3"><div className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">Batchstatus</p><p className="mt-1 font-semibold text-slate-800">{batch?.state ?? "nog niet aangemaakt"}</p></div><div className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">Checkpoint</p><p className="mt-1 font-semibold text-slate-800">{batch ? `${batch.checkpointCursor} / ${batch.expectedRecordCount}` : "0 / 100"}</p></div><div className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">Herstelpogingen</p><p className="mt-1 font-semibold text-slate-800">{batch?.resumeCount ?? 0} · {metrics?.retryRequired ?? 0} open</p></div></div>
    {exceptions.length > 0 && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4"><h3 className="font-semibold text-amber-950">Uitzonderingsbak — menselijke beoordeling</h3><p className="mt-1 text-xs text-amber-800">Adresconflicten, ontbrekende adressen en onvolledige brondata leveren geen actief WoningPaspoort op.</p><div className="mt-3 space-y-2">{visibleExceptions.map((item: any) => <div key={item.id} className="rounded-lg border border-amber-100 bg-white p-3"><div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-sm font-semibold text-slate-800">{item.record?.recordKey ?? "onbekend"} · {item.category}</p><p className="mt-1 text-xs text-slate-600">{item.reason} · status: {item.status}</p></div>{["open_review", "retry_required"].includes(item.status) && <div className="flex gap-2"><button onClick={() => onReview(item.id, "resolved")} disabled={busy} className="rounded-full bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Oplossen</button><button onClick={() => onReview(item.id, "rejected")} disabled={busy} className="rounded-full border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50">Afwijzen</button></div>}</div></div>)}</div>{exceptions.length > 6 && <button onClick={() => setShowAllExceptions((value) => !value)} className="mt-3 min-h-[40px] rounded-full border border-amber-300 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100">{showAllExceptions ? "Toon minder uitzonderingen" : `Toon alle ${exceptions.length} uitzonderingen`}</button>}</div>}
  </section>;
}


function Sprint5QueuePanel({ data, loading, busy, onRun, onReset }: { data: any; loading: boolean; busy: boolean; onRun: (interruptAfter?: number) => void; onReset: () => void }) {
  const job = data?.job;
  const metrics = data?.metrics;
  const performance = data?.performance;
  const deadLetters = data?.deadLetters ?? [];
  const done = job?.state === "completed";
  const values = [
    ["Aangeboden", metrics?.offered ?? 5_000, "bg-slate-100 text-slate-700"],
    ["Verwerkt", metrics?.processed ?? 0, "bg-emerald-100 text-emerald-800"],
    ["Duplicaten", metrics?.duplicates ?? 0, "bg-blue-100 text-blue-800"],
    ["Review", metrics?.reviewRequired ?? 0, "bg-amber-100 text-amber-800"],
    ["Afgewezen", metrics?.rejected ?? 0, "bg-red-100 text-red-800"],
    ["DLQ", metrics?.deadLetter ?? 0, "bg-violet-100 text-violet-800"],
  ] as const;
  return <section className="rounded-2xl border border-fuchsia-200 bg-white p-5 shadow-sm lg:p-6">
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
      <SectionHeading icon={<ListChecks className="h-5 w-5" />} title="Sprint 5 — 5.000 synthetische bronnen" label="Lease-queue · retry/backoff · dead letter · geen actieve publicatie" />
      <div className="flex flex-wrap gap-2">
        <button onClick={() => onRun(750)} disabled={busy || done} className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-amber-300 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"><Pause className="h-3.5 w-3.5" /> Onderbreek na 750</button>
        <button onClick={() => onRun()} disabled={busy || done} className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-brand-blue px-3 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50">{loading || busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}{job?.state === "draining" ? "Hervat queue" : "Start 5.000-test"}</button>
        <button onClick={onReset} disabled={busy || !job} className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" /> Reset Sprint 5</button>
      </div>
    </div>
    <div className="mt-3 rounded-xl border border-fuchsia-100 bg-fuchsia-50 p-3 text-sm text-fuchsia-950"><strong>Strikte schaaltestgrens.</strong> De server genereert exact 5.000 vaste bronnen binnen één afgeschermde testtenant. Alleen de conceptlaag, queue en auditlog worden beschreven; klanten, woningen, abonnementen, e-mail, providers en publicatie blijven buiten bereik.</div>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{values.map(([label, value, color]) => <div key={label} className={`rounded-xl p-3 ${color}`}><p className="text-xs font-medium">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></div>)}</div>
    <div className="mt-4 grid grid-cols-1 gap-3 text-sm md:grid-cols-4">
      <Metric label="Queue-status" value={job?.state ?? "nog niet aangemaakt"} />
      <Metric label="Checkpoint" value={job ? `${job.checkpointCursor} / ${job.expectedRecordCount}` : "0 / 5.000"} />
      <Metric label="Retries / leases" value={`${job?.retryCount ?? 0} / ${job?.recoveredLeaseCount ?? 0}`} />
      <Metric label="Dispatchcap / heap" value={`${job?.peakActiveWorkers ?? 0} / ${formatBytes(job?.peakHeapBytes ?? 0)}`} />
    </div>
    {performance && <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 md:grid-cols-4"><div><strong>Doorvoer</strong><br />{performance.throughputPerMinute} records/min</div><div><strong>p50 / p95 / p99</strong><br />{performance.itemDurationMs.p50} / {performance.itemDurationMs.p95} / {performance.itemDurationMs.p99} ms</div><div><strong>Testkosten</strong><br />€ {performance.costEstimate.estimatedRunCostEur} indicatief</div><div><strong>Scope</strong><br />{performance.environmentScope}</div></div>}
    {deadLetters.length > 0 && <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50 p-4"><h3 className="font-semibold text-violet-950">Dead-letter-bak</h3><p className="mt-1 text-xs text-violet-800">Permanente synthetische fouten stoppen na maximaal drie pogingen. Ze worden niet automatisch opnieuw afgespeeld en publiceren niets.</p><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{deadLetters.slice(0, 9).map((entry: any) => <div key={entry.recordKey} className="rounded-lg border border-violet-100 bg-white p-3 text-xs"><p className="font-semibold text-slate-800">{entry.recordKey}</p><p className="mt-1 text-slate-600">{entry.failureCode} · poging {entry.finalAttemptCount} · {entry.reviewStatus}</p></div>)}</div>{deadLetters.length > 9 && <p className="mt-3 text-xs text-violet-800">Nog {deadLetters.length - 9} dead-letter-records in de afgeschermde testqueue.</p>}</div>}
  </section>;
}

function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 break-words font-semibold text-slate-800">{value}</p></div>; }
function formatBytes(value: number) { return value > 1_048_576 ? `${(value / 1_048_576).toFixed(1)} MB` : value > 1024 ? `${(value / 1024).toFixed(1)} KB` : `${value} B`; }
