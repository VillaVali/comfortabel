import { useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, FileKey2, Loader2, LockKeyhole, Shield } from "lucide-react";
import { toast } from "sonner";
import ClientLayout from "@/components/ClientLayout";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

const OPTIONS = [
  { kind: "access", title: "Inzage in mijn gegevens", description: "Registreer een verzoek om inzicht in uw dossiergegevens." },
  { kind: "rectification", title: "Gegevens corrigeren", description: "Registreer een verzoek om onjuiste persoonsgegevens te laten beoordelen." },
  { kind: "restriction", title: "Verwerking beperken", description: "Registreer een verzoek om een verwerking tijdelijk te beperken." },
  { kind: "portability", title: "Gegevensoverdraagbaarheid", description: "Registreer een verzoek om uw gegevens in een overdraagbaar overzicht." },
  { kind: "account_stop", title: "Account direct stoppen", description: "Uw toegang en actieve woningkoppelingen worden direct ingetrokken. Adresgebonden paspoortgeschiedenis blijft behouden." },
  { kind: "erasure", title: "Verwijdering aanvragen", description: "Wordt geregistreerd, maar blijft geblokkeerd totdat byteverwijdering en back-upretentie aantoonbaar zijn gevalideerd." },
] as const;

type Kind = (typeof OPTIONS)[number]["kind"];
type PrivacyRequestSummary = {
  id: number;
  kind: string;
  status: string;
  createdAt: Date | string;
};

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    submitted: "Ingediend",
    identity_verified: "Identiteit geverifieerd",
    in_review: "In beoordeling",
    blocked_storage: "Geblokkeerd: opslagcontrole vereist",
    completed: "Afgerond",
    rejected: "Afgewezen",
    cancelled: "Geannuleerd",
  };
  return labels[status] ?? status;
}

export default function PrivacyRequests() {
  const utils = trpc.useUtils();
  const { data: requests, isLoading } = trpc.privacy.listMine.useQuery();
  const [kind, setKind] = useState<Kind>("access");
  const [note, setNote] = useState("");
  const [acknowledgedStop, setAcknowledgedStop] = useState(false);

  const submit = trpc.privacy.submit.useMutation({
    onSuccess: async (result) => {
      await utils.privacy.listMine.invalidate();
      setNote("");
      setAcknowledgedStop(false);
      toast.success(result.replayed ? "Bestaand verzoek gevonden" : "Privacyverzoek geregistreerd", {
        description: result.status === "blocked_storage"
          ? "Dit verzoek is bewust geblokkeerd totdat de opslagverwijdering aantoonbaar is gevalideerd."
          : "Uw verzoek staat in het beveiligde privacyregister.",
      });
    },
    onError: (error) => toast.error("Registreren mislukt", { description: error.message }),
  });

  const selected = OPTIONS.find((option) => option.kind === kind)!;
  const needsStopAcknowledgement = kind === "account_stop";

  return (
    <ClientLayout title="Privacy & gegevens" backHref="/mijn/profiel">
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="rounded-2xl border border-brand-blue/15 bg-brand-blue/5 p-5">
          <div className="flex gap-3">
            <Shield className="mt-0.5 h-6 w-6 shrink-0 text-brand-blue" />
            <div>
              <h1 className="font-display text-xl font-semibold text-brand-heading">Privacycontact & AVG-verzoeken</h1>
              <p className="mt-1 text-sm leading-6 text-slate-600">U kunt hier een privacyverzoek veilig registreren. Er worden geen documentbytes of inhoud van uw woningdossier in dit register opgeslagen.</p>
              <Link href="/privacy" className="mt-2 inline-block text-sm font-medium text-brand-blue underline underline-offset-2">Bekijk de gepubliceerde privacyverklaring</Link>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-brand-heading">Nieuw verzoek</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {OPTIONS.map((option) => (
              <button
                key={option.kind}
                type="button"
                onClick={() => { setKind(option.kind); setAcknowledgedStop(false); }}
                className={`min-h-[76px] rounded-xl border p-3 text-left transition-colors ${
                  kind === option.kind ? "border-brand-blue bg-brand-blue/5" : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <span className="block text-sm font-semibold text-slate-800">{option.title}</span>
                <span className="mt-1 block text-xs leading-4 text-slate-500">{option.description}</span>
              </button>
            ))}
          </div>

          {kind === "erasure" && (
            <div className="mt-4 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>De aanvraag wordt geregistreerd, maar niet als verwijdering uitgevoerd zolang objectbyteverwijdering en back-upretentie niet formeel zijn gevalideerd.</p>
            </div>
          )}

          {needsStopAcknowledgement && (
            <label className="mt-4 flex cursor-pointer gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
              <input type="checkbox" checked={acknowledgedStop} onChange={(event) => setAcknowledgedStop(event.target.checked)} className="mt-0.5 h-4 w-4 accent-red-700" />
              <span>Ik begrijp dat mijn toegang direct wordt gestopt en actieve woningkoppelingen worden ingetrokken. Dit verwijdert geen adresgebonden paspoortgeschiedenis.</span>
            </label>
          )}

          <div className="mt-4 space-y-2">
            <Label htmlFor="privacy-note">Korte toelichting (optioneel)</Label>
            <Textarea id="privacy-note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Geen gevoelige documentinhoud toevoegen." />
          </div>
          <div className="mt-4 flex justify-end">
            <Button
              disabled={submit.isPending || (needsStopAcknowledgement && !acknowledgedStop)}
              onClick={() => submit.mutate({ kind, note: note || undefined })}
              className="bg-brand-blue text-white hover:bg-brand-hover rounded-full"
            >
              {submit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileKey2 className="h-4 w-4" />}
              Verzoek registreren
            </Button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-brand-heading">Mijn verzoeken</h2>
          {isLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
          ) : !requests?.length ? (
            <p className="py-5 text-sm text-slate-500">Nog geen privacyverzoeken geregistreerd.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {(requests as PrivacyRequestSummary[]).map((request) => (
                <li key={request.id} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{OPTIONS.find((option) => option.kind === request.kind)?.title ?? request.kind}</p>
                    <p className="mt-1 text-xs text-slate-500">{new Date(request.createdAt).toLocaleString("nl-NL")}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{statusLabel(request.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="flex gap-2 px-1 text-xs leading-5 text-slate-500"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />Dit is een case-register met minimale metadata. Het is geen kanaal voor documenten, foto’s of woninginhoud.</p>
      </div>
    </ClientLayout>
  );
}
