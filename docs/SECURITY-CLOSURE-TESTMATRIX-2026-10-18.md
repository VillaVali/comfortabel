# Security closure — testmatrix

**Datum:** 18 oktober 2026  
**Omgeving:** afgeschermde ontwikkelomgeving; uitsluitend synthetische input

| ID | Controle | Resultaat |
|---|---|---|
| S01 | Geen of te korte JWT-secret | PASS — configuratie faalt gesloten |
| S02 | Inactieve sessie | PASS — gebruiker wordt bij elke sessieresolutie op `isActive` gecontroleerd |
| S03 | Manager probeert rol naar admin te zetten | PASS — `FORBIDDEN` |
| S04 | Manager probeert claim/membership te activeren | PASS — `FORBIDDEN` |
| S05 | Accountstop | PASS — user gedeactiveerd, memberships revoked, privacy-event en kritieke audit geschreven |
| S06 | Erasure-aanvraag | PASS — case is `blocked_storage`; geen byteverwijdering gesimuleerd of uitgevoerd |
| S07 | Privacycase-isolatie | PASS — gebruiker ziet uitsluitend eigen cases |
| S08 | Upload zonder sessie | PASS — `401` vóór multipartverwerking |
| S09 | Documentopslag | PASS — centrale `document_storage`-gate staat standaard dicht |
| S10 | E-mailtemplates | PASS — alle e-mailhelpers retourneren fail-closed zonder providerdispatch |
| S11 | Registratie | PASS — `503 LEGAL_PUBLICATION_REQUIRED` vóór databasegebruik |
| S12 | Founding-aanmelding | PASS — `503 SECURITY_RELEASE_STOP` vóór validatie, opslag en e-mail |
| S13 | Partner-API | PASS — `503 SECURITY_RELEASE_STOP` vóór parser en authenticatie |
| S14 | AI, PDF-LLM en openbare data | PASS — alle externe aanroepen hebben een centrale capability-gate |
| S15 | Securityheaders | PASS — `nosniff`, `DENY`, referrer, permissions, COOP en API `no-store` aanwezig |
| S16 | Volledige regressiesuite | PASS — 290 groen, 1 bestaande opt-in providercheck overgeslagen |
| S17 | TypeScript + build | PASS — typecheck en productiebuild groen |

## Grenzen van deze matrix

Deze matrix is geen penetratietest, geen DPA, geen providerattestatie en geen bewijs van fysieke objectbyteverwijdering of back-upretentie. De nieuwe lokale loginlimiet is bewust geen distributed production rate limiter.
