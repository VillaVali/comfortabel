import AdminLayout from "../../components/AdminLayout";
import { trpc } from "../../lib/trpc";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock3,
  Loader2,
  Mail,
  MapPin,
  UserRound,
  XCircle,
} from "lucide-react";

type LeadStatus = "new" | "contacted" | "qualified" | "accepted" | "rejected";

const STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Nieuw",
  contacted: "Contact opgenomen",
  qualified: "Beoordeeld",
  accepted: "Goedgekeurd",
  rejected: "Afgewezen",
};

const STATUS_COLORS: Record<LeadStatus, string> = {
  new: "bg-amber-100 text-amber-800",
  contacted: "bg-blue-100 text-blue-800",
  qualified: "bg-indigo-100 text-indigo-800",
  accepted: "bg-emerald-100 text-emerald-800",
  rejected: "bg-slate-100 text-slate-600",
};

function formatDate(value: Date | string | null | undefined) {
  return value ? new Date(value).toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

export default function AdminFounding100Leads() {
  const { data: leads = [], isLoading, refetch } = trpc.founding100Leads.list.useQuery();
  const approve = trpc.founding100Leads.approve.useMutation();
  const reject = trpc.founding100Leads.reject.useMutation();
  const sendInvitation = trpc.founding100Leads.sendInvitation.useMutation();

  const runInvite = async (leadId: number) => {
    try {
      const result = await sendInvitation.mutateAsync({ leadId, origin: window.location.origin });
      if (result.emailSent) toast.success("Uitnodigingsmail verzonden volgens de providerrespons.");
      else toast.error(result.error || "De uitnodigingsmail is niet verzonden. De aanvraag blijft goedgekeurd en kan opnieuw worden geprobeerd.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Uitnodigen is niet gelukt.");
    } finally {
      await refetch();
    }
  };

  const approveAndInvite = async (leadId: number) => {
    try {
      await approve.mutateAsync({ leadId });
      toast.success("Aanvraag goedgekeurd. De uitnodiging wordt nu afzonderlijk verwerkt.");
      await runInvite(leadId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Goedkeuren is niet gelukt.");
      await refetch();
    }
  };

  const rejectLead = async (leadId: number) => {
    const reason = window.prompt("Reden voor afwijzing (wordt intern vastgelegd):", "Niet passend binnen deze toelatingsronde");
    if (!reason) return;
    try {
      await reject.mutateAsync({ leadId, reason });
      toast.success("Aanvraag afgewezen en auditbaar vastgelegd.");
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Afwijzen is niet gelukt.");
    }
  };

  const busy = approve.isPending || reject.isPending || sendInvitation.isPending;

  return (
    <AdminLayout title="Aanvragen WoningPaspoort">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-heading">Handmatige toelating</p>
            <h1 className="text-2xl font-bold text-brand-heading">Aanvragen WoningPaspoort</h1>
            <p className="mt-1 text-sm text-slate-500 max-w-2xl">
              Deze route verwerkt publieke aanvragen. Goedkeuring maakt geen woningclaim en geeft nog geen toegang; de uitnodiging is een afzonderlijke stap.
            </p>
          </div>
          <div className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
            <span className="font-semibold text-slate-900">{leads.length}</span> aanvraag{leads.length === 1 ? "" : "vragen"}
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-slate-400" /></div>
        ) : leads.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Nog geen aanvragen ontvangen.
          </div>
        ) : (
          <div className="space-y-4">
            {leads.map((lead) => {
              const status = lead.status as LeadStatus;
              const invitationSent = Boolean(lead.invitationLastSentAt);
              return (
                <article key={lead.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_COLORS[status] || "bg-slate-100 text-slate-600"}`}>
                          {STATUS_LABELS[status] || status}
                        </span>
                        <span className="text-xs text-slate-400">Aanvraag #{lead.id} · {formatDate(lead.createdAt)}</span>
                      </div>
                      <div className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                        <UserRound className="h-4 w-4 text-slate-400" /> {lead.name}
                      </div>
                      <a className="mt-1 block text-sm text-brand-blue hover:underline" href={`mailto:${lead.email}`}>{lead.email}</a>
                      {lead.phone && <p className="mt-1 text-sm text-slate-500">{lead.phone}</p>}
                      {lead.postalCode && <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-600"><MapPin className="h-4 w-4 text-slate-400" /> {lead.postalCode}</p>}
                      {lead.message && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-600 whitespace-pre-wrap">{lead.message}</p>}
                      <p className="mt-3 text-xs text-slate-500">Marketingtoestemming: <strong>{lead.marketingOptIn ? "ja" : "nee"}</strong></p>
                    </div>

                    <div className="w-full lg:w-72 rounded-xl bg-slate-50 p-4 text-sm">
                      <p className="font-semibold text-slate-700 mb-3">Besluit en toegang</p>
                      <div className="space-y-2 text-xs text-slate-600">
                        <div className="flex items-center gap-2"><CheckCircle2 className={`h-4 w-4 ${status === "accepted" ? "text-emerald-600" : "text-slate-300"}`} /> Aanvraag goedgekeurd: <strong>{status === "accepted" ? "ja" : "nee"}</strong></div>
                        <div className="flex items-center gap-2"><Mail className={`h-4 w-4 ${invitationSent ? "text-emerald-600" : "text-slate-300"}`} /> Uitnodiging verzonden: <strong>{invitationSent ? "ja" : "nee"}</strong></div>
                        <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-slate-300" /> Beslist: {formatDate(lead.decidedAt)}</div>
                        {lead.invitationLastSentAt && <p className="pl-6">Laatste verzending: {formatDate(lead.invitationLastSentAt)}</p>}
                        {lead.invitationError && <p className="pl-6 rounded-md bg-rose-50 p-2 text-rose-700">Verzendfout: {lead.invitationError}</p>}
                        {lead.rejectionReason && <p className="pl-6 rounded-md bg-slate-100 p-2">Afwijsreden: {lead.rejectionReason}</p>}
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    {status !== "accepted" && status !== "rejected" && (
                      <button type="button" disabled={busy} onClick={() => approveAndInvite(lead.id)} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand-blue px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50">
                        {approve.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Goedkeuren en uitnodigen
                      </button>
                    )}
                    {status === "accepted" && !invitationSent && (
                      <button type="button" disabled={busy} onClick={() => runInvite(lead.id)} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-brand-blue px-4 py-2 text-sm font-semibold text-brand-blue transition hover:bg-slate-50 disabled:opacity-50">
                        {sendInvitation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Uitnodiging opnieuw proberen
                      </button>
                    )}
                    {status !== "accepted" && status !== "rejected" && (
                      <button type="button" disabled={busy} onClick={() => rejectLead(lead.id)} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">
                        <XCircle className="h-4 w-4" /> Afwijzen
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
