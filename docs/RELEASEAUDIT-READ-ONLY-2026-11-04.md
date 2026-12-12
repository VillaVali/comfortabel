# Comfortabel — read-only releaseaudit

**Datum:** 4 november 2026  
**Scope:** uitsluitend controle van de publiek bereikbare domeinen en de gepubliceerde build. Geen formulier verzonden, geen login uitgevoerd, geen code, database, gate, provider, e-mail, betaling, GitHub of deployment gewijzigd.

## Uitkomst

**Releasebesluit: NO-GO voor betaalde verkoop en nieuwe klantactivatie.** De domeinen reageren via HTTPS en de klantomgeving heeft een herkenbare applicatie, maar de publieke custom domain en de Manus-klantomgeving tonen verschillende producten, prijzen en routes. De juridische pagina’s in de klantomgeving zijn zichtbaar als concept en registratie is daar expliciet gepauzeerd. Server-side productieautorisatie, echte login/reset, leadaflevering en rollback zijn in deze read-only audit niet als productiehandeling bewezen.

## Auditmatrix

| Onderdeel | Status | Exact bewijs / waarneming | Minimale vervolgstap |
|---|---|---|---|
| HTTPS, desktoproutes en bereikbaarheid | **PASS beperkt** | `comfortabel.org`, `mijncomfort-a8mtknzo.manus.space` en `comfortabel.manus.space` gaven voor de gecontroleerde routes HTTP 200: `/`, `/abonnementen`, `/aanmelden` of `/starten`, `/privacy`, `/algemene-voorwaarden`, `/login`, `/wachtwoord-vergeten`, `/registreren` en `/api/build-info`. | Kies één canonieke publieke route en controleer mobiel visueel vóór pilot-GO. |
| Eén actuele klantomgeving | **FAIL** | `mijncomfort-a8mtknzo.manus.space` en `comfortabel.manus.space` tonen MijnComfortabel. `comfortabel.org` toont een andere statische/oudere site. Op `comfortabel.org/api/build-info` komt HTML terug, geen build-info JSON. | Productowner beslist welk domein leidend is; verwijder of corrigeer afwijkende CTA-/routeverwijzingen vóór verzamelen van leads. |
| Juiste propositie | **FAIL** | Manus-klantomgeving toont gratis, €9,95, €49, €89 en €129. De custom domain toont Comfortabel Start vanaf €49, Plus vanaf €125, Premium vanaf €250, definitieve prijs na nulmeting en directe prioriteit buiten kantooruren. | Eén inhoudelijk goedgekeurde propositie publiceren; oude prijs- en serviceclaims niet naast de nieuwe tonen. |
| Nulmetingprijs | **FAIL** | Klantomgeving noemt €99 eenmalig; `comfortabel.org/abonnementen` noemt €150, verrekenbaar bij abonnement. | Patrick/Manon kiezen één juridisch/commercieel correcte prijs en scope; daarna pas tekstpatch. |
| Privacy en voorwaarden | **FAIL** | Op de Manus-klantomgeving staat `privacy-draft-2026-10-18-v1` en `platform-terms-draft-2026-10-18-v1`, beide met “concept — niet gepubliceerd”. Op `comfortabel.org/privacy` en `/algemene-voorwaarden` wordt geen juridische tekst aangetroffen; de route valt terug naar navigatie. | Definitieve of beperkt toepasselijke actuele informatie formeel goedkeuren en op de canonieke route plaatsen. |
| Registratie/login/herstel | **FAIL / niet volledig bewezen** | `/login` en `/wachtwoord-vergeten` zijn zichtbaar. `/registreren` meldt: “Nieuwe registratie is tijdelijk gepauzeerd” omdat privacy en voorwaarden niet zijn vrijgegeven. Er is geen account aangemaakt, resetmail gevraagd of echte login uitgevoerd. | Alleen na juridische vrijgave en aparte testbeslissing een synthetische account-/resettest uitvoeren. |
| A-versus-B objectautorisatie | **UNKNOWN productie** | Lokale synthetische tests bewezen isolatie voor de demo; dat is geen productie-evidence. Zonder testaccounts en expliciete productieautorisatie is geen productieobject geopend. | Gecontroleerde productie-/stagingproef met twee synthetische accounts, server-side routes en publieke URL’s; daarna direct opruimen. |
| Leadroute | **FAIL / UNKNOWN aflevering** | `mijncomfort-a8mtknzo.manus.space/aanmelden` bevat een leadformulier. `comfortabel.org/aanmelden` toont geen formulier en valt terug naar de statische navigatie; `/starten` bevat een ander formulier met afwijkende commerciële tekst. Er is geen echte aanvraag verzonden en geen mailboxaflevering bewezen. | Kies één leadroute en voer pas daarna één expliciet vrijgegeven fictieve afleverproef uit. |
| Operationele opvolging | **UNKNOWN** | Patrick/Manon-toegang tot een actuele productielead en feitelijke handmatige opvolging is niet read-only bewezen. | Eigenaar, mailbox en opvolgprocedure aantonen met een synthetische proef. |
| Checkout/betaalde aankoop | **NO-GO** | Er is geen betaalde aankoop uitgevoerd. De audit bewijst geen betaalflow, bedenktijd-/opzegflow of herstel bij betaling. | Betaalde verkoop gesloten houden tot afzonderlijke juridische, commerciële en technische GO. |
| Buildidentiteit Manus-klantomgeving | **PASS beperkt** | Beide Manus-hosted domeinen geven `/api/build-info` met service `mijncomfortabel`, mode `production`, commit `d5dfc12fc9edd35982505040b8167b15e30a2eec` en bundle SHA-256 `2b9caaaf8a72927cfd2792ae73ff09e9493cd3be243edeb4ed6bd0f4cdfe7985`. | Vastleggen welk domein aan deze build gekoppeld moet blijven en custom-domainrouting controleren. |
| Buildidentiteit custom domain | **UNKNOWN / FAIL voor releasecontrole** | `comfortabel.org/api/build-info` retourneert de HTML van de oudere statische site in plaats van een buildidentiteit. | Onafhankelijke release-/rollbackidentiteit voor `comfortabel.org` vastleggen vóór publicatie. |
| Rollback | **UNKNOWN** | De Manus-buildidentiteit is leesbaar; back-up-/rollbackstatus van de custom statische site en database is niet aangetoond. | Laatste werkende versies, codebackup, databasebackup en terugdraai-eigenaar documenteren. |

