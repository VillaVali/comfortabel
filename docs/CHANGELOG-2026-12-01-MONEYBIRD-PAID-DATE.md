# Moneybird: officiële betaaldatum en eerste activatie — 1 december 2026

Baseline en rollback: `698dd90fd5d4d5b3be1ae144c7b3ca76ed25e34c`. Dit is een gerichte activatiehotfix, geen brede commerciële vrijgave.

## Vastgestelde oorzaak en correctie

Read-only SELECT- en officiële GET-controles bevestigden voor uitsluitend de bestaande pilotcheckout een nieuw passend maandcontract, actieve `sepa_mandate`, exact één passende volledig betaalde EUR 9,95-factuur, één productregel en één echte betalingstransactie. De juiste administratie, contact-, product-, workflow-, subscription- en recurring-invoice-binding klopten. Lokaal bleef de woning Free en de checkout `pending_link`; er was nog geen lokale initiële betaaltransactie.

Moneybird documenteert `paid_at` als kalenderdatum, niet als tijdstip. De echte factuur van 1 december had `paid_at` en `payments[0].payment_date` op 3 december, terwijl zowel de factuur als het betaalrecord een verse `created_at`-timestamp hadden. De oude validator eiste een datetime en wees dit officiële antwoord af. Ook een voorlopige grens `paid_at <= vandaag` was daarom onjuist. Moneybird beschrijft twee werkdagen verwerking voor reguliere iDEAL-uitbetalingen; dat ondersteunt het onderscheid tussen betaalregistratie en boek-/uitbetalingsdatum, maar bewijst niet zelfstandig de precieze interne semantiek van dit ene record.

`verifiedNativePremiumInvoice` accepteert nu een strikt geldige ISO-kalenderdatum of het bestaande timestampformaat. Voor date-only bewijs zijn zowel de echte factuur- als betalingsregistratietijd verplicht, beide tussen de immutable checkoutvoorbereiding minus vijf minuten en het controlemoment plus vijf minuten. De betalingsboekdatum moet exact overeenkomen met `paid_at`, op of na de voorbereidingsdag liggen en vóór het einde van de eerste contractperiode vallen. Er wordt geen betalingstijdstip gefabriceerd en geen betaling handmatig als voldaan gemarkeerd.

De bestaande `verifiedPremiumInvoice`-controle van volledig voldane EUR 9,95, exact één passende productregel en één concrete betalingstransactie blijft ongewijzigd. Ook actieve machtiging, nieuw-contractbaseline, eigenaar/membership, woningbinding, administratie, workflow, contractkoppeling, transactionele locks en idempotency blijven vereist. Timestampcompatibiliteit behoudt de bestaande tijdvenstercontrole.

## API, database en audit

Geen nieuwe route, browserinput, tabel, migratie, envveld of providerconfiguratie. Alleen de pure datuminterpretatie in `server/moneybird.ts` en synthetische regressie-/integratietests veranderen. De normale beschermde `subscriptions.verifyMoneybirdNativeCheckout` en de bestaande activatietransactie blijven de enige activatieroute voor deze hotfix. Een browsermarker, redirect of klantmelding geldt niet als betaalbewijs.

De diagnose bevat uitsluitend vaste geparametriseerde SELECTs, rollback en provider-GETs; geen providerwrite, betaling, incasso, mandate-aanvraag of e-mail. De normale applicatieverificatie kan na publicatie de al betaalde woning via de bestaande transactie activeren. Dat is geen tweede bestelling of betaling.

## Acceptatie en uitrol

Pure datumregressie: `server/moneybirdNativeDate.test.ts` 79/79 PASS, met geblokkeerde DB/fetch en scrubbed omgeving. Dit omvat dezelfde dag en latere boekdatum met verse echte registratietijden, ontbrekende/onjuiste/oude/toekomstige registratietijden, periodegrenzen, ongeldige kalenderdatums, offsets, timestampcompatibiliteit en ongewijzigde financiële/contractscope.

