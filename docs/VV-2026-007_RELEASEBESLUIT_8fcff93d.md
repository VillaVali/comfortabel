# VV-2026-007 — Besluitstuk gecontroleerde publicatie

**Datum:** 20 oktober 2026  
**Bronbranch:** `feature/intelligent-invoercentrum-sprint-a`  
**Functionele basis:** `57758214190e01bde0d55d08c82ae68f9ca85ea9`  
**Te publiceren kandidaat:** `8fcff93d1389e9a4ba43eb432e7e2b1767f11f45`  
**Status:** TER BESLUITVORMING — niet gepubliceerd, geen gate geopend, geen echte klantdata verwerkt.

## Waarom niet letterlijk 57758214?

`57758214` is functioneel volledig gevalideerd. Bij de verplichte reproduceerbare Git-archive-build bleek echter dat `/api/build-info` de commit `unknown` rapporteert als de buildomgeving geen `.git`-directory bevat. Daardoor kan de verplichte post-publicatiecontrole niet betrouwbaar bewijzen welke serverversie draait.

Kandidaat `8fcff93d` bevat **uitsluitend** die minimale release-identiteitsfix:

- een veilige Git-archive commitmarker (`.gitattributes` + `server/releaseCommit.ts`);
- de buildwriter leest die marker als `git rev-parse HEAD` niet beschikbaar is;
- één regressietest voor een build zonder Git-metadata.

Er is geen wijziging aan importlogica, accountlogica, database, rechten, routes voor klanten of releasegates. `email`, `ai`, `public_data`, `partner_intake`, `document_storage`, `customer_activation` én `historical_import` blijven gesloten.

## Controleerbare build

| Onderdeel | Waarde |
|---|---|
| Typecheck | geslaagd |
| Tests | 41 bestanden / 336 tests geslaagd; 2 bestaande opt-in checks overgeslagen |
| Productiebouw | geslaagd |
| Archive-build | geslaagd zonder `.git` directory |
| `/api/build-info` in archive-build | `commit = 8fcff93d…` · `serverBundleSha256 = ed33c339b23ec99d390f628be7c6945d52d57d37716ea5d2b91967904f8fcab1` |
| Releasebundel | `Comfortabel-controlled-publication-8fcff93d.tar.gz` |
| SHA-256 bundel | `d91754251aaf8c08c07ca0d119b79644ef0b65eddf06d9a3af0b089463745ba2` |

## Besluit gevraagd

### CISO

**Akkoord / niet akkoord:** gecontroleerde publicatie van exact commit `8fcff93d…`.

Akkoord omvat alleen de hierboven beschreven metadatafix plus de reeds geaccepteerde functionele inhoud van `57758214`. Het is **geen** akkoord voor het openen van capabilities, klantactivatie, e-mail, import of documentopslag.

### Patrick — releasebevoegde

**Akkoord / niet akkoord:** publiceer na CISO-akkoord exact deze kandidaat via de bestaande Manus-publicatiestap.

## Uitvoering na beide akkoorden

1. Vergelijk de SHA-256 van de releasebundel met bovenstaande waarde.
2. Publiceer exact kandidaat `8fcff93d…` — geen andere branch of lokale wijziging.
3. Controleer direct op het gepubliceerde domein: `GET /api/build-info` moet exact deze commit en serverbundle-SHA tonen.
4. Bij `unknown`, mismatch, foutstatus of ontbrekende route: **stop**; geen importgate openen en geen klantdata verwerken.
5. Leg de feitelijke build-info-uitkomst vast in `todo.md` en het releasebesluit.

## Daarna: eerste historische klant

Wacht vervolgens op **beide** afzonderlijke vrijgaven:

1. Manon/CLO-DPO: AVG-grondslag en verwerking van de specifieke historische klantdata.
2. Patrick + CISO: afzonderlijk besluit om uitsluitend `historical_import` te openen in een aparte gereviewde release.

Pas daarna: CSV aanleveren, admin-import uitvoeren en regels met `needs_review` beoordelen. De import activeert nooit een account en verstuurt geen e-mail.

Het beoordelingsrapport ná de import bevat uitsluitend: klantkoppeling, woning/membership, bronrun, onderhoudshistorie (uitgevoerd/review/bronregistratie), afgewezen of afwijkende regels, en de classificaties **Feit / Afleiding / Onbekend**. Het rapport wordt pas met de geautoriseerde klantdata gemaakt.
