# VV-2026-007 — Functionele acceptatie & releasevoorbereiding

**Datum:** 18 oktober 2026  
**Bronversie:** `feature/intelligent-invoercentrum-sprint-a` · `827fe4f2125e8655c136cf198e18390b5d13279b`  
**Oordeel:** **INTERNE DEMO GEAUTORISEERD — GEEN PILOT- OF PRODUCTIERELEASE**

Deze acceptatie gebruikt uitsluitend synthetische, in-memory testinhoud. Er zijn geen klantgegevens geraadpleegd, accounts geactiveerd, providers aangeroepen, bestanden verwerkt, e-mails verzonden, publicaties uitgevoerd of GitHub-writes gedaan.

## 1. Werkende en aantoonbaar begrensde functies

| Onderdeel | Acceptatie-uitkomst | Bewijs |
|---|---|---|
| Profiel B-route | Server-side uitsluitend voor admin; anoniem `401`, klant/manager `403` | `profileBDemoAccess.test.ts`: 2/2 groen |
| Synthetisch WoningPaspoort | In-memory FEIT / AFLEIDING / ONBEKEND-presentatie werkt zonder dossiermutatie | `profileBDemo.test.ts` |
| Demo-grenzen | `sourceData: none`, `accountCreated: false`, `activePropertyChanged: false`, `providerCalls: 0` | directe fixture-run op 18 oktober |
| Capability-gates | `customer_activation`, `email`, `public_data`, `document_storage`, `ai`, `partner_intake` alle zes dicht | directe fixture-run; 0 externe calls |
| Profiel A-artefact | Strict statische build met exact vier allowlisted bestanden | `pnpm build:profile-a` en `pnpm test:profile-a` groen |
| Profiel A-lokale HTTP-grens | `/` `200`; `/api/health` `404`; `/mijn` `404`; `POST /` `501` | lokale referentieserver op 18 oktober |

De gerichte Profiel-B-acceptatietests zijn volledig groen: **2 testbestanden, 4 tests**. De laatste complete regressiebasis blijft: **294 tests groen**, één bestaande opt-in Resend-providercheck overgeslagen, TypeScript-check en productiebuild groen.

## 2. Volledige synthetische klantreis: feitelijke status

| Stap | Status | Feitelijk gedrag | Niet aanwezig / bewust dicht |
|---|---|---|---|
| Account | Gesimuleerd | Pseudonieme demo-identiteit | Accountcreatie, uitnodiging, e-mail |
| Mijn Huis | Gesimuleerd | Geen adres-, eigenaars- of propertymutatie | Klantactivatie, BAG/PDOK-query |
| WoningPaspoort | Werkt synthetisch | In-memory gegevensstructuur met brononderscheid | Actief woningdossier, openbare brondata |
| YEPI-intake | Gesimuleerd | Deterministische vraagvolgorde | Werkelijke state-machine, invoeropslag, documentanalyse |
| MATI-analyse | Geblokkeerd | Geen modelantwoord en nul providercalls | AI/vision-verwerking |
| Onderhoudsadvies | Gesimuleerd | Niet-beslissend adviesconcept | Serviceverzoek, offerte, planning, partneroverdracht, e-mail |

**Besluit voor Mati nu:** geen autonoom klantbesluit. In deze demo ontbreken gevalideerde woning- en bewonersgegevens; MATI moet dus geblokkeerd blijven. De eerstvolgende veilige YEPI-versie moet Mati uitsluitend laten besluiten: *welke ontbrekende, gerichte intakevraag volgt*, met expliciet onderscheid tussen FEIT, AFLEIDING en ONBEKEND.

## 3. Profiel A: releasegereedheid

Het artefact is **technisch lokaal geaccepteerd als strikt statisch**. Het is **niet publicatiegereed** zolang geen afzonderlijke static-only origin is ingericht en zwart-op-wit de hostheaders, routeblokkades, nul third-party-verkeer, nul cookies en ontbreken van serviceworker/cache op die origin zijn bevestigd.

Niet toegestaan: bediening via de bestaande Express/Vite-app, bestaande MijnComfortabel-origin of een SPA-fallback. Juridische concepten, formulieren, accounts en klantportaalroutes blijven buiten Profiel A.

## 4. Broncode en GitHub-synchronisatie

| Controle | Feitelijke uitkomst |
|---|---|
| Lokale origin | Alleen Manus WebDev S3-opslag; geen GitHub-remote toegevoegd of gewijzigd |
| GitHub repository | `VillaVali/comfortabel` is read-only bereikbaar |
| Beschikbare GitHub-refs | `main` → `9b79a03535402512e1dcb0e616ac82757c286cae`; `feature/founding-100-landing-page` → `4b3c27ab24ef2d7c450f48a8b96417691392a9ab` |
| Gemeenschappelijke basis | Lokale branch en GitHub `main` delen `9b79a035…` als common ancestor |
| Divergentie | Lokaal **92 commits vooruit** op `main`; `main` 0 commits vooruit. Tegenover de Founding-branch: lokaal 92 vooruit, GitHub 2 vooruit |
| Lokale VV-commits op GitHub | `b7ea11a…`, `5b6e4ed…` en `827fe4f…` worden niet door de geadverteerde GitHub-refs aangeboden |
| Schrijfacties | 0: geen remote in de workspace toegevoegd, geen fetch in de workspace, geen merge, push, force-push of branchwijziging |

De vergelijking is uitgevoerd in een tijdelijke, geïsoleerde kloon. Een niet-destructieve synchronisatie kan pas na expliciete menselijke goedkeuring worden voorbereid als nieuwe branch/PR; nooit naar `main` en nooit met force-push.

## 5. Concrete kloof naar een pilot

| Blokkade | Eigenaar | Vereiste actie |
|---|---|---|
| Echte YEPI-intake ontbreekt | Engineering | Lokale/synthetische intake-state-machine en UI bouwen; geen provider, upload of klantrecord |
| Klantaccount en Mijn Huis | Release owner + security | Afzonderlijk vrijgavebesluit voor `customer_activation` en `public_data`, met objectautorisatie en testbewijs |
| MATI en fotobeoordeling | CISO + provider owner | AI-gate dicht houden tot DPA/region/retentie, DPIA, risicobeoordeling en geautoriseerde capability-release bestaan |
| Documenten/foto's | Security + platform owner | Malware/contentvalidatie, server-side objectautorisatie, byte-/back-upverwijderbewijs en storage-attestatie |
| Onderhoudsuitvoering | Operations + partner owner | Geautoriseerde partnerintake, serviceproces, e-mail en contractuele/privacyvrijgave |
| Platformhardening | Platform/security | Managed KMS/secret lifecycle, distributed rate limiting/WAF/IP-allowlist en centrale observability/alerting |
| Profiel A-publicatie | Release owner + hostingbeheer | Separate static-host, header/network black-boxtest en expliciete publicatievrijgave |
| Juridische basis | Manon + CLO | Conceptprivacy/voorwaarden, DPIA en formele releasegoedkeuring |

## 6. Eén eerstvolgende uitvoerbare ontwikkeltaak

**Bouw YEPI als echte, lokale en synthetische intake-state-machine met mobiele UI.**

Scope: een herstartbare vraagvolgorde voor een synthetisch WoningPaspoort, bron-/zekerheidslabel per antwoord, validatie en een volgende-vraagbesluit voor Mati. Expliciet buiten scope: klantactivatie, databasewrites naar klantdossiers, BAG/PDOK, uploads, AI, e-mail, documentopslag en partnerverwerking. Daarmee wordt precies de grootste functionele kloof in Profiel B kleiner zonder één bestaande security- of privacygate te openen.
