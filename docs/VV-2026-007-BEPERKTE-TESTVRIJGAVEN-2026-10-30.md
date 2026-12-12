# VV-2026-007 — Beperkte testvrijgaven aanvraag, activatie en MATI

**Datum:** 30 oktober 2026 · **Opsteller:** Manus (agent, geen beslisser) · **Status:** GEREED VOOR BESLUIT, niets geopend
**Codeversie:** lokale commit `93319f130acce353e70aaf99d2539cd05fb604a2`, branch `feature/intelligent-invoercentrum-sprint-a` · serverbundle SHA-256 `0afec836c1480a9b83aa71f32fb4b30c5a8ad13a83e846bd97e60459e30a3639`
**Buiten scope:** historische import (`historical_import` blijft dicht en wordt in deze route niet aangeraakt), publicatie, echte klantgegevens, documentopslag, PDOK/openbare data, partners en betalingen.

## 1. Kern in vijf regels

1. Alle zeven gates blijven dicht. Er is geen gate geopend, geen mail verstuurd, geen account geactiveerd en geen AI-aanroep gedaan.
2. Bij alle drie de routes ontbrak méér dan een besluit. Er ontbrak ook bouwwerk. De e-mailgate kon alleen volledig open (dan gaan ook reset-, uitnodigings-, welkomst- en rapportmails open). Activatie had drie omzeilingsroutes en een tweede, juridische blokkade. MATI zou ook mét open gate falen: het ingestelde model wordt niet aangeboden en streaming wordt niet ondersteund.
3. Dat is nu lokaal hersteld. Er zijn drie in code vastgelegde testvrijgaven (`VV7-LR-01/02/03`). Ze werken alleen op de geïsoleerde testinstantie met de lokale testdatabase, nooit in productie, uiterlijk tot 27-11-2026 23:59 en met een harde limiet op het aantal keer gebruik.
4. Bewijs: 20 nieuwe tests, 10 gerichte bestanden met 114 tests groen, volledige suite 44 bestanden / 352 tests groen (3 opt-in bestanden / 12 tests overgeslagen), typecheck en productiebuild groen.
5. Na jouw besluit per release voer ik de echte proef uit. Alleen werkelijke aflevering, werkelijke activatie en login en een werkelijk MATI-antwoord tellen als geslaagd.

## 2. Per route: waarom dicht, wat bestond, wat ontbrak, wat is gedaan

| Route | Exacte reden dat hij gesloten is | Bestond al | Ontbrak (bouw/config) | Nu lokaal gedaan |
|---|---|---|---|---|
| **E-mail** (`/aanmelden` → melding + bevestiging) | `email` staat in `CLOSED_CAPABILITIES` (`server/featureGates.ts`). `sendEmail` stopt vóór Resend. Daarnaast jouw besluit van 29-10: "configuratie laten staan; geen echte mail versturen". | Resend-koppeling, beide templates, ontvanger `inschrijving@comfortabel.org`, afzenderdomein met DKIM, opslag en audit (Test A) | **Bouw:** de gate kende geen scope. Openen = alle mailsoorten aan alle ontvangers. **Config:** niets. | Scope per template en ontvanger. Alleen de twee aanvraagmails, en uitsluitend naar `inschrijving@comfortabel.org`, kunnen LR-01 passeren. |
| **Accountactivatie** (uitnodiging → registratie → login) | (a) `customer_activation` dicht. (b) Onafhankelijke tweede blokkade: `LEGAL_REGISTRATION_GATE` (`shared/legalConfig.ts`, `registration.enabled=false`). Registratie geeft `503 LEGAL_PUBLICATION_REQUIRED` zolang privacyverklaring en voorwaarden niet formeel zijn gepubliceerd. | Uitnodigingsroute, registratie, login/logout, eigendomscontrole, dossierweergave | **Bouw:** drie beheerroutes gaven zonder gate toegang tot een klantdossier: `users.create` (rol klant), `users.linkToCustomer` en `customers.update(userId)`. Een uitnodigingstoken was niet gebonden aan het uitgenodigde e-mailadres. Er was geen audit bij activatie. | Alle drie de omzeilingen zitten nu achter `customer_activation` (ook tijdens LR-02 dicht). De uitnodiging koppelt alleen het eigen adres. Een activatie-auditregel is toegevoegd. Uitzondering op de juridische gate geldt alleen voor LR-02: synthetisch `.invalid`-adres met een geldige, ongebruikte uitnodiging. |
| **MATI** (tekstvraag → echt antwoord) | `ai` dicht. `requireMatiOpen` stopt vóór sessie- en providercontrole. | Sessie-, eigendoms-, validatie- en pakketcontrole, guardrails, opslag van chathistorie, provider via Manus Forge | **Defect:** model `claude-3-5-sonnet-20241022` staat niet in de modelcatalogus van dit project, en geen enkel catalogusmodel ondersteunt streaming. **Defect:** de fotoroute kon foto's opslaan zonder `document_storage`-gate. | Tekstroute gebruikt `gpt-6.1-sol` zonder streaming (max. 1.500 outputtokens, timeout 90 s), met logging van alleen tokenaantallen. LR-03 geldt alleen voor synthetische klantaccounts. Foto-opslag vereist nu ook `document_storage`. De fotoroute en de PDF-AI blijven dicht. |

