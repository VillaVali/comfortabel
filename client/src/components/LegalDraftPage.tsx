import { ArrowLeft, Building2, CheckCircle2, Download, ShieldAlert, type LucideIcon } from "lucide-react";
import { useEffect } from "react";
import { Link } from "wouter";
import { setPageMetadata } from "@/lib/pageMetadata";
import {
  CURRENT_LEGAL_CONFIGURATION,
  CURRENT_LEGAL_FOOTER,
  LEGAL_DOCUMENT_DRAFTS,
  type LegalDocumentKey,
} from "../../../shared/legalConfig";

export function LegalDraftPage({ documentKey, Icon, otherRoute, otherLabel }: {
  documentKey: LegalDocumentKey;
  Icon: LucideIcon;
  otherRoute: "/privacy" | "/algemene-voorwaarden";
  otherLabel: string;
}) {
  const document = LEGAL_DOCUMENT_DRAFTS[documentKey];
  const isPublished = document.approvalState === "approved" && document.publicationState === "published";
  const approvedButUnpublished = document.approvalState === "approved" && document.publicationState === "not_published";
  const readyForPublication = approvedButUnpublished;

  useEffect(() => {
    const isTerms = documentKey === "platform_terms";
    setPageMetadata({
      title: isTerms ? "Algemene voorwaarden | Comfortabel" : "Privacyverklaring | Comfortabel",
      description: isTerms
        ? "Algemene voorwaarden van Comfortabel voor Zorgeloos Wonen en MijnComfortabel."
        : "Privacyverklaring van Comfortabel voor Zorgeloos Wonen en MijnComfortabel.",
      canonicalUrl: isTerms
        ? "https://mijncomfortabel.nl/algemene-voorwaarden"
        : "https://mijncomfortabel.nl/privacy",
    });
  }, [documentKey]);

  return (
    <div className="min-h-screen bg-brand-cream text-brand-text">
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-4 px-4 py-4">
          <Link href="/" className="flex items-center gap-2 text-brand-heading transition hover:text-brand-hover">
            <Building2 className="h-6 w-6 text-brand-heading" />
            <span className="text-lg font-bold">{CURRENT_LEGAL_CONFIGURATION.brand.productName}</span>
          </Link>
          <span className="text-gray-300">|</span>
          <span className="text-sm text-gray-500">{document.title}</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10">
        <article className="rounded-[1.25rem] bg-white p-8 shadow-sm md:p-12">
          <div className={`mb-8 rounded-xl border p-4 ${readyForPublication ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`} role="status">
            <div className="flex items-start gap-3">
              {isPublished || readyForPublication ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />}
              <div>
                <p className="font-semibold">{isPublished ? "Gepubliceerd" : readyForPublication ? "Goedgekeurd — nog niet gepubliceerd" : "Concept — niet gepubliceerd"}</p>
                <p className="mt-1 text-sm leading-relaxed">
                  Dit is versie {document.version}. {isPublished ? `Deze tekst is inhoudelijk goedgekeurd${document.approvalRecordedBy ? ` door ${document.approvalRecordedBy}` : ""}${document.approvalRecordedAt ? ` op ${document.approvalRecordedAt}` : ""} en publiek beschikbaar. Dit opent geen registratie- of andere capabilitygate.` : readyForPublication ? "De tekst is inhoudelijk goedgekeurd, maar publicatie is nog niet aantoonbaar afgerond." : "Deze tekst is nog niet formeel goedgekeurd en is niet gereed voor publicatie."}
                </p>
              </div>
            </div>
          </div>

          <div className="mb-8 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-light">
              <Icon className="h-6 w-6 text-brand-heading" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-brand-heading">{document.title}</h1>
              <p className="text-sm text-gray-500">Versie: {document.version} · Status: {isPublished ? "gepubliceerd" : readyForPublication ? "goedgekeurd, nog niet gepubliceerd" : "concept, niet gepubliceerd"}</p>
            </div>
          </div>

          {document.downloadPath && (
            <div className="mb-8 flex flex-col gap-3 rounded-[1.25rem] border border-brand-light bg-brand-light/40 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-brand-heading">Download de definitieve PDF</p>
                <p className="mt-1 text-xs text-gray-600">Byte-identieke export van de goedgekeurde Drive-bron.</p>
              </div>
              <a href={document.downloadPath} download className="brand-panel inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-brand-deep px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2">
                <Download className="h-4 w-4" /> PDF downloaden
              </a>
            </div>
          )}

          <section className="space-y-4 text-sm leading-relaxed text-brand-text">
            <p>
              <strong>{CURRENT_LEGAL_CONFIGURATION.brand.productName}</strong> is een product van het merk {CURRENT_LEGAL_CONFIGURATION.brand.displayName}, dat momenteel wordt geëxploiteerd door <strong>{CURRENT_LEGAL_CONFIGURATION.legalEntity.legalName}</strong> (KvK {CURRENT_LEGAL_CONFIGURATION.legalEntity.chamberOfCommerceNumber}).
            </p>
            {document.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>

          <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-gray-100 pt-8 sm:flex-row">
            <Link href="/" className="inline-flex items-center gap-2 text-sm text-brand-text transition hover:text-brand-heading">
              <ArrowLeft className="h-4 w-4" />
              Terug naar homepage
            </Link>
            <Link href={otherRoute} className="text-sm text-brand-heading hover:underline">
              {otherLabel} →
            </Link>
            <Link href="/herroepen" className="text-sm font-semibold text-brand-heading hover:underline">
              Herroepingsformulier →
            </Link>
          </div>
        </article>
      </main>

      <footer className="pb-8 text-center text-xs text-gray-400">{CURRENT_LEGAL_FOOTER} · voorwaarden: {LEGAL_DOCUMENT_DRAFTS.platform_terms.publicationState === "published" ? "gepubliceerd" : "niet gepubliceerd"} · privacy: {LEGAL_DOCUMENT_DRAFTS.privacy.publicationState === "published" ? "gepubliceerd" : "niet gepubliceerd"}</footer>
    </div>
  );
}
