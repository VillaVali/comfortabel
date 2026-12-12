# Moneybird-contact bij bevestigde registratie — 1 december 2026

Uitgangspunt: productiecommit `8c8aa7c8dbb42347db802ab260ae80c9bd9fcecc`. Ontwikkelbranch: `feature/moneybird-registration-contact-20261201`.

## Functionele wijziging

Een nieuwe klant krijgt na geslaagde e-mailverificatie of geldige goedgekeurde uitnodigingsactivatie een eigen duurzame opdracht voor een Moneybird-contact. De opdracht wordt in dezelfde databasetransactie vastgelegd als de accountactivatie. Een onbevestigde registratie, ongeldige/verlopen/verbruikte verificatielink, inactieve gebruiker of beheerdersaccount maakt geen contact aan. De activatiepoorten en bestaande woningautorisatie veranderen niet.

Na commit verwerkt de server de opdracht begrensd. Een externe storing maakt een reeds geactiveerd gratis account niet ongedaan. Een lokale queuefout rolt juist de volledige verificatietransactie terug; de verificatielink blijft dan bruikbaar. De handler geeft een generieke tijdelijke foutmelding, geen SQL-, provider- of accountpayload.

Elke opdracht krijgt een willekeurige serverreferentie `comf_<UUIDv4>`. Er wordt nooit een willekeurig bestaand Moneybird-contact op basis van alleen e-mail overgenomen. Bij iedere verwerking wordt eerst de officiële `customer_id`-lookup uitgevoerd. Alleen een exact passende administratie, referentie, e-mail, string-contact-ID en niet-gearchiveerd contact mogen worden gekoppeld. De accountidentiteit wordt na HTTP opnieuw gecontroleerd onder lock.

## Database en migratie

Drizzle-migratie `0047_moneybird_contact_links.sql` voegt uitsluitend `moneybirdContactLinks` toe, met een foreign key naar `users`. Er worden geen bestaande tabelkolommen of records gewijzigd. Eén rij per `userId`, één unieke externe referentie en één unieke combinatie administratie/contact-ID worden afgedwongen. De provider-ID blijft een string en wordt nooit via een JavaScript-number omgezet.

De tabel bevat account-/providerreferenties, een SHA-256 van het genormaliseerde e-mailadres voor identiteitsbewaking, status, pogingteller, lease, retrytijd, onzekere-POST-markering en minimale foutcodes/audittijden. Het hashveld is pseudonieme persoonsgegevens, geen anonimisering. Er wordt geen extra kopie van naam, adres, bankgegevens, factuur of providerpayload opgeslagen.

De bestaande privacy-export bevat uitsluitend de eigen contactreferenties, status en tijden; geen lease-token, credentials of gegevens van een ander account. Productie-erasure blijft onder de bestaande provider-/backupbeperkingen geblokkeerd. Accountstop blokkeert verdere contactbinding door de bestaande `isActive`-controle. De lokale tabel wissen is nadrukkelijk geen bewijs dat Moneybird-gegevens of wettelijke financiële bewaarplichten zijn afgehandeld.

## Idempotentie en herstel

Een accountlock maakt enqueue atomair en idempotent, zonder afhankelijkheid van provider-specifieke `insertId`-semantiek. De worker claimt een lease van 60 seconden; netwerkverzoeken gebeuren nooit onder een open databaselock. Zowel vóór een POST-markering als vóór de definitieve koppeling worden lease-token en actuele verloopdatum gecontroleerd. De kritieke audit wordt in dezelfde transactie geschreven als de wijziging.

Vóór de eerste POST wordt duurzaam `createAttemptedAt` gezet. Bij een timeout, verbindingsverlies, 429/5xx, conflict of onbruikbare succesrespons blijft die markering staan. Herverwerking zoekt dan uitsluitend hetzelfde contact terug. Een lookup-404 na een onzekere POST geeft nooit toestemming om blind nogmaals een contact aan te maken. Een crash vlak vóór de daadwerkelijke POST kan daardoor conservatief een review vereisen; veiligheid gaat boven een ongefundeerde exactly-once-belofte. Er is geen gedocumenteerde Moneybird POST-idempotentiegarantie gebruikt of verzonnen.

