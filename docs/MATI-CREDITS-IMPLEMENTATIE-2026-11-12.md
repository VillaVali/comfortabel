# MATI Credits — implementatiebewijs

**Datum:** 12 november 2026  
**Scope:** interne technische voorbereiding; geen productiepublicatie, geen echte AI-call en geen betaalprovider.

## Gerealiseerd

- Additieve credit-ledger met accounts, reserveringen en transacties.
- Maandelijkse toekenning: 2 credits voor free en 10 credits voor betaalde pakketten.
- Prijzen: standaard Mati-vraag 2 credits, uitgebreide analyse 4 credits, e-mailherinnering 1 credit.
- Idempotente reservering met sleutel; dubbele aanvragen leiden niet tot dubbele reservering.
- Credit wordt vóór de Mati-providercall gereserveerd.
- Credit wordt alleen definitief gebruikt na een geldig Mati-antwoord.
- Bij providerfout, ontbrekende configuratie of leeg antwoord wordt de reservering vrijgegeven.
- Portalpagina `/mijn/credits` toont saldo, reserveringen, pakket en historie.
- De bestaande eigendoms-/zichtbaarheidslogica bepaalt het pakket voor de portalweergave.
- Echte MySQL-transacties gebruiken row-locks; FakeDb-tests gebruiken een veilige query-only fallback.

## Database en migratie

De additieve migratie is lokaal gegenereerd als `0037_futuristic_iron_lad.sql` en opgenomen in de Drizzle-journal. De drie credit-tabellen bestaan in de projectdatabase. Er zijn geen bestaande tabellen of klantrecords gewijzigd. De databasejournal is niet handmatig aangepast.

## Bewijs

- Gerichte credit- en beperkte-release-tests: **21/21 groen**.
- Volledige suite: **410 groen**, **12 opt-in tests overgeslagen**.
- Typecheck: **groen**.
- Productiebuild: **groen**.
- MATI-provider in tests: gemockt; er is geen echte AI-call uitgevoerd.
- Betalingen: niet gekoppeld.
- Featuregates: niet geopend.

## Resterende grenzen

Productiegebruik vereist nog afzonderlijke menselijke vrijgave voor de AI-capability, provider-/DPA-bewijs, retentie- en back-upbevestiging en een later gekozen betaal-/abonnementsproces. Credits zijn in deze stap uitsluitend een interne ledger-entitlement; er is geen betaalde credit-aankoop gebouwd.
