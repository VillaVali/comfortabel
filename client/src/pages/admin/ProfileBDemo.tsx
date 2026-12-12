import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, LockKeyhole, PlayCircle, ShieldAlert } from "lucide-react";
import AdminLayout from "../../components/AdminLayout";
import { useAuth } from "../../hooks/useAuth";
import { trpc } from "../../lib/trpc";

type DemoStage = {
  id: string;
  title: string;
  truth: keyof typeof truthStyle;
  explanation: string;
  output: readonly string[];
};
type DemoGate = { capability: string; open: boolean };

const truthStyle = {
  werkt_synthetisch: { label: "Werkt synthetisch", className: "bg-emerald-100 text-emerald-800", icon: CheckCircle2 },
  gesimuleerd: { label: "Gesimuleerd", className: "bg-amber-100 text-amber-900", icon: PlayCircle },
  geblokkeerd: { label: "Geblokkeerd", className: "bg-rose-100 text-rose-800", icon: LockKeyhole },
} as const;

export default function ProfileBDemo() {
  const { isAdmin, loading } = useAuth();
  const { data, isLoading, error } = trpc.profileBDemo.journey.useQuery(undefined, { enabled: isAdmin });
  const [step, setStep] = useState(0);

  if (loading) return null;

  if (!isAdmin) {
    return (
      <AdminLayout title="Interne demonstratie">
        <section className="max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          <h2 className="font-semibold">Alleen beheerder</h2>
          <p className="mt-2 text-sm">Deze synthetische demonstratie is uitsluitend beschikbaar voor een beheerder. Er is geen klant- of productiedata zichtbaar.</p>
        </section>
      </AdminLayout>
    );
  }

  if (isLoading) {
    return <AdminLayout title="Interne demonstratie"><p className="text-sm text-slate-500">Synthetische demo laden…</p></AdminLayout>;
  }

  if (!data || error) {
    return <AdminLayout title="Interne demonstratie"><p className="text-sm text-rose-700">De read-only demo kon niet worden geladen. Er is niets aangemaakt of gewijzigd.</p></AdminLayout>;
  }

  const current = data.stages[step];
  const style = truthStyle[current.truth];
  const TruthIcon = style.icon;

  return (
    <AdminLayout title="Profiel B · interne klantreisdemo">
      <div className="max-w-5xl space-y-6">
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <h2 className="font-semibold">Synthetische read-only demonstratie</h2>
              <p className="mt-1 text-sm leading-relaxed">Geen klantdata, adres, database-write, upload, e-mail, modelaanroep, partneroverdracht of publicatie. Deze pagina laat alleen zien welke stap technisch bestaat, gesimuleerd wordt of bewust is geblokkeerd.</p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap gap-2" aria-label="Stappen klantreis">
            {data.stages.map((stage: DemoStage, index: number) => (
              <button
                key={stage.id}
                type="button"
                onClick={() => setStep(index)}
                className={`min-h-[42px] rounded-lg px-3 text-sm font-medium transition ${index === step ? "bg-brand-blue text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              >
                {index + 1}. {stage.title}
              </button>
            ))}
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Stap {step + 1} van {data.stages.length}</p>
                <h3 className="mt-1 text-xl font-semibold text-brand-heading">{current.title}</h3>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${style.className}`}>
                <TruthIcon className="h-3.5 w-3.5" /> {style.label}
              </span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-700">{current.explanation}</p>
            <ul className="mt-4 space-y-2">
              {current.output.map((item: string) => <li className="flex gap-2 text-sm text-slate-700" key={item}><span className="text-slate-400">•</span>{item}</li>)}
            </ul>
          </div>

          <div className="mt-5 flex items-center justify-between gap-3">
            <button type="button" onClick={() => setStep((value) => Math.max(0, value - 1))} disabled={step === 0} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /> Vorige</button>
            <button type="button" onClick={() => setStep((value) => Math.min(data.stages.length - 1, value + 1))} disabled={step === data.stages.length - 1} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-brand-blue px-3 text-sm font-medium text-white disabled:opacity-40">Volgende <ChevronRight className="h-4 w-4" /></button>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <Metric label="Accounts aangemaakt" value={data.accountCreated ? "ja" : "0"} />
          <Metric label="Actief WoningPaspoort gewijzigd" value={data.activePropertyChanged ? "ja" : "0"} />
          <Metric label="Providercalls" value={String(data.providerCalls)} />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-semibold text-brand-heading">Gesloten afhankelijkheden</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {data.gates.map((gate: DemoGate) => <span key={gate.capability} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">{gate.capability}: dicht</span>)}
          </div>
          <p className="mt-4 flex gap-2 text-sm text-slate-600"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />{data.nextTechnicalDependency}</p>
        </section>
      </div>
    </AdminLayout>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-lg font-semibold text-brand-blue">{value}</p></div>;
}
