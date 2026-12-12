# Comfortabel — producteisen

## Bestaand platform behouden

De publieke website, gratis klantactivatie, WoningPaspoort, Eigen Huis Dossier, beheer, inspecties, betaalpilot en Execution003-billing/privacyarchitectuur blijven behouden. Quick Activate is ontwikkeld op `feature/quick-activate-v1-20261212`, met functionele basis `e62b30a84036a6d49c3f3107749e8692308880b2` en geaccepteerde lokale reparatie `f9c16cebf0658ea9c9a09c8b2cb2d88307f0f722`. Het directiebesluit FINAL RELEASE EXECUTION van 12 december 2026 autoriseert nu gerichte implementatie van migratievoorbereiding, retentie en pilotafscherming. Geen nieuwe acquisitiemodule, herbouw of infrastructuur.

De actuele canonical main wordt via het bestaande geautoriseerde Gittransport gecontroleerd en veilig geïntegreerd met behoud van beide kanten. Een definitieve ongepubliceerde kandidaat mag als checkpoint worden voorbereid, uitsluitend met bewezen `auto_publish=false`. Publicatie, productiemigraties, echte registraties, mails, financiële wijzigingen en nieuwe kosten volgen niet uit dit ontwikkelmandaat.

## Definitieve domeinarchitectuur

Alle landingspagina's, activatie, verificatie, begeleide activatie en conversiepagina's blijven binnen het bestaande MijnComfortabel-platform. De definitieve publieke activatieroute is `https://mijncomfortabel.nl/activeer`; assisted mode is `/activeer/begeleid`. De beoogde runtimewaarden zijn `QUICK_ACTIVATE_APP_ORIGIN=https://mijncomfortabel.nl` en `LANDING_PUBLIC_ORIGIN=https://mijncomfortabel.nl`.

Afhankelijkheden van Stefan, Comfortabel.org, externe redirects, padproxy's en nieuwe domeinkoppelingen vervallen door directiebesluit. Dit is een architectuurbesluit, geen geslaagde productietest. Bestaande transactionele e-mail, Resend en DNS blijven intact. Geen tweede authsysteem, database of native app.

## Acquisitie en Quick Activate V1

Eén bestaand herbruikbaar landingspaginaframework ondersteunt `/activeer` en `/lp/:slug`, campagnes, media, USP's, CTA's, SEO en gecontroleerde UTM-attributie. Titel: **Jouw woning. Alles geregeld.** Subtitel: **Alle belangrijke informatie over jouw woning overzichtelijk op één plek. Ontdek het gratis WoningPaspoort van Comfortabel®.** CTA: **Activeer mijn gratis WoningPaspoort**. Het formulier is direct zichtbaar op mobiel. Bestaande officiële huisstijl, originele logoassets en zelfgehoste lettertypen blijven leidend.

Drie stappen: officiële adresbevestiging van postcode/huisnummer/toevoeging; bewoner met actuele akkoordversies en afzonderlijke optionele vervolgcontactkeuze; tijdelijke e-mailverificatie. Geen wachtwoord of betaling tijdens aanvraag. GET verbruikt geen token. Een expliciete bevestiging gebruikt een eenmalig gehasht token. Aanvraag is geen geactiveerd dossier.

Self-service en assisted gebruiken dezelfde backend. Assisted vereist een echte actieve medewerkerssessie én bewonerinstemming. De medewerkeridentiteit komt nooit uit URL/body. Na aanvraag worden formuliergegevens uit geheugen gewist; volgende activatie krijgt nieuwe aanvraag-/funnel-ID's. De medewerker krijgt geen woninglidmaatschap.

## Account-, woning- en pilotveiligheid

Bestaande authenticatie en `propertyMembers` blijven gezaghebbend. Bestaande accounts worden niet overschreven, gedupliceerd of automatisch geheractiveerd. E-mailverificatie geeft geen recht op bestaande dossiers. Een bestaand woningdossier krijgt uitsluitend een pending claim zonder inzage, tenzij actief lidmaatschap al toegang geeft. Nieuwe lege paspoorten gebruiken bestaande create-or-claim-regels, adresuniciteit, Free-status en wacht-op-validatie-status. Betaalrechten en bestaand echt pilotbewijs blijven behouden.

Registratie heeft begrensde invoer, veilige rate limits, idempotentie, payloadconflictcontrole, transactionele opslag en audits. Adresbron en akkoordversies worden server-side gecontroleerd. Geen willekeurige redirects of URL-/HTML-/query-injectie.

Voor het beperkte productieacceptatievenster komt een echte fail-closed deelnemerspoort, naast de algemene featureflag. De server bindt deelnemersbewijs aan de juiste bewoneridentiteit en het vastgestelde venster; assisted toegang blijft daarnaast aan de echte operator gebonden. Niet-deelnemers worden vóór externe adresopvraging, aanvraag en mail geblokkeerd. Geen URL-querytokens of openbaar deelnemersregister. Mailquota moeten duurzame gelijktijdige verwerking en herstart overleven; proceslokale Maps zijn geen voldoende garantie.

