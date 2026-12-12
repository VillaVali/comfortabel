# Comfortabel livegang-regie — besluitkader volgende sprint

**Bron:** `Comfortabel_LIVEGANG_REGIE_2026-11-04.md`  
**Status:** interne regie; geen productiepublicatie gegeven.

## Leidende scope

De eerste mogelijke livegang is beperkt tot een correcte publieke introductie en gecontroleerde leadinstroom. Het gratis WoningPaspoort mag alleen worden opengesteld nadat registratie, login, dossierbeveiliging en de leadroute feitelijk zijn getest. Betaalde checkout, automatische betaalstart, het onderhoudspuntenmodel, partnerinwisseling, nieuwe YEPI/MATI-integraties, Lomanstraat-import, echte Lomanstraat-PDF’s, uitnodigingen, QR-toegang, nieuwe automatische e-mails en nieuwe databasemigraties vallen niet binnen een ongecontroleerde release.

De commerciële referentie voor controle is: €0 WoningPaspoort, €9,95 Digitaal, €49 Basis, €89 Plus, €129 Premium en €99 voor een afzonderlijke nulmeting, allemaal inclusief btw. De bezoek-/puntenlogica blijft concept en mag niet als operationeel beschikbare dienst worden verkocht.

## Verplichte gates vóór een pilot-GO

Voor een besloten gratis pilot moeten de werkelijke domeinen, juiste propositie, actuele privacy-informatie, registratie/login/herstel, server-side objectautorisatie, leadroute, operationele opvolging en rollback aantoonbaar zijn getest. Daarna is nog een expliciet productownerbesluit nodig. Een betaalde release vereist een afzonderlijk juridisch en commercieel GO.

De eerdere synthetische demo’s gelden niet als bewijs voor deze productie-gates. Een read-only productieaudit moet productie, lokale testserver en synthetische demo strikt van elkaar onderscheiden.

## Eerstvolgende toegestane stap

De eerstvolgende stap is uitsluitend een kleine **read-only releaseaudit** van de werkelijk gedeployde build en de echte domeinen. De audit mag geen code wijzigen, geen database wijzigen, geen mail verzenden, geen provider aanroepen, geen betaalde actie uitvoeren, geen migratie starten, niet naar GitHub pushen en niets publiceren.

De audit moet per onderdeel PASS / FAIL / UNKNOWN rapporteren voor HTTPS en mobiel/desktop, CTA naar gratis WoningPaspoort, synthetische login/herstel in de toegestane testomgeving, A-versus-B-objectautorisatie, privacy/voorwaarden, bedrijfsgegevens, actuele prijzen, leadroute zonder onveilige echte inzending, betaalblokkade en rollback.

## Commerciële en operationele start na bewijs

Na voldoende bewijs kan een handmatige besloten instroom van circa 10–20 vrijwilligers worden overwogen. De eerste week gebruikt alleen werkelijk geteste gratis functies. Testimonials, beeld en publicatie vereisen afzonderlijke toestemming. Betaalde pakketten blijven gesloten totdat aanbod, voorwaarden, herroepings-/opzegflow, betaaltechniek en juridische beoordeling aantoonbaar gereed zijn.

Te meten stuurcijfers zijn onder meer bezoekers, interesseaanvragen, aangemaakte accounts, geactiveerde WoningPaspoorten, dossiercompleetheid, eerste klantvraag, responstijd, storingen, klachten en menselijke minuten per account.

## Open beslissingen

Patrick en Manon moeten na de read-only audit beslissen over de beperkte gratis pilot. Een betaalde release vereist een apart besluit. De actuele productieversie, live MATI/YEPI/folderimport, betaalflow, definitieve privacytekst, cookie-inventaris, hosting-/AI-verwerkers en productie-testbewijs zijn in de regie nog niet bevestigd.

**Harde grens:** geen livegang afleiden uit oude testlogs of uit de synthetische inspectiedemo. Geen nieuwe bouwsprint voordat de read-only audit concrete blokkers heeft vastgesteld.
