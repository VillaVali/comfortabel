# Comfortabel huisstijl — 3 december 2026

De publieke website, klantomgeving en gedeelde beheercomponenten gebruiken het aangeleverde blauwe/crème palet, ronde knoppen en de voorgeschreven webfontalternatieven. Deze release verandert uitsluitend presentatie. De bestaande aanvraag-, account-, woning- en betaalwerking blijft behouden.

## Ontwerpbron

Leidend bestand: `Comfortabel-huisstijl_261203_173606.pdf`, twee pagina’s, gedeeld in het Comfortabel-project. SHA-256: `81e2a8abd38fe2dadd7a41b45cbbb4273aba3780005b9231ac2f92ee887d1b03`.

Hoofdblauw `#417D9F`, koppenblauw `#2C6D93`, diepblauw `#286181`, lichtblauw `#B8CEDB` en crème `#FAF9F7` zijn centrale Tailwind-tokens in `client/src/index.css`. Tekst gebruikt `#1F2C36`; de aanvullende donkere en hoverkleuren zijn `#1F3D52` en `#2D5773`. Het originele zwart/blauwe Comfortabel-logo is behouden, zonder filters of kleurwijziging, op lichte navigatievlakken. Logoblauw is niet als algemene interfacekleur gebruikt.

Koppen gebruiken Elms Sans en lopende tekst Red Hat Display: de webalternatieven uit het aangeleverde document. Agrandir Wide/Madani zijn niet zonder afzonderlijke weblicentie ingebed. De originele variabele WOFF2-bestanden zijn via bestaande Manus-projectopslag beschikbaar; de oude Google Fonts CSS-links zijn verwijderd. De SIL OFL-licenties staan in `docs/font-licenses/`. Geen nieuwe betaalde dienst toegevoegd.

