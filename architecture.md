# Comfortabel — architectuur

## Bestaande technische basis

React 19, TypeScript, Vite, Tailwind en bestaande componenten. Express/tRPC, Drizzle/MySQL, eigen getekende `mc_session`, rollen en `propertyMembers`. Geen herinitialisatie, infrastructuuruitbreiding of dubbele authenticatie. Execution003-billing en privacyherstel blijven apart en staan vóór gevoelige routes. Bestaande Moneybird-rawbytes, rechten en echte pilotbindingen blijven behouden.

## Eén publieke origin

Directie heeft op 12 december 2026 gekozen voor `https://mijncomfortabel.nl/activeer`, met assisted mode op `/activeer/begeleid`. De beoogde app- en landingorigin zijn beide `https://mijncomfortabel.nl`. Alle activatie-/verificatie-/conversieroutes blijven in deze applicatie. Bestaande DNS en transactionele Resendconfiguratie veranderen niet. Stefan, Comfortabel.org, externe redirects en padproxy's zijn geen releaseafhankelijkheid meer. Hun vervallen status volgt uit het directiebesluit en wordt niet als productietest geboekt.

## Bestaande activatie en acquisitie

Het getypeerde register in `shared/landingPages.ts` bevat pagina's en toegestane campagnes. De bestaande React-componenten verzorgen de mobiele drie-stappenroute. Express `acquisition` levert minimale first-party events en geaggregeerde actieve-adminstatistieken. Serverfeiten blijven gescheiden van browserstadia.

Quick Activate regelt exacte adresbevestiging, tijdelijke e-mailverificatie en veilige account-/woningkoppeling. Dezelfde backend ondersteunt self-service en assisted. Een getekend adresbewijs is geen bewijs van bewonersidentiteit. Een bestaande woning geeft uitsluitend een pending claim tenzij een bestaand actief lidmaatschap al toegang geeft. Een nieuw leeg dossier gebruikt de bestaande create-or-claim-transactie. Medewerkers krijgen geen woninglidmaatschap.

De deelnemerspoort komt vóór externe adresaanvragen en opname. Zij bindt een korte, private capability aan een gecontroleerde residentidentiteit en tijdvenster. De gewone medewerkerssessie blijft aanvullend vereist voor assisted mode. Recipientbudgetten worden in de bestaande database afgedwongen, niet in procesgeheugen. De pilotpoort opent de algemene Free-route, betaalroute of capabilitygates niet. Voorgestelde pilotconfiguratie blijft standaard gesloten tot directievrijgave.

## Schema en migratie

De metadata-only productiecontrole toont 79 tabellen en twee historische migratieregistraties. Veertien tabellen ontbreken: vier billing V2, twee privacyrestore, twee acquisitie/Quick Activate en zes inspectie-/rapportagetabellen. Eén additief release-manifest reconcileert hun definitieve definities met het actuele schema. De runner controleert vooraf kolommen, indexen en geldige migratiebronnen, en registreert alleen werkelijk voltooide stappen. Geen `db:push`, DROP, TRUNCATE of herbouw van bestaande productietabellen.

De uitvoeringsproef kopieert uitsluitend DDL en migratiemetadata naar een nieuwe geïsoleerde namespace op `127.0.0.1:3307`. Synthetische accounts, woningen, abonnementen, inspecties en bestaande financiële koppelingen dienen als behoudssentinels. Productierijen worden niet gekopieerd. MariaDB-proeven bewijzen de lokale SQL-uitvoering; TiDB-specifieke rechten, backup en provideruitvoering blijven aparte acceptatievoorwaarden.

## Retentie en herstel

Retentie wordt uitgevoerd in begrensde transactionele batches met heldere doelbinding, holds en minimaal replaybewijs. Bevestigde aanvraagscope kan worden gescrubd zonder account-, woning-, membership-, financiële of juridische joins te verwijderen. `quickActivateRequests.userId` is de gezaghebbende residentbinding; e-mail/adres/staffattributie vormen daarvoor geen vervanging. Herstelherverwijdering verwerkt deze private scope daadwerkelijk en verifieert afwezigheid.

Conceptbeleid voor ongebonden onbevestigde aanvragen en first-party events is maximaal 90 dagen met vastgelegde uitzonderingen. Bevestigde aanvragen worden doelgebonden geminimaliseerd. Verlopen tokens, replaybewijs en juridische/financiële bewijsgegevens hebben een eigen beleid. Productiecleanup vereist formele beleidsgoedkeuring; de implementatie activeert geen verwijdering van echte gegevens.

