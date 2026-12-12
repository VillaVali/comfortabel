import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import ClientLayout from "@/components/ClientLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { User, Phone, Mail, Loader2, CheckCircle2, Home, Bot, ClipboardList } from "lucide-react";
import { Link } from "wouter";

type Contact = "email" | "phone" | "none";

/**
 * Persoonlijk profiel — het persoonsgebonden deel van het Eigen Huis Dossier.
 * Dit zijn categorie C-gegevens (eigen contactdata) die de klant zelf vrij mag
 * beheren, in tegenstelling tot de adresgebonden categorie A/B-velden in het
 * WoningPaspoort die via een wijzigverzoek lopen.
 */
export default function ClientProfile() {
  const utils = trpc.useUtils();
  const { data: profile, isLoading } = trpc.passport.myProfile.useQuery();
  const { data: subscriptions, isLoading: subscriptionsLoading } = trpc.subscriptions.listMine.useQuery();

  const [phone, setPhone] = useState("");
  const [preferredContact, setPreferredContact] = useState<Contact>("email");
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (profile) {
      setPhone(profile.phone ?? "");
      setPreferredContact((profile.preferredContact as Contact) ?? "email");
      setMarketingOptIn(Boolean(profile.marketingOptIn));
      setDirty(false);
    }
  }, [profile]);

  const update = trpc.passport.updateMyProfile.useMutation({
    onSuccess: async () => {
      await utils.passport.myProfile.invalidate();
      setDirty(false);
      toast.success("Opgeslagen", { description: "Uw contactgegevens zijn bijgewerkt." });
    },
    onError: (e) => {
      toast.error("Opslaan mislukt", { description: e.message });
    },
  });
  const requestCancellation = trpc.subscriptions.requestCancellation.useMutation({
    onSuccess: async (result) => {
      await utils.subscriptions.listMine.invalidate();
      toast.success(result.requestStatus === "already_received" ? "Uw verzoek staat al geregistreerd" : "Opzegverzoek ontvangen", {
        description: "Comfortabel controleert de providerafhandeling en bevestigt de definitieve stopzetting afzonderlijk.",
      });
    },
    onError: (e) => toast.error("Opzeggen mislukt", { description: e.message }),
  });

  return (
    <ClientLayout title="MijnHuisDossier" backHref="/mijn">
      <div className="max-w-xl mx-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-brand-blue/10 flex items-center justify-center">
                <User className="w-5 h-5 text-brand-blue" />
              </div>
              <div>
                <h2 className="font-semibold text-brand-heading">Uw persoonlijke woningdossier</h2>
                <p className="text-sm text-slate-500">De plek waar Comfortabel onthoudt hoe u woont, communiceert en geholpen wilt worden.</p>
              </div>
            </div>

            <div className="brand-panel rounded-2xl bg-brand-blue p-4 text-white">
              <p className="text-sm font-semibold">Waarom dit dossier bestaat</p>
              <p className="mt-1 text-sm leading-relaxed text-white">Het WoningPaspoort beschrijft uw woning. MijnHuisDossier beschrijft uw persoonlijke context. Samen zorgen ze ervoor dat Mati minder hoeft te vragen en beter advies kan geven.</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { icon: Home, title: "Mijn woning", text: "Gekoppeld aan uw WoningPaspoort." },
                { icon: User, title: "Mijn voorkeuren", text: "Contact en wooncontext die u zelf beheert." },
                { icon: Bot, title: "Mati onthoudt", text: "Alleen wat nodig is voor persoonlijk advies." },
              ].map(({ icon: Icon, title, text }) => (
                <div key={title} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <Icon className="h-4 w-4 text-brand-blue" />
                  <p className="mt-2 text-xs font-semibold text-slate-800">{title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{text}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone" className="flex items-center gap-1.5 text-slate-600">
                <Phone className="w-4 h-4" /> Telefoonnummer
              </Label>
              <Input
                id="phone"
                value={phone}
                placeholder="06 12345678"
                onChange={(e) => { setPhone(e.target.value); setDirty(true); }}
              />
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-4">
              <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-brand-heading" />
              <div>
                <p className="text-sm font-semibold text-slate-700">Wat u hier vastlegt</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">Uw contactgegevens en voorkeuren helpen Comfortabel om onderhoud, vragen en vervolgstappen op de juiste manier met u af te stemmen. U kunt deze gegevens altijd aanpassen.</p>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-1.5 text-slate-600">
                <Mail className="w-4 h-4" /> Voorkeur voor contact
              </Label>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { value: "email", label: "E-mail" },
                  { value: "phone", label: "Telefoon" },
                  { value: "none", label: "Geen" },
                ] as { value: Contact; label: string }[]).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => { setPreferredContact(opt.value); setDirty(true); }}
                    className={`min-h-[44px] rounded-xl border text-sm font-medium transition-colors ${
                      preferredContact === opt.value
                        ? "border-brand-blue bg-brand-blue text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => { setMarketingOptIn(e.target.checked); setDirty(true); }}
                className="mt-1 w-4 h-4 accent-brand-blue"
              />
              <span className="text-sm text-slate-600">
                Ja, ik ontvang graag tips en updates van Comfortabel per e-mail.
              </span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-2">
              {!dirty && profile && (
                <span className="flex items-center gap-1.5 text-sm text-emerald-600">
                  <CheckCircle2 className="w-4 h-4" /> Opgeslagen
                </span>
              )}
              <Button
                disabled={!dirty || update.isPending}
                onClick={() => update.mutate({ phone, preferredContact, marketingOptIn })}
                className="bg-brand-blue hover:bg-brand-hover text-white rounded-full"
              >
                {update.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Wijzigingen opslaan"}
              </Button>
            </div>
          </div>
        )}

        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-brand-heading">Abonnementen</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">U kunt hier een opzegverzoek indienen. Uw toegang blijft ongewijzigd totdat de providerafhandeling afzonderlijk is bevestigd.</p>
          {subscriptionsLoading ? (
            <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
          ) : !subscriptions?.length ? (
            <p className="mt-4 text-sm text-slate-400">Geen betaalde abonnementen gevonden.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {subscriptions.filter((subscription) => subscription.planCode !== "free").map((subscription) => (
                <div key={subscription.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium capitalize text-slate-800">{subscription.planCode}</p>
                      <p className="text-xs text-slate-500">{subscription.street ? `${subscription.street} ${subscription.houseNumber}, ${subscription.city}` : "Accountabonnement"}</p>
                      <p className="mt-1 text-xs text-slate-500">Status: {subscription.status}</p>
                    </div>
                    {(["pending", "active", "past_due"] as string[]).includes(subscription.status) ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={requestCancellation.isPending}
                        onClick={() => requestCancellation.mutate({ subscriptionId: subscription.id })}
                        className="min-h-11 border-red-200 text-red-700 hover:bg-red-50 rounded-full"
                      >
                        {requestCancellation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Opzegverzoek indienen"}
                      </Button>
                    ) : (
                      <span className="text-xs font-medium text-slate-500">Geen actie nodig</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          <p className="font-semibold text-slate-700">Twee gekoppelde lagen</p>
          <p className="mt-1">Het WoningPaspoort bevat adresgebonden feiten en openbare brondata. MijnHuisDossier bevat wat u als bewoner zelf vastlegt. Mati gebruikt beide lagen voor adviezen en informatie.</p>
          <p className="mt-2 text-xs text-slate-500">Officiële woninggegevens zoals adres, oppervlakte en WOZ wijzigt u via het WoningPaspoort en een correctieverzoek.</p>
        </div>
        <Link href="/mijn/privacy" className="mt-4 flex items-center justify-between rounded-[20px] border border-slate-200 bg-white p-4 text-sm font-medium text-brand-blue transition-colors hover:border-brand-blue/40">
          <span>Privacy & gegevensverzoeken</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </ClientLayout>
  );
}
