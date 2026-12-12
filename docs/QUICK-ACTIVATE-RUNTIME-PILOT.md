# Quick Activate — runtimevoorbereiding en besloten pilot

**Status: prepared, default closed.** Deze template bevat geen geldige secret, deelnemerhash of live tijdvak. Invullen gebeurt uitsluitend in beveiligde projectvelden, na afzonderlijk directieakkoord en gesloten providervoorwaarden. Geen productiesecrets wijzigen vanuit de lokale testfixture.

## Vaste en gesloten waarden

```text
QUICK_ACTIVATE_APP_ORIGIN=https://mijncomfortabel.nl
LANDING_PUBLIC_ORIGIN=https://mijncomfortabel.nl
QUICK_ACTIVATE_ENABLED=false
QUICK_ACTIVATE_PILOT_AUTHORIZED=false
QUICK_ACTIVATE_PILOT_REVOKED=true
QUICK_ACTIVATE_PILOT_MAIL_CONTRACT_ACCEPTED=false
QUICK_ACTIVATE_PILOT_ADDRESS_CONTRACT_ACCEPTED=false
QUICK_ACTIVATE_RETENTION_ENABLED=false
METRICOOL_ENABLED=false
```

Bewaar bestaande Resend, DNS, Moneybird, sessionsecret en overige configuratie. De beoogde apporigin is ook nodig voor normaal authmailverkeer. Gebruik afzonderlijke hoogentropie keys voor session, adresbewijs en pilot; geen hergebruik. `QUICK_ACTIVATE_SIGNING_SECRET` minimaal 32 tekens; `QUICK_ACTIVATE_PILOT_SECRET` 43–128 base64urltekens. Nooit via chat, Git of openbare URL-query invoeren.

## Policycontract

Strict JSON: `windowId`, UTC `startsAt`, `endsAt`, `maxParticipants`, `operatorId`, `participants`. Precies twee verschillende bewoners: één `account:new` zonder userId en één `account:existing` met het vooraf gecontroleerde actieve resident-userId. Elke deelnemer heeft SHA256 van genormaliseerde e-mail en SHA256 van een afzonderlijke random 64-hex invite-JTI. Geen raw email in de policy. Operator is één bestaande actieve staffuser, geen cliënt. Duur maximaal 60 minuten, maximum 2–5 deelnemers.

De directie moet het daadwerkelijke tijdvak, de twee proefidentiteiten, bestaande accountbinding, operator en toestemming vaststellen. De ontwerpgrenzen openen geen proef. Behandel hash-only allowlists als persoonsgegevens; alleen beveiligde runtimeopslag.

## Invite-uitgifte

Geen production-signendpoint. Een bevoegd operator maakt vóór het venster via een gecontroleerde offline procedure HS256-invites met issuer `comfortabel-private-pilot`, audience `quick-activate-pilot-invite`, windowId, policyHash, emailHash en random JTI. Iat/nbf/exp binnen venster, lifetime maximaal 10 minuten. Policyhash is SHA256 van de strikt geparste policy in schema-volgorde.

Link uitsluitend op `https://mijncomfortabel.nl/activeer#invite=...` of de begeleide route. Verstrek de invite alleen via het afgesproken beveiligde kanaal. De app wist het fragment direct en wisselt één keer om. Bij verlies van respons/cookie niet automatisch opnieuw uitgeven: controleer de duurzame ledger en sluit veilig. Browserprofielen zijn gescheiden; twee vensters in dezelfde browser delen cookies.

Bij begeleide aanvraag opent de bewoner de echte bevestigingsmail in het eigen, aparte profiel. Alleen de bevestigingsknop roept eerst `/api/quick-activate/pilot/confirmation-exchange` aan en daarna `/confirm`. Het echte mailtoken bewijst de ontvanger; de oude operatorcapability wordt éénmalig ongeldig, maar de normale operatorsessie wordt niet vervangen. Geen handmatige cookieoverdracht, nieuw invitebudget of extra mail. Bij een fout niet dezelfde link in meerdere profielen proberen: controleer eerst de duurzame status.

## Activering en sluiting

Open uitsluitend nadat de exacte kandidaat live staat, schema/preflight en provider-/Securityvoorwaarden gesloten zijn. Accepted-contractflags zijn verklaringen na bewijs, geen bypass. De PDOK-defaultadapter heeft nog een code-closed gate; vóór echte pilot moet de scoped vrijgave daarvan geïmplementeerd en getest zijn.

Controleer een nieuw en bestaand proefaccount via normale routes: adres, eigen akkoord, één activatiemailpoging, bevestiging, eigen paspoort, één resetmailpoging, nieuw wachtwoord en herlogin. Capturetests gelden alleen lokaal. Werkelijke mailboxontvangst wordt onafhankelijk gecontroleerd. Geen marketing, betaling of overige ontvanger. Maximaal één poging per mailtype, inclusief onzekere bezorging.

Sluit flags en revoke, pauzeer cleanup indien nodig, verwijder daarna actieve pilotpolicy uit runtime zodat normaal wachtwoordherstel terugkeert. Behoud ledger, audits en echte account-/woningbindingen. Geen quota terugzetten tijdens actief venster. Geen automatische registratie van een scheduler op ongepubliceerde code.

## Retentiescheduler

Na beleidsgoedkeuring: registreer native callback `POST /api/scheduled/quick-activate-retention` op de gepubliceerde kandidaat en sla geretourneerde taskUid op in `QUICK_ACTIVATE_RETENTION_TASK_UID`. Platform-JWT en officiële identitylookup zijn vereist. Geen bodygestuurde task/cursor. Begin met begrensde batches en controleer uitsluitend aantallen/foutcodes. Native minimaal vijf minuten cadence; geen sandboxtimer. Afzonderlijk restorejournal en provider-permanent-delete blijven vereist.