Echte nieuwe wegwerp-MariaDB op uitsluitend `127.0.0.1:3307`: vooraf NEG-01 8/8 PASS; vervolgens `server/moneybird.test.ts` 23/23 PASS. De nieuwe date-only-scenario's met boekdag +0 en +2 activeren exact één keer, blijven bij herhaalde verificatie op één betaling en één audit, veroorzaken geen extra providercalls na activatie en laten de andere synthetische woning byte-inhoudelijk ongewijzigd. Alle providerantwoorden zijn fixtures. Eigen proces, datadir en tijdelijke credentials zijn verwijderd; poort 3307 is CLOSED.

Brede DB-vrije regressie: 978 PASS, 0 FAIL, 37 SKIP; 63 geslaagde en 6 overgeslagen bestanden. De 19 DB-cases binnen Moneybird zijn in de bovengenoemde echte lokale suite wél uitgevoerd. Andere skips: historische import 10, activatieherstel 2, Free-release opt-in 1, Moneybird credentialproeven 2, session runtime 1, Resend credentialproef 1 en pilotcontact credentialproef 1. Dertien bestaande onvoorwaardelijke DB-bestanden zijn expliciet apart gehouden zoals in de eerdere release; dit is geen claim dat alle DB-modules opnieuw integraal zijn getest.

TypeScriptcheck en productiebuild PASS, diffcheck PASS en runtime-secretvergelijking van alle vier gewijzigde bestanden 0 matches. Geen env-/configuratiebestand gewijzigd. Gevalideerde lokale serverbundle-SHA256: `9f2fe08d66e25305806f8661500199f662234f96e94fe11376548b811c689db5`.

De read-only echte providercontrole accepteert met de nieuwe pure validator exact één passend betaald bewijs. De lokale woning is op dit prepublicatiemoment nog Free. Productie-uitrol en normale beschermde activatie moeten hierna worden geverifieerd; worden niet vooraf als geslaagd voorgesteld. Een geslaagde eerste betaling is niet gelijk aan een geslaagde toekomstige incasso, stornoverwerking of opzegging.

Brede verkoop blijft gesloten. De huidige pilotbinding geldt voor één account en één Moneybird-contact. Andere klanten vereisen een duurzame eigen klant/contactbinding en tweede-klantisolatie. Browseronafhankelijke verwerking van vervolgbetalingen, mislukking/storno en de juiste lokale einddatum na bevestigde provideropzegging is nog niet aangetoond. De bestaande klantopzegaanvraag alleen stopt de providerfacturatie niet; de afzonderlijke adminroute en provider-writebevoegdheid zijn geen bewezen autonome lifecycle. Fysieke pakketten worden niet vrijgegeven.

**Welke beslissing kan Mati nu nemen?** Alleen bij server-side bevestigd nieuw eigen maandcontract, volledig voldane juiste factuur en actieve SEPA-machtiging mag de gebonden woning Digitaal krijgen. Een latere boekdatum blokkeert dat niet als de echte registratietijden en overige bewijzen kloppen. Zonder compleet of eenduidig bewijs blijven bestaande rechten behouden en volgt geen nieuwe financiële actie.

## Bronnen

- [Officieel verkoopfactuurmodel: paid_at date, created_at datetime](https://developer.moneybird.com/api/sales-invoices).
- [Officieel betalingsmodel: payment_date en created_at](https://developer.moneybird.com/api/payments).
- [Moneybird: uitbetalingstermijnen en verwerkingstijden](https://www.moneybird.nl/helpcenter/nl/articles/207639-uitbetalingstermijnen-en-verwerkingstijden-via-moneybird-online-betaalmethoden).
- [Moneybird: verwerken van online uitbetalingen](https://www.moneybird.be/helpcenter/nl/articles/619592-verwerken-uitbetalingen-via-moneybird-online-betaalmethoden).
