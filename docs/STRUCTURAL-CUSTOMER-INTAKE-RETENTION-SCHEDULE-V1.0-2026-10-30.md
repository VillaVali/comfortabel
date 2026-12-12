# Retentieschema — structurele klantinvoer v1.0

**Status:** TER VASTSTELLING — de termijnen zijn beleidsvoorstellen, geen volledig geautomatiseerde inrichting.  
**Versie:** `customer-intake-retention-schedule-2026-10-30-v1.0`

| Gegevensgroep | Voorstel termijn/startmoment | Werkelijke inrichting | Verwijder-/reviewactie | Open bewijs |
|---|---|---|---|---|
| Nieuwe aanvraag zonder opvolging | 90 dagen vanaf ontvangst (`createdAt`) | handmatige procedure voor `founding100Leads` operationeel | verwijderen of onomkeerbaar anonimiseren; minimale auditmetadata | eerste uitvoeringslog en formele toewijzing |
| Nieuwe aanvraag met actieve opvolging | 180 dagen vanaf laatste inhoudelijke actie | handmatige procedure voor `founding100Leads` operationeel | idem, tenzij zelfstandig contractueel dossier | vastlegging laatste actie en uitzonderingsproces |
| Marketingkeuze | zolang toestemming geldig; review uiterlijk na 24 maanden | keuze technisch afzonderlijk; retentie niet geautomatiseerd | intrekking direct; minimale suppression alleen indien noodzakelijk | formeel besluit en verwijderbewijs |
| Historische/huidige eigen klantbron | voorstel 180 dagen tenzij zelfstandig dossier/wettelijke bewaarplicht | niet ingericht voor echte invoer; echte import geblokkeerd | categorie- en dossierafhankelijke beoordeling | grondslag, informatieplicht, bronbevoegdheid, lifecyclevelden |
| Partnerklantbron | volgens schriftelijke partner-/verwerkersovereenkomst | niet ingericht; partnergate gesloten | volgens contractueel proces | overeenkomst, tenantgrens, retentieafspraak |
| E-mailinhoud/-status | 90 dagen vanaf verzend-/fouttijd | niet actief; e-mailgate gesloten | applicatielaag verwijderen | Resend-retentie en providerbewijs |
| Back-ups/logs | voorstel max. 35 dagen rolling, vanaf creatie | UNKNOWN | providergestuurde expiratie pas na attestatie | providerretentie, verwijder- en herstelbewijs |

## Uitvoerbare handmatige stap

Voor openbare aanvraagleads bestaat `lead-retention-manual-v1-2026-10-29`: wekelijkse selectie, uitzonderingcontrole, verwijderen/anonymiseren, minimalistisch retentielog en vier-ogencontrole door Patrick/Manon. Deze procedure wijzigt geen account-, woning-, membership- of importrecord en verwijdert niet bij Resend of in back-ups.

## Voorwaarde voor structurele ingebruikname

Een echte klantinvoer heeft vóór vrijgave nodig: goedgekeurde retentieklassen, een persistent lifecycle-/retentieveld, een gecontroleerde verwijderroute met audit zonder opnieuw persoonsgegevens op te slaan, een synthetische verwijdertest en providerbewijs voor database, e-mail, logs en back-ups. Tot die tijd blijft iedere echte invoer **NO-GO**.
