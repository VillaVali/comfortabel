# Aanvragen WoningPaspoort — adminroute

## Scope

Publieke aanvragen uit `founding100Leads` worden nu afzonderlijk beheerd van woningclaims en `/admin/validatie`. Alleen een gebruiker met rol `admin` kan aanvragen lezen, goedkeuren, afwijzen of een uitnodiging hervatten.

Goedkeuring maakt of hergebruikt uitsluitend een `customers`-contactrecord. Er wordt geen woning aangemaakt, geen woningclaim bevestigd en geen toegang verleend. De bestaande customer-activation- en e-mailgates blijven leidend.

## Beheerroute

- UI: `/admin/aanvragen-woningpaspoort`
- Directe tRPC-query: `founding100Leads.list`
- Goedkeuren: `founding100Leads.approve({ leadId })`
- Afwijzen: `founding100Leads.reject({ leadId, reason })`
- Uitnodigen/hervatten: `founding100Leads.sendInvitation({ leadId, origin })`

De knop **Goedkeuren en uitnodigen** voert twee afzonderlijke serveracties uit. Daardoor blijft zichtbaar of de aanvraag wel is goedgekeurd terwijl e-mailverzending nog mislukt of gesloten is.

## Status en datamodel

Additieve migratie `0044_slippery_the_anarchist.sql` voegt aan `founding100Leads` toe:

- `customerId`: gekoppeld contactrecord, niet een woning.
- `decisionBy` en `decidedAt`: wie en wanneer besliste.
- `rejectionReason`: intern vastgelegde reden.
- `invitationLastSentAt`: laatste succesvolle verzending.
- `invitationError`: laatste provider- of gatefout.

De bestaande aanvraagvelden blijven de bron voor marketingtoestemming. De adminweergave toont die keuze expliciet; de uitnodigingsroute verandert deze keuze niet.

## Idempotentie en foutafhandeling

- Een tweede goedkeuring hergebruikt het bestaande `customerId` en maakt geen tweede klantrecord.
- Bij een niet-gekoppelde klant wordt bij een resend een nog geldige, niet-geaccepteerde uitnodigingstoken hergebruikt.
- Een e-mailfout maakt de goedkeuring niet ongedaan. De fout wordt opgeslagen en de beheerder kan opnieuw proberen.
- Een reeds gekoppelde gebruiker ontvangt de bestaande loginmailroute, geen registratielink.
- Elke beslissing en verzendpoging wordt via de bestaande centrale `auditLog` vastgelegd.

## Testbewijs

Gerichte proceduretests: `server/founding100Leads.test.ts` — 5/5 geslaagd.

Gedekt:

1. normale gebruiker wordt server-side geweigerd;
2. goedkeuring is idempotent en auditbaar;
3. goedkeuring verandert geen woningdata;
4. uitnodigingsretry maakt geen tweede invite/account;
5. providerfout wordt opgeslagen en kan worden hervat;
6. afwijzing legt beslisser, tijdstip en reden vast.

Regressie: 446 tests geslaagd, 12 overgeslagen. TypeScript-check en productiebuild geslaagd.

## Nog niet vrijgegeven

Geen echte uitnodigingsmail, accountactivatie, wachtwoordherstel of productiepublicatie is door deze bouwstap geactiveerd. Voor de gecontroleerde proef zijn precies twee beheerde testmailadressen nodig; de e-mail- en customer-activationgates blijven gesloten totdat de afzonderlijke testvrijgave is ingesteld.
