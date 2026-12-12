# Betaalknop — adresgebonden woningmodel — 1 december 2026

Baseline en rollback: `b7b31688c156d94859f51ca74835e3e874b09c4f`. Gerichte correctie op de bestaande beperkte Moneybird-pilot; geen brede verkoopvrijgave.

## Concrete productieoorzaak

Via de normale productielogin van het goedgekeurde pilotaccount is vastgesteld: `/api/auth/me` HTTP 200 en exacte pilotidentiteit correct; `subscriptions.moneybirdPilotAvailable` HTTP 200/true; één actieve eigen woning met `properties.customerId=null`; actief owner-lidmaatschap en één bestaand actief eigen factuurklantrecord. Dit is het bedoelde adresgebonden woningmodel, geen ontbrekende woning of ongeautoriseerd account.

De ingeschakelde startknop stopte in `startDigitalCheckout` op de oude voorwaarde `selectedProperty.customerId == null`. De normale klik is werkelijk gereproduceerd: nul checkoutrequests, een lokale foutmelding ruim onder de viewport en geen providerhandeling. De handmatige en automatische betaalcontrole hadden dezelfde oude klantveldafhankelijkheid. Daarnaast eisten de servercontrole en transactionele activatie onterecht een niet-null legacyklantveld op de woning.

## Uitgevoerde correctie

De client verstuurt voor alle drie betaalpaden alleen `propertyId`: starten, automatische/focuscontrole en handmatige controle. De server bepaalt het factuurklantrecord uit de aangemelde gebruiker, actief niet-pending-applicant woninglidmaatschap en actieve woning. Precies één bestaand actief eigen klantrecord is vereist; nul of meerdere kandidaten sluiten de route. Een niet-null legacyklantveld van een ander klantrecord blijft geweigerd.

`resolveMoneybirdCheckoutCustomer` maakt geen klant aan, koppelt geen woning om en verricht geen provideractie. Checkout, verificatie en de locked activatiestap accepteren uitsluitend een null legacyveld of hetzelfde geverifieerde eigen klantrecord. De bestaande immutable gebruiker/klant/woning/checkoutbinding en financiële controles blijven behouden. Er wordt geen eigendom, membership, `properties.customerId` of bestaand betaald recht gewijzigd.

Beide CTA’s tonen fouten direct naast de knop en meteen een laadstatus. Dubbelklikguard, status actief en gesloten pilot blijven behouden. Een verouderd opgeslagen woning-ID valt uitsluitend terug op een eigen woning uit de beschermde API-response. Een expliciet leeggemaakte selectie blijft leeg. Browser-back vanuit bfcache herstelt alleen de navigatieguard wanneer geen mutation loopt.

## API en database

De beschermde procedures `subscriptions.createMoneybirdCheckoutRequest` en `subscriptions.verifyMoneybirdNativeCheckout` accepteren nu `{propertyId}`. `customerId` blijft optioneel voor bestaande clients; aangeleverde waarden blijven onder de bestaande strikte eigen-klant-/woning-/membershipcontrole vallen. Er is geen nieuw publiek endpoint en geen provider-ID uit de client nodig.

Geen schemawijziging, migratie of datacorrectie. Bestaande accounts, dossiers, woningen, klantrecords, memberships en financiële tabellen blijven behouden. De preview en productie delen nog steeds de projectdatabase; alle muterende regressietests zijn daarom uitsluitend met mocks of de afzonderlijke loopbackfixture uitgevoerd.

## Testbewijs

- Gerichte native repository-/providerfixtures: 117/117 PASS, inclusief helper-SQL, gate vóór DB/provider, ontbrekende of ambigue klant, nulllegacycheckout/activatie, vreemde legacyklant en weigering onder activatielock. Mocks blijven fail-closed.
- UI: 34/34 PASS, waarvan 26 tests de werkelijke TSX/handlers met synthetische hooks uitvoeren en 8 bestaande broncontracten. Geen claim van browserlayoutbewijs uit deze tests.
- Echte tijdelijke MariaDB op uitsluitend 127.0.0.1:3307: 21/21 PASS, inclusief nulllegacywoning, twee gelijktijdige native checks, hercontrole, precies één betaling/audit en behoud van null legacyklantveld. Vooraf negatieve databaseguard 8/8 PASS. Eigen databaseproces, testdata en tijdelijke credentials verwijderd; poort 3307 gesloten.
- Brede DB-vrije regressie: 772 PASS, 0 FAIL, 35 SKIP; testbestanden 60 PASS/6 SKIP. Dertien bestaande ongewijzigde verplichte-DB-bestanden expliciet apart gehouden. De 17 databaseproeven van de Moneybird-suite die in deze groep skippen, zijn afzonderlijk wel echt uitgevoerd in de 21/21 lokale suite.
- `pnpm check` PASS; `pnpm build` PASS; `git diff --check` PASS. Serverbundle-SHA256 vóór checkpoint `9a2c0eba9566ee20d716345fd35c82f84ba186940794b389aa1b82ad54f30cc5`.
- Alleen-lezen diagnose van de nieuwe resolver op de bestaande pilotbinding bevestigde het unieke bestaande eigen factuurklantrecord, zonder write of providercall. Secretscan gewijzigde bestanden: nul echte secretwaardematches; `.env` en `.project-config.json` ongewijzigd. Mobiele preview 390×844 bekeken.

Uitvoering: `python3 /home/ubuntu/native-moneybird-local-test.py`, `python3 /home/ubuntu/native-unit-regression.py`, `pnpm check`, `pnpm build`. Logs buiten de projectbron: `/home/ubuntu/native-moneybird-db-test.log`, `/home/ubuntu/native-unit-regression.log`, `/home/ubuntu/button-hotfix-typecheck.log`, `/home/ubuntu/button-hotfix-build.log`.

## Productieacceptatie en financiële grens

Na checkpoint/publicatie moeten de exacte nieuwe commit en bundle via publiek `/api/build-info` en de normale ingelogde pilotroute worden geverifieerd. De uitvoerder test ten hoogste tot het openen van de officiële Moneybird-betaalpagina; de klant autoriseert zelf de betaling en eventuele machtiging. Een geopende checkout is geen bewijs van betaald abonnement. Geen betaling, machtiging, incasso, providercontract of factuur namens de klant uitvoeren.

De bestaande grenzen rond ontbrekende webhookregistratie, onbeheerde synchronisatie van vervolgtermijnen/storneringen en provideropzegging blijven ongewijzigd.

**Welke beslissing kan Mati nu nemen?** Bij een actieve eigen woningmembership mag het unieke bestaande eigen factuurprofiel worden gebruikt, ook als het legacyklantveld op de woning null is. Digitaal wordt uitsluitend na het reeds vereiste server-side contract-, betaal- en machtigingsbewijs geactiveerd. Geen klantrecord of eigendom raden of aanmaken bij ambiguïteit.