**Productiebevinding (read-only, 30-10 09:53):** beide domeinen draaien commit `864387c` (bundle `2f2991d2…`). Die versie bevat de drie beheeromzeilingen nog. Het risico is intern: alleen beheerders kunnen het doen. Tot een geautoriseerde publicatie van `93319f1` of later is de operationele maatregel: **gebruik in beheer niet "Gebruiker aanmaken" met rol klant, niet "Koppel gebruiker aan klant" en niet het veld gebruiker-ID bij een klant.** Publicatie vergt een apart besluit en hoort niet bij deze opdracht. In productie zijn de testvrijgaven technisch inert (`NODE_ENV=production`).

## 3. Werking van een testvrijgave (alle drie)

Een testvrijgave is geen gate-opening. Hij werkt alleen als **alle** voorwaarden gelden, anders blijft alles dicht:

- `COMFORTABEL_LIMITED_RELEASE` bevat exact één release-ID (één tegelijk);
- `NODE_ENV` is niet `production`;
- `DATABASE_URL` wijst naar loopback (lokale testdatabase `127.0.0.1:3307/comfortabel_import_test`). De projectdatabase met de 11 bestaande accounts kan dus nooit worden beschreven;
- het is vóór 27-11-2026 23:59 CET en de gebruikslimiet is niet op;
- de concrete scope (ontvanger, synthetisch account, route) klopt.

**Beperking (eerlijk):** de gebruiksteller staat in het geheugen van één serverproces. Een herstart zet hem op nul. Mitigatie: één proefsessie per release, een vaste einddatum, metadata-logregels per gebruik (`[limited-release] … (n/max)`) en direct stoppen na de proef.

## 4. Besluitstukken (ingevuld; alleen de handtekening, datum en tijd vul je zelf in)

### Besluit VV7-LR-01-EMAIL-PROOF — gecontroleerde afleverproef

- **Doel:** bewijzen dat een aanvraag via `/aanmelden` werkelijk aankomt in de mailbox `inschrijving@comfortabel.org`.
- **Scope:** één herkenbaar fictieve aanvraag. Naam `VV7 LR-01 Testaanvraag`, telefoon `0600000000`, postcode `9999 ZZ`, bericht `FICTIEVE TESTAANVRAAG VV7-LR-01 — niet behandelen`, marketing **uit**. Als aanvragersadres dient ook `inschrijving@comfortabel.org`, zodat de bevestigingskopie in dezelfde mailbox landt en er geen derde ontvanger is.
- **Maximaal:** 4 verzendingen (2 mails plus één herhaalpoging). Alleen de templates "Aanvraag ontvangen — Comfortabel" en "Nieuwe Comfortabel-aanvraag COMF-…".
- **Blijft dicht:** alle andere mailsoorten en ontvangers (getest), `customer_activation`, `ai`, opslag, import en publicatie.
- **Omgeving:** geïsoleerde instantie op poort 3100 met lokale testdatabase. Bestaande Resend-sleutel en afzender (domein `villavali.nl`).
- **Geslaagd als:** (1) de UI toont exact de afgesproken bedanktekst; (2) beide mails staan binnen 10 minuten in de inbox (niet in spam), aangetoond met een screenshot plus headers (DKIM/DMARC); (3) in het leadrecord zijn `confirmationEmailSentAt` en `internalNotificationSentAt` gevuld en is `notificationError` leeg; (4) er is een auditregel `founding100.application_received`.
- **Niet geslaagd:** mail niet ontvangen, in spam, of een foutmelding in de UI. Dan rapporteer ik de oorzaak, geen "groen".
- **Afsluiting:** instantie stoppen, controleren dat de gate weer `503` geeft, de testlead verwijderen uit de lokale database, en de twee testmails verwijderen na vastleggen van het bewijs. Resend bewaart verzendlogs volgens eigen documentatie 30 dagen in de VS.
- **Beslisser:** Patrick Valpoort (Human CEO / beheerder MijnComfortabel). Dit besluit vervangt voor uitsluitend deze 2–4 mails je besluit "geen echte mail versturen".
- **Releaseverantwoordelijke:** in de projectbronnen is geen natuurlijk persoon als CISO of releaseverantwoordelijke vastgelegd. Neem deze rol voor deze synthetische proeven zelf schriftelijk op je, of wijs een persoon aan. CTO Shanti (AI) en Manus tellen niet.
- **Taak (geen besluit):** wie mailboxtoegang heeft (Patrick of Manon) bevestigt de ontvangst met een screenshot.