Bekende definitieve afwijzingen kunnen de eigen POST-markering wissen. Identiteitsafwijkingen, gearchiveerde contacten, onvolledige namen of uitgeputte pogingen vereisen review. Een contact moet volgens Moneybird een bedrijfsnaam óf voor- én achternaam hebben. Deze persoonlijke registratie gebruikt de echte naam; bij een eenwoordnaam wordt geen fictieve achternaam of bedrijfsnaam verzonnen.[1]

Retries wachten exponentieel vanaf 30 seconden tot maximaal één uur en stoppen na acht claims. Een geslaagde volgende login verwerkt alleen een reeds bestaande, verschuldigde opdracht. Er is daarnaast een admin-beveiligde herverwerkingsroute. Er draait **geen autonome periodieke retryworker**: een gesloten browser, toekomstige retrydatum of slapend account veroorzaakt op zichzelf geen nieuwe poging. Er zijn geen in-process cron/timerconstructies of nieuwe diensten toegevoegd.

## API

- `moneybirdContacts.myStatus`: alleen ingelogd, geen input; scope uitsluitend `ctx.user.id`; alleen status terug.
- `moneybirdContacts.status({userId})`: alleen admin; beperkt operationeel overzicht.
- `moneybirdContacts.retry({userId})`: alleen admin; kritieke actor-audit vóór verwerking; alleen bestaande opdrachten. Respecteert de retrytijd en reviewstatus, wist geen POST-markeringen en maakt geen backfill aan.
- `getLinkedMoneybirdContact(userId)`: uitsluitend serverhelper voor toekomstige betaalmodules; retourneert alleen een actuele, bij het actieve geverifieerde account passende koppeling.

Geen procedure accepteert een Moneybird-contact-ID uit de browser. Een gewone gebruiker, medewerker of manager kan geen andere accountkoppeling opvragen of aanpassen. De bestaande commerciële pilotadapter gebruikt nog steeds zijn bestaande begrensde pilotconfiguratie: deze wijziging opent de checkout niet voor andere klanten.

## Configuratie en publicatiegrens

De nieuwe gate staat standaard dicht: `MONEYBIRD_CONTACT_PROVISIONING_ENABLED` moet exact `true` zijn. De bestaande `MONEYBIRD_ADMINISTRATION_ID` wordt gebruikt. Contactwrites vereisen een afzonderlijk geautoriseerde `MONEYBIRD_CONTACTS_API_TOKEN`; er is geen fallback op de bestaande factuur-/verificatiesleutel of tijdelijke link-setup-sleutel.

Moneybird heeft geen aparte `contacts`-scope. De officiële contactendpoints vereisen een van de gedocumenteerde bredere scopes, waaronder `settings` of `sales_invoices`. Een succesvolle GET bewijst leesbereik, niet zelfstandig dat een POST zal slagen. Deze applicatieadapter gebruikt de nieuwe credential uitsluitend voor contactlookup en -aanmaak.[1][2]

Migratie 0047 is op 1 december 2026 om 13:18 UTC via de ondersteunde projectdatabasefunctie toegepast op de gedeelde projectdatabase, ná de lokale proef. De tabel was vooraf afwezig; na afloop zijn nul koppelingsrijen, de primaire/unieke indexen, twee zoekindexen en de user-foreign-key gecontroleerd. Alleen deze nieuwe lege tabel is aangemaakt; geen bestaande klant- of woningrij is veranderd. Er is geen fictieve migrator-ledger of ongeteste replay van de oude migratiegeschiedenis uitgevoerd.

Voor activering resteert de geautoriseerde credential uitsluitend in beveiligde projectinvoer plaatsen, het administratie-/contact-leesbereik verifiëren en daarna de nieuwe gate via de ondersteunde productieconfiguratie activeren. Bij de preflight ontbrak de aparte contactcredential en was de nieuwe gate gesloten. De bestaande sleutels blijven ongewijzigd. Er wordt geen bestaande gebruiker/backfill of pilotbinding stilzwijgend gemigreerd.

