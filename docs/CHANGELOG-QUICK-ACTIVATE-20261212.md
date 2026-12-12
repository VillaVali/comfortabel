# Changelog — Quick Activate V1.0

## 12 december 2026 — ongepubliceerde kandidaat

Toegevoegd: getypeerd landing/campagneregister, herbruikbare mobiele drie-stappenflow, self-service en geauthenticeerde assisted mode, veilige adresbewijzen en tijdelijke e-mailverificatie, transactionele create-or-claim op bestaande woningrechten, minimale vrijwillige first-party funnelmeting, geaggregeerd Marketing & Acquisition in bestaand beheer, afgeschermde optionele Metricool-voorbereiding en meaningful initial HTML met gecontroleerde SEO/OG/canonical.

Nieuwe additieve migraties: `0052_acquisition.sql` en `0053_quick_activate.sql`. Uitsluitend op de eigen synthetische loopbackdatabase uitgevoerd. Bestaande accounts, woningen, billing, pilotbewijs en Execution003 privacyquarantaine behouden.

Hersteld tijdens acceptatie: nieuwe gebruikers moesten opnieuw de uitgebreide woningonboarding doorlopen; nieuwe-account-marker nu in dezelfde transactie. Pending claims tellen niet als actief WoningPaspoort. Publication/preview-gate geldt ook voor directe aanvraag-API. Canonical van de alias blijft `/activeer`, ook na React-mount. Transport/sessionconfig wordt vóór bevestiging gecontroleerd; bestaand wachtwoordinstel-/herstelpad zichtbaar. Betaalattributie is temporeel begrensd tot één gezaghebbende funnel en één user/property-conversie. Bestaande betaalrechten worden daarbij niet gewijzigd.

Build/PWA: nieuwe modules en drie zware bestaande pagina’s apart geladen; Workboxlimiet niet verhoogd. API-verkeer NetworkOnly/no-store en offline fail-closed. Alle 43 routekoppelingen behouden. Origineel logo en bestaande fonts lokaal; focus, invoervalidatie, grote touchvlakken, veilig wissen en geen concurrerende popups op acquisitieroutes.

Bewijs: nieuwe functionele HTTP/UI/PWA-tests 106 PASS; echte geïsoleerde MySQL-tests 31 PASS; behouden regressiegroep 528 PASS, één expliciet overgeslagen productievensterproef; aanvullende oorspronkelijke routecontracten 8 PASS. Finale browseracceptatie 16 PASS plus 4 assisted/admin PASS, en één afzonderlijke SPA-metadataproef PASS. TypeScript en productiebuild PASS. Testgroepen hebben overlap; aantallen niet ongecorrigeerd optellen.

Eerste mislukte browser- en bouwruns zijn als historie behouden, niet als PASS geteld. De browserharness kreeg verse adressen, voldoende menselijke invoertijd voor antispam en asynchrone focus-wachttijd. Geen authbypass gebruikt. Android/iOS zijn browseremulaties, geen fysieke toestelproef. E-mail is private synthetische opvang, geen bewezen echte Resend-bezorging.

Nog vóór live vrijgave: directieacceptatie van deze kandidaat en Execution003-basis, echte scoped adres-/mailgates inclusief wachtwoordherstel, staging-/productiemigratiecontrole, rollback/back-uprechten, bewaartermijncleanup en proxy/gedeelde rate limiting. Metricool blijft standaard uit. Analyticsherstel is opportunistisch en betaalconversie wordt nu bij dossierinzage geprojecteerd; geen nieuwe outbox/billinghook geclaimd.

Geen push naar main, platformcheckpoint, publicatie, productie-DB-mutatie, echte mail, betaalactie of nieuwe betaalde dienst. De lokale featurecommit is geen opgeslagen Manus-checkpoint op main.

Zie `QUICK-ACTIVATE-V1-IMPLEMENTATIE.md` voor API-/databaseregister, Metricool-instellingen, rollback en go-live-checklist.

## 12 december 2026 — fase 2, ongepubliceerde acceptatiereparaties

Gerichte fixes: confirm vertrouwt geen ruwe XFP; eigen 4/16-kB-routeparsers vóór globale parser en veilige 400/413; begrensde events- en actieve-medewerkerquota met Retry-After; gekoppelde aanvraag-PII blokkeert private erase/verify vóór mutaties. Bestaande reset/verificatiemails gebruiken een vaste server-apporigin. Provider/authfouten loggen geen ruwe oorzaak. Geen nieuwe migraties of juridische tekstwijzigingen.

Mobiel: één navigatie-only assisted manifestshortcut en exacte veilige loginreturn. Appstart, authenticatie, woningrechten, Moneybird-rawparser en PWA-cachebeleid behouden. Dashboard toont echt venster, voorlopige meetdekking en stadiumratio; onvolledig betaalpercentage verborgen. Verouderde merktestverwachting gecorrigeerd naar het reeds gebruikte originele lokale logo, daarna alle acht merktests werkelijk groen. Requirements en architectuur geharmoniseerd.

Finale acceptatie: 434 unit/lokale-HTTP PASS over23bestanden; 31 Quick/acquisitie-MySQL PASS over4bestanden; 6 privacy-MySQL PASS; 9 aanvullend unieke build/manifest PASS. Samen480unieke PASS,0FAIL,0SKIP over30bestanden. PWA-gecombineerd98PASS heeft overlap en wordt niet volledig bijgeteld. Vier normale assisted/admin/resident-browserproeven PASS met echte bcrypt/signedcookies en alleen synthetische loopbackdata. TypeScript, build en diffcheck PASS.

Historie behouden: eerste parent-integratie332PASS/68FAIL door geïnjecteerde synthetische mailkey/test-DSN die nieuwe harnessguards bewust weigeren; schone env-i-herhaling434PASS. Eerste assisted-hertest3PASS/1FAIL probeerde een al normaal ingelogde admin opnieuw op de loginpagina in te vullen. Harness gebruikt die bestaande sessie en baseline/delta in plaats van een vaste totaalverwachting; finale4PASS. Geen authentificatie- of productieguard afgezwakt. Eerdere mobiele30PASS/2merkenFAIL zijn afzonderlijk behouden.

Releaseveiligheid: bestaande e62bron/bundle/fase1bewijs privé gecontroleerd; gewone featurepush afgewezen en niet via ander transport omzeild. Projectback-upkaart is aangeboden, toepassing niet bevestigd. Auto_publish=false opgeslagen. Productie623855d4 en schema uitsluitend read-only gecontroleerd:79tabellen, acht nieuwe en zes baselinetabellen ontbreken. Geen mainpush/checkpoint/publicatie, echte registratie/mail/betaling of betaalde dienst. Retentiescrub/cleanup, externe Security/backup/restore/DPA-receipts, scoped PDOK/Resend, proxyreplicatie en domeinmapping blijven releasegates.
