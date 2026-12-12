import ClientLayout from "../../components/ClientLayout";
import { trpc } from "../../lib/trpc";
import { Coins, ArrowDownLeft, ArrowUpRight, RefreshCcw, ShieldCheck } from "lucide-react";

const transactionLabels: Record<string, string> = {
  grant: "Toegekend",
  reserve: "Gereserveerd",
  commit: "Gebruikt",
  release: "Vrijgegeven",
  adjustment: "Aanpassing",
};

const actionLabels: Record<string, string> = {
  mati_standard: "Mati-vraag",
  mati_extended: "Uitgebreide Mati-analyse",
  email_reminder: "E-mailherinnering",
  inspection_report_download: "Inspectierapport downloaden",
};

export default function Credits() {
  const summary = trpc.credits.summary.useQuery();
  const history = trpc.credits.history.useQuery({ limit: 50 });

  return (
    <ClientLayout title="Mijn credits" backHref="/mijn">
      <div className="space-y-5">
        <section className="brand-panel rounded-3xl bg-brand-blue p-6 text-white shadow-sm sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-white">Comfortabel credits</p>
              <h2 className="mt-2 text-2xl font-bold">Gebruik Mati zonder verrassingen</h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-white">
                Credits worden vooraf gereserveerd en alleen definitief afgeschreven wanneer een dienst succesvol is afgerond.
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white">
              <Coins className="h-6 w-6" />
            </div>
          </div>
          <div className="mt-7 grid gap-3 sm:grid-cols-3">
            <Metric label="Beschikbaar" value={summary.isLoading ? "…" : String(summary.data?.availableCredits ?? 0)} accent />
            <Metric label="Gereserveerd" value={summary.isLoading ? "…" : String(summary.data?.reservedCredits ?? 0)} />
            <Metric label="Pakket" value={summary.isLoading ? "…" : summary.data?.subscriptionType ?? "free"} />
          </div>
        </section>

        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <div className="flex gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">Transparant en controleerbaar</p>
              <p className="mt-1 leading-relaxed text-emerald-800/80">
                {summary.data?.monthlyAllowance ?? 0} credits per maand binnen dit pakket. Een standaard Mati-vraag kost 2 credits.
                Mislukte aanvragen geven een reservering automatisch terug.
              </p>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4">
            <h3 className="font-bold text-brand-heading">Verbruikshistorie</h3>
            <p className="mt-1 text-xs text-slate-500">De laatste ledgermutaties van dit account.</p>
          </div>
          {history.isLoading ? (
            <div className="p-5 text-sm text-slate-500">Historie laden…</div>
          ) : history.data?.length ? (
            <div className="divide-y divide-slate-100">
              {history.data.map((item) => {
                const positive = item.type === "grant" || item.type === "release" || item.type === "adjustment";
                return (
                  <div key={item.id} className="flex items-center gap-3 px-5 py-4">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${positive ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
                      {positive ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">{transactionLabels[item.type] ?? item.type}</p>
                      <p className="truncate text-xs text-slate-500">
                        {item.actionType ? actionLabels[item.actionType] ?? item.actionType : item.note ?? "Accountmutatie"}
                        {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString("nl-NL")}` : ""}
                      </p>
                    </div>
                    <span className={`shrink-0 text-sm font-bold ${positive ? "text-emerald-600" : "text-slate-700"}`}>
                      {positive ? "+" : "−"}{item.amount}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">Nog geen creditmutaties.</div>
          )}
        </section>

        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
          <span>Periode: {summary.data?.period ?? "…"}</span>
          <button type="button" onClick={() => { void summary.refetch(); void history.refetch(); }} className="inline-flex items-center gap-1.5 font-semibold text-brand-blue hover:underline rounded-full">
            <RefreshCcw className="h-3.5 w-3.5" /> Vernieuwen
          </button>
        </div>
      </div>
    </ClientLayout>
  );
}

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-2xl bg-white/10 px-4 py-3">
      <p className="text-xs text-white">{label}</p>
      <p className={`mt-1 text-2xl font-bold capitalize ${accent ? "text-white" : "text-white"}`}>{value}</p>
    </div>
  );
}
