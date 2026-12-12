# Browser validation notes

- Preview route `/mijn/woning/180001` redirected to `/mijn/onboarding` because the persisted browser account (Villa) has not completed onboarding.
- Onboarding rendered successfully with Dutch UI, four progress steps, and the button `Woning toevoegen`.
- No client-side runtime error was visible in this check.
- The authenticated browser session is not the Golden Case #001 account, so conflict/refresh testing for Manon could not be completed in this session.

## Follow-up

Na de browser-overname startte de sessie op `about:blank`. De preview is opnieuw geopend; de applicatie was op het laatste meetmoment nog aan het laden. De juiste Manon-account is daardoor nog niet bevestigd.

## Authenticated admin check

De juiste sessie is bevestigd als `Villa Vali Admin` (`info@villavali.nl`). De pagina Beheer & validatie toont `Manon sibie` in het rolbeheer. De klik op de woningnavigatie landde eerst op Beheer & validatie; de woninglijst moet nog worden geopend voor de inspectiecontrole.

## Golden Case #001 admin check

De juiste adminomgeving toont woning `Cor bruijnweg 94, Wormerveer` met `Bewoners 4`, abonnement `Digital • Actief` en één afgeronde nulmeting van 3-9-2026 met score C. Op dezelfde pagina staat echter nog de actie `Nieuwe 0-meting`. De serverguard blokkeert een tweede start, maar de admin-UI moet deze actie nog semantisch wijzigen naar een vervolginspectieactie of duidelijk worden vergrendeld.

## Golden Case #002 klantportal

Na login als Rok Valpoort gaf `/mijn/woningen` een 404. De route `/mijn` bestaat wel maar stond tijdens de eerste controle nog op `Laden...`; de woningroute is daarom nog niet visueel bevestigd.

## Klantbevestiging Golden Case #002

Patrick heeft vanuit de ingelogde Rok Valpoort-sessie bevestigd dat de klantportal de tekst `De klant geeft aan dat alles goed is.` toont. De eerdere interne observatie over ongeïnteresseerd gedrag is niet zichtbaar. De scorekaart toont 100/100, klasse A, de neutrale omschrijving `Hoge score in deze inspectie` en dossiercompleetheid 40%.

## 4 september 2026 — adresintegriteit Golden Case #002

De route `/mijn/woningen` bestaat niet en retourneert een 404. Op de juiste klantdashboardroute `/mijn` toont de kaart voor Golden Case #002 **Top Naeffstraat 22, 1507 XW Zaandam**. Dit wijkt af van de eerder in de PoC bevestigde en opgeslagen PDOK/BAG-provenance voor **Top Naeffstraat 21, 1507 XW Zaandam**. De mismatch is als P0-data-integriteitsincident geregistreerd; er wordt niet verder verrijkt of gescoord totdat het canonieke adres is vastgesteld.

## Resend-resetdiagnose

- [2026-09-04] In het Resend-account van `info@villavali.nl` is een recente sleutel `Comfortabel` met verzendrechten zichtbaar en als recent gebruikt gemarkeerd. De minimale `GET /domains`-aanvraag wordt in Resend gelogd met HTTP 401. De provider wijst dus de gebruikte sleutel af vóór een e-mail wordt verwerkt; afzender- en resettemplatevalidatie zijn hiermee niet de primaire oorzaak.
- [2026-09-04] Na verificatie van het verzendsubdomein `send.villavali.nl` en wijziging van de transactionele afzender toont Resend twee recente wachtwoordresetmails aan het testaccount met status `delivered`. De resetlink zelf is niet bekeken of opgeslagen.
- [2026-09-04] Vervolgcontrole: Resend registreert de recente resetmails als `delivered`; de suppressions-lijst is leeg. Er is dus geen Resend-bounce-, complaint- of suppressieblokkade voor de ontvanger zichtbaar. Een ontbrekende zichtbaarheid in de mailbox moet verder in de mailbox/threading/filtering worden gecontroleerd.
- [2026-09-04] Na een nieuwe productie-resetaanvraag gaf de app HTTP 200. De Resend-verzendlijst toonde na verversing echter geen nieuwe rij, alleen de twee eerdere afgeleverde berichten. De generieke apprespons betekent daarom nog niet dat de nieuwe aanvraag daadwerkelijk door de mailhelper is verstuurd; vervolgdiagnose moet server-side token- en verzendpadcontrole omvatten.
- [2026-09-04] Resend Domains toont `villavali.nl` als `Verified`, maar `send.villavali.nl` als `Not Started`. Een afzender op het subdomein kan hierdoor geen betrouwbare productieaflevering garanderen; de bestaande verificatie hoort bij het hoofddomein.
- [2026-09-04] Na het expliciet opslaan van `MijnComfortabel <no-reply@villavali.nl>` als afzender en de daaropvolgende productiehertest verscheen een nieuwe resetmail onmiddellijk in Resend met status `Delivered`. De hoofddomeinafzender is hiermee operationeel bevestigd; resetlink en inhoud zijn niet geopend of opgeslagen.
- [2026-09-04] Gecontroleerde PDOK-onboardingproef in preview: eerste lookup voor Top Naeffstraat 21, 1507 XW Zaandam toonde tijdelijk de fallbackmelding dat de openbare bron niet bereikbaar was. Directe controle van dezelfde lokale API-route gaf daarna HTTP 200 in circa 2,1 seconden met PDOK-kandidaten. Geen woning of paspoort is aangemaakt.
- [2026-09-04] De tweede browserlookup in dezelfde gecontroleerde onboardingproef gaf opnieuw de fallbackmelding dat de openbare bron niet bereikbaar was. Daarmee is het geen eenmalig laadmoment: de browserroute en lokale API-route gedragen zich inconsistent. Er is geen woning aangemaakt of bronkeuze bevestigd.
- [2026-09-04] Na verhoging van de PDOK-timeout van 3,5 naar 8 seconden gaf dezelfde browserlookup voor Top Naeffstraat 21, 1507 XW Zaandam weer vijf kandidaatresulaten, waaronder de verwachte kandidaat op nummer 21. Er is nog geen kandidaatbevestiging of paspoortaanmaak uitgevoerd.
- [2026-09-04] Handmatige PDOK conflict- en refreshproef afgerond zonder paspoortaanmaak: kandidaat Top Naeffstraat 21 is geselecteerd en de expliciete BAG-bronbevestiging aangevinkt. Na uitsluitend wijziging van huisnummer 21 naar 22 verdwenen zowel kandidaatkeuze als bevestiging direct. Daarna gaf ongeldige postcode 0000 AA de juiste invoerfout en herstelde geen oude kandidaat of provenance. De proef is vóór de knop ‘Volgende’ beëindigd.
- [2026-09-04] Voor Golden Case #001 meldde Patrick een login als Manon, maar de gedeelde browsersessie laadde als `Villa` en werd naar onboarding gestuurd. Een klantportal- en Mati-controle als Manon is daarom nog niet uitgevoerd.
- [2026-09-04] Bij een tweede browserovername startte de gedeelde sessie opnieuw op `about:blank`; na heropenen van `/mijn` stond de portal nog op laden. De Manon-sessie is hiermee in deze gedeelde omgeving nog niet objectief bevestigd.
