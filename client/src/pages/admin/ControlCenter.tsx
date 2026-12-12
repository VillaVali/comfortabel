import { useMemo, useState } from "react";
import AdminLayout from "../../components/AdminLayout";
import { trpc } from "../../lib/trpc";
import { ADMIN_FEATURE_LABELS, type AdminFeatureKey } from "../../../../shared/adminControl";
import { ShieldAlert, ShieldCheck, Search, Users, History, Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";

type AdminUserRow = { id: number; name: string; email: string; role: string; isActive: boolean; isFoundingMember: boolean; lastSignedIn: Date | null; createdAt: Date };
type FeatureState = { featureKey: string; enabled: boolean };
type AuditRow = { id: number; action: string; createdAt: Date };
type ErasureAuditRow = { id: number; actorUserId: number | null; customerId: number | null; createdAt: Date; status: string; deleted: { customer: number; properties: number; invitations: number; fileBytes: number }; verification: { status?: string; customerAbsent?: boolean; unexpectedProperties?: number; unexpectedInvitations?: number; auditPresent?: boolean }; blockers: string[] };
type RevocationRow = { id: number; reference: string; receivedAt: Date; status: string; emailStatus: string; emailSentAt: Date | null; emailError: string | null };
type RevocationAuditRow = { id: number; actorUserId: number | null; action: string; entityId: number | null; newValue: string | null; createdAt: Date };

export default function ControlCenter() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.adminControl.overview.useQuery();
  const [query, setQuery] = useState("");
  const [erasureEmail, setErasureEmail] = useState("");
  const [runErasureDryRun, setRunErasureDryRun] = useState(false);
  const erasureDryRun = trpc.adminControl.accountErasureDryRun.useQuery({ email: erasureEmail }, { enabled: runErasureDryRun && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(erasureEmail) });
  const setGlobal = trpc.adminControl.setGlobalFeature.useMutation({
    onSuccess: () => { toast.success("Globale functiestatus bijgewerkt"); utils.adminControl.overview.invalidate(); },
    onError: (error) => toast.error(error.message),
  });
  const setUser = trpc.adminControl.setUserFeature.useMutation({
    onSuccess: () => { toast.success("Gebruikersrecht bijgewerkt"); utils.adminControl.overview.invalidate(); },
    onError: (error) => toast.error(error.message),
  });

  const users = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ((data?.users ?? []) as AdminUserRow[]).filter((user: AdminUserRow) => !needle || `${user.name} ${user.email}`.toLowerCase().includes(needle));
  }, [data?.users, query]);
  const globalMati = ((data?.features ?? []) as FeatureState[]).find((feature: FeatureState) => feature.featureKey === "mati_standard")?.enabled ?? false;

  const toggleUser = (userId: number, enabled: boolean) => {
    setUser.mutate({ userId, featureKey: "mati_standard", enabled, expiresAt: null });
  };

  return (
    <AdminLayout title="Admin Control Center">
      <div className="max-w-7xl space-y-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex gap-3">
          <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0" />
          <div>
            <h2 className="font-semibold text-amber-900">Pilotcontrole — server-side</h2>
            <p className="text-sm text-amber-800 mt-1">Deze V1 beheert alleen featurestatus en MATI-toegang. Securitygates, privacyregels en providerblokkades blijven altijd leidend.</p>
          </div>
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 p-6">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${globalMati ? "bg-emerald-100" : "bg-red-100"}`}>
                {globalMati ? <ShieldCheck className="w-5 h-5 text-emerald-600" /> : <ShieldAlert className="w-5 h-5 text-red-600" />}
              </div>
              <div>
                <h2 className="font-semibold text-brand-heading">Globale MATI-standaardvraag</h2>
                <p className="text-sm text-slate-500">Noodstop voor nieuwe MATI-aanvragen. Standaard uit.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setGlobal.mutate({ featureKey: "mati_standard", enabled: !globalMati })}
              disabled={setGlobal.isPending}
              className={`px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-60 ${globalMati ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"}`}
            >
              {globalMati ? "Alles uitschakelen" : "Globaal inschakelen"}
            </button>
          </div>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {(Object.keys(ADMIN_FEATURE_LABELS) as AdminFeatureKey[]).map((key: AdminFeatureKey) => {
              const enabled = ((data?.features ?? []) as FeatureState[]).find((feature: FeatureState) => feature.featureKey === key)?.enabled ?? false;
              return <div key={key} className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs text-slate-600 flex items-center justify-between gap-2"><span>{ADMIN_FEATURE_LABELS[key]}</span><span className={enabled ? "text-emerald-700 font-semibold" : "text-slate-400"}>{enabled ? "Aan" : "Uit"}</span></div>;
            })}
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3"><Users className="w-5 h-5 text-brand-blue" /><div><h2 className="font-semibold text-brand-heading">Gebruikers en individuele MATI-toegang</h2><p className="text-sm text-slate-500">Een uitzondering verandert geen abonnement en omzeilt geen securitygate.</p></div></div>
            <label className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Zoek naam of e-mail" className="pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm" /></label>
          </div>
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div> : <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Gebruiker</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Rol/status</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">MATI</th><th className="px-6 py-3" /></tr></thead><tbody className="divide-y divide-slate-100">{users.map((user: AdminUserRow) => <tr key={user.id}><td className="px-6 py-4"><p className="font-medium text-slate-800">{user.name}</p><p className="text-xs text-slate-500">{user.email}</p></td><td className="px-6 py-4 text-sm text-slate-600">{user.role} · {user.isActive ? "actief" : "geblokkeerd"}</td><td className="px-6 py-4"><span className="text-xs text-slate-500">Globaal: {globalMati ? "aan" : "uit"}</span></td><td className="px-6 py-4 text-right"><button onClick={() => toggleUser(user.id, !globalMati)} disabled={!user.isActive || setUser.isPending} className="px-3 py-2 rounded-full border border-slate-200 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">{globalMati ? "Individueel uit" : "Individueel aan"}</button></td></tr>)}</tbody></table></div>}
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 p-6"><div className="flex items-center gap-2 mb-3"><History className="w-5 h-5 text-slate-500" /><h2 className="font-semibold text-brand-heading">Recente beheeracties</h2></div>{(data?.recentAudit ?? []).length === 0 ? <p className="text-sm text-slate-400">Nog geen beheeracties.</p> : <div className="space-y-2">{(data?.recentAudit as AuditRow[]).map((item: AuditRow) => <div key={item.id} className="text-xs text-slate-600 flex justify-between gap-4"><span>{item.action}</span><span>{new Date(item.createdAt).toLocaleString("nl-NL")}</span></div>)}</div>}</section>

        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-start gap-3">
            <History className="w-5 h-5 text-slate-500 mt-0.5" />
            <div><h2 className="font-semibold text-brand-heading">Erasure audit</h2><p className="text-sm text-slate-500 mt-1">Gebaseerd op dezelfde centrale <code>auditLog</code>; er wordt geen tweede auditadministratie gebruikt.</p></div>
          </div>
          {(data?.erasureAudit ?? []).length === 0 ? <p className="p-6 text-sm text-slate-400">Nog geen customer-only verwijderingen geregistreerd.</p> : <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Tijdstip</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Customer-ID</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Uitvoerder</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Status</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Verificatie</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Resultaat</th></tr></thead><tbody className="divide-y divide-slate-100">{((data?.erasureAudit ?? []) as ErasureAuditRow[]).map((item) => <tr key={item.id}><td className="px-6 py-4 text-sm text-slate-600">{new Date(item.createdAt).toLocaleString("nl-NL")}</td><td className="px-6 py-4 font-mono text-sm text-slate-700">{item.customerId ?? "—"}</td><td className="px-6 py-4 text-sm text-slate-600">User {item.actorUserId ?? "—"}</td><td className="px-6 py-4"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${item.status === "GESLAAGD" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{item.status}</span></td><td className="px-6 py-4 text-xs text-slate-600"><div>{item.verification.status ?? "—"}</div><div>customer weg: {item.verification.customerAbsent ? "ja" : "nee"} · audit: {item.verification.auditPresent ? "ja" : "nee"}</div></td><td className="px-6 py-4 text-xs text-slate-600">{item.deleted.customer} klant · {item.deleted.properties} woningen · {item.deleted.fileBytes} bestanden{item.blockers.length > 0 && <div className="mt-1 text-amber-700">{item.blockers.join("; ")}</div>}</td></tr>)}</tbody></table></div>}
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-start gap-3">
            <MailCheck className="w-5 h-5 text-brand-blue mt-0.5" />
            <div><h2 className="font-semibold text-brand-heading">Herroepingsverzoeken</h2><p className="text-sm text-slate-500 mt-1">Alleen zichtbaar voor bevoegde beheerders. Een e-mailprobleem maakt het verzoek niet ongeldig.</p></div>
          </div>
          {(data?.revocations ?? []).length === 0 ? <p className="p-6 text-sm text-slate-400">Nog geen herroepingsverzoeken.</p> : <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Referentie</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Ontvangen</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Verwerking</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">E-mail</th><th className="text-left px-6 py-3 text-xs uppercase text-slate-500">Audit</th></tr></thead><tbody className="divide-y divide-slate-100">{((data?.revocations ?? []) as RevocationRow[]).map((item) => { const audit = ((data?.revocationAudits ?? []) as RevocationAuditRow[]).filter((entry) => entry.entityId === item.id); return <tr key={item.id}><td className="px-6 py-4 font-mono text-sm font-semibold text-slate-700">{item.reference}</td><td className="px-6 py-4 text-sm text-slate-600">{new Date(item.receivedAt).toLocaleString("nl-NL")}</td><td className="px-6 py-4"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{item.status}</span></td><td className="px-6 py-4"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${item.emailStatus === "sent" || item.emailStatus === "mocked" ? "bg-emerald-100 text-emerald-700" : item.emailStatus === "failed" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{item.emailStatus}</span>{item.emailError && <p className="mt-1 max-w-xs text-xs text-amber-700">{item.emailError}</p>}</td><td className="px-6 py-4 text-xs text-slate-600"><div>{audit.length} gebeurtenis{audit.length === 1 ? "" : "sen"}</div>{audit.slice(0, 3).map((entry) => <div key={entry.id}>{entry.action} · {new Date(entry.createdAt).toLocaleString("nl-NL")}</div>)}</td></tr>; })}</tbody></table></div>}
        </section>

        <section className="bg-white rounded-2xl border border-red-200 p-6">
          <div className="flex items-start gap-3"><ShieldAlert className="w-5 h-5 text-red-600 mt-0.5" /><div><h2 className="font-semibold text-brand-heading">Superadmin — accountverwijdering</h2><p className="text-sm text-slate-600 mt-1">Eerst alleen een impactcontrole. De productieactie blijft fail-closed totdat provider-, back-up- en releasebewijs aanwezig zijn.</p></div></div>
          <div className="mt-4 flex gap-2 flex-wrap"><input value={erasureEmail} onChange={(event) => { setErasureEmail(event.target.value); setRunErasureDryRun(false); }} placeholder="E-mailadres van account" className="px-3 py-2 rounded-lg border border-slate-200 text-sm min-w-[280px]" /><button type="button" onClick={() => setRunErasureDryRun(true)} disabled={!erasureEmail || erasureDryRun.isFetching} className="px-4 py-2 rounded-full bg-red-700 text-white text-sm font-semibold disabled:opacity-50">{erasureDryRun.isFetching ? "Controleren…" : "Voer dry-run uit"}</button></div>
          {erasureDryRun.error && <p className="mt-3 text-sm text-red-700">{erasureDryRun.error.message}</p>}
          {erasureDryRun.data && <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-4"><p className="text-sm font-semibold text-slate-800">Plan {erasureDryRun.data.planId}</p><p className="text-xs text-slate-600 mt-1">Account: {erasureDryRun.data.user.email} · exclusieve woningen: {erasureDryRun.data.counts.exclusiveProperties} · gedeelde woningen: {erasureDryRun.data.counts.sharedProperties}</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">{Object.entries(erasureDryRun.data.counts).slice(0, 12).map(([key, value]) => <div key={key} className="rounded-lg bg-white border border-slate-100 p-2"><p className="text-[10px] uppercase text-slate-400">{key}</p><p className="font-semibold text-slate-700">{value}</p></div>)}</div><p className="mt-3 text-xs font-semibold text-red-700">Niet uitvoerbaar: {erasureDryRun.data.blocked.join("; ")}</p></div>}
        </section>
      </div>
    </AdminLayout>
  );
}
