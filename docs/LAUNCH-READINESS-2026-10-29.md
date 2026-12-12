# Launch-readiness — 29 oktober 2026

## Besluit

**CODE READY FOR REVIEW — geen productiepublicatie uitgevoerd.** De publieke aanvraag- en aanbodpresentatie is technisch voorbereid in de bestaande Comfortabel-app. Accountactivatie, klantimport, partnerimport, AI, documentopslag en alle overige releasegates blijven gesloten.

## Gerealiseerd

- Publieke CTA’s voor starten en pakketten verwijzen naar `/aanmelden`; bestaande-klantlogin blijft apart via `/login`.
- De aanvraagroute blijft een contactaanvraag: geen account, geen woning, geen dossier, geen uitnodiging en geen klantactivatie.
- De bestaande leadketen blijft behouden: rate limiting, honeypot, database/mockopslag, toestemmingsregistratie, UTM-attributie, audit en notificatiepad.
- De `customer_activation`-gate wordt niet geopend voor publieke aanvragen.
- De publieke aanbodteksten zijn gecorrigeerd:
  - Digitaal: €9,95 per maand.
  - Basis: €49 per maand.
  - Plus: €89 per maand.
  - Premium: €129 per maand.
  - Alle genoemde consumentenprijzen worden als inclusief btw gepresenteerd.
  - Digitaal met MATI is het uitgelichte aanbod.
  - De fysieke pakketten tonen bezoeken en MATI; onbevestigde publieke onderhoudsuren zijn verwijderd.
  - Nulmeting: €99 eenmalig, circa 45 minuten.
- De bedankpagina belooft geen account, portaaltoegang of automatische bevestigingsmail; de tekst beschrijft persoonlijke opvolging.
- De IP-rate limiting gebruikt de ene vertrouwde WebDev-proxy correct via Express `trust proxy`.
- Bestaande juridische pagina’s, privacy-/voorwaardenroutes en juridische conceptstatus zijn niet inhoudelijk aangepast of gepubliceerd.

## Validatie

- `pnpm check`: geslaagd.
- Gerichte tests `server/routers.test.ts` en `server/founding100.test.ts`: geslaagd.
- Volledige suite: **40 testbestanden geslaagd, 327 tests geslaagd, 12 bestaande tests overgeslagen** (waaronder opt-in provider-/runtimechecks).
- `pnpm build`: geslaagd.
- Previewserver: actief op [preview](https://3000-i1de53e23xm9be1u9qfi8-831e601f.us1.manus.computer).
- Desktop- en mobiele screenshots van `/`, `/abonnementen`, `/aanmelden` en `/aanmelden/bedankt` zijn gecontroleerd.
- Lokale mockaanvraag: HTTP 201 met `{"success":true,"mode":"mock"}`.
- Preview-runtime met notificatieproblemen: HTTP 502 zonder succesmelding, conform de foutafhandeling. Het synthetische QA-record is daarna verwijderd; er is geen testrecord achtergebleven.

## Resterende voorwaarde vóór echte lancering

De productie-aanvraagflow moet nog met de bevoegde mail-/providerconfiguratie worden gecontroleerd. Een mislukte notificatie geeft nu bewust HTTP 502 en geen succesmelding. Dit is een operationele releasecheck, geen reden om accountactivatie of andere gates te openen.

## Niet uitgevoerd

Geen productiepublicatie, geen GitHub-push, geen echte klantimport, geen klantactivatie, geen wijziging van bestaande klantaccounts en geen opening van `historical_import` of andere capabilities.
