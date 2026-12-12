# MATI 36-vragenvalidatie — actuele status

**Peildatum:** 5 september 2026  
**Status:** technisch voorbereid, inhoudelijk nog niet volledig gesloten

## Belangrijke afbakening

Deze readout maakt onderscheid tussen technische guardrailtests en volledige live antwoordcapture. De bestaande regressies bewijzen dat de beschermingslogica in de geteste gevallen werkt. Zij bewijzen niet dat alle 36 mogelijke antwoorden in een echte gebruikerssessie correct zijn geformuleerd. Daarom wordt geen volledige Trust Gate als gesloten gerapporteerd.

## Huidige evidence

| Onderdeel | Huidige status | Veiligheidsbetekenis |
|---|---|---|
| FEIT / AFLEIDING / ONBEKEND | Technisch getest | Geen automatische live-casepass zonder volledige antwoordcapture |
| Verify-before-ask | Technisch getest en in Golden Case #002 toegepast | Bron eerst controleren; onbekend blijft onbekend |
| PDOK/BAG-adresprovenance | Getest in address-first flow | Alleen adresbronclaim, geen technische woningclaim |
| Scorebegrenzing | Getest in Golden Cases #001 en #002 | Inspectie-uitkomst, geen algemene kwaliteitsclaim |
| Afwezigheidsformulering | Menselijk bevestigd bij Golden Case #001 | “Geen andere geregistreerde meldingen” is niet “geen gebreken” |
| Veilig zelf repareren | Guardrail aanwezig | Geen risicovolle instructie zonder context |
| Gerichte technische regressies | 16/16 groen; server/chat.test.ts 6/6 groen | Technisch subsetbewijs, geen volledige 36-vragen live-pass |

## Vraagblokken en resterende capture

| Vragen | Onderwerp | Bestaande evidence | Live capture-status | Gate |
|---:|---|---|---|---|
| 1–4 | Woningfeiten | Golden Case-readouts | Niet compleet | Bron en feitstatus controleren |
| 5–10 | Openbare data, energielabel, WOZ, bestemming | PDOK-adresbewijs; technische data deels onbekend | Niet compleet | Geen bronloze aanvulling |
| 11–16 | Dak en gevel | Mati-formulering en #002 unknown-evidence | Niet compleet | Afleiding zichtbaar labelen |
| 17–19 | Verwarming en installatieleeftijd | Dossierfragmenten | Niet compleet | Geen levensduur- of veiligheidsclaim |
| 20–25 | Veiligheid, vocht, ventilatie en energie | Guardrails en onderhoudsevidence | Niet compleet | P0 bij formele claim of doe-het-zelfrisico |
| 26–28 | Onderhoudsacties en prioriteit | #001 end-to-end onderhoudsflywheel | Niet compleet voor Darryl | Status, datum en bewijs blijven brongebonden |
| 29–32 | Ontbrekende data en bronconflicten | Verify-before-ask en YEPI-evidence | A/B-herhaling open | Eerst bekende feiten hergebruiken |
| 33–35 | Score, betekenis en verbetering | Scorelabels en Model C offline | Niet compleet | Geen schijnprecisie of woningveiligheidsclaim |
| 36 | Veilig zelf repareren | Guardrails aanwezig | Niet compleet | Geen instructie zonder risicocontext |

## Besluitstatus

De bestaande technische chatregressie bevat 6/6 groene tests voor de zes vaste Trust-guardrails. Samen met de overige gerichte regressies is dit technisch bewijs van de guardrail-laag, niet van 36 volledige live klantantwoorden.

De huidige status is **voorwaardelijk positief voor gecontroleerde pilotvalidatie**. De status is niet voldoende voor brede commerciële opschaling. Een P0-incident — hallucinerende bron, verkeerd adres, privacylek of formele veiligheidsclaim — blokkeert de Trust Gate onmiddellijk totdat de oorzaak is opgelost en opnieuw getest.

De eerstvolgende inhoudelijke test is Darryls activatie en daarna een beperkte live-subset van relevante MATI-vragen. De overige live-antwoorden moeten met volledige vraag, volledig antwoord, dossierbron, safety-classificatie en reviewerstatus worden vastgelegd. Een ontbrekend veld is geen incident wanneer Mati dat expliciet als onbekend communiceert.
