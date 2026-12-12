import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, Mail, MapPin, ShieldCheck } from "lucide-react";
import { isValidDutchPostalCode, isValidHouseNumber } from "../../../../shared/addressValidation";
import type { LandingPageDefinition } from "../../../../shared/landingPages";
import {
  findActivationAddress, requestActivation, newAcquisitionId, trackAcquisitionEvent,
  type ActivationConfig, type ActivationMode, type AddressResult, type CampaignContext,
} from "../../lib/acquisition";
import { landingText, MetricoolFrame } from "./LandingShell";

const inputStyle = "mt-1.5 min-h-11 w-full rounded-xl border border-brand-blue/25 bg-white px-3 py-2.5 text-base text-brand-text outline-none placeholder:text-slate-400 focus:border-brand-heading focus:ring-2 focus:ring-brand-blue/20 disabled:bg-slate-50";
const primaryStyle = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-blue px-5 py-3 text-sm sm:text-base font-bold text-white transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60";
const blankResident = { firstName: "", lastName: "", email: "", termsAccepted: false, followupConsent: false, residentConsent: false, honeypot: "" };

export default function ActivationForm({ page, config, context, mode = "self_service", autoFocus = false }: {
  page: LandingPageDefinition; config: ActivationConfig; context: CampaignContext; mode?: ActivationMode; autoFocus?: boolean;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [addressInput, setAddressInput] = useState({ postalCode: "", houseNumber: "", addition: "" });
  const [address, setAddress] = useState<AddressResult | null>(null);
  const [resident, setResident] = useState({ ...blankResident });
  const [analyticsConsent, setAnalyticsConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState({ postalCode: false, houseNumber: false });
  const [funnelId, setFunnelId] = useState("");
  const requestKey = useRef("");
  const startedAt = useRef(0);
  const started = useRef(false);
  const sentEvents = useRef(new Set<string>());
  const titleRef = useRef<HTMLHeadingElement>(null);
  const postalRef = useRef<HTMLInputElement>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const content = landingText(page);
  const field = (name: "postalCode" | "houseNumber" | "houseNumberAddition" | "email" | "firstName" | "lastName") => page.form.fields.find(candidate => candidate.name === name);

  useEffect(() => { setFunnelId(newAcquisitionId()); requestKey.current = newAcquisitionId(); startedAt.current = Date.now(); }, []);
  useEffect(() => { if (step !== 1) titleRef.current?.focus(); }, [step]);
  useEffect(() => {
    if (!autoFocus || typeof window === "undefined" || !window.matchMedia("(min-width: 768px)").matches) return;
    const frame = window.requestAnimationFrame(() => postalRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [autoFocus]);
  useEffect(() => {
    if (!autoFocus || step !== 2 || typeof window === "undefined" || window.matchMedia("(min-width: 768px)").matches) return;
    const frame = window.requestAnimationFrame(() => firstNameRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [autoFocus, step]);
  const sendEvent = (event: "landing_page_view" | "activation_started" | "address_found") => {
    if (!analyticsConsent || !funnelId || sentEvents.current.has(event)) return;
    sentEvents.current.add(event);
    void trackAcquisitionEvent(event, context, funnelId, true);
  };
  useEffect(() => {
    if (!analyticsConsent) return;
    sendEvent("landing_page_view");
    if (started.current) sendEvent("activation_started");
    if (address) sendEvent("address_found");
  }, [analyticsConsent, funnelId, address]);
  const markStarted = () => { if (!started.current) { started.current = true; sendEvent("activation_started"); } };
  const changeAddress = (key: keyof typeof addressInput, value: string) => {
    markStarted(); setAddressInput(current => ({ ...current, [key]: value })); setAddress(null); setError("");
  };
  const wipe = () => { setAddressInput({ postalCode: "", houseNumber: "", addition: "" }); setAddress(null); setResident({ ...blankResident }); requestKey.current = ""; startedAt.current = 0; setFunnelId(""); setAnalyticsConsent(false); };
  const restart = () => {
    wipe(); setFunnelId(newAcquisitionId()); requestKey.current = newAcquisitionId(); startedAt.current = Date.now();
    started.current = false; sentEvents.current.clear(); setTouched({ postalCode: false, houseNumber: false }); setError(""); setStep(1);
  };
  const handleAddress = async (event: React.FormEvent) => {
    event.preventDefault(); setError(""); setTouched({ postalCode: true, houseNumber: true }); markStarted();
    if (!isValidDutchPostalCode(addressInput.postalCode) || !isValidHouseNumber(addressInput.houseNumber)) { setError("Controleer je postcode en huisnummer."); return; }
    setBusy(true);
    try {
      const result = await findActivationAddress({ postalCode: addressInput.postalCode.replace(/\s/g, "").toUpperCase(), houseNumber: addressInput.houseNumber.trim(), addition: addressInput.addition.trim() });
      if (!result.addressToken || !result.address?.displayName) throw new Error("Het adres kon niet worden bevestigd. Controleer je invoer.");
      setAddress(result); sendEvent("address_found"); setStep(2);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Adrescontrole is tijdelijk niet beschikbaar."); }
    finally { setBusy(false); }
  };
  const handleResident = async (event: React.FormEvent) => {
    event.preventDefault(); setError("");
    if (!address || !funnelId || !requestKey.current) { setError("Controleer eerst opnieuw je adres."); setStep(1); return; }
    if (!resident.firstName.trim() || !resident.lastName.trim()) { setError("Vul je voornaam en achternaam in."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resident.email.trim())) { setError("Vul een geldig e-mailadres in."); return; }
    if (!resident.termsAccepted) { setError("Accepteer de platformvoorwaarden om verder te gaan."); return; }
    if (mode === "assisted" && !resident.residentConsent) { setError("Bevestig eerst de toestemming van de bewoner voor deze begeleide aanvraag."); return; }
    setBusy(true);
    try {
      await requestActivation({ addressToken: address.addressToken, firstName: resident.firstName.trim(), lastName: resident.lastName.trim(), email: resident.email.trim(), termsAccepted: resident.termsAccepted, privacyVersion: config.privacyVersion, termsVersion: config.termsVersion, followupConsent: resident.followupConsent, ...(mode === "assisted" ? { residentConsent: resident.residentConsent } : {}), campaignId: context.campaignId, pageSlug: context.pageSlug, funnelId, requestKey: requestKey.current, mode, honeypot: resident.honeypot, startedAt: startedAt.current, analyticsConsent });
      wipe(); setStep(3);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Je aanvraag kon niet worden verwerkt. Probeer het opnieuw."); }
    finally { setBusy(false); }
  };

  return <div className="rounded-[20px] border border-brand-blue/15 border-t-4 border-t-brand-blue bg-white p-5 shadow-lg shadow-black/5 sm:p-7" aria-busy={busy}>
    <ol aria-label="Activatiestappen" className="mb-5 flex gap-2">
      {["Adres", "Bewoner", "Bevestigen"].map((label, index) => <li key={label} aria-current={step === index + 1 ? "step" : undefined} className={`flex flex-1 items-center gap-1.5 border-b-2 pb-2 text-xs font-semibold ${step >= index + 1 ? "border-brand-blue text-brand-heading" : "border-slate-200 text-slate-500"}`}><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${step >= index + 1 ? "bg-brand-blue text-white" : "bg-slate-100"}`}>{step > index + 1 ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}</span>{label}</li>)}
    </ol>
    <h2 ref={titleRef} tabIndex={-1} id="activation-step-title" className="text-xl font-semibold text-brand-heading outline-none">{step === 1 ? "Begin met jouw woning" : step === 2 ? "Wie woont er op dit adres?" : "Controleer je inbox"}</h2>
    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step === 1 ? "Vul je postcode en huisnummer in. Geen wachtwoord, geen betaalgegevens." : step === 2 ? "We sturen een link waarmee je zelf je e-mailadres bevestigt." : "De aanvraag is ontvangen. Bevestig je e-mailadres via de link in de e-mail. Je WoningPaspoort is nog niet geactiveerd."}</p>
    {config.preview && <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] leading-snug text-amber-900">Test: 1234 AB · huisnummer vanaf 1 · toevoeging A/B. Alleen @synthetisch.invalid; geen echte e-mails.</p>}
    {step === 1 && <form onSubmit={handleAddress} aria-labelledby="activation-step-title" className="mt-4 space-y-4">
      <div className="grid grid-cols-[1.35fr_1fr] gap-3">
        <div><label htmlFor="activation-postcode" className="text-sm font-semibold">{field("postalCode")?.label ?? "Postcode"}</label><input ref={postalRef} id="activation-postcode" name="postalCode" autoComplete={field("postalCode")?.autocomplete} autoCapitalize="characters" spellCheck={false} maxLength={7} value={addressInput.postalCode} onChange={event => changeAddress("postalCode", event.target.value.toUpperCase())} onBlur={() => setTouched(current => ({ ...current, postalCode: true }))} placeholder="1234 AB" required={field("postalCode")?.required ?? true} disabled={busy} aria-invalid={touched.postalCode && !isValidDutchPostalCode(addressInput.postalCode)} aria-describedby={touched.postalCode && !isValidDutchPostalCode(addressInput.postalCode) ? "postcode-error" : undefined} className={inputStyle} />{touched.postalCode && !isValidDutchPostalCode(addressInput.postalCode) && <p id="postcode-error" className="mt-1 text-xs text-red-800">Gebruik een postcode zoals 1234 AB.</p>}</div>
        <div><label htmlFor="activation-number" className="text-sm font-semibold">{field("houseNumber")?.label ?? "Huisnummer"}</label><input id="activation-number" name="houseNumber" inputMode="numeric" pattern="[1-9][0-9]{0,4}" maxLength={5} value={addressInput.houseNumber} onChange={event => changeAddress("houseNumber", event.target.value)} onBlur={() => setTouched(current => ({ ...current, houseNumber: true }))} placeholder="12" required={field("houseNumber")?.required ?? true} disabled={busy} aria-invalid={touched.houseNumber && !isValidHouseNumber(addressInput.houseNumber)} aria-describedby={touched.houseNumber && !isValidHouseNumber(addressInput.houseNumber) ? "number-error" : undefined} className={inputStyle} />{touched.houseNumber && !isValidHouseNumber(addressInput.houseNumber) && <p id="number-error" className="mt-1 text-xs text-red-800">Vul alleen het huisnummer in.</p>}</div>
      </div>
      <div><label htmlFor="activation-addition" className="text-sm font-semibold">{field("houseNumberAddition")?.label ?? "Toevoeging"} <span className="font-normal text-slate-500">(optioneel)</span></label><input id="activation-addition" name="addition" autoComplete={field("houseNumberAddition")?.autocomplete} maxLength={20} value={addressInput.addition} onChange={event => changeAddress("addition", event.target.value)} placeholder="Bijvoorbeeld A of 2" disabled={busy} className={inputStyle} /></div>
      {error && <p role="alert" id="activation-error" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <button type="submit" disabled={busy || !config.enabled || !funnelId} aria-describedby={error ? "activation-error" : undefined} className={primaryStyle}>{busy ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />Adres controleren…</> : <>{content.cta}<ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" /></>}</button>
    </form>}
    {step === 2 && <form onSubmit={handleResident} aria-labelledby="activation-step-title" className="mt-4 space-y-4">
      <div className="flex gap-2 rounded-xl bg-brand-light/20 p-3 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-heading" aria-hidden="true" /><p>{address?.address.displayName}</p></div>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">{(["firstName", "lastName"] as const).map(key => <div key={key}><label htmlFor={`activation-${key}`} className="text-sm font-semibold">{field(key)?.label ?? (key === "firstName" ? "Voornaam" : "Achternaam")}</label><input ref={key === "firstName" ? firstNameRef : undefined} id={`activation-${key}`} name={key} autoComplete={field(key)?.autocomplete} maxLength={100} required={field(key)?.required ?? true} value={resident[key]} onChange={event => setResident(current => ({ ...current, [key]: event.target.value }))} disabled={busy} className={inputStyle} /></div>)}</div>
      <div><label htmlFor="activation-email" className="text-sm font-semibold">{field("email")?.label ?? "E-mailadres"}</label><input id="activation-email" name="email" type="email" inputMode="email" autoComplete={field("email")?.autocomplete} autoCapitalize="none" spellCheck={false} maxLength={320} required={field("email")?.required ?? true} value={resident.email} onChange={event => setResident(current => ({ ...current, email: event.target.value }))} disabled={busy} className={inputStyle} /></div>
      <div className="space-y-2 rounded-xl border border-brand-blue/15 p-3">
        <label className="flex min-h-11 items-start gap-3 py-2"><input type="checkbox" name="termsAccepted" checked={resident.termsAccepted} onChange={event => setResident(current => ({ ...current, termsAccepted: event.target.checked }))} required disabled={busy} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-blue" /><span className="text-xs leading-relaxed">Ik accepteer de <a href="/algemene-voorwaarden" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-heading underline">platformvoorwaarden</a>. De <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-heading underline">privacyverklaring</a> legt uit hoe mijn gegevens worden verwerkt.</span></label>
        <label className="flex min-h-11 items-start gap-3 py-2"><input type="checkbox" name="followupConsent" checked={resident.followupConsent} onChange={event => setResident(current => ({ ...current, followupConsent: event.target.checked }))} disabled={busy} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-blue" /><span className="text-xs leading-relaxed">Ik wil vrijblijvend persoonlijke opvolging over mijn woning. <span className="text-slate-500">Optioneel.</span></span></label>
        {mode === "assisted" && <label className="flex min-h-11 items-start gap-3 py-2"><input type="checkbox" name="residentConsent" checked={resident.residentConsent} onChange={event => setResident(current => ({ ...current, residentConsent: event.target.checked }))} required disabled={busy} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-blue" /><span className="text-xs leading-relaxed">De bewoner heeft toestemming gegeven voor deze begeleide aanvraag en bevestigt zelf het e-mailadres.</span></label>}
      </div>
      <div hidden aria-hidden="true"><label htmlFor="activation-company">Bedrijf</label><input id="activation-company" tabIndex={-1} autoComplete="off" name="honeypot" value={resident.honeypot} onChange={event => setResident(current => ({ ...current, honeypot: event.target.value }))} /></div>
      {error && <p role="alert" id="activation-error" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <button type="submit" disabled={busy} aria-describedby={error ? "activation-error" : undefined} className={primaryStyle}>{busy ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />Aanvraag versturen…</> : <><Mail className="h-4 w-4" aria-hidden="true" />Stuur mijn bevestigingslink</>}</button>
      <button type="button" disabled={busy} onClick={() => { setStep(1); setError(""); }} className="min-h-11 w-full rounded-full text-sm font-semibold text-brand-heading hover:bg-brand-light/20">Terug naar mijn adres</button>
    </form>}
    {step === 3 && <div className="mt-5 space-y-4" role="status"><ShieldCheck className="h-10 w-10 text-brand-heading" aria-hidden="true" /><p className="text-sm leading-relaxed text-slate-600">Na bevestiging wordt gecontroleerd of je toegang krijgt. Bestaat er al een WoningPaspoort? Dan kan je aanvraag eerst in behandeling gaan; bestaande privégegevens blijven afgeschermd.</p><p className="text-xs text-slate-500">Je ingevulde gegevens zijn uit dit formulier verwijderd.</p><button type="button" onClick={restart} className="min-h-11 w-full rounded-full border border-brand-blue/25 px-4 text-sm font-semibold text-brand-heading">{mode === "assisted" ? "Volgende bewoner helpen" : "Een nieuwe aanvraag starten"}</button></div>}
    {step !== 3 && <label className="mt-4 flex min-h-11 items-start gap-3 border-t border-slate-100 pt-3"><input type="checkbox" name="analyticsConsent" checked={analyticsConsent} onChange={event => setAnalyticsConsent(event.target.checked)} disabled={busy} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-blue" /><span className="text-xs leading-relaxed text-slate-500">Ik help Comfortabel deze pagina te verbeteren met beperkte gebruiksmeting, zonder namen, e-mailadressen of woninggegevens. Optioneel en standaard uit; geen trackingcookies.</span></label>}
    <MetricoolFrame analyticsConsent={analyticsConsent} pageSlug={page.slug} />
  </div>;
}
