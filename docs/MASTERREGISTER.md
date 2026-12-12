# MASTERREGISTER — Comfortabel juridische synchronisatie v1.7

Bijgewerkt: 27 november 2026 — TASK 03 Commercial Unlock lokaal verwerkt; productie-gates blijven gesloten

## Privacyverklaring

- Document: Privacyverklaring Comfortabel®
- Versie: `privacy-1.7-2026-11-27`
- Canonieke Markdown-SHA-256: `4becdb402addb15974c64162f51baebf57eaa9983418421b421dd9b26e92c594`
- Besluit: `COMF-PRIV-2026-001`
- Formele goedkeuring: `APPROVED / VERIFIED`
- Bevoegde bestuurder: Manon Sibie
- Besluitdatum: 27 november 2026
- Publicatiestatus: `published`
- Publicatiedatum: `27 november 2026`
- Ingangsdatum: `27 november 2026`
- Productiecheckpoint: `1a0ed5fc3f3e52b180d2ffca1ad00e3035d02dc1`
- Live server bundle SHA-256: `994c7c399b7d1480bc0f8d09db0f0bd8fa3a7dbde1c953b766a63501871b8056`

## Algemene voorwaarden

- Versie: `consumer-terms-2026-11-25-v1.3`
- Status: `published` in de releasebaseline
- Inhoudshash: `a50ebe3c508757e702c3f1f2a5fba8ad8c5c6704b38df48eba47fb5ff27e1a1d`
- PDF-hash: `bdd600daf0e5ca475b0ee1c30f7a8c7f11cd6f809a9df302263492339671c32f`

## Commerciële synchronisatie

- WoningPaspoort: gratis, aanvraag met handmatige beoordeling.
- Nulmeting: €99 eenmalig; betaalroute blijft gesloten.
- Digitaal: €9,95 per maand; `Binnenkort beschikbaar`.
- Basis: €49 per maand; `Binnenkort beschikbaar`.
- Plus: €89 per maand; `Binnenkort beschikbaar`.
- Premium: €129 per maand; `Binnenkort beschikbaar`.
- MATI: digitale huisvriend; technische AI-gate blijft afzonderlijk beheersbaar.
- YEPI: actieve digitale intakespecialist in de goedgekeurde privacytekst.
- Zorgeloos Wonen: particuliere propositie.
- Zorgeloos Ondernemen: zakelijke propositie.

## Publicatiecontrole — TASK 01 afgerond
- Canonieke live URL: `https://comfortabel.manus.space`
- Publiek domein: `https://mijncomfortabel.nl` geeft HTTPS 301 naar de canonieke live URL.
- Officiële projectalias: `https://mijncomfort-a8mtknzo.manus.space`.
- Productiecommit: `1a0ed5fc3f3e52b180d2ffca1ad00e3035d02dc1`.
- Privacyroute: v1.7, status `gepubliceerd`, besluit `COMF-PRIV-2026-001`.
- Algemene voorwaarden: v1.3, status `gepubliceerd`.
- PDF-downloads, aanvraagroute, juridische footerlinks, foutpagina en mobiele layout: PASS.
- Registratie, AI, e-mail, betalingen, incasso en webhooks blijven afzonderlijke gesloten capability-gates.
- Concrete blokkades: geen.
Dit pakket bevat geen klantgegevens, secrets, API-sleutels, interne EML-bijlage of historische ZIP.


## Commerciële release — TASK 02 Commercial Release 1.0
- Beoordelingsdatum: `27 november 2026`. Baseline blijft productiecommit `1a0ed5fc3f3e52b180d2ffca1ad00e3035d02dc1`.
- WoningPaspoort gratis: **NO-GO voor commerciële activatie** zolang invite-only accountactivatie, e-mailbezorging en gegevensisolatie niet productie-aantoonbaar zijn.
- Comfortabel Digitaal €9,95/mnd: **NO-GO**; Moneybird-binding/webhook/idempotentie zijn alleen synthetisch bewezen en checkout/provider/AI/e-mail/opzegging/herroeping zijn niet vrijgegeven.
- Nulmeting €99: **NO-GO voor online verkoop; aanvraagroute beschikbaar**. Directe Moneybird-betaallinks verwijderd uit onboarding en woningdossier; betaling mag pas na werkgebied-, capaciteits- en WoningPaspoort-controle.
- Basis/Plus/Premium: uitsluitend aanvraag; geen automatische checkout, incasso of activatie.
- Founders Club: uitsluitend voorbereide, niet-bindende propositie op aanvraag; €588 / €1.068 / €1.548 per jaar; geen vooruitbetaling.
- Gerichte commerciële wijzigingstests: typecheck PASS; 9/9 gerichte tests PASS.
- Detailbewijs: `docs/COMMERCIAL-RELEASE-TASK-02-20261127.md`. Stefan-synchronisatie: `docs/COMMERCIAL-SYNC-STEFAN-TASK-02-20261127.md`.

## Commerciële release — TASK 03 Commercial Unlock

- Beoordelingsdatum: `27 november 2026`; code-baseline blijft checkpoint `61e52e2c` totdat een nieuw checkpoint wordt opgeslagen.
- Lokale subscriptions-uitbreiding: klant kan abonnementen uitsluitend van het eigen account zien en een idempotent opzegverzoek indienen; het verzoek wijzigt geen entitlement, factuur of providerstatus.
- Klantgerichte tekst maakt expliciet dat providerafhandeling en definitieve stopzetting afzonderlijk moeten worden bevestigd.
- WoningPaspoort: **NO-GO**; `email` en `customer_activation` blijven gesloten.
- Comfortabel Digitaal €9,95/mnd: **NO-GO**; echte Moneybirdconfiguratie, betaalprovider/SEPA-incasso, testbetaling, provider-cancellation en AI/e-mailvrijgave ontbreken.
- Nulmeting €99: **NO-GO voor online verkoop; aanvraagroute blijft beschikbaar**; capaciteit, order/payment-webhook, bevestiging en afspraakautomatisering zijn niet productie-aantoonbaar.
- Basis/Plus/Premium: aanvraag-only. Founders Club: voorbereid, niet-bindend, geen vooruitbetaling.
- `pnpm check`: PASS; gerichte TASK 03-tests: **22/22 PASS**.
- Detailbewijs: `docs/COMMERCIAL-RELEASE-TASK-03-20261127.md`.
- Nieuwe checkpoint/publicatie: niet aangemaakt; externe providerbevestiging en bevoegde echte testbetaling ontbreken.
