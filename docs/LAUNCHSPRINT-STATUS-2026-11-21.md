# Comfortabel — Launchsprint status

**Datum:** 21 november 2026  
**Scope:** prijzen/abonnementen, MATI-punten, betaalarchitectuur, juridische consistentie, registratie, e-mail en livegangvoorbereiding.  
**Omgeving:** geïsoleerde development/preview; geen productiepublicatie, echte betaling, echte klantactivatie of provider-call uitgevoerd.

## Uitkomst per werkpakket

| Werkpakket | Status | Bewijs / concrete uitkomst | Resterende actie |
|---|---|---|---|
| 1. Prijzen en abonnementen | **WERKT** | Canonieke prijzen in `shared/const.ts`: Free €0, Digital €9,95, Basis €49, Plus €89, Premium €129. Pricing-scherm gebruikt dezelfde bron en toont incl. btw per woning. Oude actieve prijsafwijkingen niet aangetroffen. | Voor formele commerciële livegang nog menselijke bevestiging dat deze prijsconfiguratie de bestelflow blijft voeren. |
| 2. Moneybird / Mollie | **BLOKKADE** | Lokale subscription-engine en MockMollie/MockMoneybird zijn eerder bewezen: Sprint 2A 9/9 gericht, volledige suite 431/12, typecheck/build PASS. Er is geen echte Moneybird- of Mollie-adapter, sandboxconfiguratie, webhook-endpoint of providercredential aantoonbaar beschikbaar in deze omgeving. | Manon + Stefan leveren sandboxadministratie, vier product-ID’s, btw-configuratie, checkout-/machtigingsbesluit, webhook-URL/signatuurbeleid en formele sandboxvrijgave. Geen betaalde activatie vóór bevestigde providerbetaling. |
| 3. MATI-punten | **DEELS** | Technische mapping toegevoegd: Free 2, Digital 10, Basis 50, Plus 90, Premium 130 punten per maand. Pricing toont de bundel. Bestaande reserveren/commit/release- en idempotencylaag blijft actief; verbruik is niet opnieuw geactiveerd. Gerichte tests 58/58 PASS; volledige suite 431/12 PASS. | De actuele goedgekeurde voorwaarden v1.3 noemen nog maximaal 10 credits per maand. Manon/CLO moet de tierbundels juridisch bevestigen; daarna documenthash/publicatieversie bijwerken. |
| 4. Privacy en voorwaarden | **DEELS** | Privacy v1.4 en platformvoorwaarden v1.3 zijn als goedgekeurde bron aanwezig; aanbieder, KvK, adres, contactadres, prijzen en btw-formulering zijn consistent met de actieve configuratie. Publicatie- en registratiegate staan bewust dicht. | Publiceer beide documenten pas na bevestiging van de MATI-creditwijziging en het toepasselijke releasebesluit. |
| 5. Account en WoningPaspoort | **DEELS / GEBLOKKEERD voor nieuwe klanten** | Bestaande registratie-, uitnodigings-, autorisatie- en WoningPaspoortlogica is aanwezig en synthetisch getest. Nieuwe registratie en klantactivatie blijven fail-closed; de beperkte synthetische release is geen commerciële opening. | Stefan voert een afzonderlijk vrijgegeven synthetische E2E-proef uit: registratie → claim → dossier → terugkeer → tweede-account-isolatie. Daarna pas besluit over beperkte pilotactivatie. |
| 6. E-mail en veiligheid | **DEELS** | E-mailroute, Resend-integratie, welkomst-/resettemplates en centrale gates bestaan. Security- en privacytests zijn groen. E-mailgate blijft dicht; echte mailboxbezorging is in deze sprint niet bewezen. | Stefan bevestigt afzender/domein, DPA/retentie en gecontroleerd testadres; daarna maximaal één afzonderlijk vrijgegeven smoke test. Back-up- en verwijderbewijs blijft een providerafhankelijk open punt. |
| 7. Mobiele klantreis en livegang | **NIET GETEST / NO-GO** | Responsive UI en Android-bruikbaarheid zijn niet in deze technische run als volledige registratie- en betaalreis gevalideerd. Geen productiepublicatie uitgevoerd. | Team valideert Android + desktop met synthetische accountreis en sandboxbetaling; releasecontrole, rollback en actieve build-ID vastleggen. |

## Technische wijziging in deze sprint

- `shared/credits.ts`: centrale maandbundel per abonnement toegevoegd.
- `server/credits.ts`: maandtoekenning gebruikt de tierbundel.
- `client/src/pages/Pricing.tsx`: MATI-punten per maand zichtbaar op elk pakket.
- `server/credits.test.ts`: tierbundels en periodegedrag vastgelegd.

## Verificatie

- Gerichte pricing/credits/MATI/payment-tests: **58 geslaagd**.
- Volledige suite: **431 geslaagd, 12 overgeslagen** (56 testfiles geslaagd, 3 overgeslagen).
- TypeScript-check: **PASS**.
- Productiebuild: **PASS**; build-info rapporteerde tijdens deze run commit `f9dc221c885707903e19668d38413207f73c38c4`.
- Geen productiegegevens, echte betaalcalls, e-mails, providerwebhooks of gates gewijzigd/geopend.

## CTO-besluit

**NO-GO voor de eerste echte betalende klant.** De codebasis is lokaal stabiel en de subscription-/credit-simulatie is gereed. Commerciële livegang wordt nog verhinderd door het ontbreken van aantoonbare Mollie/Moneybird-sandboxconfiguratie en formele betaalvrijgave, niet-gepubliceerde juridische documenten, de nog niet juridisch afgestemde tier-credittekst, gesloten account/e-mail/AI-gates en het ontbreken van een bewezen mobiele E2E-test.

**Kortste veilige vervolgstap:** leg eerst de provider- en juridische besluiten vast; voer daarna één synthetische sandboxklantreis uit met bevestigde betaling, zonder historische import te openen. 
