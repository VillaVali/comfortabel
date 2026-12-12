# Comfortabel — logo op laad- en opstartscherm

Datum: 3 december 2026. Baseline/rollback: `90cf6213375ab64549e5e4dd1e8c3f388a792d3a`.

## Aanleiding en wijziging

De PWA-iconen van 192 en 512 pixels bevatten nog het oude goudkleurige huisje op donkerblauw. Vervangen door het originele Comfortabel-logo, volledig behouden en proportioneel verkleind op crème `#FAF9F7`. De actieve manifestverwijzingen hebben nieuwe `v2`-bestandsnamen tegen URL-cachehergebruik. Oude icon-URLs bevatten eveneens het logo. Apple-touch-icoon is nu werkelijk vierkant (180 pixels); favicon eveneens uit hetzelfde oorspronkelijke logo.

Het eerste HTML-scherm bevat het originele logo met toegankelijke laadstatus voordat React beschikbaar is. React vervangt deze fallback direct, zonder timer of extra wachttijd. Login, klantlayout en beheerlayout gebruiken één presentatiecomponent `BrandLoadingScreen`, met origineel ongefilterd logo, crème achtergrond, blauwe indicator en respect voor reduced-motion. Het logo wordt vroeg gepreload. Normale authenticatie, redirects en rol-/woningguards blijven intact.

Reproduceerbare icoonomzetting: `python3 scripts/generate-brand-icons.py /pad/naar/origineel-logo.png` (Pillow, alleen development). Geen nieuwe merkafbeelding, geen crop, geen kleurfilter. De complete logo-afbeelding past binnen de centrale maskable-veilige cirkel.

## Bewijs

- `pnpm check`: PASS.
- `pnpm build`: PASS.
- `git diff --check`: PASS.
- DB-vrije regressie via bestaande gescrubde runner: **1.174 PASS, 0 FAIL, 60 SKIP**; 70 geslaagde en 7 geheel overgeslagen bestanden. Dertien bestaande verplichte databasebestanden afzonderlijk uitgesloten. Skips zijn geen PASS en er is geen nieuwe volledige database-integratierun geclaimd.
- Acht nieuwe pure bron-/assettests voor HTML-opstart, logo-loader, drie authlaadtoestanden, behouden guards, manifest/cache-URLs en PNG-afmetingen zijn inbegrepen in bovenstaande telling.
- Echte Chromiumproef: **11/11 PASS**: login/klant/beheer × 1440/390/320 pixels en HTML vóór JavaScript × 1440/320 pixels. Logo geladen, crème achtergrond, geen horizontale overflow, reduced-motion en verdwijnen loader na afgeronde auth gecontroleerd; klant/beheer gaan zonder sessie naar login. Alle API-, externe en muterende verzoeken onderschept; geen echte account-, mail-, database- of provideractie.
- Gebouwd manifest verwijst uitsluitend naar de nieuwe logo-iconen; iconen en vierkante Apple-asset opgenomen in service-worker-precache.
- Serverbundle byte-identiek aan baseline: SHA-256 `a62769e8b9139431ed5d2ba340ffc9dbe8867a577f21925cb2cb06fbee81ca66`.

Lokale browserbewijzen: `/home/ubuntu/brand-loading-browser/results.json`, `loader-320.png`, `loader-390.png`, `loader-1440.png`, `boot-320.png`, `boot-1440.png`.

## Architectuur, API en database

Alleen presentatie en PWA-brandassets. Geen API-, schema-, databinding-, secret-, betaal-, abonnements-, mail- of juridische wijziging. Geen nieuwe kosten of dienst. Bestaande service-worker-update- en cachebeleid ongewijzigd; geen caches gewist en geen gebruikers uitgelogd. Geen datamigratie of databaseherstel vereist voor rollback.

Welke beslissing kan Mati nu nemen? Geen nieuwe inhoudelijke beslissing: deze correctie betreft alleen merkweergave en verandert geen AI-logica of woningdata.

## Bestaande installaties

Een browser of reeds geïnstalleerde PWA kan zijn OS-opstarticoon onafhankelijk bewaren. Nieuwe icon-URLs en service-workerrevisies zorgen voor een updatepad, maar een onmiddellijke OS-iconrefresh op bestaande apparaten is niet door de website af te dwingen. Native iOS/Android-splash op een bestaand apparaat is niet in deze desktop-browserproef bewezen. Volledig sluiten/heropenen kan helpen; als een install-icon hardnekkig oud blijft, is eventueel opnieuw toevoegen van de snelkoppeling nodig. Geen noodzaak om klantaccounts of woninggegevens te wijzigen.
