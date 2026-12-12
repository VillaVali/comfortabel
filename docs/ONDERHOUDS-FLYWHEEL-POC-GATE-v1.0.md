# Onderhoudsflywheel — PoC-gate readout

**Datum:** 5 september 2026  
**Scope:** geaggregeerde systeemcontrole na de echte onderhoudsactie van Golden Case #001

## End-to-end evidence

De onderhoudsactie van Golden Case #001 is aantoonbaar doorlopen via de statusvolgorde `in_behandeling → gepland → uitgevoerd → afgerond`. De actie heeft een geplande datum, uitvoerdatum, uitvoerder, materiaalomschrijving, foto-evidence, afrondstatus en auditregels.

| Gate | Status | Evidence |
|---|---|---|
| Probleem geregistreerd | PASS | Maintenance issue-record |
| Actie bepaald | PASS | Issue-omschrijving en onderhoudscontext |
| Gepland | PASS | `dueDate` en lifecycle-audit |
| Uitgevoerd | PASS | `executedAt` en lifecycle-audit |
| Uitvoerder vastgelegd | PASS | Afrondtekst noemt Villa Vali Projects |
| Datum vastgelegd | PASS | 5 september 2026 om 10:00 |
| Foto/bewijs gekoppeld | PASS | Foto-document met completion evidence |
| Afgerond | PASS | `status = afgerond` en `resolvedAt` gevuld |
| Woninghistorie bijgewerkt | PASS | Afgerond onderhoudspunt en audittrail blijven beschikbaar |
| Effect op score/Mati expliciet zichtbaar | OPEN | Geen automatische scoreherschrijving is bewezen of gewenst; downstream-effect moet als apart productbesluit worden gemeten |

## Geaggregeerde databasecontrole

De read-only controle bevat geen adressen, namen, bestandsnamen of privé-inhoud.

| Meting | Resultaat |
|---|---:|
| Onderhoudspunten totaal | 1 |
| Afgeronde onderhoudspunten | 1 |
| Open of actieve onderhoudspunten | 0 |
| Afgerond met `resolvedAt` | 1 |
| Afgerond met `executedAt` | 1 |
| Afgerond met afrondbewijs | 1 |
| Inspecties met score | 3 van 4 |
| Inspecties met klasse | 3 van 4 |
| Fotodocumenten gekoppeld aan woning | 10 |

## Interpretatie

De kernketen **woningdata → advies/actie → uitgevoerd werk → nieuwe dossierdata** is technisch en operationeel bewezen voor één echte actie. De database toont geen openstaand onderhoudspunt meer en het afrondbewijs is aanwezig.

Er is bewust geen automatische wijziging aan de bestaande inspectiescore uitgevoerd. Dat is correct: een afgeronde kitactie mag niet automatisch worden vertaald naar een betere algemene woning- of veiligheidsclaim. De resterende gate is daarom niet een ontbrekende status, maar de productbeslissing hoe afgerond onderhoud zichtbaar wordt in toekomstig onderhoudsinzicht en eventueel in een offline Model C-scenario.

## PoC-besluit

**Status: PASS voor de onderhoudsworkflow; CONDITIONAL voor downstream-scorekoppeling.**

De workflow kan naar een gecontroleerde pilot. Een automatische koppeling van onderhoudsafsluiting naar Woning Score blijft offline en vereist aanvullende cases, expliciete bronregels en een aparte CTO-beslissing.