### Besluit VV7-LR-02-ACTIVATION-TEST — afgebakende activatieproef

- **Doel:** werkelijk bewijzen: uitnodiging → registratie → login → eigen woningdossier → uitloggen → opnieuw inloggen, plus isolatie tussen klanten.
- **Scope:** twee fictieve klanten `vv7-lr-klant-a@synthetisch.invalid` en `vv7-lr-klant-b@synthetisch.invalid`, elk met één fictieve woning (`Synthetischestraat 1` en `2`, `9999 ZZ Testdorp`). Alleen in de lokale testdatabase, aangemaakt met de bestaande beheerroutes. Dat zijn 2 uitnodigingen en 2 registraties, plus 2 herhaalpogingen (maximaal 6).
- **Blijft dicht:** uitnodigingsmail (e-mailgate dicht; de link komt uit het API-antwoord), alle drie de beheeromzeilingen (getest), niet-synthetische klanten (getest), `ai`, documentopslag, import en publicatie. De 11 bestaande accounts staan in een andere database en zijn technisch onbereikbaar.
- **Geslaagd als:** (1) beide registraties lukken alleen met de eigen uitnodiging, en hergebruik of een ander adres wordt geweigerd; (2) klant A ziet na login uitsluitend de eigen woning en het WoningPaspoort en kan een bestaande aanvulling of wijzigingsaanvraag indienen; (3) na uitloggen en opnieuw inloggen staan dezelfde gegevens er; (4) klant B ziet A's woning niet, ook niet via een directe URL of API (403/404); (5) per activatie een auditregel `customer.activation_limited_release`; (6) de bestaande projectdatabase blijft 11/11/11/10 (read-only nageteld).
- **Afsluiting:** instantie stoppen en de gate-`503` controleren. De testaccounts blijven bestaan tot en met LR-03 en worden daarna verwijderd.
- **Beslisser:** Patrick Valpoort, plus de releaseverantwoordelijke zoals bij LR-01.

### Besluit VV7-LR-03-MATI-TEXT-TEST — echt MATI-antwoord

