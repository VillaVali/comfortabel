import { useEffect, useState } from "react";
import { CheckCircle2, Home } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { setPageMetadata } from "@/lib/pageMetadata";
import { CURRENT_LEGAL_FOOTER } from "../../../shared/legalConfig";

export default function Founding100Thanks() {
  const isGeneralSignup = typeof window !== "undefined" && window.location.pathname === "/aanmelden/bedankt";
  const [firstName, setFirstName] = useState("");

  useEffect(() => {
    try {
      const storedFirstName = sessionStorage.getItem("mc_signup_first_name");
      if (storedFirstName) setFirstName(storedFirstName);
    } catch {}
  }, []);
  useEffect(() => {
    trackEvent("founding100_thanks_view");
    setPageMetadata({
      title: isGeneralSignup ? "Dank je wel — MijnComfortabel" : "Dank je wel — Founding 100 pilot | MijnComfortabel",
      description: "Je aanmelding is ontvangen. We nemen spoedig contact met je op.",
      canonicalUrl: isGeneralSignup ? "https://mijncomfortabel.nl/aanmelden/bedankt" : "https://mijncomfortabel.nl/founding-100/bedankt",
    });
  }, [isGeneralSignup]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-cream to-[#f1f5f9] text-brand-heading">
      <header className="border-b border-brand-heading/10 bg-brand-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <a href="/" aria-label="Terug naar MijnComfortabel">
            <span className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-brand-heading">
              <span className="brand-panel flex h-9 w-9 items-center justify-center rounded-full bg-brand-heading text-white">
                <Home className="h-4 w-4" aria-hidden="true" />
              </span>
              Comfortabel
            </span>
          </a>
          <a
            href="/login"
            className="text-sm font-semibold text-brand-heading/70 transition hover:text-brand-heading"
          >
            Inloggen
          </a>
        </div>
      </header>

      <main className="flex items-center justify-center px-5 py-20 sm:py-28">
        <div className="w-full max-w-md text-center">
          <div className="mb-6 flex justify-center">
            <CheckCircle2 className="h-16 w-16 text-[#16a34a] animate-pulse" />
          </div>

          <h1 className="font-display text-4xl font-bold text-brand-heading sm:text-5xl">
            Dank je wel!
          </h1>

          <p className="mt-4 text-lg text-[#475569]">
            {isGeneralSignup
              ? "Bedankt voor je aanmelding bij Comfortabel. We nemen persoonlijk contact met je op om je woonvragen en de volgende stap te bespreken."
              : `${firstName ? `Dank je wel, ${firstName}.` : "Dank je wel."} Je aanmelding voor de Founding 100-pilot is ontvangen.`}
          </p>

          <div className={`${isGeneralSignup ? "mt-6" : "mt-8"} rounded-xl border border-[#e2e8f0] bg-white p-6 shadow-sm`}>
            <p className="text-sm font-semibold text-brand-heading">Wat gebeurt er met je aanvraag?</p>
            <p className="mt-3 text-sm leading-relaxed text-[#475569]">
              We bekijken je aanvraag persoonlijk en nemen contact met je op via de gegevens die je hebt ingevuld. Deze aanvraag maakt geen account aan en geeft nog geen toegang tot een pilot of portaal.
            </p>
          </div>

          <div className="mt-8 space-y-3 rounded-xl bg-[#f8fafc] p-6">
            <h2 className="font-semibold text-brand-heading">
              Wat gebeurt er nu?
            </h2>
            <ol className="space-y-2 text-left text-sm text-[#475569]">
              <li className="flex gap-3">
                <span className="brand-panel flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-brand-heading text-white text-xs font-bold">
                  1
                </span>
                <span>{isGeneralSignup ? "We verwerken je aanmelding" : "We beoordelen je aanmelding"}</span>
              </li>
              <li className="flex gap-3">
                <span className="brand-panel flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-brand-heading text-white text-xs font-bold">
                  2
                </span>
                <span>We nemen contact met je op</span>
              </li>
              <li className="flex gap-3">
                <span className="brand-panel flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-brand-heading text-white text-xs font-bold">
                  3
                </span>
                <span>{isGeneralSignup ? "Je ontvangt na persoonlijke opvolging eventueel een volgende stap" : "We nemen contact op over een eventuele volgende stap"}</span>
              </li>
            </ol>
          </div>

          <p className="mt-8 text-sm text-[#94a3b8]">Gebruik voor vragen het kanaal waarmee je bent uitgenodigd of aangemeld.</p>

          <a
            href="/"
            className="brand-panel mt-8 inline-block rounded-full bg-brand-heading px-6 py-3 font-semibold text-white transition hover:bg-brand-hover"
          >
            Terug naar startpagina
          </a>
        </div>
      </main>

      <footer className="border-t border-brand-heading/10 bg-white py-8 text-center text-sm text-[#94a3b8]">
        <p>{CURRENT_LEGAL_FOOTER}</p>
      </footer>
    </div>
  );
}
