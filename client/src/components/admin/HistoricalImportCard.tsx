import { useRef, useState } from "react";
import { toast } from "sonner";
import { Download, FileUp, Loader2, LockKeyhole } from "lucide-react";
import { trpc } from "../../lib/trpc";
import { CUSTOMER_INTAKE_POLICIES, CUSTOMER_INTAKE_POLICY_VERSION } from "../../../../shared/customerIntakePolicy";

// Column order of the historical import contract (comfortabel.historical-import/v1).
// Mirrors HISTORICAL_IMPORT_CSV_HEADERS on the server; the server remains the validator.
const HISTORICAL_IMPORT_HEADERS = [
  "sourceSystem", "sourceAccountId", "documentId", "documentVersion", "documentType", "sourceLineId",
  "componentCode", "componentLabel", "scope", "offerState", "acceptanceState", "completionState",
  "reliabilityScore", "reliabilityBasis", "objectRefScheme", "objectRefValue", "street", "houseNumber",
  "postalCode", "city", "countryCode", "evidenceId", "evidenceVersion", "evidenceRole", "evidenceSha256",
  "evidenceMimeType", "customerName", "customerEmail", "workDate", "workDateCertainty",
] as const;
const MAX_CSV_BYTES = 256 * 1024;

type ImportResult = {
  runId: number;
  status: string;
  totals: { customers: number; rejected: number; newLines: number; replayedLines: number; maintenanceCreated: number; needsReview: number };
};

/**
 * Admin entry for the historical customer import. While the historical_import
 * release gate is closed the server refuses every run; this card says so plainly.
 */
export default function HistoricalImportCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);

  const run = trpc.historicalImport.run.useMutation({
    onSuccess: (data) => {
      setResult(data as ImportResult);
      setBlocked(null);
      toast.success(`Import afgerond: run #${data.runId}`);
    },
    onError: (error) => {
      if (error.data?.code === "PRECONDITION_FAILED") {
        setBlocked(error.message);
        return;
      }
      toast.error(error.message || "Import mislukt.");
    },
  });

  const onFile = async (file: File | undefined) => {
    setResult(null);
    setBlocked(null);
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      toast.error("Bestand is groter dan 256 KB. Splits de import op.");
      return;
    }
    setFileName(file.name);
    setCsv(await file.text());
  };

  const downloadTemplate = () => {
    const blob = new Blob([`${HISTORICAL_IMPORT_HEADERS.join(",")}\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "comfortabel-historische-import-v1.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="rounded-[1.25rem] border border-brand-light bg-white text-brand-text p-5 shadow-sm lg:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-heading">
            <FileUp className="h-5 w-5" /> Historische klantimport (CSV)
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Klant, account (inactief), woning, membership en onderhoudshistorie in één transactie per klant. Herhaald importeren maakt geen dubbele records.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
          <LockKeyhole className="h-3.5 w-3.5" /> Vrijgave vereist
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => onFile(event.target.files?.[0])} />
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-brand-heading px-4 text-sm font-semibold text-brand-heading hover:bg-brand-hover hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2">
          <FileUp className="h-4 w-4" /> {fileName ?? "CSV kiezen"}
        </button>
        <button type="button" disabled={!csv || run.isPending} onClick={() => csv && run.mutate({ csv })} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-brand-deep px-4 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2">
          {run.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Importeren
        </button>
        <button type="button" onClick={downloadTemplate} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-3 text-sm font-medium text-brand-heading hover:bg-brand-hover hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2">
          <Download className="h-4 w-4" /> Sjabloon
        </button>
      </div>

      <div className="mt-5 rounded-[1.25rem] border border-brand-light bg-brand-cream p-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h3 className="text-sm font-semibold text-brand-heading">Structurele invoerprocedure</h3>
          <span className="text-[11px] font-medium text-slate-500">{CUSTOMER_INTAKE_POLICY_VERSION}</span>
        </div>
        <p className="mt-1 text-xs text-slate-600">De broncategorie bepaalt doel, bronreview en bewaartermijn. Invoer geeft nooit automatisch toegang, berichten, MATI, marketing of betaling.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {CUSTOMER_INTAKE_POLICIES.map((policy) => (
            <div key={policy.category} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
              <div className="font-semibold text-slate-900">{policy.label}</div>
              <div className="mt-1">{policy.requiresPartnerAgreement ? "Partnerafspraak vereist" : "Eigen Comfortabel-doel"} · {policy.retentionDays === null ? "retentie nog vast te stellen" : `${policy.retentionDays} dagen voorstel`}</div>
            </div>
          ))}
        </div>
      </div>

      {blocked && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Geblokkeerd:</strong> {blocked} Er is niets ingelezen of opgeslagen; de poging is gelogd.
        </p>
      )}
      {result && (
        <dl className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-6">
          <div><dt className="font-semibold">Run</dt><dd>#{result.runId} · {result.status}</dd></div>
          <div><dt className="font-semibold">Klanten</dt><dd>{result.totals.customers}</dd></div>
          <div><dt className="font-semibold">Afgewezen</dt><dd>{result.totals.rejected}</dd></div>
          <div><dt className="font-semibold">Nieuwe regels</dt><dd>{result.totals.newLines}</dd></div>
          <div><dt className="font-semibold">Al bekend</dt><dd>{result.totals.replayedLines}</dd></div>
          <div><dt className="font-semibold">Onderhoud / review</dt><dd>{result.totals.maintenanceCreated} / {result.totals.needsReview}</dd></div>
        </dl>
      )}
    </section>
  );
}
