# Woning Score — gratis toelichtingen en rapportdownload

Datum: 3 december 2026. Werkbranch: `feature/score-report-details-20261203`.

## Directiebesluit en scope

Patrick heeft vastgesteld: de vijf korte toelichtingen zijn gratis; iedere nieuwe, bevestigde rapportdownload kost **4 credits**. Dubbelklikken en opnieuw proberen van dezelfde onvoltooide aanvraag mogen niet dubbel afschrijven. Bestaande MATI-prijzen blijven ongewijzigd.

Installaties, Bouwkundig, Veiligheid, Vocht & Ventilatie en Energie zijn aanklikbare, toetsenbordtoegankelijke onderdelen. Zij tonen het cijfer, de inspectiedatum, aantallen per geregistreerde antwoordstatus en maximaal drie prioritaire bronbevindingen. Urgent gaat vóór aandacht. Vragen en notities komen letterlijk uit de opgeslagen inspectie; ontbrekende informatie wordt niet als gebrek of als veiligheidsbewijs geïnterpreteerd. Een ontbrekende toelichting wordt expliciet gemeld. Er is geen nieuwe AI-beoordeling en geen externe AI-aanroep.

## Eén bron voor score, toelichting en PDF

Het woningoverzicht gebruikt de laatste **afgeronde** inspectie uit de bestaande datumgesorteerde lijst. Een nieuwere conceptinspectie mag de bron niet vervangen. De toelichting vraagt items op voor exact dat inspectie-ID; de rapportbevestiging gebruikt hetzelfde woning- en inspectie-ID.

De server bindt de bevestiging via canonieke JSON en SHA-256 aan het publiek exporteerbare bronsnapshot: woning-/inspectie-ID, inspectiedatum, bijgewerkt-tijdstip, rapporttitel, scores, inspectieklasse, samenvatting en alle geselecteerde items. Gewijzigde broninformatie wordt vóór rendering en afschrijving geweigerd; de gebruiker moet de nieuwe versie controleren en opnieuw bevestigen.

**Belangrijke inhoudsgrens:** de nieuwe echte PDF is een gereconstrueerde export van de opgeslagen inspectiegegevens, niet automatisch het oorspronkelijke geüploade of gearchiveerde rapport. Zij bevat alle opgeslagen vragen, antwoorden, notities, scores op 100, klasse en samenvatting. Originele bijlagen, foto's en later geregistreerde onderhoudsacties zijn niet automatisch inbegrepen. Interne inspectienotities en de privé-URL van een oorspronkelijke PDF worden niet geëxporteerd. Deze grens wordt zowel in de bevestiging als in de PDF vermeld.

## Autorisatie en credits

Beide nieuwe endpoints vereisen een ingelogde actieve gebruiker, bestaande woningtoegang, een afgeronde bijbehorende inspectie, de bestaande woningvalidatie- en score-entitlementregels en de bestaande bescherming van legacy/synthetische inspectieworkflows. Pending/revoked membership is geen toegang. Er wordt geen nieuwe gate geopend.

`PLAN_FEATURES.free.comfortabelScore` stond reeds op true en is niet gewijzigd. Daarom blijven gratis accounts met een gevalideerde woning en opgeslagen inspectie de gratis toelichtingen zien. Zij mogen net als Digitaal een rapport kopen wanneer voldoende credits beschikbaar zijn. De oude jaarlijkse-abonnementsrapportgate is geen aanvullende eis voor deze expliciet met credits betaalde export.

De browser toont kosten en saldo en vraagt expliciet bevestiging. Een synchrone ref blokkeert dubbelklikken. Een UUID blijft behouden tijdens een incomplete aanvraag en het opnieuw openen van dezelfde dialog in dezelfde gemounte woningpagina. Na een succesvolle download is een volgende bewust bevestigde download een nieuwe aanvraag van 4 credits. Volledige paginavernieuwing/nieuw apparaat valt niet onder het bewaren van een onvoltooide browseraanvraag.

De server bouwt eerst de PDF. Vervolgens wordt het bestaande kredietaccount voorbereid zonder de reeds bekende accounttier te vervangen. De daadwerkelijke afschrijving gebruikt een transactie met account-rowlock en unieke referenceKey voor gebruiker/woning/inspectie/bronhash/UUID. Debet, ledger en kritieke metadata-audit zijn atomair. Dezelfde aanvraag retourneert bij herlevering 0 nieuw afgeschreven credits, ook wanneer het saldo inmiddels onvoldoende is. Een tekort, gewijzigde bron of rendererfout leidt niet tot rapportdebet; een auditfout rolt de volledige debettransactie terug. De bestaande periodieke krediettoekenning kan bij accountvoorbereiding afzonderlijk plaatsvinden.

Een afgebroken HTTP-response na commit kan dus wel een eerste afschrijving hebben; dezelfde aanvraag opnieuw proberen schrijft niet nogmaals af. Een nieuwe afzonderlijk bevestigde aanvraag kost opnieuw 4 credits.

## API-documentatie

- `scoreReports.quote`: beschermde tRPC-query. Input `{ propertyId, inspectionId }`. Output bevat dezelfde IDs, inspectiedatum, `sourceHash`, bronlabel en `price: 4`. De quote maakt geen kredietaccount aan en schrijft niets af.
- `scoreReports.download`: beschermde tRPC-mutation. Input `{ propertyId, inspectionId, sourceHash, requestId: UUID, confirmedCredits: 4 }`. Output `{ base64, filename, mimeType: "application/pdf", creditsCharged, idempotent, sourceHash, propertyId, inspectionId }`.
- Legacy `GET /api/reports/inspectierapport/:propertyId`: controleert authenticatie en woningtoegang en redirect met 303 naar de eigen downloads-tab. Geen PDF-generatie en geen kredietafschrijving op GET. Overige bestaande rapport- en WoningPaspoort-exporten zijn niet aangepast.

