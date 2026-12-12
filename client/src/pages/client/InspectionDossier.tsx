import { useEffect, useState } from "react";
import { useLocation, useParams, useSearch } from "wouter";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Download,
  FileText,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import ClientLayout from "../../components/ClientLayout";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../hooks/useAuth";
import { trpc } from "../../lib/trpc";
import type { ReportFinding } from "@shared/inspectionImport";

const label = (value: string) => value.replaceAll("_", " ");
const dateLabel = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString("nl-NL");
const timestampLabel = (value: string) =>
  new Date(value).toLocaleString("nl-NL");
const money = (value: number) =>
  value.toLocaleString("nl-NL", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  });

export function InspectionUnavailable({
  error,
  retry,
}: {
  error?: string;
  retry?: () => void;
}) {
  return (
    <section
      className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-7"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-amber-950">
            Inspectieworkflow niet vrijgegeven
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-amber-900">
            Deze functie werkt alleen in een afzonderlijke lokale testinstantie
            met synthetische gegevens. De gewone preview en productie zijn
            hiervoor geblokkeerd. Er zijn geen echte inspecties geïmporteerd of
            gepubliceerd via dit scherm.
          </p>
          <p className="mt-2 text-sm text-amber-800">
            Gebruik de afzonderlijke synthetische testinstantie om import,
            review en rapportrevisies te controleren. Dit scherm schakelt geen
            testmodus of database in.
          </p>
          {error && (
            <p className="mt-3 break-words text-sm text-amber-900">
              Melding: {error}
            </p>
          )}
          {retry && (
            <Button variant="outline" className="mt-4 bg-white rounded-full" onClick={retry}>
              Beschikbaarheid opnieuw controleren
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

/** Never use storage keys or arbitrary evidence URLs in the browser. */
export function InspectionFindingDetails({
  finding,
}: {
  finding: ReportFinding;
}) {
  const checked = finding.evidence.filter(
    e =>
      e.available &&
      e.verification === "gecontroleerd" &&
      e.visibility === "owner"
  );
  const visual = checked.filter(
    e => e.mediaType === "photo" || e.mediaType === "video"
  );
  const missing = finding.evidence.filter(
    e => !e.available || e.verification !== "gecontroleerd"
  );
  const safety = finding.safetyCritical || ["V1", "V2"].includes(finding.code);
  return (
    <div className="space-y-5 text-sm">
      {safety && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">
          <p className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-5 w-5 shrink-0" /> Veiligheidsbevinding —{" "}
            {finding.code}
          </p>
          <p className="mt-2 leading-relaxed">
            Een geplande actie, foto of monitoringsresultaat is geen
            veiligheidsvrijgave. Sluiten vereist gecontroleerde schriftelijke
            vrijgave door een deskundige.
          </p>
          <p className="mt-2">
            <strong>Vrijgave:</strong>{" "}
            {finding.releaseReference ||
              "Niet vastgelegd; veiligheid niet bevestigd."}
          </p>
        </div>
      )}
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-slate-500">Onderdeel / locatie</dt>
          <dd className="mt-1 font-medium text-slate-800">
            {finding.component} · {finding.location}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Prioriteit / actiestatus</dt>
          <dd className="mt-1 font-medium text-slate-800">
            {label(finding.priority)} · {label(finding.status)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Menselijke review</dt>
          <dd className="mt-1 font-medium text-slate-800">
            {label(finding.reviewStatus)}
          </dd>
        </div>
      </dl>
      <div className="grid gap-3 md:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h4 className="font-semibold text-brand-blue">
            Waarneming uit de bron
          </h4>
          <p className="mt-1 text-xs text-slate-500">
            {finding.sourceStatus === "inspectiewaarneming"
              ? "Bron: inspectiewaarneming. Geen garantie van actuele toestand."
              : `Bronstatus: ${label(finding.sourceStatus)}. Niet als vastgesteld feit behandelen.`}
          </p>
          <p className="mt-3 whitespace-pre-wrap leading-relaxed text-slate-700">
            {finding.observation}
          </p>
        </section>
        <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <h4 className="font-semibold text-amber-950">Vermoeden / aanname</h4>
          <p className="mt-1 text-xs text-amber-800">
            Mogelijke oorzaak, niet bewezen.
          </p>
          <p className="mt-3 whitespace-pre-wrap leading-relaxed text-slate-700">
            {finding.suspectedCause || "Onbekend; te verifiëren"}
          </p>
          <p className="mt-3 whitespace-pre-wrap text-slate-700">
            <strong>Risico volgens bron:</strong>{" "}
            {finding.risk || "Onbekend; te verifiëren"}
          </p>
        </section>
        <section className="rounded-xl border border-slate-200 p-4">
          <h4 className="font-semibold text-brand-blue">
            Onbekend / te verifiëren
          </h4>
          <ul className="mt-3 list-disc space-y-2 pl-4 text-slate-700">
            {finding.sourceStatus !== "inspectiewaarneming" && (
              <li>De bronstatus is niet een bevestigde inspectiewaarneming.</li>
            )}
            {visual.length === 0 && (
              <li>Geen beschikbare, gecontroleerde foto of video gekoppeld.</li>
            )}
            {missing.length > 0 && (
              <li>
                {missing.length} bewijsverwijzing(en) niet beschikbaar of nog
                niet gecontroleerd.
              </li>
            )}
            {finding.responsibility === "te_verifieren" && (
              <li>Verantwoordelijke partij nog te verifiëren.</li>
            )}
            {!finding.budget && <li>Geen budgetraming vastgelegd.</li>}
            {!finding.targetDate && <li>Geen actiedatum vastgelegd.</li>}
            <li>
              De huidige toestand is niet af te leiden uit alleen dit rapport.
            </li>
          </ul>
        </section>
      </div>
      <section className="rounded-xl border border-slate-200 p-4">
        <h4 className="font-semibold text-brand-blue">Advies en vervolgstap</h4>
        <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-700">
          {finding.advice}
        </p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-slate-500">
              Verantwoordelijkheid volgens bron
            </dt>
            <dd className="mt-1 text-slate-800">
              {label(finding.responsibility)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Actiedatum</dt>
            <dd className="mt-1 text-slate-800">
              {finding.targetDate
                ? dateLabel(finding.targetDate)
                : "Nog niet bepaald"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Budget — geen offerte</dt>
            <dd className="mt-1 text-slate-800">
              {finding.budget
                ? `${money(finding.budget.min)} – ${money(finding.budget.max)} · ${label(finding.budget.priceStatus)} · ${finding.budget.inclVat ? "incl." : "excl."} btw`
                : "Onbekend; te verifiëren"}
            </dd>
          </div>
        </dl>
      </section>
      <section>
        <h4 className="font-semibold text-brand-blue">Bronbewijs</h4>
        {visual.length === 0 && (
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
            Foto-/videomatching ontbreekt of is nog niet gecontroleerd. Er
            worden geen vervangende beelden getoond.
          </p>
        )}
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {visual.map(e => (
            <figure
              key={e.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
            >
              {e.mediaType === "photo" ? (
                <img
                  src={`/api/inspection-media/${e.id}`}
                  alt={`${finding.code}: ${e.note || e.originalName}`}
                  loading="lazy"
                  className="max-h-80 w-full object-contain"
                />
              ) : (
                <video
                  controls
                  preload="metadata"
                  className="max-h-80 w-full"
                  src={`/api/inspection-media/${e.id}${e.timecodeSeconds !== undefined ? `#t=${e.timecodeSeconds}` : ""}`}
                >
                  Uw browser ondersteunt deze video niet.
                </video>
              )}
              <figcaption className="break-words p-3 text-xs text-slate-600">
                {e.originalName}
                {e.timecodeSeconds !== undefined
                  ? ` · vanaf ${e.timecodeSeconds} seconden`
                  : ""}
                {e.capturedAt ? ` · ${timestampLabel(e.capturedAt)}` : ""}
                {e.note && <p className="mt-1 whitespace-pre-wrap">{e.note}</p>}
              </figcaption>
            </figure>
          ))}
        </div>
        {checked
          .filter(e => e.mediaType === "document")
          .map(e => (
            <a
              key={e.id}
              href={`/api/inspection-media/${e.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex min-h-11 items-center gap-2 break-all text-brand-blue underline"
            >
              <FileText className="h-4 w-4 shrink-0" />
              {e.originalName}
            </a>
          ))}
        {missing.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-amber-800">
            {missing.map(e => (
              <li key={e.id} className="break-words">
                {e.originalName}:{" "}
                {e.verification === "gecontroleerd"
                  ? "bestand niet beschikbaar"
                  : "te verifiëren; niet getoond"}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function InspectionDossier() {
  const { propertyId: propertyParam, runId: runParam } = useParams<{
    propertyId: string;
    runId: string;
  }>();
  const propertyId = Number(propertyParam),
    runId = Number(runParam);
  const search = useSearch();
  const { user, loading } = useAuth();
  const valid =
    Number.isSafeInteger(propertyId) &&
    propertyId > 0 &&
    Number.isSafeInteger(runId) &&
    runId > 0;
  const requested = new URLSearchParams(search).get("bevinding") || "";
  const findingCode = /^[A-Z][A-Z0-9]{0,12}[0-9](?:[a-z])?$/.test(requested)
    ? requested
    : "";
  const localPath = valid
    ? `/mijn/woning/${propertyId}/inspecties/${runId}${findingCode ? `?bevinding=${encodeURIComponent(findingCode)}` : ""}`
    : "/mijn";
  useEffect(() => {
    if (!loading && !user)
      window.location.replace(`/login?next=${encodeURIComponent(localPath)}`);
  }, [loading, user, localPath]);
  // Do not mount ClientLayout before authentication: its default login redirect drops next.
  if (loading || !user)
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2
          className="h-7 w-7 animate-spin text-brand-blue"
          aria-label="Sessie controleren"
        />
      </div>
    );
  if (!valid)
    return (
      <ClientLayout title="Inspectiedossier" backHref="/mijn">
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900"
        >
          Deze dossierlink is ongeldig.
        </p>
      </ClientLayout>
    );
  return (
    <ClientLayout
      title="Inspectiedossier"
      backHref={`/mijn/woning/${propertyId}`}
    >
      <DossierContent
        propertyId={propertyId}
        runId={runId}
        requestedCode={findingCode}
      />
    </ClientLayout>
  );
}

function DossierContent({
  propertyId,
  runId,
  requestedCode,
}: {
  propertyId: number;
  runId: number;
  requestedCode: string;
}) {
  const [, navigate] = useLocation();
  const [revision, setRevision] = useState<number | undefined>();
  const status = trpc.inspectionWorkflow.status.useQuery(undefined, {
    retry: false,
  });
  const available =
    status.data?.available === true && status.data.syntheticOnly === true;
  const snapshot = trpc.inspectionWorkflow.snapshot.useQuery(
    { runId, revision },
    { enabled: available, retry: false }
  );
  const matches =
    snapshot.data?.propertyId === propertyId &&
    snapshot.data?.runId === runId &&
    snapshot.data?.synthetic === true;
  const revisions = trpc.inspectionWorkflow.revisions.useQuery(
    { runId },
    { enabled: available && matches, retry: false }
  );
  useEffect(() => setRevision(undefined), [runId, propertyId]);
  if (status.isLoading)
    return (
      <p className="flex items-center gap-2 py-8 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Beschikbaarheid controleren…
      </p>
    );
  if (!available)
    return (
      <InspectionUnavailable
        error={status.error?.message}
        retry={() => void status.refetch()}
      />
    );
  if (snapshot.isLoading)
    return (
      <p className="flex items-center gap-2 py-8 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Rapportversie laden…
      </p>
    );
  if (snapshot.error || !snapshot.data)
    return (
      <section
        className="rounded-xl border border-slate-200 bg-white p-6"
        role="alert"
      >
        <h2 className="font-semibold text-brand-heading">
          Dossier niet beschikbaar
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Geen vrijgegeven rapport gevonden of u heeft geen toegang tot dit
          dossier. Concepten zijn niet zichtbaar voor de eigenaar.
        </p>
        <p className="mt-2 break-words text-sm text-slate-500">
          {snapshot.error?.message}
        </p>
        <Button
          variant="outline"
          className="mt-4 rounded-full"
          onClick={() => void snapshot.refetch()}
        >
          Opnieuw proberen
        </Button>
      </section>
    );
  if (!matches)
    return (
      <p
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900"
      >
        Dit rapport hoort niet bij de woning in deze link of is geen synthetisch
        testdossier. Inhoud en media worden niet weergegeven.
      </p>
    );
  const report = snapshot.data;
  const main = report.findings.filter(f => !f.parentCode);
  const selected =
    report.findings.find(f => f.code === requestedCode) ||
    report.findings.find(f => f.code === "V1") ||
    report.findings[0];
  const safety = report.findings.filter(
    f => f.safetyCritical || ["V1", "V2"].includes(f.code)
  );
  const selectFinding = (code: string) =>
    navigate(
      `/mijn/woning/${propertyId}/inspecties/${runId}?bevinding=${encodeURIComponent(code)}`
    );
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        <strong>Synthetisch testdossier.</strong> Geen echte woninginspectie,
        veiligheidsgoedkeuring of klantuitnodiging.
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Nulmeting · revisie {report.revision}
            </p>
            <h2 className="mt-2 break-words text-xl font-semibold text-brand-heading">
              {report.objectLabel}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Inspectiedatum {dateLabel(report.inspectionDate)} ·{" "}
              {report.inspectorName}
            </p>
          </div>
          <a
            href={`/api/inspection-reports/${runId}/${report.revision}`}
            target="_blank"
            rel="noopener noreferrer"
            className="brand-panel inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-blue px-4 py-2 text-sm font-medium text-white"
          >
            <Download className="h-4 w-4" />
            Download PDF
          </a>
        </div>
        <div className="mt-5 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-500">
              Hoofdcodes (referentie: 19)
            </p>
            <p className="mt-1 text-lg font-semibold text-brand-blue">
              {main.length} / 19{" "}
              <span className="text-xs font-normal text-slate-500">
                + {report.findings.length - main.length} deelacties
              </span>
            </p>
            {main.length !== 19 && (
              <p className="mt-1 text-xs text-amber-800">
                Afwijkend aantal: bronmanifest controleren.
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-slate-500">Bron / versie</p>
            <p className="mt-1 break-words text-sm text-slate-800">
              {report.sourceLabel} · {report.sourceVersion}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Status vastgelegd: {timestampLabel(report.lastStatusAt)}
            </p>
          </div>
          <div>
            <label
              htmlFor="dossier-revision"
              className="text-xs text-slate-500"
            >
              Rapportversie
            </label>
            <select
              id="dossier-revision"
              value={revision ?? "latest"}
              onChange={e =>
                setRevision(
                  e.target.value === "latest"
                    ? undefined
                    : Number(e.target.value)
                )
              }
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="latest">Meest recente vrijgegeven revisie</option>
              {revisions.data?.map(r => (
                <option key={r.revision} value={r.revision}>
                  Revisie {r.revision}
                </option>
              ))}
            </select>
            {revisions.error && (
              <p role="alert" className="mt-1 text-xs text-amber-800">
                Versielijst niet beschikbaar.
              </p>
            )}
          </div>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Dit is een vastgelegde rapportversie; latere statuswijzigingen worden
          pas zichtbaar in een nieuwe vrijgegeven revisie. Vastgelegd op{" "}
          {timestampLabel(report.generatedAt)}
          {report.approvedBy
            ? ` · reviewvrijgave door ${report.approvedBy}`
            : ""}
          .
        </p>
        {report.context && (
          <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {report.context}
          </p>
        )}
      </section>
      {safety.length > 0 && (
        <section className="rounded-2xl border border-red-200 bg-red-50 p-5">
          <h2 className="flex items-center gap-2 font-semibold text-red-950">
            <ShieldAlert className="h-5 w-5" />
            Veiligheid eerst — V1 / V2 en overige veiligheidsbevindingen
          </h2>
          <p className="mt-2 text-sm text-red-900">
            Controleer de expliciete vrijgave per bevinding. Dit dossier
            bevestigt niet dat de woning veilig is.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {safety.map(f => (
              <button
                key={f.id}
                onClick={() => selectFinding(f.code)}
                className="min-h-11 rounded-full border border-red-200 bg-white px-3 py-2 text-left text-sm text-red-950"
              >
                {f.code} · {f.title} · {label(f.status)}
              </button>
            ))}
          </div>
        </section>
      )}
      {report.warnings.length > 0 && (
        <details className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-amber-950">
            Bron- en bewijswaarschuwingen ({report.warnings.length})
          </summary>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-900">
            {report.warnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        </details>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav
          aria-label="Bevindingen"
          className="rounded-2xl border border-slate-200 bg-white p-3"
        >
          <h2 className="px-2 py-2 text-sm font-semibold text-brand-heading">
            Alle bevindingcodes
          </h2>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
            {report.findings.map(f => (
              <button
                key={f.id}
                onClick={() => selectFinding(f.code)}
                aria-current={selected?.code === f.code ? "true" : undefined}
                className={`min-h-11 rounded-lg px-3 py-2 text-left text-sm ${selected?.code === f.code ? "bg-brand-blue text-white" : "text-slate-700 hover:bg-slate-50"}`}
              >
                <span className="font-semibold">{f.code}</span>
                <span className="ml-2 text-xs">
                  {f.parentCode ? `Deelactie van ${f.parentCode}` : f.title}
                </span>
              </button>
            ))}
          </div>
        </nav>
        <article
          className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
          aria-live="polite"
        >
          {requestedCode &&
            !report.findings.some(f => f.code === requestedCode) && (
              <p className="mb-4 text-sm text-amber-800">
                Bevinding {requestedCode} komt niet voor in deze revisie.
              </p>
            )}
          {selected ? (
            <>
              <h2 className="mb-5 text-xl font-semibold text-brand-heading">
                {selected.code} · {selected.title}
              </h2>
              <InspectionFindingDetails finding={selected} />
            </>
          ) : (
            <p className="text-sm text-slate-500">
              Geen bevindingen in deze versie.
            </p>
          )}
        </article>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold text-brand-heading">
          <CalendarDays className="h-5 w-5" />
          Monitoring — voorgestelde rondes
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          De nulmeting is ronde 1. Vervolgrondes zijn kwartaalvoorstellen, geen
          geboekte afspraken. Monitoring sluit geen veiligheidsissue
          automatisch.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {report.rounds.map((round, i) => (
            <div
              key={round.id}
              className="rounded-xl border border-slate-200 p-4"
            >
              <p className="text-xs text-slate-500">
                Ronde {i + 1}
                {i === 0 ? " · nulmeting" : ""}
              </p>
              <p className="mt-1 font-medium text-slate-800">
                {dateLabel(round.dueDate)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {label(round.status)}
              </p>
              {round.results.map((result, j) => (
                <div
                  key={j}
                  className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-700"
                >
                  <p className="font-semibold">
                    {result.code}: {label(result.result)}
                  </p>
                  {result.note && (
                    <p className="mt-1 whitespace-pre-wrap">{result.note}</p>
                  )}
                  <p className="mt-1 break-words text-slate-500">
                    Bewijsreferentie: {result.evidenceReference}
                  </p>
                </div>
              ))}
            </div>
          ))}
        </div>
        {report.rounds.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">Geen rondes vastgelegd.</p>
        )}
      </section>
      <a
        href={`/mijn/woning/${propertyId}`}
        className="inline-flex min-h-11 items-center gap-2 text-sm text-brand-blue"
      >
        <ArrowLeft className="h-4 w-4" />
        Terug naar het WoningPaspoort
      </a>
    </div>
  );
}
