# Changelog — 11 september 2026
## Darryl / Golden Case #003 — upload en HTML-in-JSON-fout

### Aanleiding
Tijdens de echte gebruikerstest van Darryl verscheen `Unexpected token '<' ... is not valid JSON`. Een document van 18,7 MB werd geweigerd terwijl de klantinterface maximaal 20 MB communiceerde.

### Vastgestelde technische oorzaak
De klant-upload gebruikte server-side een limiet van 10 MB, terwijl de client 20 MB communiceerde. Bovendien werd de Multer-limietfout niet door een JSON-error middleware afgehandeld. Daardoor kon een multipart-fout buiten de routehandler vallen en als HTML-response bij de client aankomen. De client probeerde die response als JSON te lezen.

De oorspronkelijke exacte requestroute/status van Darryls sessie kon niet retrospectief uit de beschikbare logs worden vastgesteld. Daarom blijft de herhaaltest een open gate.

### Wijzigingen
- De klant-uploadlimiet is gelijkgetrokken naar 20 MB.
- De admin- en klant-uploadmiddleware geven bij overschrijding een JSON-response met HTTP 413.
- Niet-verwerkbare multipart-fouten geven een neutrale JSON-response.
- De uploadclient leest eerst de response als tekst en parseert alleen wanneer de content-type JSON is.
- De Mati-chatgeschiedenis en foutresponses gebruiken dezelfde veilige JSON-guard.
- De gedeelde uploadlimiet staat in `shared/uploadLimits.ts`.
- Een Vitest-regressiesuite controleert exact 20 MB, overschrijding en de zichtbare limiettekst.
- Mati en MijnHuisDossier zijn toegevoegd aan de vaste klantnavigatie.

### Validatie
- TypeScript: geslaagd.
- Vitest: 178 geslaagd, 1 opt-in Resend-providercheck overgeslagen.
- Productiebuild: geslaagd; alleen de bestaande chunk-size warning.
- Preview: loginpagina visueel geladen; klantroute zonder sessie kan niet automatisch worden vastgelegd.

### Resterende gate
Voer met Darryl of de volgende pilotgebruiker opnieuw de uploadflow uit, leg endpoint/status/content-type vast zonder persoonsgegevens of tokens te loggen, voer de vaste Mati-vraag uit en controleer de BAG/PDOK-provenance. Pas daarna kan Golden Case #003 van PARTIAL/PARKED naar DONE of een andere status gaan.
