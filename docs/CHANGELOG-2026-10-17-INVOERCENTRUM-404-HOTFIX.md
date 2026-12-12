# Changelog — Invoercentrum 404-hotfix

**Datum:** 17 oktober 2026  
**Branch:** `feature/intelligent-invoercentrum-sprint-a`  
**Route:** `/admin/invoercentrum`  
**Publicatie:** niet uitgevoerd

## Vastgestelde oorzaak

De component `Invoercentrum` bestond al, evenals de tRPC-router en het menu-item. In `client/src/App.tsx` stond de import en de route echter **ná** de afsluiting van de React-component en daardoor buiten de `<Switch>`. Wouter bereikte dus de catch-all `NotFound`-route. Dit was een client-side applicatie-404.

De Express/Vite SPA-fallback functioneert: een directe HTTP-aanvraag op `/admin/invoercentrum` leverde HTTP 200 met de applicatie-shell. De fout kwam dus niet uit de serverrouter. De previewroute gaat na de reparatie voor een niet-ingelogde bezoeker correct naar `/login`; dit bevestigt dat de bestaande beheerdersbeveiliging actief is en dat het geen 404 meer is.

## Herstel

- `Invoercentrum`-import verplaatst naar de reguliere importsectie van `client/src/App.tsx`.
- Route `<Route path="/admin/invoercentrum" component={Invoercentrum} />` verplaatst binnen `<Switch>` en vóór de catch-all `NotFound`-route.
- Invoercentrum-routerimport in `server/routers.ts` naar de reguliere importsectie verplaatst.
- Twee regressietests toegevoegd:
  - route staat vóór de 404-fallback;
  - menu-item wordt via dezelfde `SidebarContent` zowel voor desktop als mobiele drawer gebruikt.
- Toegangsgrens getest: niet-ingelogd geeft `UNAUTHORIZED`; gewone klantrol geeft `FORBIDDEN`.

## Domeinen en cache

- `comfortabel.manus.space` en `mijncomfort-a8mtknzo.manus.space` zijn beide gekoppeld aan ditzelfde WebDev-project en laden op dit moment dezelfde oudere bundel (`index-C1m8HqQD.js`).
- Beide domeinen laten de oude client-404 zien; dat is de verwachte situatie zolang deze hotfix niet wordt gepubliceerd.
- De preview heeft geen geregistreerde service worker of PWA-cache.
- Op `comfortabel.manus.space` bestaat wel een oude Workbox-precache, maar geen actieve service worker in de gecontroleerde browsersessie. De 404 komt uit de oude bundel, niet uit een actieve cache.

## Validatie

| Controle | Resultaat |
|---|---|
| Directe previewroute, niet-ingelogd | PASS — redirect naar `/login`, geen 404 |
| Herhaalde directe preview-aanvraag | PASS — zelfde correcte authgedrag |
| Mobiele previewroute | PASS — responsieve login-/authgrens zichtbaar |
| Route- en navigatieregressies | PASS — 4/4 tests |
| Volledige regressiesuite | PASS — 197 tests, 1 bestaande opt-in providercheck overgeslagen |
| TypeScript | PASS |
| Productiebuild | PASS |
| Publieke domeinen | BEWUST NIET GEWIJZIGD; tonen nog oude 404 |

## Niet uitgevoerd

Geen echte klantdossiers geopend. Geen Moneybird-import, uitnodiging, mail of klantactivatie uitgevoerd. Geen publicatie naar een bestaand domein uitgevoerd.

## Volgende stap

Na gerichte publicatievrijgave: uitsluitend deze bestaande hotfix-versie publiceren naar het gekoppelde WebDev-project. Daarna dezelfde directe route op beide domeinen opnieuw openen en de PWA-bundelversie controleren.
