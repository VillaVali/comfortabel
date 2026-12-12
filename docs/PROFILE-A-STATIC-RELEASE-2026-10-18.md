# Profiel A — reproduceerbare statische release

**Datum:** 18 oktober 2026  
**Status:** lokaal gebouwd en technisch begrensd; **niet gepubliceerd**.

## Doel

Profiel A is uitsluitend de informatieve openbare Comfortabel-website. Het artefact is technisch gescheiden van MijnComfortabel en bevat geen accounts, formulieren, portal, API-client, uploads, AI, betalingen, partnerintake, analytics, service worker, PWA of externe bronnen.

## Reproduceerbare build

```bash
pnpm build:profile-a
pnpm test:profile-a
```

Uitvoer: `dist/profile-a/` met uitsluitend:

- `index.html`
- `robots.txt`
- `BUILD-MANIFEST.txt`
- `_headers`

`index.html` bevat geen JavaScript, formulier, invoerveld, knop, externe URL, API-pad of portalroute. De controles scannen dit artefact op verboden patronen en controleren de verplichte statische headers.

## Aangetoonde lokale grens

| Controle | Uitkomst |
|---|---|
| Rootdocument | `200` |
| `/api/health` | `404` |
| `/admin` | `404` |
| `POST /` | geen succesvolle response (`501` op de lokale referentieserver) |
| Cookies | geen `Set-Cookie` in de gecontroleerde responsbody |
| Artefactbestanden | exact vier allowlisted bestanden |
| API/externe/portal-patronen | niet aangetroffen |

Deze test gebruikt uitsluitend een lokale referentie-server. De `_headers`-file wordt daar niet afgedwongen; headergedrag moet **na** een eventueel toekomstig static-host deployment nog op de echte Profile-A-origin worden geverifieerd.

## Verplichte separate deploygrens

Profiel A mag **niet** worden geserveerd door de bestaande Express/Vite-app, `pnpm start`, root-`dist/` of een SPA-fallback. De huidige MijnComfortabel-app bevat bewust portal- en API-oppervlakken die Profiel A uitsluit.

Een toekomstige deployment moet uitsluitend de vier allowlisted bestanden van `dist/profile-a/` publiceren op een **afzonderlijke origin/static host** met:

- echte static-only serving; geen proxy naar portal/API en geen catch-all rewrite;
- `GET`/`HEAD` only of equivalent method policy;
- de meegeleverde CSP, `form-action 'none'`, `connect-src 'none'`, `script-src 'none'`, frame- en referrerregels;
- post-deploy black-boxcheck dat `/api/*`, `/login`, `/registreren`, `/aanmelden`, `/mijn/*`, `/admin/*`, `/privacy`, `/algemene-voorwaarden` en `/manus-storage/*` 404/410 opleveren;
- netwerkcontrole: nul third-party verzoeken, nul cookies en geen service worker/cache.

## Juridische grens

De bouw leest alleen de centrale merk-/exploitantconfiguratie tijdens buildtijd. De output toont Villa Vali Projects B.V. als huidige exploitant (KvK 99533162) en bevat geen concepttekst van privacy of voorwaarden, geen consent en geen overeenkomst. Juridische concepten blijven niet gepubliceerd.

## Releasebesluit

**Niet geschikt voor publicatie op de bestaande MijnComfortabel-origin.** Een separate static-host target plus de genoemde post-deploy hosting-/securitycheck is het eerstvolgende concrete goedkeuringspunt.
