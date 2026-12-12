# Changelog — releaseprofielen A en B

**Datum:** 18 oktober 2026  
**Status:** gebouwd en getest in de afgescheiden ontwikkelomgeving; niet gepubliceerd.

## Toegevoegd

### Profiel A — informatieve openbare website

- Reproduceerbare build: `pnpm build:profile-a`.
- Statisch artefact: `dist/profile-a/` met exact vier allowlisted bestanden (`index.html`, `robots.txt`, `BUILD-MANIFEST.txt`, `_headers`).
- Geen JavaScript, formulieren, account-, login-, registratie-, portal-, API-, upload-, AI-, betalings-, partner-, analytics-, service-worker- of externe-resourcevlak.
- Statische CSP en overige hostheaders meegeleverd; deployment moet op een separate static-only origin plaatsvinden.
- Grenscheck: `pnpm test:profile-a` scant artefact en verplichte headerconfiguratie.

### Profiel B — interne klantreisdemo

- Admin-only route `/admin/keten-demo` met server-side `adminProcedure`.
- Eén DB-vrije, in-memory fixture in `server/profileBDemo.ts`; er zijn geen database-, storage-, audit-, e-mail-, provider- of netwerkcalls in die fixture.
- Zes expliciet gelabelde stappen: Account, Mijn Huis, WoningPaspoort, YEPI-intake, MATI-analyse en Onderhoudsadvies.
- Iedere stap toont `werkt synthetisch`, `gesimuleerd` of `geblokkeerd`; MATI en alle externe capabilities blijven dicht.
- YEPI wordt correct als simulatie getoond: het is geen bestaande productfeature.

## Validatie

| Controle | Resultaat |
|---|---|
| Volledige Vitest-suite | 294 geslaagd, 1 bestaande opt-in Resend-providercheck overgeslagen |
| TypeScript | geslaagd |
| Productiebuild MijnComfortabel | geslaagd |
| Profiel-A-build | geslaagd |
| Profiel-A artefactgrenscheck | geslaagd |
| Profiel-A lokale HTTP-grens | root 200; API/admin 404; POST niet succesvol |
| Profiel-B toegangs- en no-side-effecttests | 10 gerichte tests geslaagd |

## Bewuste releasegrenzen

- Profiel A is **niet** gepubliceerd en mag niet via de bestaande Express/Vite-app of een SPA-fallback worden gehost.
- Profiel B is alleen een interne demonstratie. De fixture is DB-vrij; de adminsessie blijft onderdeel van de bestaande appauthenticatie.
- Geen klantactivatie, providercall, AI, upload, documenttoegang, e-mail, partneroverdracht of productiepublicatie is vrijgegeven.
- GitHub is niet gesynchroniseerd: de connector is uitgeschakeld en de lokale origin is Manus WebDev-opslag. Er is geen push, merge of force-push uitgevoerd.
