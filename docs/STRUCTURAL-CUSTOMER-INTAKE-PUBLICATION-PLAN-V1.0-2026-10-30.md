# Publicatieplan — structurele klantinvoer v1.0

**Status:** PLAN TER GOEDKEURING — geen deployment- of gateactie uitgevoerd  
**Versie:** `customer-intake-publication-plan-2026-10-30-v1.0`

## Beperkte beoogde release

De eerste gecontroleerde release is uitsluitend bedoeld om één geautoriseerde broncategorie en één vooraf beoordeeld dossier intern te registreren, zonder klanttoegang of externe verwerking. De huidige gate-implementatie is codematig fail-closed; er bestaat geen toegestane omgevingsschakelaar. Een toekomstige vrijgave moet dus een apart beoordeelde code/release zijn, geen configuratiewijziging.

| Capability | Huidig | Voor beperkte eerste release | Uitvoerder | Controle |
|---|---|---|---|---|
| `historical_import` | gesloten | alleen na CISO/CLO/bestuurdersbesluit; beperkte geautoriseerde broncategorie en audit/revertpad | CTO/platformbeheerder na releasebesluit | synthetische preflight, bronhash, audit, run-resultaat, geen activation |
| `customer_activation` | gesloten | blijft gesloten | n.v.t. | na import geen bruikbare login/invite |
| `email` | gesloten | blijft gesloten | n.v.t. | nul provider-/mailcalls |
| `ai` / MATI | gesloten | blijft gesloten | n.v.t. | nul AI-indexering/calls |
| `partner_intake` | gesloten | blijft gesloten | n.v.t. | geen partnerroute of sharing |
| `document_storage` | gesloten | blijft gesloten | n.v.t. | geen documentbyte/opslag |
| `public_data` | gesloten | blijft gesloten | n.v.t. | geen PDOK/openbare call |

## Voorafgaande voorwaarden

1. Ondertekend structureel besluit, taakaanvaarding Manon en juridische/CISO-besluiten.
2. Verifieerbare provider-/DPA-/regio-/retentie-evidence voor alle werkelijk gebruikte diensten.
3. Een aparte gemigreerde testdatabase met eigen credential, herhaaltest van idempotentie, rollback en concurrency.
4. Structurele productiemigratie waarin broncategorie, grondslag/review, retentieklasse en audit persistent worden vastgelegd.
5. Technische scheiding van interne klantadministratie/dossier van een toekomstig toegangaccount, of expliciete herbeoordeling van de bestaande inactieve identity-row.
6. Goedgekeurde preflight voor één dossier: bronbevoegdheid, minimisatie, deduplicatie, conflictcontrole, wettelijke/contractuele bewaarplicht en stopregel.

## Productiecontrole en herstel

Tijdens de beperkte uitvoer worden run-ID, bronhash, aantal regels, unieke/replay-/afwijsresultaten, auditreferentie en gecreëerde IDs geregistreerd. Er gaat geen mail, login, betaald pakket, MATI of partnerdeling uit. De post-run controle bevestigt die nulwaarden server-side en controleert dat uitsluitend het vooraf geautoriseerde dossier is geraakt.

Bij afwijking wordt de run direct gestopt, de capability opnieuw fail-closed gehouden en geen nieuwe dossiers verwerkt. Herstel gebeurt uitsluitend via de bestaande gecontroleerde `historicalImport.revert`-route, die in dezelfde beperkte release eerst zelf moet zijn getest en geautoriseerd. Als herstel onzeker is: escalatie naar CISO/CTO, geen vervolgimport, forensische auditbehoud en besluit over verwijdering/herstel. Geen handmatige databasewijziging buiten het goedgekeurde incidentproces.

## Publicatiebesluit

**Niet gereed voor uitvoering.** Dit document is een concrete beslis- en herstelroute; het wijzigt geen capability en autoriseert geen productiepublicatie.