## Top 3 releaseblokkers

1. **Domein- en propositiedivergentie:** `comfortabel.org` en de Manus-klantomgeving communiceren verschillende prijzen, nulmetingkosten, diensten en klantreizen.
2. **Juridische en registratieblokkade:** de klantomgeving toont privacy en voorwaarden expliciet als concept; nieuwe registratie is terecht gepauzeerd. De custom domain toont geen actuele juridische tekst op de gecontroleerde routes.
3. **Ontbrekend productie-evidence:** echte login/reset, leadaflevering, productie-objectisolatie, operationele opvolging en rollback zijn niet bewezen. Oude synthetische testresultaten mogen dit niet vervangen.

## Minimale herstelpatch — niet uitgevoerd

De kleinste veilige technische stap is niet het bouwen van YEPI, MATI of checkout. Eerst moet Patrick/Manon één canonieke publieke omgeving kiezen. Daarna kan, na inhoudelijke goedkeuring, één beperkte tekst-/routingpatch de oude prijzen en CTA’s verwijderen, de leadroute eenduidig maken en de definitieve juridische informatie zichtbaar maken. Vervolgens zijn aparte synthetische proeven nodig voor registratie/reset, A-versus-B-isolatie en één fictieve leadaflevering.

Tot die beslissingen blijft de status: **geen betaalde verkoop, geen nieuwe registratie, geen echte klantactivatie en geen automatische livegang**.

## Referenties

[1]: https://comfortabel.org "Publieke Comfortabel-website gecontroleerd op 4 november 2026"
[2]: https://comfortabel.org/abonnementen "Publieke abonnementspagina gecontroleerd op 4 november 2026"
[3]: https://comfortabel.org/starten "Publieke start-/leadpagina gecontroleerd op 4 november 2026"
[4]: https://mijncomfort-a8mtknzo.manus.space "MijnComfortabel-klantomgeving gecontroleerd op 4 november 2026"
[5]: https://mijncomfort-a8mtknzo.manus.space/privacy "Concept privacyverklaring in de klantomgeving"
[6]: https://mijncomfort-a8mtknzo.manus.space/algemene-voorwaarden "Concept platformvoorwaarden in de klantomgeving"
[7]: https://mijncomfort-a8mtknzo.manus.space/registreren "Registratie gepauzeerd in de klantomgeving"
[8]: https://mijncomfort-a8mtknzo.manus.space/api/build-info "Buildidentiteit van de Manus-klantomgeving"
