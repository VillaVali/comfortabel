# Aanvraagpagina — Comfortabel-huisstijl

Datum: 1 december 2026. Baseline/rollback: `cd24b2a7d8af8ef9980113e3b461d5edea38ef49`.
Branch: `feature/signup-brand-20261201`.

## Wijziging

`/aanmelden` gebruikt nu het bestaande Comfortabel-logo (`/manus-storage/comfortabel-logo_8c90d4c3.png`), dezelfde navy/gouden kleuren als de homepage, een duidelijke witte formulierkaart met gouden verzendknop, compactere secties en een mobiele indeling vanaf 320 px. Op desktop wordt de bestaande aanvraag → beoordeling → uitnodiging uitgelegd in drie stappen. Links naar inloggen, diensten en juridische documenten blijven bereikbaar. De globale zwevende dienstenknop blijft ongewijzigd.

De vijf tekstvelden hebben nu expliciet gekoppelde native labels, passende autocomplete-attributen en zichtbare focusstijlen. De foutmelding heeft `role="alert"`; het formulier vermeldt zijn laadstatus via `aria-busy`. De bestaande impliciete checkboxlabels en alle toestemmingsteksten zijn behouden. Geen nieuwe native `required`- of `maxLength`-regels toegevoegd.

De component bedient ook `/founding-100`; die variant krijgt dezelfde huisstijl, met behoud van de bestaande niet-bindende voorsteltekst en jaarprijzen. De bestaande bedankpagina is niet gewijzigd.

## Functionele grens / API-documentatie

De submitfunctie, state-updater en metadata-/attributie-effecten zijn vergeleken met de baseline en byte-voor-byte gelijk gebleven. `POST /api/founding-100` en zijn payload blijven ongewijzigd: naam, e-mail, telefoon, postcode, bericht, beide verplichte toestemmingen, optionele marketingkeuze, lege `company`-honeypotstate en attributie. Alle toestemmingen starten uitgevinkt. Het formulier blijft een aanvraag, geen directe accountregistratie of activatie.

Succes blijft afhankelijk van een geaccepteerde API-response; daarna schrijft de client de bestaande sessiemarker en navigeert naar de bestaande bedankroute. Deze marker is geen serverbewijs en de bestaande bedankpagina leest hem niet als toegangscontrole; een rechtstreeks geopende bedankpagina bewijst dus geen ontvangen aanvraag. Geen nieuwe claim of guard hierover toegevoegd.

## Database en overige modules

Geen tabellen, migraties, backendroutes, rollen, woningrechten, juridische versies, secrets, flags, e-mail-, AI- of Moneybird-logica gewijzigd. Geen echte aanvraag, mail, account-, provider- of productiedatabasemutatie voor deze releaseproef.

## Acceptatie

- `pnpm check`: PASS.
- `pnpm exec vitest run server/customerExperienceUi.test.ts server/founding100.test.ts server/founding100Route.test.ts server/founding100EmailContent.test.ts`: 4 bestanden, 26 PASS / 0 FAIL / 0 SKIP. Database/provider-runtimevariabelen verwijderd; uitsluitend synthetische mailconfig en mocks. Log: `/home/ubuntu/signup-brand-tests.log`.
- `pnpm exec vitest run server/signupBrandUi.test.ts server/publicWebsiteContract.test.ts`: 2 bestanden, 14 PASS / 0 FAIL / 0 SKIP. Source-only contractcontroles zonder runtime-imports. Log: `/home/ubuntu/signup-brand-ui-contracts.log`.
- `pnpm build`: PASS. Log: `/home/ubuntu/signup-brand-build.log`. Bestaande niet-blokkerende dependency-/bundelwaarschuwingen blijven buiten deze scope.
- `python3 /home/ubuntu/test-signup-brand-browser.py`: 12/12 echte Chromium-scenario's PASS op 1440, 390 en 320 px. Per breedte: logo/layout/labels/navigatie; verplichte validatie en serverfout met veldbehoud; pending/dubbelklik/disabled en gesimuleerde bevestiging; legacy Founding-route. Geen horizontale overflow. Alle API-, externe en muterende requests onderschept; uitsluitend synthetische responses. Bewijs: `/home/ubuntu/signup-brand-browser/results.json`.
- Desktop- en mobiele preview visueel bekeken met het echte bestaande storage-logo. Lokale Chromium-proef gebruikt hetzelfde vooraf opgehaalde merkasset, zodat tijdens interactietests geen externe request nodig is.
- `git diff --check`: PASS. Runtime-secretwaarden in gewijzigde bron: 0 matches.
- Volledige financiële/database-regressies bewust niet herhaald: die code is niet gewijzigd. De 12 browserscenario's zijn UI-proeven, geen nieuwe end-to-end productieopslag- of mailbewijzen.

## Rollback en publicatie

Terugval naar baseline `cd24b2a7d8af8ef9980113e3b461d5edea38ef49` vereist geen datamigratie of configwijziging. Het bestaande project heeft automatische publicatie ingeschakeld; checkpointopslag kan de normale uitrol starten. De werkelijke productieversie wordt na checkpoint apart read-only gecontroleerd; alleen het opslaan van een checkpoint is geen bewijs van livegang.

## Welke beslissing kan Mati nu nemen?

Geen nieuwe AI-beslissing: dit is uitsluitend presentatie en toegankelijkheid. Het datamodel en de voor Mati beschikbare informatie zijn ongewijzigd.