Rollback: gate sluiten en terugvallen op `8c8aa7c8`; de additieve tabel laten staan, zodat referenties en auditbewijs behouden blijven. Geen destructieve downmigratie of `DROP TABLE`. Publicatie van gated code is niet hetzelfde als geactiveerde livecontactaanmaak.

### Activering en echte voorbeeldcontactproef — 1 december 2026

Patrick heeft expliciet opdracht gegeven automatische contactaanmaak in te schakelen en één voorbeeldcontact te testen. De afzonderlijke contactcredential is via beveiligde projectinvoer geplaatst en de opt-in Vitest-leescontrole is geslaagd voor administratie `471972707850782502` en het contactenendpoint. Op 13:58 UTC is uitsluitend `MONEYBIRD_CONTACT_PROVISIONING_ENABLED=true` via de ondersteunde projectconfiguratie opgeslagen; de direct daarop uitgevoerde credentialtest slaagde opnieuw (1/1). Bestaande providercredentials, betaalpilot en overige gates zijn niet gewijzigd.

Eén echt contact **Comfortabel TEST-Voorbeeldcontact**, ID `505321968190359287`, is op 13:43 UTC met de ongewijzigde productieadapter aangemaakt (HTTP 201). De productiequeue, verwerking, exacte administratie-/referentie-/e-mailcontrole, audit en server-only lookup draaiden tegen een volledig nieuwe lokale loopback-MariaDB; er is geen fictief gebruikersaccount of contactkoppelingsrij in de gedeelde productiedatabase geplaatst. Twee eerdere POSTs waren definitief afgewezen met HTTP 422 omdat het gereserveerde example.com-domein geen e-mail kan ontvangen. Beide afwijzingen maakten geen contact aan. Daarna is dezelfde externe referentie hergebruikt met een uniek synthetisch adres op het eigen villavali.nl-domein; er is geen mail verstuurd en geen API- of businesslogica veranderd om deze testdatafout op te lossen.

De echte ééncontactproef is 1/1 PASS: GET op de duurzame klantreferentie vindt exact hetzelfde contact; herhaald enqueue/verwerken blijft bij één contact en één lokale koppeling, met één queued- en één linked-audit. `direct_debit=false` is in de echte succesrespons gecontroleerd. HTTP was begrensd tot de eigen contactlookup en contactaanmaak; nul financiële of mailrequests. Vooraf NEG-01 8/8 PASS; de echte migratie 0047 is opnieuw op de lokale pre-featurebaseline toegepast. Na afloop zijn alleen de eigen lokale database, testprocessen en tijdelijke databasecredentials verwijderd; poort 3307 CLOSED. Het voorbeeldcontact blijft herkenbaar in Moneybird staan; er is niets automatisch verwijderd bij de provider.

Beperkt uitvoeringsbewijs buiten Git: `/home/ubuntu/moneybird-single-contact-proof-receipt.json` en `/home/ubuntu/moneybird-single-contact-proof.log`. De eenmalige opt-in providerproef is vóór checkpoint buiten de applicatiebron geplaatst, zodat geen echte providerwrite-test wordt gepubliceerd. De bestaande broncode en het schema blijven identiek aan `8133094f`; alleen dit activeringsbewijs wordt toegevoegd.

De publieke browsercontrole vóór configuratieherpublicatie bewees commit `8133094f99ba17d4c35267db422d9135c9e114c1`, gestart 13:32:41 UTC. De beschermde eigen statusroute gaf om 13:59 UTC nog `disabled`; de oude productieruntime had de nieuwe configuratie dus nog niet overgenomen. Een gecontroleerd configuratiecheckpoint met ongewijzigde applicatiecode is nodig. De activering is pas live bewezen zodra diezelfde normale beschermde statusroute na uitrol niet meer `disabled` retourneert. Er wordt geen echte registratie uitgevoerd uitsluitend om dat te bewijzen.

