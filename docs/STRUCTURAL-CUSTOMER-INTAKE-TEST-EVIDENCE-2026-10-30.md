# Technisch testbewijs — structurele klantinvoer releasekandidaat

**Functionele releasecommit:** `c072643fad3987c54e1d0f030d6ae46e7687249f`
**Branch:** `feature/intelligent-invoercentrum-sprint-a`
**Componentversie:** `customer-intake-policy-2026-10-30-v1`
**Serverbundle SHA-256:** `2f2991d2f86e22480b150bfa60d457f088610ee81cfbeffd3b5837185911aa15`
**Classificatie:** CODE VERIFIED — geen providerattestatie, geen productie-evidence.

## Gerichte validatie

Uitgevoerd commando:

```bash
pnpm vitest run \
  server/customerIntakePolicy.test.ts \
  server/syntheticActiveImportSimulator.test.ts \
  server/historicalImportAccess.test.ts \
  server/uploadClientAccess.test.ts
```

Uitkomst: **4 testbestanden, 27 tests geslaagd** op `c072643fad3987c54e1d0f030d6ae46e7687249f`.

De suite bewijst broncategorie-/veiligheidsinvarianten, synthetische customer/property/membership/onderhoudsketen, replay, conflict, rollback, closed gates en uploadautorisatie voor pending/revoked/onbevoegde memberships.

## Volledige validatie

Uitgevoerd commando: `pnpm test`.

Uitkomst: **42 testbestanden geslaagd, 332 tests geslaagd; 3 testbestanden/12 tests overgeslagen** op `c072643fad3987c54e1d0f030d6ae46e7687249f`.

Overgeslagen zijn bestaande opt-in tests voor: de lokale MySQL-historical-importtestdatabase, Resend-credentials en live sessieruntime. Een skip is geen geslaagde provider-, database- of productieattestatie.

Uitgevoerd commando: `pnpm check` — **geslaagd**.
Uitgevoerd commando: `pnpm build` — **geslaagd**.
Uitgevoerd commando: `git diff --check` — **geslaagd**.

## Buildidentiteit en grens

De build maakt `dist/build-info.json` met commit en serverbundle-SHA-256. De buildinfo is alleen bewijs wanneer deze ná deploy via `/api/build-info` op de actieve server wordt uitgelezen. Deze oplevering voert geen deployment uit en bewijst daarom geen actieve productiebuild.

Bij de releasekandidaat bleven `historical_import`, `customer_activation`, `email`, `ai`, `partner_intake`, `document_storage` en `public_data` fail-closed. Er is geen echte klantimport, e-mail, MATI-call, documentopslag, partnercall, paymentactivatie, deployment of gate-opening uitgevoerd.

## Niet bewezen

De testresultaten bewijzen niet: echte bronbevoegdheid, menselijke ondertekening, provider-DPA/regio/subprocessors/retentie, backupverwijdering, mailboxaflevering, een afzonderlijke productietestdatabase of productiedeployment. Deze elementen blijven afzonderlijke releasevoorwaarden.
