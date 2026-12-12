# Revocation Confirmation — testvoorbereiding

**Project:** MijnComfortabel / Comfortabel 1.0  
**Broncheckpoint:** `13b0ffee`  
**Datum:** 18 november 2026  
**Status:** **PREPARED — NO LIVE SEND**

## Gevonden checkpoint

Checkpoint `13b0ffee` is gevonden. De WebDev-status meldt dit als de actuele projectversie. De bronwerkboom was schoon en er zijn geen codewijzigingen of productie-instellingen uitgevoerd.

## Klaargezet in aparte testmodus

De bestaande testlaag is gebruikt met:

- `REVOCATION_STORAGE_MODE=mock`;
- `REVOCATION_EMAIL_MODE=mock`;
- geen `COMFORTABEL_LIMITED_RELEASE`;
- uitsluitend fictieve herroepingsgegevens;
- fictief dossier: `SYNTH-001`;
- fictief e-mailadres: `test-herroeping@example.invalid`;
- geen echte mailbox, klant, betaling, account of abonnement.

De test gebruikte de bestaande route en template; er is geen tweede verzendsysteem gebouwd.

## Testresultaat

Bestaande gerichte test: **PASS — 6/6**.

Aangetoond:

- validatie van naam, e-mailadres en dossierreferentie;
- opslag in mock-opslag;
- referentienummer en ontvangstbewijs;
- e-mailnormalisatie;
- idempotente herhaalde aanvraag;
- auditregistratie;
- veilige HTML-escaping van de bevestiging;
- fail-closed gedrag van live e-mailverzending.

De mock-test heeft geen e-mail bij Resend aangeboden.

## Afzender en Resend

Beoogde afzender: `Comfortabel <info@comfortabel.org>`.

Read-only bevindingen:

- Lokale actieve `RESEND_FROM` staat nog op `info@villavali.nl`.
- `RESEND_API_KEY` is aanwezig; de waarde is niet getoond.
- De Resend-domeinquery met de beschikbare sleutel retourneerde geen domeinen.
- Toegang tot Resend-team `pikintori` en verificatie van `comfortabel.org` kunnen vanuit deze testomgeving daarom niet worden bewezen.
- DNS, inkomende mail en providerconfiguratie zijn niet gewijzigd.

## Capabilitygates

Read-only gatecontrole:

- `email`: **CLOSED**;
- `ai`: **CLOSED**;
- `public_data`: **CLOSED**;
- `partner_intake`: **CLOSED**;
- `document_storage`: **CLOSED**;
- `customer_activation`: **CLOSED**;
- `historical_import`: **CLOSED**;
- actieve beperkte release: **geen**.

## Wat nog ontbreekt vóór één echte verzending

1. Aantoonbare toegang vanuit deze testomgeving tot Resend-team `pikintori`.
2. Read-only bevestiging dat `comfortabel.org` in dat team als `Verified` beschikbaar is.
3. De afzenderconfiguratie exact op `Comfortabel <info@comfortabel.org>`.
4. Een afzonderlijke tijdelijke release-scope uitsluitend voor `revocation_confirmation`.
5. Eén exact testmailadres onder beheer van Comfortabel.
6. Een aparte expliciete GO van de eigenaar met dat exacte adres.

Pas daarna mag één live verzending worden uitgevoerd. Na provideracceptatie en mailboxcontrole moet de tijdelijke scope direct worden gesloten.

**Conclusie:** voorbereiding gereed; echte verzending blijft **NO-GO/BLOCKED**. Geen productiepublicatie, DNS-wijziging, inkomende-mailwijziging of gate-opening uitgevoerd.