- **Voorwaarde:** LR-02 geslaagd. De woning van klant A wordt via de bestaande route `validateProperty` op "gevalideerd" gezet, met fictieve kenmerken (bouwjaar 1975, zadeldak, dakpannen, isolatie onbekend).
- **Scope:** alleen de tekstroute en alleen synthetische klantaccounts (rol klant, geen beheerders). Maximaal 3 providervragen. Vaste vraag: *"Wat weet je over het dak van mijn woning, en wat is nog onbekend?"*
- **Blijft dicht:** fotoanalyse (getest), PDF-AI, documentopslag, openbare data, echte en bestaande accounts (getest).
- **Geslaagd als:** (1) een inhoudelijk Nederlands antwoord dat alleen de fictieve woningdata gebruikt en feit, afleiding en onbekend scheidt (guardrails), zonder verzonnen gegevens; (2) vraag en antwoord staan in de chathistorie en zijn na opnieuw inloggen zichtbaar; (3) klant B krijgt bij A's woning 403 vóór de provider; (4) het werkelijke tokenverbruik staat in de log. Een foutmelding of "AI niet geconfigureerd" telt als niet geslaagd.
- **Afsluiting:** instantie stoppen en de gate-`503` controleren. Daarna alle synthetische accounts, woningen, uitnodigingen en chatberichten verwijderen uit de lokale testdatabase, behalve een export van auditmetadata als bewijs.
- **Modelkeuze (onderdeel van dit besluit):** `gpt-6.1-sol`. Dat model scoort in de catalogus het hoogst op feitelijke juistheid en instructies volgen, maar is duur (300/1.500 credits per 1M tokens in/uit). Geraamd is dat circa 6 credits per vraag, dus voor deze proef maximaal circa 20 credits. **Commercieel risico:** op schaal is dat te duur. Bij 500.000 vragen per maand kost `gpt-6.1-sol` circa 3 miljoen credits; `gpt-6-luna` circa 150.000. Vóór echte klanten is een kwaliteitsvergelijking op 20–50 vaste vragen nodig. Dat valt buiten deze proef.
- **Beslisser:** Patrick Valpoort, plus de releaseverantwoordelijke.

**Besluittekst (één regel per release, alleen geldig met exact deze ID en commit):**
> "Akkoord **VV7-LR-0X-…** volgens besluitstuk 30-10-2026, commit 93319f1, uitsluitend fictieve gegevens op de geïsoleerde testinstantie. Releaseverantwoordelijke: [naam]."

Volgorde: **LR-01 → LR-02 → LR-03**, één tegelijk. Na elke proef stopt de instantie voordat de volgende start.

## 5. Juridische en providerafspraken: wat Patrick waar ophaalt

**Voor deze drie proeven zelf (CTO-advies):** niet blokkerend. Er worden geen persoonsgegevens verwerkt, alleen fictieve gegevens en het zakelijke rol-adres `inschrijving@comfortabel.org`. Bevestig dat expliciet in je besluit. **Voor de eerste echte klant zijn ze wél blokkerend:**

| Afspraak | Waar ophalen (officiële bron) | Wat al vaststaat | Wat jij moet vastleggen |
|---|---|---|---|
| **Resend DPA** | Inloggen als accounteigenaar → `resend.com/settings/documents` → getekende DPA downloaden (PDF) | Volgens resend.com/security/gdpr (12-10-2026) is de DPA per account van kracht. Data staan in de VS, doorgifte via SCC en EU-US DPF, logs 30 dagen, back-ups 7 dagen | PDF archiveren; abonnement noteren (bepaalt retentie); wie heeft accounttoegang |
| **STRATO verwerkersovereenkomst** (mailbox `comfortabel.org`; MX `smtp.rzone.de` is STRATO, afgeleid uit DNS) | STRATO-klantenlogin → Mijn pakketten → Overzicht van je pakketten → Contractgegevens → Verwerkersovereenkomst | STRATO verwerkt volgens eigen FAQ in Duitsland (Berlijn/Karlsruhe) | Overeenkomst afsluiten of downloaden; bevestigen dat het pakket op naam van Villa Vali Projects B.V. staat; mailboxtoegang (Patrick/Manon) vastleggen |
| **Manus DPA** (hosting, database, AI) | `manus.im/policies/data-processing-addendum` (geldt via de gebruiksovereenkomst, geen aparte handtekening) en `trust.manus.im/subprocessors` | Verwerker Butterfly Effect Pte. Ltd. (Singapore). Opslag VS en Singapore, SCC's. Subverwerkers o.a. OpenAI, Google Cloud, Azure, AWS. Geen training op klantdata (Trust Center-FAQ) | Mail aan `privacy@manus.im` met drie vragen: (1) wie de WebDev-database (TiDB) host, waar, en met welke back-up- en verwijdertermijn (TiDB/PingCAP staat niet op de lijst); (2) of het DPA-doel "to test, improve, develop" voor projectdata kan worden uitgesloten; (3) bevestiging van regio en retentie voor AI-aanroepen |
| **Privacy/voorwaarden** | Manon / CLO (inhoudelijke toets) | Concepten liggen klaar; akkoord van Patrick is inhoudelijk vastgelegd | Formele goedkeuring en publicatie. Pas dan mag de juridische registratiegate open voor echte klanten. AI-verwerking (MATI) opnemen in de privacytekst |

