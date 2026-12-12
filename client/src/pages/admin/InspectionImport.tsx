import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileInput,
  Loader2,
  Mail,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "../../components/AdminLayout";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { useAuth } from "../../hooks/useAuth";
import { trpc } from "../../lib/trpc";
import {
  FINDING_STATES,
  MONITORING_RESULTS,
  inspectionPackageSchema,
  type InspectionPackage,
  type ReportFinding,
} from "@shared/inspectionImport";
import {
  InspectionFindingDetails,
  InspectionUnavailable,
} from "../client/InspectionDossier";

const human = (value: string) => value.replaceAll("_", " ");
const positiveId = (value: string | null) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
};
const dateLabel = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString("nl-NL");

export default function InspectionImport() {
  const { isStaff } = useAuth();
  return (
    <AdminLayout title="Importeer nulmeting">
      <div className="mx-auto max-w-6xl">{isStaff && <ImportWorkspace />}</div>
    </AdminLayout>
  );
}

function ImportWorkspace() {
  const { isAdmin } = useAuth();
  const search = useSearch();
  const [, navigate] = useLocation();
  const route = new URLSearchParams(search);
  const routePropertyId = positiveId(route.get("propertyId"));
  const runId = positiveId(route.get("runId"));
  const [propertyInput, setPropertyInput] = useState(
    String(routePropertyId || "")
  );
  const [propertyId, setPropertyId] = useState(routePropertyId);
  const [parsedPackage, setParsedPackage] = useState<InspectionPackage | null>(
    null
  );
  const [fileName, setFileName] = useState("");
  const [fileError, setFileError] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const [syntheticConfirmed, setSyntheticConfirmed] = useState(false);
  const [importResult, setImportResult] = useState<{
    runId: number;
    duplicate: boolean;
    mainCount: number;
    warnings: string[];
  } | null>(null);
  const [selectedCode, setSelectedCode] = useState("");
  const [showInvitation, setShowInvitation] = useState(false);
  const [monitoringRound, setMonitoringRound] = useState("");
  const [monitoringFinding, setMonitoringFinding] = useState("");
  const [monitoringResult, setMonitoringResult] =
    useState<(typeof MONITORING_RESULTS)[number]>("niet_gecontroleerd");
  const [monitoringNote, setMonitoringNote] = useState("");
  const [monitoringReference, setMonitoringReference] = useState("");
  const status = trpc.inspectionWorkflow.status.useQuery(undefined, {
    retry: false,
  });
  const available =
    status.data?.available === true && status.data.syntheticOnly === true;
  const utils = trpc.useUtils();
  const property = trpc.properties.get.useQuery(
    { id: propertyId },
    { enabled: available && propertyId > 0, retry: false }
  );
  const syntheticTarget =
    !!property.data &&
    /^(Test|Synthetisch)/i.test(property.data.street) &&
    /^(Test|Synthetisch)/i.test(property.data.city);
  const runs = trpc.inspectionWorkflow.list.useQuery(
    { propertyId },
    { enabled: available && propertyId > 0, retry: false }
  );
  const draft = trpc.inspectionWorkflow.draft.useQuery(
    { runId },
    { enabled: available && runId > 0 && propertyId > 0, retry: false }
  );
  const matches =
    draft.data?.propertyId === propertyId &&
    draft.data?.runId === runId &&
    draft.data?.synthetic === true;
  const revisions = trpc.inspectionWorkflow.revisions.useQuery(
    { runId },
    { enabled: available && matches, retry: false }
  );
  const invitation = trpc.inspectionWorkflow.invitationConcept.useQuery(
    { runId },
    { enabled: available && matches && isAdmin && showInvitation, retry: false }
  );
  useEffect(() => {
    setPropertyId(routePropertyId);
    setPropertyInput(String(routePropertyId || ""));
  }, [routePropertyId]);
  useEffect(() => {
    setSelectedCode("");
    setShowInvitation(false);
    setMonitoringRound("");
    setMonitoringFinding("");
    setMonitoringNote("");
    setMonitoringReference("");
  }, [runId]);
  const refresh = async () => {
    await Promise.all([
      utils.inspectionWorkflow.draft.invalidate({ runId }),
      utils.inspectionWorkflow.list.invalidate({ propertyId }),
      utils.inspectionWorkflow.revisions.invalidate({ runId }),
      utils.inspectionWorkflow.snapshot.invalidate({ runId }),
    ]);
  };
  const onError = (error: { message: string }) =>
    toast.error("Handeling niet uitgevoerd", { description: error.message });
  const importPackage = trpc.inspectionWorkflow.importPackage.useMutation({
    onSuccess: result => {
      navigate(
        `/admin/importeer-nulmeting?propertyId=${propertyId}&runId=${result.runId}`
      );
      setImportResult(result);
      void utils.inspectionWorkflow.list.invalidate({ propertyId });
      toast.success(
        result.duplicate
          ? "Bestaand synthetisch concept geopend"
          : "Synthetisch concept geïmporteerd",
        { description: "Deze importactie geeft geen nieuwe rapportrevisie vrij." }
      );
    },
    onError,
  });
  const review = trpc.inspectionWorkflow.review.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("Menselijke review vastgelegd");
    },
    onError,
  });
  const updateStatus = trpc.inspectionWorkflow.updateStatus.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("Conceptstatus bijgewerkt", {
        description:
          "Opnieuw reviewen en een nieuwe synthetische revisie vrijgeven om de wijziging in het dossier te tonen.",
      });
    },
    onError,
  });
  const publish = trpc.inspectionWorkflow.publish.useMutation({
    onSuccess: async result => {
      await refresh();
      toast.success(`Synthetische revisie ${result.revision} vastgelegd`, {
        description:
          "Geen echte publicatie, uitnodiging of productiehandeling.",
      });
    },
    onError,
  });
  const monitoring = trpc.inspectionWorkflow.monitoring.useMutation({
    onSuccess: async () => {
      await refresh();
      setMonitoringNote("");
      setMonitoringReference("");
      toast.success("Synthetisch monitoringsresultaat vastgelegd", {
        description:
          "Een nieuwe revisie is nodig voor zichtbaarheid in het dossier. Veiligheidsstatus is niet automatisch gewijzigd.",
      });
    },
    onError,
  });
  const busy =
    importPackage.isPending ||
    review.isPending ||
    updateStatus.isPending ||
    publish.isPending ||
    monitoring.isPending;
  const openRun = (id = 0) => {
    const newProperty = positiveId(propertyInput);
    if (!newProperty) {
      toast.error("Vul een bestaand positief object-ID in.");
      return;
    }
    navigate(
      `/admin/importeer-nulmeting?propertyId=${newProperty}${id ? `&runId=${id}` : ""}`
    );
  };
  const readFile = async (file?: File) => {
    setParsedPackage(null);
    setFileError("");
    setSyntheticConfirmed(false);
    setImportResult(null);
    if (!file) {
      setFileName("");
      return;
    }
    setFileName(file.name);
    if (!file.name.toLowerCase().endsWith(".json")) {
      setFileError("Kies een JSON-bestand (.json).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError(
        "Het pakket is groter dan 5 MB. Gebruik alleen een compact JSON-manifest, geen ingebedde media."
      );
      return;
    }
    setReadingFile(true);
    try {
      const raw: unknown = JSON.parse(await file.text());
      const result = inspectionPackageSchema.safeParse(raw);
      if (!result.success) {
        setFileError(
          result.error.issues
            .slice(0, 6)
            .map(i => `${i.path.join(".") || "pakket"}: ${i.message}`)
            .join("\n")
        );
        return;
      }
      const p = result.data;
      if (
        !p.synthetic ||
        !p.importId.startsWith("SYN-") ||
        !/^(Synthetisch|Test)/i.test(p.sourceLabel)
      ) {
        setFileError(
          "Alleen herkenbare synthetische pakketten: synthetic=true, importId begint met SYN- en bronlabel met Synthetisch of Test. Echte bronimport blijft gesloten."
        );
        return;
      }
      setParsedPackage(p);
    } catch {
      setFileError(
        "Dit bestand bevat geen leesbare JSON. Controleer de inhoud en probeer opnieuw."
      );
    } finally {
      setReadingFile(false);
    }
  };
  if (status.isLoading)
    return (
      <p className="flex items-center gap-2 py-8 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Testbeschikbaarheid controleren…
      </p>
    );
  if (!available)
    return (
      <InspectionUnavailable
        error={status.error?.message}
        retry={() => void status.refetch()}
      />
    );
  const report = matches ? draft.data : undefined;
  const selected =
    report?.findings.find(f => f.code === selectedCode) ||
    report?.findings.find(f => f.code === "V1") ||
    report?.findings[0];
  const mainCount = report?.findings.filter(f => !f.parentCode).length || 0;
  const pendingCount =
    report?.findings.filter(f => f.reviewStatus !== "goedgekeurd").length || 0;
  const chooseRound = report?.rounds.find(
    r => r.id === positiveId(monitoringRound)
  );
  const chooseFinding = report?.findings.find(
    f => f.id === positiveId(monitoringFinding)
  );
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="flex items-center gap-2 font-semibold">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          Uitsluitend synthetisch · lokale testinstantie
        </p>
        <p className="mt-2">
          Geen productie-import, echte publicatie of uitnodiging. Alleen
          fictieve objecten en herkenbare synthetische JSON-pakketten zijn
          toegestaan. Bronbewijs wordt niet door een bestandsnaam automatisch
          gematcht.
        </p>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-semibold text-brand-heading">
            1. Koppel aan bestaand testobject
          </h2>
          <form
            onSubmit={e => {
              e.preventDefault();
              openRun();
            }}
            className="mt-4 space-y-3"
          >
            <label
              htmlFor="inspection-property-id"
              className="block text-sm text-slate-600"
            >
              Object-ID van het vooraf klaargezette fictieve testobject
            </label>
            <div className="flex gap-2">
              <Input
                id="inspection-property-id"
                inputMode="numeric"
                value={propertyInput}
                onChange={e => setPropertyInput(e.target.value)}
                placeholder="Bestaand fictief object-ID"
                disabled={busy}
              />
              <Button
                type="submit"
                disabled={busy}
                className="shrink-0 bg-brand-blue text-white hover:bg-brand-hover rounded-full"
              >
                Open object
              </Button>
            </div>
          </form>
          <p className="mt-3 text-xs text-slate-500">
            Er wordt geen object aangemaakt. De server controleert
            adresidentiteit, inclusief toevoeging, en objecttoegang.
          </p>
          {property.isLoading && (
            <p className="mt-4 text-sm text-slate-500">Object laden…</p>
          )}
          {property.error && (
            <p role="alert" className="mt-4 text-sm text-red-800">
              Object niet beschikbaar: {property.error.message}
            </p>
          )}
          {property.data && (
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-800">
              <strong>Object {propertyId}:</strong> {property.data.street}{" "}
              {property.data.houseNumber}
              {property.data.addition ? `-${property.data.addition}` : ""},{" "}
              {property.data.postalCode} {property.data.city}
            </p>
          )}
          {property.data && !syntheticTarget && (
            <p
              role="alert"
              className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900"
            >
              Geen herkenbaar fictief doelobject. Import blijft geblokkeerd;
              gebruik het vooraf klaargezette synthetische testobject.
            </p>
          )}
          {runs.error && (
            <p role="alert" className="mt-3 text-sm text-red-800">
              Importlijst niet beschikbaar: {runs.error.message}
            </p>
          )}
          {propertyId > 0 && !runs.isLoading && !runs.error && (
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-brand-heading">
                Bestaande importconcepten / testrevisies
              </h3>
              {runs.data?.length ? (
                <div className="mt-2 space-y-2">
                  {runs.data.map(r => (
                    <button
                      key={r.id}
                      disabled={busy}
                      onClick={() =>
                        navigate(
                          `/admin/importeer-nulmeting?propertyId=${propertyId}&runId=${r.id}`
                        )
                      }
                      className={`w-full rounded-lg border p-3 text-left text-sm ${r.id === runId ? "border-brand-blue bg-slate-50" : "border-slate-200 hover:bg-slate-50"}`}
                    >
                      <p className="font-medium text-brand-blue">
                        Import {r.id} · {r.sourceLabel}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {r.status === "published"
                          ? "Synthetische revisie vrijgegeven"
                          : "Concept"}{" "}
                        · revisie {r.revision}
                      </p>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-500">
                  Nog geen imports voor dit object.
                </p>
              )}
            </div>
          )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-semibold text-brand-heading">
            <FileInput className="h-5 w-5" />
            2. Lees synthetisch JSON-pakket
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Het bestand wordt lokaal gelezen. Pas na de expliciete importactie
            wordt het gevalideerde pakket via tRPC verwerkt.
          </p>
          <label
            htmlFor="inspection-json"
            className="mt-4 block text-sm font-medium text-slate-700"
          >
            Inspectiepakket (.json, maximaal 5 MB)
          </label>
          <input
            id="inspection-json"
            type="file"
            accept=".json,application/json"
            disabled={busy || readingFile}
            onChange={e => void readFile(e.target.files?.[0])}
            className="mt-2 block w-full rounded-lg border border-dashed border-slate-300 p-3 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-brand-blue"
          />
          {readingFile && (
            <p className="mt-3 text-sm text-slate-500">
              Pakket lezen en valideren…
            </p>
          )}
          {fileError && (
            <p
              role="alert"
              className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-red-50 p-3 text-sm text-red-800"
            >
              {fileError}
            </p>
          )}
          {parsedPackage && (
            <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
              <p className="flex items-center gap-2 font-semibold text-brand-blue">
                <CheckCircle2 className="h-4 w-4" />
                JSON-structuur geldig; nog niet geïmporteerd
              </p>
              <p className="break-words">
                {fileName} · {parsedPackage.importId}
              </p>
              <p>
                {parsedPackage.sourceLabel} · {parsedPackage.sourceVersion}
              </p>
              <p>
                {parsedPackage.object.street} {parsedPackage.object.houseNumber}
                {parsedPackage.object.addition
                  ? `-${parsedPackage.object.addition}`
                  : ""}
                , {parsedPackage.object.postalCode} {parsedPackage.object.city}
              </p>
              <p>
                {parsedPackage.findings.filter(f => !f.parentCode).length}{" "}
                hoofdcodes ·{" "}
                {parsedPackage.findings.filter(f => f.parentCode).length}{" "}
                deelacties
              </p>
              <p className="text-xs text-amber-800">
                Geldige JSON betekent niet dat de bron, toestemming, bevindingen
                of media inhoudelijk zijn gecontroleerd.
              </p>
            </div>
          )}
          <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={syntheticConfirmed}
              onChange={e => setSyntheticConfirmed(e.target.checked)}
              disabled={busy}
              className="mt-1 h-4 w-4 shrink-0"
            />
            <span>
              Ik bevestig dat dit pakket en het doelobject fictief zijn en dat
              ik uitsluitend in de synthetische testinstantie werk.
            </span>
          </label>
          <Button
            disabled={
              !parsedPackage ||
              !syntheticTarget ||
              !syntheticConfirmed ||
              busy ||
              readingFile
            }
            className="mt-4 w-full bg-brand-blue text-white hover:bg-brand-hover rounded-full"
            onClick={() =>
              parsedPackage &&
              syntheticTarget &&
              importPackage.mutate({ propertyId, package: parsedPackage })
            }
          >
            {importPackage.isPending
              ? "Importeren…"
              : "Importeer als synthetisch concept"}
          </Button>
          {importResult && importResult.runId === runId && (
            <div
              aria-live="polite"
              className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
            >
              {importResult.duplicate
                ? "Duplicaat herkend: bestaand concept geopend."
                : "Concept geïmporteerd."}{" "}
              {importResult.mainCount} hoofdcodes;{" "}
              {importResult.warnings.length} bron-/bewijswaarschuwingen. Geen
              automatische review of vrijgave.
            </div>
          )}
        </section>
      </div>
      {runId > 0 && draft.isLoading && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Concept laden…
        </p>
      )}
      {draft.error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          Concept niet beschikbaar: {draft.error.message}
        </p>
      )}
      {draft.data && !matches && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          Import hoort niet bij het geselecteerde object of is niet synthetisch.
          Review, media en vrijgave zijn geblokkeerd.
        </p>
      )}
      {report && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              3. Menselijke review · import {runId}
            </p>
            <h2 className="mt-2 break-words text-xl font-semibold text-brand-heading">
              {report.objectLabel}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {report.sourceLabel} · {report.sourceVersion} · inspectiedatum{" "}
              {dateLabel(report.inspectionDate)}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-lg font-semibold text-brand-blue">
                  {mainCount} / 19
                </p>
                <p className="text-xs text-slate-500">
                  Hoofdcodes (referentie 19)
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-lg font-semibold text-brand-blue">
                  {pendingCount}
                </p>
                <p className="text-xs text-slate-500">Nog niet goedgekeurd</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-lg font-semibold text-brand-blue">
                  {report.revision}
                </p>
                <p className="text-xs text-slate-500">
                  Volgende conceptrevisie
                </p>
              </div>
            </div>
            {mainCount !== 19 && (
              <p className="mt-3 text-sm text-amber-900">
                Aantal wijkt af van 19: controleer het bronmanifest. Deelacties
                tellen niet als extra hoofdcode.
              </p>
            )}
          </section>
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
            <h3 className="flex items-center gap-2 font-semibold text-amber-950">
              <AlertTriangle className="h-5 w-5" />
              Bronstatus en ontbrekende matching
            </h3>
            <p className="mt-2 text-sm text-amber-900">
              Niet-beschikbare of ongecontroleerde bronfoto’s/video’s worden
              niet getoond. Goedkeuren van een bevinding maakt ontbrekend bewijs
              niet beschikbaar en bevestigt geen veiligheid.
            </p>
            {report.warnings.length > 0 ? (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-amber-950">
                  Bekijk alle {report.warnings.length} waarschuwingen
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
                  {report.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </details>
            ) : (
              <p className="mt-3 text-sm text-amber-900">
                Geen bronwaarschuwingen in dit concept. Controleer
                beschikbaarheid en betekenis van bewijs per bevinding.
              </p>
            )}
          </section>
          <div className="grid items-start gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
            <nav
              aria-label="Review per bevinding"
              className="rounded-2xl border border-slate-200 bg-white p-3"
            >
              <h3 className="px-2 py-2 text-sm font-semibold text-brand-heading">
                Bevindingen en deelacties
              </h3>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
                {report.findings.map(f => (
                  <button
                    key={f.id}
                    onClick={() => setSelectedCode(f.code)}
                    aria-current={
                      selected?.code === f.code ? "true" : undefined
                    }
                    className={`min-h-11 rounded-lg p-3 text-left text-sm ${selected?.code === f.code ? "bg-brand-blue text-white" : "text-slate-700 hover:bg-slate-50"}`}
                  >
                    <p className="font-semibold">
                      {f.code}
                      {f.safetyCritical || ["V1", "V2"].includes(f.code)
                        ? " · veiligheid"
                        : ""}
                    </p>
                    <p className="mt-1 text-xs">
                      {human(f.reviewStatus)}
                      {f.parentCode ? ` · deelactie ${f.parentCode}` : ""}
                    </p>
                  </button>
                ))}
              </div>
            </nav>
            <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              {selected && (
                <>
                  <h3 className="mb-5 text-xl font-semibold text-brand-heading">
                    {selected.code} · {selected.title}
                  </h3>
                  <InspectionFindingDetails finding={selected} />
                  <div className="mt-6 border-t border-slate-200 pt-5">
                    <h4 className="font-semibold text-brand-blue">
                      Reviewbesluit voor {selected.code}
                    </h4>
                    <p className="mt-2 text-sm text-slate-600">
                      Controleer waarneming, aannames, bronstatus en ontbrekend
                      bewijs voordat u beslist. Alle bevindingen vereisen
                      afzonderlijke menselijke review.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(
                        ["goedgekeurd", "meer_bewijs", "afgewezen"] as const
                      ).map(value => (
                        <Button
                          key={value}
                          variant={
                            value === "goedgekeurd" ? "default" : "outline"
                          }
                          disabled={
                            busy ||
                            draft.isFetching ||
                            selected.reviewStatus === value
                          }
                          onClick={() =>
                            review.mutate({
                              runId,
                              findingId: selected.id,
                              reviewStatus: value,
                            })
                          }
                          className={
                            value === "goedgekeurd"
                              ? "bg-brand-blue text-white hover:bg-brand-hover"
                              : ""
                          }
                        >
                          {value === "goedgekeurd"
                            ? "Bevinding goedkeuren"
                            : value === "meer_bewijs"
                              ? "Meer bewijs nodig"
                              : "Afwijzen"}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <StatusEditor
                    key={`${selected.id}:${selected.status}`}
                    finding={selected}
                    disabled={busy || draft.isFetching}
                    onSave={(newStatus, evidenceId) =>
                      updateStatus.mutate({
                        runId,
                        findingId: selected.id,
                        status: newStatus,
                        releaseEvidenceId: evidenceId,
                      })
                    }
                  />
                </>
              )}
            </article>
          </div>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="font-semibold text-brand-heading">
              4. Synthetische rapportrevisie vastleggen
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Elke goedgekeurde conceptstatus wordt vastgelegd in een
              onveranderlijke testrevisie. Bestaande PDF’s blijven bij hun eigen
              revisie. Een echte klantpublicatie blijft buiten deze workflow.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                disabled={
                  !isAdmin || pendingCount > 0 || busy || draft.isFetching
                }
                onClick={() => publish.mutate({ runId })}
                className="bg-brand-blue text-white hover:bg-brand-hover rounded-full"
              >
                {publish.isPending
                  ? "Revisie vastleggen…"
                  : `Geef synthetische revisie ${report.revision} vrij`}
              </Button>
              <p className="text-xs text-slate-500">
                {!isAdmin
                  ? "Alleen een admin kan een testrevisie vrijgeven."
                  : pendingCount > 0
                    ? `${pendingCount} bevinding(en) moeten nog worden goedgekeurd.`
                    : "Alle bevindingen zijn gereviewd; bronwaarschuwingen blijven in het dossier."}
              </p>
            </div>
            <h3 className="mt-6 text-sm font-semibold text-brand-heading">
              Vastgelegde revisies
            </h3>
            {revisions.error && (
              <p role="alert" className="mt-2 text-sm text-red-800">
                Versielijst niet beschikbaar: {revisions.error.message}
              </p>
            )}
            {revisions.data?.length ? (
              <div className="mt-3 space-y-3">
                {revisions.data.map(r => (
                  <div
                    key={r.revision}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-brand-blue">
                        Revisie {r.revision} ·{" "}
                        {new Date(r.createdAt).toLocaleString("nl-NL")}
                      </p>
                      <a
                        href={`/api/inspection-reports/${runId}/${r.revision}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-2 text-sm text-brand-blue underline"
                      >
                        <Download className="h-4 w-4" />
                        PDF downloaden
                      </a>
                    </div>
                    <p className="mt-1 break-all font-mono text-xs text-slate-500">
                      SHA-256: {r.hash}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              !revisions.error && (
                <p className="mt-2 text-sm text-slate-500">
                  Nog geen vrijgegeven revisies; geen PDF beschikbaar.
                </p>
              )
            )}
            {(revisions.data?.length || 0) > 0 && (
              <a
                href={`/mijn/woning/${propertyId}/inspecties/${runId}`}
                className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-brand-blue underline"
              >
                Bekijk het synthetische klantdossier
              </a>
            )}
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="font-semibold text-brand-heading">
              Monitoring — testresultaat per ronde en bevinding
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Kwartaalrondes zijn voorstellen, geen ingeplande afspraken.
              Resultaten veranderen geen actiestatus of veiligheidsvrijgave
              automatisch.
            </p>
            <form
              className="mt-4 grid gap-4 sm:grid-cols-2"
              onSubmit={e => {
                e.preventDefault();
                if (chooseRound && chooseFinding && monitoringReference.trim())
                  monitoring.mutate({
                    runId,
                    roundId: chooseRound.id,
                    findingId: chooseFinding.id,
                    result: monitoringResult,
                    note: monitoringNote,
                    evidenceReference: monitoringReference.trim(),
                  });
              }}
            >
              <label className="text-sm text-slate-700">
                Ronde
                <select
                  value={monitoringRound}
                  onChange={e => setMonitoringRound(e.target.value)}
                  disabled={busy}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3"
                >
                  <option value="">Kies een ronde</option>
                  {report.rounds.map((r, i) => (
                    <option key={r.id} value={r.id}>
                      Ronde {i + 1} · {dateLabel(r.dueDate)} · {human(r.status)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-slate-700">
                Bevinding
                <select
                  value={monitoringFinding}
                  onChange={e => setMonitoringFinding(e.target.value)}
                  disabled={busy}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3"
                >
                  <option value="">Kies een bevinding</option>
                  {report.findings.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.code} · {f.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-slate-700">
                Resultaat
                <select
                  value={monitoringResult}
                  onChange={e =>
                    setMonitoringResult(
                      e.target.value as typeof monitoringResult
                    )
                  }
                  disabled={busy}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3"
                >
                  {MONITORING_RESULTS.map(r => (
                    <option key={r} value={r}>
                      {human(r)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-slate-700">
                Bewijsreferentie (verplicht)
                <Input
                  value={monitoringReference}
                  onChange={e => setMonitoringReference(e.target.value)}
                  maxLength={255}
                  required
                  disabled={busy}
                  className="mt-1"
                  placeholder="Referentie naar synthetisch controlebewijs"
                />
              </label>
              <label className="text-sm text-slate-700 sm:col-span-2">
                Notitie
                <textarea
                  value={monitoringNote}
                  onChange={e => setMonitoringNote(e.target.value)}
                  maxLength={5000}
                  disabled={busy}
                  rows={3}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3"
                />
              </label>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    !chooseRound ||
                    !chooseFinding ||
                    !monitoringReference.trim()
                  }
                  variant="outline"
                >
                  {monitoring.isPending
                    ? "Vastleggen…"
                    : "Leg synthetisch resultaat vast"}
                </Button>
              </div>
            </form>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-semibold text-brand-heading">
              <Mail className="h-5 w-5" />
              Uitnodigingsconcept — niet versturen
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Alleen concepttekst. Geen mail, uitnodigingstoken, activering of
              wachtwoord wordt aangemaakt of verstuurd.
            </p>
            <Button
              variant="outline"
              disabled={!isAdmin || busy}
              className="mt-4 rounded-full"
              onClick={() => setShowInvitation(v => !v)}
            >
              {showInvitation
                ? "Verberg concepttekst"
                : "Bekijk uitnodigingsconcept"}
            </Button>
            {showInvitation && invitation.isLoading && (
              <p className="mt-3 text-sm text-slate-500">Concepttekst laden…</p>
            )}
            {showInvitation && invitation.error && (
              <p role="alert" className="mt-3 text-sm text-red-800">
                {invitation.error.message}
              </p>
            )}
            {showInvitation && invitation.data && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-slate-700">
                <p className="font-semibold text-amber-950">
                  CONCEPT · niet verstuurd · geen token gegenereerd
                </p>
                <p className="mt-3">
                  <strong>Onderwerp:</strong> {invitation.data.subject}
                </p>
                <p className="mt-3 whitespace-pre-wrap">
                  {invitation.data.body}
                </p>
                <p className="mt-3 break-words">
                  <strong>Lokaal dossierpad:</strong>{" "}
                  {invitation.data.dossierPath}
                </p>
                <p className="mt-3 text-xs text-amber-900">
                  Deze concepttekst is geen echte klantuitnodiging en verleent
                  geen toegang.
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function StatusEditor({
  finding,
  disabled,
  onSave,
}: {
  finding: ReportFinding;
  disabled: boolean;
  onSave: (
    status: (typeof FINDING_STATES)[number],
    evidenceId?: number
  ) => void;
}) {
  const [status, setStatus] = useState(finding.status);
  const [evidenceId, setEvidenceId] = useState("");
  const safety = finding.safetyCritical || ["V1", "V2"].includes(finding.code);
  const requiresRelease = safety && ["uitgevoerd", "afgerond"].includes(status);
  const releaseEvidence = finding.evidence.filter(
    e =>
      e.mediaType === "document" &&
      e.verification === "gecontroleerd" &&
      e.available
  );
  return (
    <form
      className="mt-6 space-y-3 border-t border-slate-200 pt-5"
      onSubmit={e => {
        e.preventDefault();
        onSave(status, requiresRelease ? positiveId(evidenceId) : undefined);
      }}
    >
      <h4 className="font-semibold text-brand-blue">
        Actiestatus aanpassen · {finding.code}
      </h4>
      <p className="text-sm text-slate-600">
        Een statuswijziging zet de menselijke review terug naar ‘te verifiëren’.
        De klant ziet de wijziging pas in een nieuwe vrijgegeven synthetische
        revisie.
      </p>
      <label className="block text-sm text-slate-700">
        Nieuwe conceptstatus
        <select
          value={status}
          onChange={e => setStatus(e.target.value as typeof status)}
          disabled={disabled}
          className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3"
        >
          {FINDING_STATES.map(s => (
            <option key={s} value={s}>
              {human(s)}
            </option>
          ))}
        </select>
      </label>
      {requiresRelease && (
        <>
          <label className="block text-sm text-slate-700">
            Gecontroleerde schriftelijke deskundige vrijgave
            <select
              value={evidenceId}
              onChange={e => setEvidenceId(e.target.value)}
              disabled={disabled}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3"
            >
              <option value="">Kies beschikbaar vrijgavedocument</option>
              {releaseEvidence.map(e => (
                <option key={e.id} value={e.id}>
                  {e.originalName}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-red-800">
            Zonder gecontroleerd, beschikbaar vrijgavedocument blijft sluiten
            geblokkeerd. De server verifieert de vrijgave; een foto of
            monitoringnotitie is onvoldoende.
          </p>
        </>
      )}
      <Button
        type="submit"
        variant="outline"
        disabled={
          disabled ||
          status === finding.status ||
          (requiresRelease && !positiveId(evidenceId))
        }
      >
        Sla conceptstatus op
      </Button>
    </form>
  );
}
