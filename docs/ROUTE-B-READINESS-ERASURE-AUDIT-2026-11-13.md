# Comfortabel — Erasure Audit & Route B Readiness

**Datum:** 13 november 2026  
**Basis:** checkpoint `a14a2cac`; lokale vervolgwijziging voor auditverificatie.  
**Scope:** uitsluitend customer-only erasure-audit en read-only Route B-status. Geen nieuwe verwijdering, AI-call, betaling, import of productiepublicatie.

## 1. Erasure-audit

De bestaande tabel `auditLog` blijft de enige auditadministratie. De customer-only route schrijft de kritieke actie `privacy.customer_erasure` met actor-ID, customer-ID, scope, impact en timestamp. Er is geen tweede erasure- of auditlogtabel toegevoegd.

Na de database-delete voert dezelfde transactie automatisch vier controles uit: het customer-record ontbreekt, er zijn geen onverwachte woningen, er zijn geen onverwachte invitations en het kritieke auditrecord bestaat. Alleen wanneer alle vier waar zijn, wordt de auditregel aangevuld met `verification.status = PASSED` en retourneert de route succes. Anders volgt een exception en wordt de transactie teruggedraaid.

Het Admin Control Center leest deze bestaande `auditLog`-regels read-only en toont tijdstip, actor-ID, customer-ID, status, verwijderde aantallen, verificatiestatus en eventuele provider-/backupblokkade. De bestaande dashboardquery wordt na mutaties geïnvalideerd; er is geen aparte cache of tweede klantadministratie.

## 2. Route B-readiness

| Onderdeel | Status | Bewijs / beperking |
|---|---|---|
| Superadmin Control Center | **GEREED** | Admin-only route, bestaande adminprocedure, globale MATI-noodstop, individuele override en erasure-auditweergave. Een technisch aparte MFA/superadminrol is niet gebouwd. |
| Gebruikersrechten en feature flags | **GEREED** | Server-side adminmutaties, kritieke auditlogging, globale status dominant over individuele override. |
| MATI AI-providerkoppeling | **GEBLOKKEERD** | Codepad bestaat; `ai`-gate en provider-release blijven gesloten. Geen live AI-call uitgevoerd. |
| MATI standaardvraag — 2 credits | **GEREED** | Tarief staat centraal in `shared/credits.ts`; reserveren vóór provider-call en commit/release zijn getest. |
| Creditreservering en definitieve afschrijving | **GEREED** | Transactionele ledger met idempotency-key; gerichte credit- en limited-release-tests groen. |
| Credits-dashboard | **GEREED** | Portal-saldo en historie zijn aangesloten op dezelfde ledger; build/typecheck groen. Geen betaling geactiveerd. |
| AI-noodstop | **GEREED** | Globale MATI-status wordt server-side vóór woningcontext, credits en providerverwerking gecontroleerd. |
| Uitnodigingsregistratie | **GEBLOKKEERD** | `customer_activation`, juridische registratie- en e-mailgates blijven fail-closed. |
| Bestaande productiepublicatie | **NIET GEREED VOOR ROUTE B** | Publieke/publiceerbare shell bestaat, maar gecontroleerde klantactivatie, live MATI en externe providerverwerking zijn niet vrijgegeven. |

## 3. Testbewijs

Typecheck: **PASS**. Productiebuild: **PASS**. Gerichte regressies: **57 tests PASS in 6 bestanden** vóór de laatste verificatiehelper; de nieuwe verificatiecontracttest voegt 2 tests toe. `git diff --check`: **PASS**. Geen echte klantverwijdering, AI-call, betaling of productiepublicatie uitgevoerd in deze sprint.

## Besluit

**NO-GO voor Route B-productie-livegang.** De beheerlaag, credits en noodstop zijn technisch gereed op code- en testniveau. De klantreis blijft gesloten door de bestaande `customer_activation`, `email` en `ai`-gates. Voor een gecontroleerde Route B-livegang zijn afzonderlijke menselijke releasebesluiten, providerbewijs en een expliciete productiecontrole nodig.
