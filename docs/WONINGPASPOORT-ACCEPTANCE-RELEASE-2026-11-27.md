# WoningPaspoort acceptance-release — 27 november 2026

## Status

**Geïmplementeerd en lokaal policy-getest; niet geactiveerd, niet gepubliceerd en niet verzonden.**

Deze release is een aparte, fail-closed tijdelijke autorisatie naast de bestaande algemene capability-gates en de bestaande `.invalid`-testreleases. De algemene gates blijven gesloten.

## Begrenzing

De policy werkt alleen wanneer alle voorwaarden tegelijk waar zijn:

- release-ID `VV7-WP-ACCEPTANCE-2026-11-27` is expliciet ingesteld;
- `NODE_ENV` is niet `production`;
- `TEST_ISOLATED=true`;
- `DATABASE_URL` wijst naar een loopback-MySQL-database;
- server-side ontvanger is exact één van de twee directie-geautoriseerde adressen;
- het adres is gebonden aan één customer-ID en property-ID;
- per adres is maximaal één invitation en één password-reset-reservation mogelijk;
- reservations zijn eenmalig, kort geldig en kunnen individueel worden ingetrokken;
- het acceptance-window sluit automatisch uiterlijk 30 minuten na de eerste reservation.

Er worden geen tokens, links, wachtwoorden, API-sleutels of providergegevens gelogd.

## Wijzigingen

- `server/woningPaspoortAcceptance.ts`: aparte policy, allowlist, runtime-isolatie, ID-binding, counters, reservations, revocatie en automatische vervaldatum.
- `server/email.ts`: invitation- en password-resettemplates kunnen uitsluitend met een eenmalige acceptance-reservation langs de bestaande Resend-adapter; de generieke e-mailgate blijft ongewijzigd gesloten.
- `server/routers.ts`: normale `invitations.send` gebruikt alleen bij actieve acceptance-release de korte tokenverval, ID-binding en cleanup bij providerfout.
- `server/auth.ts`: normale forgot-password-flow gebruikt alleen bij actieve acceptance-release de korte resetverval, binding en cleanup bij providerfout.
- `server/woningPaspoortAcceptance.test.ts`: gerichte negatieve en positieve policytests.

## Verificatie

- Acceptance-policytests: **4/4 PASS**.
- Mailconfiguratie- en e-mailgatetests: **7/7 PASS**.
- Totaal gerichte tests in deze wijziging: **11/11 PASS**.
- `pnpm check`: **PASS**.
- `pnpm build`: **PASS**.
- Geen databasewrites, invitations, accounts, dossierdata of Resend-verzending uitgevoerd.

## Concrete blokkade vóór echte proef

Er is geen lokale MySQL/MariaDB-server, Docker of Podman beschikbaar. De actieve `DATABASE_URL` wijst naar de gedeelde TiDB-omgeving en mag voor deze proef niet worden gebruikt. Daardoor kan de vereiste geïsoleerde testdatabase niet veilig worden gestart binnen de bestaande infrastructuur.

De resterende handeling is daarom: beschikbaar stellen van een geïsoleerde, loopback-bereikbare MySQL/TiDB-backing store die door het bestaande project en de bestaande Resend-adapter wordt gebruikt. Daarna moeten HTTPS-bereikbaarheid, synthetische dossieraanmaak, provideracceptatie en menselijke inboxcontrole nog éénmalig worden uitgevoerd. Tot dat moment blijft de release niet-geactiveerd en blijven beide uitnodigingen on verzonden.