Voorgestelde grenzen zijn 60 minuten, maximaal vijf deelnemers, twee gecontroleerde bewoneridentiteiten, één nieuw en één bestaand account, maximaal één activatiemail en één resetmail per proefadres, en één verantwoordelijke operator. Dit voorstel staat nog niet gelijk aan toestemming om het venster echt te openen. Geen brede publieke instroom.

## Additieve migratievoorbereiding

Reconcileer de veertien ontbrekende productietabellen: vier billing V2, twee privacyrestore, twee Quick Activate/acquisitie en zes inspectie-/rapportagetabellen. Gebruik het actuele schema en migratiehistorie uitsluitend als metadata. Lever één gecontroleerd additief migratiemanifest met voorafgaande compatibiliteitscontrole en hervatbare, herhaalbare uitvoering. Geen blind `db:push`, DROP, TRUNCATE of historische migraties ongecontroleerd als toegepast registreren.

Test daadwerkelijk op een geïsoleerde kopie van het productieschema met uitsluitend synthetische gegevens. Bewijs behoud van bestaande accounts, woningen, abonnementen, inspecties en financiële bindingen. De behouden loopbackdatabases en echte productie blijven onaangetast. Engineverschillen tussen MariaDB en TiDB blijven expliciet in het bewijs.

## Privacy, retentie en operationeel beheer

Implementeer scrub, intrekking en begrensde cleanup; productie-uitvoering blijft uit tot beleidsgoedkeuring en vrijgave. Conceptbeleid: ongebonden onbevestigde aanvragen maximaal 90 dagen, met geldige hold/bewaarplicht als uitzondering; first-party campagne-events maximaal 90 dagen, behoudens afzonderlijk gemotiveerde uitzondering. Verlopen tokens en replaybewijs krijgen een apart minimaal noodzakelijk beleid. Bevestigde aanvragen worden doelgebonden geminimaliseerd. Financiële en juridische bewijsgegevens behouden hun toepasselijke wettelijke bewaartermijnen.

Herverwijdering na back-upherstel moet ook werkelijke gekoppelde Quick Activate-persoonsgegevens verwerken. Gezagsbinding is `quickActivateRequests.userId`; medewerkerattributie of alleen e-mail/adres bewijst geen bewonersidentiteit. Geen fakehashes om scrub te simuleren. Bewaar noodzakelijke account-, woning-, membership-, financiële en juridische joins. Cleanup mag deze niet algemeen verwijderen. Tests gebruiken uitsluitend synthetische gegevens.

Automatische verwerking gebruikt bestaande application-native infrastructure met een geauthenticeerde callback, begrensde transacties, idempotentie en veilige fouten. Geen timer in een vluchtige container als productiegarantie en geen ongepubliceerde schedulerregistratie. Monitor aantallen, foutcodes en uitvoeringsstatus zonder persoonsgegevens of tokens.

De DPA is al geaccepteerd en verzonden; geen nieuwe acceptatieronde. Bundel uitsluitend de resterende providerafhankelijkheden: bevestigde DBbeheerder, credentialrotatie/intrekkingsbewijs, toegangslogonderzoek, productieback-up/herstelpunt, herstelrechten/permanente bestandsverwijdering, DPA-ontvangstbevestiging en hosting-/proxy-/replicacontract.

## Campagnemeting

Bestaande campagnebronnen en minimale first-party gebeurtenissen blijven behouden. Browserinput mag geen bevestiging, mailverzending of betaling fabriceren. Geen persoonsgegevens, token, IP of user-agent in marketingevents. Niet-essentiële analytics vereist vrije afzonderlijke keuze en blokkeert activatie niet. Dashboard blijft actief-admin-only en geaggregeerd.

Voorlopige conversiemeting toont meetvenster en dekking. Stadiumtellingen zijn geen cohortconversie. Onvolledige betaalprojectie toont geen betaalpercentage. Geen algemene dossiersweep die gebruik fabriceert. Metricool-campagneautomatisering blijft uit tot afzonderlijke vrijgave.

## Acceptatie en release

Behoud bestaande geslaagde tests en fase-2-bewijs (480 unieke geautomatiseerde PASS en vier normale signed-session-browserproeven). Voer gewijzigde en nieuwe tests daadwerkelijk uit, inclusief echte geïsoleerde migratie-, retentie-, restore- en pilotroutes. Geen skips als PASS tellen. TypeScript, build en diff-check moeten slagen. Mobiele browserprofielen zijn geen fysiek toestelbewijs.

Lever één definitieve kandidaat met bron, migratiemanifest, beveiligde runtimevoorbereiding, herstelprocedure, testbewijs, pilotconfiguratie en exacte publicatie-/terugvalprocedure. Onderscheid afgerond/bewezen, technisch geïmplementeerd, externe providerafhankelijkheid, noodzakelijke directiehandeling en releasegereedheid. Geen nieuw algemeen inventarisatierapport. Publicatie volgt pas na expliciet directieakkoord en aantoonbare sluiting van harde voorwaarden.
