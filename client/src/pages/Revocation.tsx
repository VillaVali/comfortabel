import { useState } from "react";
import { ArrowLeft, CheckCircle2, FileText, Loader2, ShieldCheck } from "lucide-react";
import { CURRENT_LEGAL_FOOTER } from "../../../shared/legalConfig";

type FormState = {
  name: string;
  email: string;
  contractReference: string;
  reason: string;
  company: string;
};

type Receipt = {
  reference: string;
  receivedAt: string;
  status: string;
  receiptMode: string;
  emailStatus?: "not_sent" | "pending" | "sent" | "failed" | "mocked";
};

const initialForm: FormState = {
  name: "",
  email: "",
  contractReference: "",
  reason: "",
  company: "",
};

export default function Revocation() {
  const [form, setForm] = useState<FormState>(initialForm);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm(current => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/herroepen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || "De herroeping kon niet worden verwerkt.");
      setReceipt(result);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "De herroeping kon niet worden verwerkt.");
    } finally {
      setSubmitting(false);
    }
  };

  if (receipt) {
    return (
      <div className="min-h-screen bg-brand-cream text-brand-heading">
        <main className="mx-auto flex min-h-screen max-w-2xl items-center px-5 py-12 sm:px-8">
          <section className="w-full rounded-2xl bg-white p-8 shadow-xl sm:p-12" aria-labelledby="receipt-title">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
              <CheckCircle2 className="h-7 w-7 text-emerald-700" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand-heading">Ontvangstbevestiging</p>
            <h1 id="receipt-title" className="mt-2 font-display text-3xl font-bold [overflow-wrap:anywhere]">Je herroepingsverzoek is ontvangen</h1>
            <p className="mt-4 leading-relaxed text-slate-600">Bewaar onderstaande referentie voor de behandeling van je verzoek. Deze ontvangstbevestiging betekent niet dat je overeenkomst al is beëindigd of een terugbetaling is verwerkt.</p>
            <dl className="mt-8 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex items-center justify-between gap-4 px-4 py-3"><dt className="text-sm text-slate-500">Referentienummer</dt><dd className="font-mono text-sm font-bold text-brand-heading">{receipt.reference}</dd></div>
              <div className="flex items-center justify-between gap-4 px-4 py-3"><dt className="text-sm text-slate-500">Ontvangen</dt><dd className="text-right text-sm font-medium text-brand-heading">{new Date(receipt.receivedAt).toLocaleString("nl-NL")}</dd></div>
              <div className="flex items-center justify-between gap-4 px-4 py-3"><dt className="text-sm text-slate-500">Status</dt><dd className="text-sm font-medium text-emerald-700">Ontvangen</dd></div>
            </dl>
            <p className="mt-5 text-sm leading-relaxed text-slate-500">
              {receipt.emailStatus === "mocked"
                ? "Dit is een testontvangstbewijs. Er wordt geen echte e-mail verzonden en er vindt geen daadwerkelijke afhandeling van een overeenkomst of betaling plaats."
                : "Dit scherm is je directe ontvangstbewijs. Een eventuele e-mailbevestiging staat los van de afhandeling van je verzoek. Bewaar de referentie ook als je geen e-mail ontvangt."}
            </p>
            <a href="/" className="brand-panel mt-8 inline-flex items-center gap-2 rounded-full bg-brand-heading px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-heading"><ArrowLeft className="h-4 w-4" />Terug naar Comfortabel</a>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-cream text-brand-heading">
      <header className="border-b border-brand-heading/10 bg-brand-cream/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <a href="/" className="font-display text-xl font-bold tracking-tight">Comfortabel</a>
          <a href="/algemene-voorwaarden" className="text-sm font-semibold text-brand-heading/70 hover:text-brand-heading">Platformvoorwaarden</a>
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-start lg:py-20">
        <section>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-brand-light/35 bg-white/70 px-4 py-2 text-sm font-semibold text-brand-heading"><ShieldCheck className="h-4 w-4" />Wettelijk herroepingsrecht</div>
          <h1 className="max-w-xl font-display text-4xl font-bold leading-tight sm:text-5xl">Herroep je overeenkomst eenvoudig online.</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">Vul je gegevens en contractreferentie in. Je verzoek wordt geregistreerd en je ontvangt direct een referentienummer als ontvangstbewijs.</p>
          <div className="mt-8 space-y-4 text-sm leading-relaxed text-slate-600">
            <p className="flex gap-3"><FileText className="mt-0.5 h-5 w-5 shrink-0 text-brand-heading" />Je kunt ook kosteloos herroepen per e-mail via <a className="font-semibold text-brand-heading underline" href="mailto:info@comfortabel.org">info@comfortabel.org</a>.</p>
            <p>Dit formulier maakt geen account aan, wijzigt geen abonnement automatisch en verwerkt geen betaling.</p>
          </div>
        </section>
        <section className="rounded-2xl bg-white p-7 shadow-xl sm:p-9" aria-labelledby="form-title">
          <h2 id="form-title" className="text-2xl font-bold">Herroepingsformulier</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">De velden met een sterretje zijn verplicht.</p>
          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div><label className="block text-sm font-semibold" htmlFor="revocation-name">Naam *</label><input id="revocation-name" required maxLength={200} value={form.name} onChange={e => update("name", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-brand-heading focus:ring-2 focus:ring-brand-heading/10" /></div>
            <div><label className="block text-sm font-semibold" htmlFor="revocation-email">E-mailadres *</label><input id="revocation-email" required type="email" maxLength={320} value={form.email} onChange={e => update("email", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-brand-heading focus:ring-2 focus:ring-brand-heading/10" /></div>
            <div><label className="block text-sm font-semibold" htmlFor="revocation-contract">Contract- of klantreferentie *</label><input id="revocation-contract" required maxLength={100} value={form.contractReference} onChange={e => update("contractReference", e.target.value)} placeholder="Bijvoorbeeld COMF-12345" className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-brand-heading focus:ring-2 focus:ring-brand-heading/10" /></div>
            <div><label className="block text-sm font-semibold" htmlFor="revocation-reason">Toelichting (optioneel)</label><textarea id="revocation-reason" rows={4} maxLength={2000} value={form.reason} onChange={e => update("reason", e.target.value)} className="mt-1 w-full resize-y rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-brand-heading focus:ring-2 focus:ring-brand-heading/10" /></div>
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden"><label htmlFor="revocation-company">Bedrijf</label><input id="revocation-company" tabIndex={-1} autoComplete="off" value={form.company} onChange={e => update("company", e.target.value)} /></div>
            {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
            <button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-blue px-5 py-3 font-bold text-white transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.98]">{submitting ? <><Loader2 className="h-4 w-4 animate-spin" />Verwerken…</> : "Herroeping versturen"}</button>
            <p className="text-xs leading-relaxed text-slate-500">Door te versturen vraag je Comfortabel om je herroepingsverzoek te registreren. Lees ook de <a className="underline" href="/privacy">privacyverklaring</a>.</p>
          </form>
        </section>
      </main>
      <footer className="pb-8 text-center text-xs text-slate-400">{CURRENT_LEGAL_FOOTER}</footer>
    </div>
  );
}
