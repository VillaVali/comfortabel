# VV-2026-007 — Herstelsprint: rapport (20 oktober 2026)

**Branch** `feature/intelligent-invoercentrum-sprint-a` · **HEAD** `57758214` (lokaal; niet gepusht, niet gepubliceerd) · **Start** `44f6bb42`
**Validatie** `pnpm check` groen · `pnpm test` 40 bestanden / 335 tests groen, 2 bestaande opt-in-checks overgeslagen · `pnpm build` groen
**Actieve basis vóór en na** 11 users · 11 customers · 11 properties · 10 propertyMembers: ongewijzigd. Alle 7 releasegates dicht.

## 1. Wat is opgelost?

- **Uploadbeveiliging.** `POST /api/upload/client` gebruikt nu de centrale `assertPropertyAccess`, achter de gesloten `document_storage`-gate. Pending, revoked, `pending_applicant` en onbevoegde gebruikers worden geweigerd, ook als er een legacy-koppeling bestaat (`uploadClientAccess.test.ts`, 14/14).
- **Importtechniek, tot en met SQL.** `server/historicalImport.ts` gebruikt de bestaande CSV-parser opnieuw (contract v1 + `customerName`, `customerEmail`, `workDate`, `workDateCertainty`). Per klant in één transactie: account (inactief, zonder wachtwoord) → customer → property → `propertyMembers` (owner) → onderhoudshistorie. Bronherkomst wordt vastgelegd in de ledger: 3 tabellen met unieke sleutels in de database.
- **Migratie 0035 toegepast** op de projectdatabase. Deze is alleen additief: 3 lege tabellen erbij, verder geen wijziging. Bug gevonden en verholpen dankzij de echte MySQL-test: de standaard FK-namen van Drizzle (70 tekens) waren langer dan de MySQL-limiet van 64.
- **Beheeringang.** `historicalImport.run/revert` is alleen voor admins (anoniem 401, andere rollen 403). Daarnaast een kaart in het Invoercentrum met CSV-keuze en een downloadbaar sjabloon. Zolang de gate dicht is: 412, er wordt niets ingelezen, en de poging wordt geauditlogd (alleen de bestandsgrootte).
- **Releaseherkenning.** Elke build schrijft `build-info.json` (commit + SHA-256 van de serverbundle). `GET /api/build-info` toont die waarden, zonder secrets.

## 2. Wat werkt aantoonbaar?

Getest tegen een **aparte lokale MySQL 8.0-testdatabase**: alleen loopback, eigen credential, geen productiecredential, geen kosten. De volledige migratieketen 0000–0035 is vanaf een lege database opgebouwd (`historicalImport.mysql.test.ts`, 10/10).

| Scenario (fictief) | Uitkomst |
|---|---|
| Nieuwe klant + nieuwe woning | aangemaakt, gekoppeld via owner-membership |
| Bestaande klant + bestaande woning | uitgebreid, geen nieuwe klant of woning |
| Dubbel aangeboden klant | afgewezen (`identity_conflict`) |
| Conflicterende woningclaim | afgewezen (`property_claim_conflict`) |
| Offertes, factuur, uitvoering | 2× onderhoud *uitgevoerd*, 2× *review*, 3× alleen bron (offerte/factuur ≠ uitvoering) |
| Zelfde bestand opnieuw | 0 nieuwe records · gewijzigde bronregel → geweigerd |
| Fout halverwege een klant | klant volledig teruggedraaid, run `failed`; daarna opnieuw draaien zonder duplicaten |
| Terugdraaien run | alleen in omgekeerde volgorde; geblokkeerd zodra een account geactiveerd is |

## 3. Wat ontbreekt nog voor één echte klant?

Technisch is er geen bouwwerk meer nodig. Wat nog ontbreekt zijn besluiten en platformhandelingen:

1. **Release van deze build.** Productie draait aantoonbaar minimaal `5b6e4ed`. Of de ownershipfix `4050d58` en deze herstelsprint live staan, is **UNKNOWN**: de oude build heeft nog geen `/api/build-info`.
2. **Gate `historical_import` openen.** Dit is bewust geen omgevingsvariabele. Het is een codewijziging van één regel in `server/featureGates.ts` als aparte, gereviewde release.
3. **CSV van de eerste klant** in het sjabloonformaat, met bron-ID's, documentversies en bewijs-hashes.
4. **AVG**: grondslag vastgesteld, klant geïnformeerd, verwerkersovereenkomst/DPA's. Dit blijft een voorwaarde uit de bestaande gates.

## 4. Benodigde goedkeuringen en platformhandelingen

| # | Wat | Wie |
|---|---|---|
| A | Akkoord om `57758214` te publiceren; daarna Publish in Manus en controle `GET /api/build-info` = deze commit | Patrick (Human CEO) + CISO |
| B | Akkoord op openen van `historical_import` (alleen deze gate, ook in een aparte release) | Patrick + CISO |
| C | AVG-akkoord voor verwerking van echte historische klantdata | CLO / DPO (Manon) |
| D | Aanleveren CSV eerste klant; import door admin; review van regels met status `needs_review` | Villa Vali Projects (admin) |

De klantactivatie (uitnodiging/e-mail) blijft daarna een **aparte** gate (`customer_activation` en `email`). Een import activeert nooit een account en verstuurt geen e-mail.
