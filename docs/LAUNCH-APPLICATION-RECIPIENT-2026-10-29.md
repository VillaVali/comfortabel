# Aanvraagontvanger — 29 oktober 2026

## Besluit

Nieuwe aanvragen via `/aanmelden` zijn geconfigureerd voor **inschrijving@comfortabel.org**. Het oude adres **inschrijving@villavali.nl** wordt niet gebruikt.

De e-mail-releasegate blijft gesloten. Er is geen echte mailboxmail verstuurd en daadwerkelijke aflevering is daarom **niet geverifieerd**.

## Gerealiseerde code- en configuratiewijzigingen

De interne aanvraagmelding bevat nu de ingevulde aanvraaggegevens, een unieke aanvraagreferentie in de vorm `COMF-YYYYMMDD-######`, het ontvangsttijdstip, het bericht, UTM-/herkomstgegevens en de toestemmingen afzonderlijk:

- privacy geaccepteerd;
- contacttoestemming;
- marketingtoestemming.

Aanvragers zien na succesvolle verwerking uitsluitend de afgesproken tekst:

> Bedankt voor je aanmelding bij Comfortabel. We nemen persoonlijk contact met je op om je woonvragen en de volgende stap te bespreken.

De bevestigingsmail belooft geen directe accounttoegang. De aanvraag blijft aanvraag-only en opent geen account-, klant-, woning-, AI-, document- of importfunctionaliteit.

## Verificatie

- `LEAD_NOTIFICATION_EMAIL` aanwezig en gelijk aan `inschrijving@comfortabel.org`.
- `LEAD_NOTIFICATION_EMAIL` is niet gelijk aan `inschrijving@villavali.nl`.
- Gerichte configuratie- en aanvraagtests: geslaagd.
- Notificatie-inhoudstest: geslaagd; referentie, tijdstip, afzonderlijke toestemmingen en HTML-escaping gecontroleerd met fictieve gegevens.
- Volledige suite: 41 testbestanden geslaagd, 328 tests geslaagd, 12 bestaande tests overgeslagen.
- Typecheck: geslaagd.
- Productiebuild: geslaagd.
- Er is geen echte mailboxverzending uitgevoerd op uitdrukkelijk verzoek.

## Openstaand

Een daadwerkelijke ontvangstcontrole in `inschrijving@comfortabel.org` blijft open. Die controle vereist een afzonderlijk vrijgegeven e-mailgate en één synthetische testaanvraag. Tot die tijd mag het adres als **geconfigureerd**, maar niet als **aflevering bewezen**, worden beschouwd.
