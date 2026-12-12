# Comfortabel — structurele klantinvoer releasekandidaat

**Datum:** 30 oktober 2026  
**Versie:** `customer-intake-policy-2026-10-30-v1`  
**Broncommit vóór deze wijziging:** `39d8cdf0`  
**Status:** RELEASE CANDIDATE — synthetisch gevalideerd; geen echte import, deployment of gate-opening

## Opgeleverd

- Eén versieerbare policy met vier broncategorieën: historische eigen klant, huidige eigen klant, nieuwe klant/aanvraag en partnerklant.
- Per categorie zijn doel, toegestane gegevens, uitsluitingen, bronreview, partnerafspraak en retentievoorstel vastgelegd.
- Invoer en activatie zijn expliciet gescheiden: geen login, bruikbaar wachtwoord, uitnodiging, mail, abonnement, betaling, marketing of MATI-indexering bij invoer.
- De bestaande admin-importkaart toont de policyversie en broncategorieën naast de bestaande gesloten historische-importactie.
- De bestaande fail-closed gates blijven leidend. De route voor echte historische import blijft geblokkeerd.
- Het samenhangende beleid bevat een ondertekenoverzicht voor Patrick, Manon/CLO/DPO, CISO en CTO.

## Bewijs

- Gerichte structurele policy-, ownership-, upload- en synthetische importtests: **4 testbestanden, 27 tests groen**.
- Volledige regressiesuite: **42 testbestanden, 332 tests groen; 3 testbestanden/12 tests overgeslagen**. De overgeslagen tests zijn bestaande opt-in checks voor lokale MySQL-import, Resend-credentials en live sessieruntime.
- TypeScript: `pnpm check` groen.
- Productiebuild: `pnpm build` groen.
- `git diff --check` groen.
- Bestaande gates: `historical_import`, `customer_activation`, `email`, `ai`, `partner_intake`, documentopslag en publieke data blijven gesloten.

## Wat nog niet is gedaan

- Geen broncategorieveld of persistent beleidsauditveld aan de bestaande actieve importtabellen toegevoegd; dat is een afzonderlijke migratie/releaseactie.
- Geen echte klantimport of actieve projectie uitgevoerd.
- Geen afzonderlijke disposable gemigreerde testdatabase gebruikt; de bestaande synthetische bewijslaag blijft test-lokaal/in-memory en de opt-in MySQL-test is overgeslagen.
- Geen accountactivatie, e-mail, MATI, marketing, betaling, partnerdeling of deployment uitgevoerd.

## Resterende besluiten

1. Patrick ondertekent het bedrijfsbeleid namens Villa Vali Projects B.V.; formele tekenbevoegdheid moet daarbij worden vastgelegd.
2. Manon bevestigt schriftelijk haar operationele taak en bevoegdheidsgrenzen.
3. Manon/CLO/DPO bevestigen rechtsgrond, informatieplicht, broncategorieën, DPIA/noodzaak en retentie.
4. CISO/releaseverantwoordelijke keurt de aparte testdatabase en daarna de beperkte capability-release goed.
5. Pas na deze besluiten wordt een aparte releasekandidaat voor één echte klant voorbereid.

**Besluit:** technisch geschikt als synthetische releasekandidaat; **NO-GO voor echte klantinvoer** totdat bovenstaande besluiten en de benodigde capability-release aantoonbaar zijn vastgelegd.
