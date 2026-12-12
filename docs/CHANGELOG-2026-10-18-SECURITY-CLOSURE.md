# Security closure — MijnComfortabel

**Datum:** 18 oktober 2026  
**Scope:** afgeschermde ontwikkelomgeving, geen productiepublicatie  
**Status:** technische risicoreductie uitgevoerd; niet release-ready

## Uitgevoerd

- JWT-sessieconfiguratie faalt gesloten wanneer `JWT_SECRET` ontbreekt of korter is dan 32 tekens. Er is geen vaste fallbacksecret meer.
- Elke request resolveert de sessie opnieuw naar een **actief** account. Een gedeactiveerd account kan een nog geldige cookie niet gebruiken.
- Kritieke gebruikers-, rol- en membershipmutaties zijn admin-only, transactioneel en vereisen een kritieke auditwrite. Mislukt de auditwrite, dan wordt de wijziging teruggedraaid.
- `propertyMembers` heeft een unieke `(userId, propertyId)`-constraint. Dit voorkomt dubbele actieve of pending lidmaatschapsrijen voor dezelfde combinatie.
- Een centrale releasegate staat standaard dicht voor: e-mail, AI/MATI, openbare bronverrijking, partnerinvoer, documentopslag en klantactivatie.
- De gates zitten vóór providerverkeer; partnerinvoer staat zelfs vóór parser en authenticatie stil. Uploadroutes stoppen vóór multipartverwerking; niet-ingelogde calls worden al op sessieniveau geweigerd.
- Documentopslagreferenties zijn uit klantdocumentlijsten verwijderd. Directe documentverwijdering is geblokkeerd totdat byteverwijdering en back-upretentie aantoonbaar zijn gevalideerd.
- Directe inspectiefoto- en document-UI-links zijn tijdelijk verborgen. Brandingassets blijven openbaar en bevatten geen klantinhoud.
- Beveiligingsheaders toegevoegd: `nosniff`, frame-deny, strikte referrer policy, beperkte permissions policy, COOP en `no-store` voor API-responses. Login heeft een lokale ontwikkellimiet van 10 verzoeken per minuut per server-waargenomen IP.
- Minimale privacy-state-machine toegevoegd: inzage, correctie, beperking, overdraagbaarheid, accountstop en erasure-aanvraag. Accountstop trekt toegang en memberships transactioneel in. Erasure wordt correct als `blocked_storage` geregistreerd, maar voert geen onbewijsbare byteverwijdering uit.

## Bewust niet geactiveerd

- Geen e-mail, MATI/AI, PDOK, partnerintake, documentupload of klantactivatie.
- Geen echte privacyverwijdering van storagebytes of backups.
- Geen klantuitnodiging, registratie, nieuwe klantactivatie of productiepublicatie.

## Validatie

- **290 Vitest-tests geslaagd**, 1 bestaande opt-in Resend-providercheck overgeslagen.
- TypeScript-check geslaagd.
- Productiebuild geslaagd.
- Negatieve runtimechecks: registratie `503`, Founding-aanmelding `503`, partnerintake `503`, anonieme upload `401`.
- Securityheaders aantoonbaar aanwezig op `/api/auth/me`.

## Resterende blokkerende punten

1. KMS/managed key rotation en formeel secret lifecycle-beleid.
2. Distributed rate limit, WAF/IP-allowlist en centrale observability/alerting.
3. Content-/malwarecontrole plus server-side objectdownload met aantoonbare objectautorisatie.
4. Providerattestaties voor hosting, opslag, backups, retentie, regio, DPA/subverwerkers en doorgiften.
5. Bewijs van byteverwijdering inclusief backupretentie vóór een `erasure`-uitvoering.
6. Formele juridische documentvrijgave, DPIA, incidentproces, testacceptatie en Founder/CTO-releasebesluit.