## Testbewijs

De proeven gebruiken uitsluitend synthetische accounts, geïnjecteerde providerresponses en een volledig nieuwe MariaDB op `127.0.0.1:3307`. NEG-01 blokkeert productie-DSN's vóór verbinding. Migratie 0047 wordt echt toegepast op een uit het actuele schema gereconstrueerde pre-featurebaseline. De eigen database, processen en tijdelijke credentials worden daarna verwijderd.

Gerichte contactintegratiesuite: 24/24 PASS, waarvan 22 echte DB-cases en twee DB-vrije guards. Bestaande A/B-activatie: 2/2 PASS. Bestaande native Moneybird-suite: 23/23 PASS, waarvan 19 echte DB-cases. Vooraf NEG-01: 8/8 PASS. Dit omvat onafhankelijke A/B-contacten, gelijktijdige enqueue/verwerking, HTTP buiten locks, onzekere POST met lookupherstel zonder tweede POST, verlopen/vervangen leases, verkeerde identiteit/admin/reference/archived, dubbele provider-ID, ongewijzigde woningen/abonnementen en eigen privacy-export. De eigen fixture en credentials zijn verwijderd; poort 3307 is gesloten.

Definitieve DB-vrije regressie: 1.152 PASS / 0 FAIL / 60 SKIP; 67 geslaagde en zeven geheel overgeslagen testbestanden. De opt-in read-only credentialtest is één van die skips en blijft standaard overgeslagen zonder expliciete testvlag en credential. Van de 60 skips zijn 22 contact-DB-cases, twee activatie-DB-cases en 19 Moneybird-DB-cases afzonderlijk echt geslaagd in de loopbackgroepen; overige skips hebben hun bestaande runtime-/historical-import-/credential-/releaseflagvoorwaarde. De 13 hierboven genoemde excluded required-DB-bestanden zijn niet in dit aantal opgenomen en worden niet als geslaagd gepresenteerd. TypeScript en productiebuild PASS; de bestaande chunk-/browsers-datawaarschuwingen zijn geen nieuwe fouten. Geen echte Moneybird-contactwrite, betaling, machtiging, factuur, incasso of e-mail is uitgevoerd.

Commands: `python3 /home/ubuntu/moneybird-contacts-local-test.py`, `python3 /home/ubuntu/native-unit-regression.py`, `pnpm check`, `pnpm build`. De contact-/activatiegroep gebruikt uitsluitend `TEST_DATABASE_URL` met de bestaande harde guard; de oude native suite draait in een apart proces met dezelfde vooraf gecontroleerde loopback-DSN. Alle runtimeproviderkeys en cloud-DSN's worden buiten de runners gehouden.

Bewijsbestanden buiten Git: `/home/ubuntu/moneybird-contacts-db-test.log`, `/home/ubuntu/native-unit-regression.log`, `/home/ubuntu/moneybird-contacts-typecheck.log`, `/home/ubuntu/moneybird-contacts-build.log`. De 13 ongewijzigde required-DB-bestanden zijn expliciet uitgesloten van de DB-vrije regressie; skips zijn geen PASS. De gerichte contact-, activatie- en Moneybird-DB-suites draaien afzonderlijk echt op loopback.

## Welke beslissing kan Mati nu nemen?

Mati kan vaststellen of het geverifieerde account een eigen gecontroleerde Moneybird-contactidentiteit heeft, of dat veilig herstel/review nodig is. Een contactbinding is **geen betaalbewijs**, **geen incassomachtiging** en **geen woning- of abonnementsrecht**. Brede verkoop, renewal-/stornoreconciliatie en providerbevestigde opzegging blijven afzonderlijke acceptatiecriteria.

## Bronnen

[1]: https://developer.moneybird.com/api/contacts "Moneybird officiële Contact API"
[2]: https://developer.moneybird.com/authentication "Moneybird authenticatie en scopes"
[3]: https://developer.moneybird.com/integration/creating-sales-invoices "Moneybird externe klantreferentie bij contactaanmaak"
