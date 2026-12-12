# Changelog — rechtspersoon- en merkconfiguratie

**Datum:** 18 oktober 2026  
**Status:** geïmplementeerd en getest in de afgeschermde ontwikkelomgeving  
**Publicatie:** niet uitgevoerd

## Gecorrigeerde juridische identiteit

Comfortabel is als merk en zelfstandig product technisch ondergebracht bij de huidige exploitant **Villa Vali Projects B.V.** (KvK **99533162**). Er wordt nergens gesteld dat Comfortabel al een eigen B.V. is. De eerdere actieve verwijzingen naar “Villa Vali Bouwgroep” zijn uit website-, e-mail- en rapportagesurfaces verwijderd.

## Centrale, versieerbare configuratie

`shared/legalConfig.ts` is de browserveilige bron van waarheid voor merk, product, exploitant, KvK-nummer, conceptdocumenten, registratieblokkade en de uitgeschakelde toekomstige entiteitovergang. Server-only hashing staat in `server/legalHash.ts`; de versiehistorie en conceptregistratie staan in de additieve registrytabellen uit migratie `0030_tired_hitman.sql`.

De beheerderskaart **Juridische identiteit & merkconfiguratie** is toegevoegd aan het bestaande Invoercentrum. De daadwerkelijke ontwikkelregistratie toont:

| Onderdeel | Status |
|---|---|
| Exploitant | Villa Vali Projects B.V. |
| KvK | 99533162 |
| Merk/product | Comfortabel / MijnComfortabel |
| Juridische release | `pending_approval` |
| Privacydocument | `privacy-draft-2026-10-18-v1` / `not_published` |
| Platformvoorwaarden | `platform-terms-draft-2026-10-18-v1` / `not_published` |
| Toekomstige Comfortabel B.V. | `disabled` |

Er is geen procedure toegevoegd die een document publiceert, een wettelijke grondslag goedkeurt, een contractpartij activeert, een bestaande entiteit wijzigt of een toekomstige Comfortabel B.V. activeert.

## Surface-dekking

De centrale configuratie wordt gebruikt voor de website- en abonnementsfooters, login/onboarding/founding-surfaces, concept privacy/voorwaarden, e-mailfooter, rapportfooter en de synthetische partner-API-context. Niet-geverifieerde contactadressen zijn uit klantgerichte copy en e-mailtemplates verwijderd; nieuwe accountregistratie is server-side geblokkeerd zolang de documenten niet formeel zijn gepubliceerd.

Historische juridische bronbestanden zijn niet overschreven: zij zijn vóór correctie gearchiveerd in `docs/legal-archive/2026-10-18-pre-correctie/`, met SHA-256-manifest. Bestaande bewijsstukken, acceptaties en rapportrecords zijn niet gemuteerd.

## Validatie

- Admin-preview: de conceptconfiguratie is als `pending_approval` geregistreerd; beide documentversies zijn `not_published`; de B.V.-overgang staat `disabled`.
- Runtime registratiegate: synthetische `POST /api/auth/register` retourneert **503** met `LEGAL_PUBLICATION_REQUIRED`; er is geen account aangemaakt.
- Gerichte juridische regressies: **10/10** groen.
- Volledige regressiesuite: **282** geslaagd, **1** bestaande opt-in Resend-providercheck overgeslagen.
- TypeScript-check: geslaagd.
- Productiebuild: geslaagd.

Bestaande niet-blokkerende waarschuwingen: een frontendchunk boven 500 kB en de dependency-melding `baseline-browser-mapping`.

## Resterend formeel goedkeuringspunt

**Manon en CLO** moeten privacyverklaring en platformvoorwaarden inhoudelijk goedkeuren. Daarna is een afzonderlijke, geautoriseerde releaseprocedure nodig die (a) de goedgekeurde documenthashes vastlegt, (b) de publicatiestatus en ingangsdatum beheert, (c) expliciete klantacceptatie vastlegt en (d) pas daarna registratie gecontroleerd opent. Die releaseprocedure is bewust niet gebouwd of geactiveerd.

Voor een eventuele eigen Comfortabel B.V. zijn daarnaast aantoonbare oprichting/registratie, bevoegd besluit, gegevens-/contractoverdrachtsreview, klantcommunicatie en een afzonderlijke CTO/Founder-release vereist.
