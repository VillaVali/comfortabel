# Retentie- en verwijderbeleid — Route B

**Status:** voorstel ter interne besluitvorming; niet presenteren als volledig technisch ingericht.

## Termijnen

- **Aanvragen:** voorstel 90 dagen vanaf laatste behandeling, tenzij een lopend verzoek of wettelijke verplichting langer bewaren vereist. Het aanvraagformulier en de opslag bestaan; een automatische purge-job is niet als actief bewezen.
- **Accounts en dossiers:** verwijderen of anonimiseren na geldige beëindiging zodra wettelijke, contractuele en veiligheidsbewaarplichten zijn beoordeeld. De customer-only Superadmin-route is getest voor een losstaand klantrecord.
- **Documenten/foto's:** verwijderen bij rechtmatig verzoek of accountbeëindiging wanneer geen bewaarplicht geldt. De database-referentie kan worden verwijderd; definitieve verwijdering van provider-bytes, versies en back-ups vereist providerbewijs.
- **AI-gesprekken:** bewaren alleen zolang nodig voor de gevraagde functie, support of audit; `ai` blijft gesloten totdat opslag, modeltraining, regio en retentie zijn goedgekeurd.
- **Audit- en beveiligingslogs:** bewaren zolang noodzakelijk voor beveiliging, fraudepreventie en aantoonbaarheid; kritieke auditregels worden niet blind gewist.
- **Financiële administratie:** wettelijke bewaarplicht kan voorgaan op een verwijderverzoek.

## Verwijderproces

1. Identiteit en scope vaststellen.
2. Impactanalyse/dry-run uitvoeren.
3. Gedeelde records en wettelijke uitzonderingen markeren.
4. Bevoegde Superadmin geeft een route-specifieke bevestiging.
5. Transactionele database-erasure uitvoeren.
6. Automatisch controleren dat doelrecords weg zijn, onverwachte records niet zijn gewijzigd en auditregistratie aanwezig is.
7. Provider-objecten en back-upherstel apart reconciliëren.

**Open:** automatische 90-dagenjob, provider-deletebewijs, back-upherstelprocedure en wettelijke uitzonderingen moeten nog formeel worden vastgesteld voordat productie-livegang wordt verklaard.