Een application-native geauthenticeerde callback en eindige runner vormen de uitvoeringsroute. Een container-`setInterval` is geen productieplanning. Registratie van een echte periodieke taak gebeurt pas na publicatie van de bijbehorende handler en aparte operationele vrijgave. Providerbackups, onafhankelijk wisjournal, herstelrechten en permanente storageverwijdering blijven externe voorwaarden. De DPA is geaccepteerd/verzonden; alleen ontvangst en toepasselijkheid moeten nog worden bevestigd.

## Transport en schaalgrenzen

De bestaande `trust proxy=1` blijft behouden. Protocol volgt de Express-transportbeslissing, niet zelfstandig een ruwe header. Hosting moet gesloten origin, overschreven forwardingheaders, echte bron-IP-bepaling en replicacontract aantonen. De preauth-parsers en proceslokale rate limits blijven als begrensde verdedigingslaag; duurzame pilot-/mailbudgetten ondersteunen gelijktijdige replicas. Geen nieuwe Redis of hostingdienst.

Reset-/verificatiemails gebruiken een expliciete server-apporigin, nooit caller-Origin of Host. Providerfouten blijven geredigeerd. De algemene bestaande mail- en public_data-gates worden niet door de nieuwe pilotpoort omzeild. Gerichte externe acceptatie blijft vereist.

## Ontwikkel- en releaseomgeving

De bestaande beheerde preview blijft op poort 3000 met een geërfde-omgevingvrije runner, alleen synthetische fixtures en testmailopvang. De bestaande loopbackdatabases/processen worden niet verwijderd. NEG-01 valideert vóór connectie. Er worden geen tests of migraties tegen de gedeelde beheerde database uitgevoerd.

Canonical main wordt via de bestaande beheerde Gitroute gecontroleerd. Een normale benoemde featurebranchpush werkt; een raw-SHA-push veroorzaakte de eerdere bundlefout. Automatisch publiceren blijft aantoonbaar uit. Een ongepubliceerde checkpoint is geen productiepublicatie. De externe publieke GitHub-repository is een afzonderlijke backup-/integratiescope; gevoelige oudere objecten worden daar niet opnieuw heen gepusht. Een schone snapshot mag de behouden GitHub-securitywijziging combineren met de nieuwe bron, zonder bestaande historie te herschrijven.

## Visuele identiteit en mobiel

De bestaande Comfortabel-huisstijl blijft: blauw `#417D9F`, koppen `#2C6D93`, diepblauw `#286181`, lichtblauw `#B8CEDB`, crème `#FAF9F7`. Originele zwart/blauwe logo's, Elms Sans en Red Hat Display blijven zelfgehost. Mobiele invoer, native labels, grotere aanraakvlakken, veilige fouten en reduced motion blijven behouden.

De PWA houdt appstart `/` en de navigatieshortcut `/activeer/begeleid`. Normale login gebruikt de exacte veilige lokale return. Android-langdrukshortcuts en iOS-URL-opdrachten zijn toestelafhankelijk; browserprofielen leveren geen fysiek toestelbewijs.

## SEO en conversiemeting

Canonical is uitsluitend de expliciete MijnComfortabel-origin. Afgeschermde pilotpagina's zijn noindex en private API's no-store. Het dashboard toont meetvenster en voorlopige dekking; stadiumratio's zijn geen cohortconversies. Een onvolledige betaalprojectie toont geen betaalpercentage. Geen dossier-/eventfabricatie.

Niet-essentiële first-party meting vereist afzonderlijke vrije keuze. Metricool-campagneautomatisering blijft uit tot aparte vrijgave. Deze ontwikkeling heeft geen AI-aanroepen of extra modelkosten.

## Welke beslissing kan Mati nu nemen?

Mati kan later op gezaghebbende activatiestatus bepalen of een paspoort is aangevraagd, bevestigd, in claimbeoordeling of daadwerkelijk gebruikt. Hij kan een ingetrokken/geanonimiseerde aanvraag uitsluiten als nieuwe adviesbron. Deze module activeert geen Mati-provider en verleent geen woningrechten of diagnose op basis van campagne/e-mail.
