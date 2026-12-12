# Profiel B — interne synthetische klantreisdemo

**Datum:** 18 oktober 2026  
**Route:** `/admin/keten-demo`  
**Toegang:** uitsluitend `adminProcedure` server-side; geen productie- of klantgebruik.

## Doel en harde grens

Deze route demonstreert de beoogde klantreis **Account → Mijn Huis → WoningPaspoort → YEPI-intake → MATI-analyse → Onderhoudsadvies** zonder klantgegevens, database-write, upload, e-mail, notificatie, provider-call, AI-model, partneroverdracht of publicatie.

De fixture staat uitsluitend in `server/profileBDemo.ts`. De query leest geen database en roept geen storage-, audit-, notification- of providerfunctie aan. De bestaande Invoercentrum-flow is nadrukkelijk niet hergebruikt, omdat die — terecht — synthetische testdata en auditregels wegschrijft.

## Status per stap

| Stap | Status | Werkelijk gedrag |
|---|---|---|
| Account | Gesimuleerd | Pseudonieme demo-identiteit; `accounts aangemaakt: 0`. |
| Mijn Huis | Gesimuleerd | Geen adres, eigenaar, property of publieke bronquery. |
| WoningPaspoort | Werkt synthetisch | In-memory FEIT/AFLEIDING/ONBEKEND-structuur; geen actieve dossierwijziging. |
| YEPI-intake | Gesimuleerd | Deterministische vraagvolgorde. YEPI bestaat nog niet als productfeature. |
| MATI-analyse | Geblokkeerd | Geen modelantwoord; `providercall: 0`; AI-gate is dicht. |
| Onderhoudsadvies | Gesimuleerd | Niet-beslissend adviesconcept; geen offerte, boeking, serviceverzoek of partneroverdracht. |

## Aantoonbare grenzen

- Alleen `admin` kan de serverquery uitvoeren; anoniem geeft `401`, klant en manager `403`.
- De demo retourneert `sourceData: none`, `accountCreated: false`, `activePropertyChanged: false` en `providerCalls: 0`.
- Alle benodigde capabilities blijven dicht: klantactivatie, e-mail, openbare data, documentopslag, AI en partnerintake.
- De zichtbaarheid in de adminnavigatie is alleen UX; de daadwerkelijke grens is server-side `adminProcedure`.
- De demo-inhoud is DB-vrij, maar de bestaande applicatiesessie voor adminautorisatie is vanzelfsprekend sessie-/databaseafhankelijk. Voor een volledig infrastructuur-onafhankelijke B-demo zou een aparte interne static deployment achter SSO/reverse proxy nodig zijn.

## Niet aanwezige koppelingen

- YEPI als echte intakecoach/state-machine;
- geautoriseerde publieke-data- of BAG/PDOK-verrijking;
- vrijgegeven MATI-tekst- of fotoanalyse;
- AI-naar-onderhoud-automatisering;
- externe service fulfillment, offerte, planning of vakmankoppeling.

De route is daarom alleen geschikt als interne productdemo van de geplande keten, niet als bewijs van operationele klantfunctionaliteit.
