# Vrijgavepakket — structurele klantinvoer Comfortabel

**Pakketversie:** `structural-customer-intake-release-package-2026-10-30-v1.1`
**Status:** TER BEOORDELING EN ONDERTEKENING — **NO-GO voor echte klantinvoer**
**Functionele releasecommit:** `c072643fad3987c54e1d0f030d6ae46e7687249f`
**Branch:** `feature/intelligent-invoercentrum-sprint-a`

## Doel van dit pakket

Dit pakket maakt één structureel beleid, een ondertekenmatrix, technische testattestatie, publicatieplan en concrete open punten beschikbaar voor beoordeling. Het autoriseert geen echte klantimport, productiemigratie, deployment, e-mail, accountactivatie of gate-opening.

## Eindoordeel: waarom echte invoer nog NO-GO is

De blokkade is **niet uitsluitend een ontbrekende handtekening**. Er zijn vier onafhankelijke groepen voorwaarden:

| Groep | Status | Precieze ontbrekende feiten of maatregelen |
|---|---|---|
| Formele besluitvorming | OPEN | tekenbevoegd bestuurdersbesluit, Manons schriftelijke taakaanvaarding, Manon/CLO/DPO-toets, CISO/releasebesluit |
| Privacy en bronbevoegdheid | OPEN | rechtsgrond per categorie, bronbevoegdheid, informatieplicht, DPIA/noodzaak, partnerrollen en contractscope |
| Provider/retentie | OPEN | DPA’s, contractpartijen, regio, subprocessors/doorgiften, back-up-/providerretentie, verwijder- en toegangsbewijs |
| Techniek en controle | OPEN | aparte gemigreerde testdatabase, persistent broncategorie-/grondslag-/review-/retentieveld, verwijdertest, structurele scheiding dossier versus toegangaccount, beperkte capability-release en productiecontrole |

De huidige importcode maakt voor een nieuw dossier een **inactieve user-identity-row zonder wachtwoord of sessie**. Dit geeft geen bruikbare login, maar voldoet nog niet aan de gewenste volledig aparte toegangaccountlaag. Daarom is dit een zelfstandig technisch releasepunt, naast de juridische en leverancierspunten.

## Inhoud

| Onderdeel | Document | Status |
|---|---|---|
| 1 | Structureel klantinvoerbesluit v1.0 | ter ondertekening |
| 2 | Structureel klantinvoerbeleid v1.0 | beleidskandidaat; synthetisch getest |
| 3 | Conceptprivacytekst structurele klantinvoer | ter juridische toetsing |
| 4 | Verwerkingsregister | concept ter toetsing |
| 5 | Retentieschema | voorstel; deels handmatig voor aanvraagleads |
| 6 | Leveranciers-/partnerstatus | feitelijke status; geen overeenkomsten aangetroffen |
| 7 | Conceptplatformvoorwaarden v2 | niet gepubliceerd; niet contractueel aanvaardbaar |
| 8 | Ondertekenmatrix | open menselijke besluiten/bewijzen |
| 9 | Technisch testbewijs | code verified; geen provider-/productieattestatie |
| 10 | Publicatieplan en herstelprocedure | plan ter goedkeuring |
| 11 | Budgetstatus | actuele 5.000-creditstand UNKNOWN |

## Bewezen technische feiten

De gerichte suite is opnieuw uitgevoerd op releasecommit `c072643fad3987c54e1d0f030d6ae46e7687249f`: 4 testbestanden en 27 groene tests. De volledige suite op dezelfde commit had 42 geslaagde testbestanden en 332 groene tests; 3 bestaande opt-in testbestanden met 12 tests zijn overgeslagen. Typecheck, productiebuild en `git diff --check` zijn geslaagd. De releasecommit bevat ook uitsluitend de preview-HMR-correctie; alle gesloten gates blijven: `historical_import`, `customer_activation`, `email`, `ai`, `partner_intake`, `document_storage` en `public_data`.

Dit testbewijs bewijst niet: echte bronbevoegdheid, ondertekening, provider-/DPA-status, mailboxaflevering, providerretentie, productiebuild op een actieve server of één echte klantimport.

## Budget

Voor de nieuwe 5.000-creditlanceringsfase is het actuele gebruik en resterende saldo niet via de beschikbare sessie-/projecttools uitleesbaar. De stand is daarom **UNKNOWN**. Voor dit pakket zijn geen betaalde/externe acties gestart. Een officiële Manus-usage-/billingweergave is nodig vóór een stap waarvoor budgetruimte wordt geclaimd.

## Beslisvolgorde

1. Ondertekenmatrix compleet maken.
2. Provider-/contract-/retentiebewijs verzamelen en laten toetsen.
3. Aparte testdatabase en structurele datamigratie als nieuwe releasekandidaat bouwen en testen.
4. Alleen na een CISO/CLO/bestuurdersreleasebesluit: één beperkt, vooraf geautoriseerd dossier en uitsluitend de noodzakelijke gate.
5. Direct post-run controleren en bij afwijking gecontroleerd herstellen.
