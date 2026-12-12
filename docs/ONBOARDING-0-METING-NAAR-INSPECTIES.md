# Onboardingstatus — 0-meting naar Inspecties

**Status:** geïmplementeerd en getest  
**Datum:** 5 september 2026

## Besluit

De 0-meting is een eenmalig ijkpunt. Zolang er geen afgeronde 0-meting bestaat, blijft de klanttab `0-meting` heten en blijft de adminsectie `0-meting & Inspecties`. Zodra een inspectie van type `nulmeting` de status `afgerond` heeft, veranderen de klanttab en adminsectie naar `Inspecties`.

Een concept- of geplande nulmeting telt niet als afgerond. Daardoor wordt de gebruiker niet te vroeg naar de vervolginspectie-interface geleid. Tegelijkertijd kan na het aanmaken van een nulmeting geen tweede nulmeting worden gestart; vervolgtypen zoals jaarlijks, tussentijds en calamiteit blijven beschikbaar.

| Context | Voor afgeronde 0-meting | Na afgeronde 0-meting |
|---|---|---|
| Klanttab | `0-meting` | `Inspecties` |
| Adminsectie | `0-meting & Inspecties` | `Inspecties` |
| Primaire adminactie | `Nieuwe 0-meting` | `Nieuwe inspectie` |
| Statusregel | Eenmalige nulmeting kan nog ontstaan | Alleen vervolginspecties |

De overgang gebruikt één gedeelde pure regelset. De wijziging verandert geen inspectierecords, scores, onderhoudsstatussen of rapportage. De adminroute bleef in de browsercontrole auth-afhankelijk; de klantwoningroute is desktop en mobiel gecontroleerd.

## Validatie

De regressiesuite bevat nu zes tests voor inspectieregels, waaronder de labelsituatie vóór en na afronding. De volledige suite is uitgevoerd met **174 groene tests** en één opt-in providercheck overgeslagen. Typecheck en productiebuild zijn geslaagd. De mobiele klantweergave toont `Inspecties` binnen de bestaande horizontaal scrollbare tabnavigatie.