## Database-overzicht en operationele grenzen

Geen schemamutatie of productiemigratie nodig. Bestaande tabellen: `properties`, `propertyMembers`, `inspections`, `inspectionItems`, `creditAccounts`, `creditTransactions`, `auditLog`; de bestaande toegangshulpen gebruiken hun huidige relaties. Nieuwe actionType `inspection_report_download` past in de bestaande varchar-kolom. De bestaande unieke referenceKey borgt idempotentie.

Geen wijziging van Moneybird, factuur-/SEPA-/checkoutcontrole, Resend, secrets, accounts, woningen, abonnementen of providerinstellingen. Geen echte betaling, e-mail of rapportdebet tijdens acceptatie. Browserproeven onderscheppen alle API- en externe requests. De databaseproeven gebruiken uitsluitend een nieuwe tijdelijke MariaDB op 127.0.0.1, een gecontroleerde Drizzle-fixture en synthetische A/B-data; de eigen processen, datadir en credentials worden opgeruimd.

## Acceptatiebewijs

De definitieve resultaten worden na de actuele uitvoer hieronder geregistreerd. Niet-uitgevoerde of overgeslagen proeven worden niet als PASS geteld. De twee aanvankelijk mislukte gratis-pakketproeven waren een foutieve aanname van een extra free-denial; de contracttests zijn gecorrigeerd naar de bestaande entitlement en het directiebesluit, zonder de productregels te wijzigen. De eerste browser-leegtest keek voordat de query voltooid was; zij wacht nu op de daadwerkelijk geladen lege status.

## Rollback

Codeherstelpunt vóór deze functie: `7b232adff29eeef9522583ce764ac23d9b4b07b9`. Geen datamigratie terug te draaien. Reeds correct geboekte krediettransacties en auditgegevens blijven behouden; rollback mag deze niet verwijderen. De eerdere code bevat de oude technische rapport-GET, dus een rollback herstelt ook die oude rapportwerking.

## Welke beslissing kan Mati nu nemen?

Mati kan vaststellen welke afgeronde inspectie de score onderbouwt, welke geregistreerde punten urgent/aandacht/onbekend zijn en naar hetzelfde rapport verwijzen. Mati kan op basis van een ontbrekende toelichting geen gebrek uitsluiten of nieuwe reparatieaanbeveling als inspectiefeit presenteren. Deze module geeft geen toestemming om zelfstandig credits af te schrijven.

## Definitieve lokale acceptatie — 3 december 2026, 22:25 UTC

| Groep | Bestanden | PASS | FAIL | SKIP |
| --- | --- | ---: | ---: | ---: |
| Brede DB-vrije regressie | 74 geslaagd, 7 volledig overgeslagen; 81 totaal | 1223 | 0 | 84 |
| Echte rapportintegratie op wegwerp-MariaDB | 1 uitgevoerd | 25 | 0 | 0 |
| Browseracceptatie, Chromium | 12 scenario's op 1440/390/320 px | 12 | 0 | 0 |

Van de 84 DB-vrije skips zijn 24 de nieuwe opt-in rapportdatabaseproeven die apart daadwerkelijk zijn uitgevoerd; de overige 60 zijn bestaande opt-in/DB-/credential-/runtimeproeven. Dertien bestaande verplichte DB-bestanden zijn expliciet buiten de DB-vrije run gehouden en worden niet als getest of PASS gepresenteerd. De categoriehelper heeft 39 gerichte PASS-tests, opgenomen in de brede regressie; PDF/hash heeft 3 PASS-tests en UI-contracten 6 PASS-tests, eveneens daarin opgenomen.

Commands: `python3 /home/ubuntu/native-unit-regression.py`; `python3 /home/ubuntu/score-report-db-test-runner.py` (intern `pnpm exec vitest run --config vitest.config.ts server/scoreReport.integration.test.ts --reporter=verbose`); `python3 /home/ubuntu/test-score-report-browser.py`; `pnpm check`; `pnpm build`; `git diff --check`.

TypeScript, productiebuild en diffcheck: PASS. Runtime-secretmatches in alle 16 releasebestanden: 0; ongewenste configuratiebestanden: 0. Geen schemamutatie, provideractie of productie-DB-write.

NEG-01 uitgevoerd vóór database-initialisatie en vóór netwerkverbinding: PASS. Echte MariaDB op 127.0.0.1:3308, uitsluitend synthetische A/B-data, actuele minimale Drizzle-DDL met bestaande foreign keys. Service, DB-helper en kredietaccounthelper niet vervangen door mocks. Gelijktijdige identieke aanvragen: één debet; responseverlies en herlevering: geen tweede debet; echte kritieke-auditfout: volledige rollback. PDF tekst geëxtraheerd met `pdftotext`: opgeslagen bron aanwezig, interne/andere-woninginformatie afwezig. Eigen database-PID gestopt, datadir en tijdelijke credentials verwijderd, listener 3308 gesloten, eigen HTTP-fixture gesloten. Bronhashes voor en na uitvoering identiek. Details: `/home/ubuntu/score-report-db-test-report.json` en `/home/ubuntu/score-report-db-test.log`.

Browser: alle vijf categorieën op drie breedtes, kostenvrije opening, expliciete bevestiging, dubbelklik, onvoldoende saldo, fout/retry met dezelfde UUID, gewijzigde bron, ontbrekende bevindingen, bestaand gratis entitlement en validatieblokkade. Alle API-/externe requests onderschept; geen echte aanvraag of kredietmutatie. De synthetische browser-PDF toetst de downloadinteractie; de echte PDF-inhoud is afzonderlijk door de unit- en databaseproeven bewezen.
