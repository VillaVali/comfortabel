# Changelog — Jose feedback: WoningPaspoort vindbaarheid

**Datum:** 20 september 2026  
**Scope:** beperkte UX-correctie naar aanleiding van de PoC-test met Jose Kuway-Hooites.

## Aanleiding

Jose kon inloggen en begreep het onderscheid tussen het adresgebonden WoningPaspoort en het persoonsgebonden MijnHuisDossier, maar kon het WoningPaspoort niet zelfstandig vinden. De bestaande woningkaart opende het paspoort alleen impliciet door op de kaart zelf te klikken.

## Wijziging

De woningkaart bevat nu drie expliciete, mobielvriendelijke acties:

1. **WoningPaspoort** — opent de bestaande woningroute;
2. **Vraag Mati** — opent de bestaande Mati-route;
3. **MijnHuisDossier** — opent de bestaande persoonsgebonden dossierroute.

Op woninggerelateerde schermen toont de desktopcontextnavigatie bovendien een expliciete link **WoningPaspoort**. Er is geen nieuw datamodel, geen nieuwe API en geen wijziging in toegangsrechten toegevoegd.

De paspoortroute is toegevoegd aan de gedeelde routehelper. Bij meerdere woningen wordt nog steeds geen woning stilzwijgend gekozen; de bestaande woningselectie blijft leidend.

## Validatie

- **Vitest:** 187 geslaagd, 1 opt-in Resend-providercheck overgeslagen;
- **TypeScript:** `pnpm check` geslaagd;
- **Productiebuild:** geslaagd;
- **Bestaande waarschuwingen:** pnpm-configuratie- en chunk-size-waarschuwing, geen build failure;
- **Regressietest:** TS4-routehelper controleert nu ook de expliciete paspoortroute.

## Bewust niet gewijzigd

De Mati-limiet van maximaal drie vragen is niet blind verhoogd. Jose’s feedback laat zien dat een taak soms door een logische vervolgvraag wordt onderbroken, maar de juiste oplossing moet eerst worden afgewogen tegen kosten, quota, taakgrenzen en safety. Dit blijft een afzonderlijke P1-onderzoekstaak.

De wens voor een overzicht van leeftijden van ketel, koelkast, oven en andere assets blijft een hypothese. Deze wordt eerst bij meerdere gebruikers getoetst voordat hiervoor een nieuw datamodel of scherm wordt gebouwd.