## 6. Bewijs van deze voorbereiding

- Tests: `server/limitedRelease.test.ts` (18) en `server/inviteBinding.test.ts` (2) zijn nieuw en groen. Gericht (aanvraag, e-mail, chat, eigendom, security, import-afscherming): 10 bestanden / 114 tests groen. Volledig op HEAD `93319f1`: 44 bestanden / 352 groen, 3 opt-in bestanden / 12 overgeslagen. `pnpm check`, `pnpm build` en `git diff --check` groen.
- Live, zonder vrijgave: preview (poort 3000, projectdatabase) geeft MATI `503 SECURITY_RELEASE_STOP` en registratie met uitnodiging `503 LEGAL_PUBLICATION_REQUIRED`. Op de geïsoleerde instantie (poort 3100, lokale testdatabase) gaf dezelfde controle identieke `503`'s; die controle draaide vóór de laatste wijziging, die alleen een logregel betrof. De instantie is daarna gestopt.
- Projectdatabase read-only: 11 users, 11 customers, 11 properties, 10 memberships, 2 invitations, 3 leads. Niets gewijzigd.
- Lokale testdatabase: ontbrekende tabel `founding100Leads` aangemaakt uit het schema (0 rijen). Dat is nodig voor LR-01.
- Geen push, geen merge, geen publicatie. `origin` is Manus/WebDev; GitHub is niet aangeraakt.

## 7. Resterend werk, doorlooptijd en budget

| Stap | Wie | Duur na besluit |
|---|---|---|
| Besluit LR-01/02/03 + benoeming releaseverantwoordelijke | Patrick | 10 min |
| LR-01 uitvoeren + mailboxbevestiging | Manus + mailboxhouder | 30–45 min (afhankelijk van wanneer de mailbox wordt gecontroleerd) |
| LR-02 uitvoeren | Manus | ca. 1,5 uur |
| LR-03 uitvoeren | Manus | ca. 45 min |
| Proefrapport + opruimen + checkpoint | Manus | ca. 30 min |

**Totaal:** ongeveer een halve werkdag na je besluiten, op dezelfde dag uitvoerbaar. De providerafspraken voor echte klanten (Resend-PDF en STRATO zijn samen circa 30 minuten werk voor jou; het antwoord van Manus privacy is extern en niet te voorspellen) lopen parallel en blokkeren de proeven niet.

**Daarna, vóór de eerste echte klantdienst (bewust buiten deze proef):** (1) formele publicatie van privacy en voorwaarden; (2) bovenstaande providerafspraken; (3) een apart publicatiebesluit voor `93319f1` of later, plus een echte, gescopete gate-opening voor productie (de testvrijgaven werken bewust nooit in productie, dus dat is een kleine vervolgwijziging); (4) uitnodiging laten koppelen via `propertyMembers` in plaats van de legacy-klantkoppeling; (5) een migratie voor `founding100Leads`, die nu in geen enkele migratie zit; (6) de keuze van het MATI-productiemodel op basis van kwaliteit en kosten.

**Budget (plafond 5.000 credits):** het werkelijke creditverbruik van deze sessie is met de beschikbare tools **niet uitleesbaar (UNKNOWN)**. Ik schat het niet. Controleer de stand in je Manus-creditoverzicht. Deze voorbereiding deed geen betaalde AI- of e-mailaanroepen. Te verwachten providerverbruik van de proeven: MATI maximaal circa 20 credits (geraamd op catalogusprijs, wordt bij de proef gemeten), plus 2–4 Resend-mails binnen het eigen Resend-abonnement.

*Planning terzijde:* de maan is afnemend (na volle maan, laatste kwartier rond 2 november). Dat is traditioneel de fase voor afronden en opruimen. Het past dus bij proeven die eindigen met verwijderen van testdata. Het heeft geen invloed op de techniek.

**Welke beslissing kan Mati nu nemen?** Nog geen. Na een geslaagde LR-03 kan Mati op een gevalideerd synthetisch dossier zelfstandig adviseren of een woningkenmerk "onbekend" is, en een gerichte vervolgvraag of foto-aanvraag voorstellen. Uitvoeren blijft dicht tot de foto- en documentopslag aparte vrijgave krijgt.