Fontbronnen: [Elms Sans](https://fonts.google.com/specimen/Elms+Sans), [licentie](https://fonts.google.com/specimen/Elms+Sans/license), [Red Hat Display](https://fonts.google.com/specimen/Red+Hat+Display), [licentie](https://fonts.google.com/specimen/Red+Hat+Display/license). Kopfont 100–900, bodyfont 300–900; alleen de normale Latin-varianten zijn ingebed, met systeemfallback voor andere tekens.

Knoppen zijn pillvormig, centrale kaarten hebben een radius van 20 px. Acties en focusstaten hebben contrastrijke kleuren; wit op hoofdblauw heeft berekend 4,51:1 contrast, wit op diepblauw 6,74:1. Kleine tekst op lichte vlakken blijft donker. Rode/groene/oranje statusweergaven en energielabelkleuren zijn behouden. De vaste dienstenactie blijft dezelfde route gebruiken en bedekt de mobiele klantnavigatie niet.

## Implementatiegrens

De palet-/fonttokens, gedeelde layouts/Button/Card, pagina-classes en PWA-themakleur zijn gewijzigd. De nieuwe pure `client/src/lib/brand.ts` bevat alleen visuele abonnementskleuren. Financiële tierconstanten blijven in `shared/const.ts`; inline tinten gebruiken `color-mix` in plaats van ongeldige hex-alpha achter CSS-variabelen.

API-documentatie: geen nieuwe of gewijzigde API, procedure, invoer, uitvoer of endpoint. Bestaande handlers, routes, labels, toestemmingsvelden, foutmeldingen, guards, checkoutbinding en betaalverificatie blijven behouden. Juridische tekst, versies en hashes zijn niet aangepast.

Database-overzicht: geen tabel, kolom, index, relatie, migratie of databinding gewijzigd. Geen productie-DB-query of -write gebruikt voor tests; geen account, woning, recht, aanvraag of providercontract gewijzigd. Geen geheimen, configuratieflags, Moneybird-instellingen, webhook, e-mail of financiële handeling gewijzigd.

Welke beslissing kan Mati nu nemen? Deze release voegt geen module of beslislogica toe. Mati’s bestaande autorisaties, advieswerking en credits blijven ongewijzigd.

## Acceptatie

Functionele AST-manifestvergelijking van alle 46 gewijzigde TSX-bestanden tegen baseline: 46/46 PASS voor beschermde handlers, API/hook-aanroepen, routes, invoer-/toestemmingsattributen en guardvoorwaarden. De componentuitvoerder vergeleek tevens de class-state-voorwaarden: identiek.

Brede geïsoleerde regressie: 1166 PASS, 0 FAIL, 60 SKIP in 76 geselecteerde testbestanden; 69 PASS en 7 geheel SKIP. Dertien bestaande verplicht-DB-testbestanden zijn apart uitgesloten omdat deze visuele release geen runtimeDB-tests autoriseert. De 60 skips betreffen bestaande optionele DB-/runtime-/providerproeven zonder testdatabase of echte providersleutels; ze worden niet als PASS geteld. Alle runtime-DSN’s en providerconfiguratie zijn vooraf uit de testomgeving verwijderd.

De eerste brede run had 44 FAIL door de doelbewuste importblokkade van het Pricing-testharnas voor de nieuwe pure kleurmodule. Het harnas laadt nu expliciet de echte pure kleurmodule; alle andere niet-toegestane imports blijven geblokkeerd. Alle 44 bestaande checkout-/returntests zijn daarna geslaagd; geen gedragsassertie verwijderd.

Echte Chromium-aanvraagproef: 12/12 PASS op 1440/390/320 px voor logo/font, native labels, bereikbare knop, consentvalidatie, API-fout, behoud invoer, pending/dubbelklik, bevestiging en legacy Founding-route. Echte Chromium-betaalbedankproef: 12/12 PASS met synthetische active/pending/error/ongeldige woning/uitgelogde staten en browser-back. Alle API-, externe en muterende verzoeken zijn onderschept; geen echte aanvraag, mail, DB- of provideractie. De groene actieve betaalstatus is uitsluitend een fixture, geen nieuw productie-betaalbewijs.

Representatieve Chromium-proef: 30/30 PASS voor tien routeprofielen op 1440/390/320 px: homepage, abonnementen anoniem, diensten, login, wachtwoordherstel, privacy, voorwaarden, synthetisch klantdashboard, credits en gesloten pilot. Fonts geladen, origineel logo zonder filter, geen horizontale overflow, klantnavigatie en dienstenactie bereikbaar. Een bestaande CardTitle is een div; het testharnas herkent dat nu expliciet en CardTitle heeft de kopfont. De mobiele proef vond tevens vaste-navigatieoverlap bij de laatste creditactie en een niet-omlopende homepagefooter op 320 px; onderruimte/footerwrap zijn gecorrigeerd en alle dertig controles zijn vervolgens geslaagd. Alle API-/externe verzoeken zijn onderschept. Samen met aanvraag en betaalbedankpagina: 54/54 synthetische browsergevallen geslaagd.

Finale `pnpm check`, `pnpm build` en `git diff --check`: PASS. De gebouwde serverbundle blijft exact SHA-256 `a62769e8b9139431ed5d2ba340ffc9dbe8867a577f21925cb2cb06fbee81ca66`, gelijk aan de vorige productieversie: backendcode byte-identiek. Runtime-secretmatchscan: 0. Preview van aanvraag/login/diensten is visueel gecontroleerd met werkelijk geladen opslagassets. Geen claim dat bestaande optionele DB-/providerproeven opnieuw tegen productie zijn uitgevoerd.

## Rollback

Voorgaande productie/checkpoint: `1c208f1e0cffa82599733dded5c0bab3b6323ee4`. Vóór publicatie read-only bevestigd via publieke `/api/build-info`, HTTP 200. Herstel deze versie via bestaande WebDev-versiegeschiedenis. Er is geen database-rollback of migratie nodig. De bestaande autopublish-instelling is niet gewijzigd; live-identiteit wordt na checkpoint afzonderlijk gecontroleerd.
