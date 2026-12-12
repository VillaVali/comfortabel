# Admin Control Center V1 — 13 november 2026

## Status

**Gerealiseerd in lokale ontwikkelomgeving; niet gepubliceerd.** De bestaande securitygates blijven leidend en standaard gesloten.

## Gerealiseerde onderdelen

- Admin-only route `/admin/control-center`.
- Gebruikersoverzicht met naam, e-mail, rol en actieve status.
- Centrale featurelijst voor accountregistratie, accountgoedkeuring, WoningPaspoort, documentopslag, MATI, herinneringen, abonnementen, betalingen en betaalde AI.
- Globale MATI-standaardvraag als server-side noodstop.
- Per-gebruiker MATI-override met optionele einddatum.
- Globale uitschakeling is dominant over individuele overrides.
- Iedere mutatie schrijft een kritieke auditregel met actor, vorige waarde, nieuwe waarde en IP-adres.
- Nieuwe additieve tabellen: `adminFeatureStates` en `adminUserFeatureOverrides`.
- MATI controleert de server-side MATI-status vóór woningcontext en credits/providerverwerking.

## Bewijs

- Migratie: `drizzle/migrations/0038_slimy_bloodstrike.sql`.
- Typecheck: PASS.
- Diffcontrole: PASS.
- Productiebuild: PASS.
- Gerichte regressies: 53 tests PASS in 4 bestanden (`credits`, `integration`, `limitedRelease`, `privacy`).
- Geen echte klantdata, betalingen, imports of productiepublicatie uitgevoerd.

## Niet inbegrepen / bewust geblokkeerd

- MFA/2FA voor beheerders.
- Een technisch onderscheiden `superadmin`-rol; V1 gebruikt de bestaande server-side adminprocedure.
- Groepsrechten per klanten-/partnergroep.
- Tijdelijke toegangstokens met volledige lifecycle.
- Betaling en abonnementmutaties.
- Providercontracten of juridische liveganggoedkeuring.
- Automatische productie-opening van AI, registratie, betalingen of documentopslag.

## Beslissing

Deze sprint levert een controleerbare beheerlaag op, geen algemene productie-vrijgave. Voor echte MATI-livegang zijn nog bevoegde menselijke releasebeslissing, providerbewijs en MFA/superadmin-hardening nodig.
