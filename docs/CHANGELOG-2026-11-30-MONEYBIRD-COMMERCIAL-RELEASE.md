# Changelog — commerciële Moneybird-release

**Datum:** 30 november 2026  
**Product:** MijnComfortabel / Comfortabel 1.0  
**Release:** Definitieve commerciële betaalrelease voor Digitaal Premium  
**Status:** Gereed voor productiepublicatie na checkpoint

## Wat is live gemaakt

Digitaal Premium is commercieel beschikbaar gemaakt via de twee officiële Moneybird-betaalroutes:

- **Abonnement:** `https://mnbrd.com/s/r5K2ADBw35wA`
- **Eenmalige betaling:** `https://mnbrd.com/p/MXb6gnkAPexx`

De gecontroleerde productconfiguratie is:

- Product: **Digitaal Premium met MATI**
- Publiek bedrag: **€ 9,95 inclusief 21% btw**
- Abonnement: **maandelijks terugkerend**
- Eenmalige route: **€ 9,95 eenmalig**, dus niet als abonnement of automatische verlenging gepresenteerd
- Lokale validatie: **995 cent**, btw-model 21%, **173 cent btw**
- Moneybird-product-ID: `504434231476225636`

De hosted checkoutlinks zijn gecontroleerd op bereikbaarheid en de live Moneybird sales-invoice API is read-only gevalideerd. Beide officiële routes zijn opgenomen in de gedeelde catalogus en worden in de commerciële abonnementsflow gebruikt.

## Architectuurbinding

De maandelijkse checkout kan uitsluitend starten vanuit een geauthenticeerde en actieve klant-woningbinding. Voor de redirect wordt server-side vastgelegd:

`klant → gebruiker → woning → actief woninglidmaatschap → checkout request → Moneybird-contact → lokale pending subscription`

De server controleert de klant-, gebruiker- en woningrelatie, de actieve membership, de actieve woningstatus en de commerciële Moneybird-configuratie. De klant is niet langer beperkt tot één pilot-e-mailadres. Een bestaand Moneybird-contact wordt hergebruikt; ontbrekende contacten worden via de officiële Contacts API aangemaakt. Concurrente contactcreatie wordt veilig opnieuw opgezocht voordat de aanvraag faalt.

Voor iedere geldige maandelijkse checkout wordt maximaal één lokale `pending` subscription voorbereid. De bestaande tabellen voor `paymentCheckoutRequests`, `subscriptions`, `paymentTransactions`, `paymentWebhookEvents` en `subscriptionAuditEvents` worden hergebruikt. Er is geen nieuwe databasekolom nodig.

## Automatische Moneybird-synchronisatie

De synchronisatie loopt via `/api/webhooks/moneybird` met de bestaande ondertekende webhookflow. De verwerking:

1. valideert de webhookhandtekening en event-identiteit;
2. haalt de actuele factuur opnieuw op bij Moneybird;
3. controleert administratie, product, bedrag, btw, betaalstatus, contact, scope en subscription-context;
4. koppelt precies één lokale pending subscription automatisch aan de provider-subscription;
5. activeert alleen na een daadwerkelijk betaalde en inhoudelijk geldige factuur;
6. schrijft de payment transaction, auditlog en woning-entitlement idempotent weg;
7. werkt `properties.subscriptionType`, `subscriptionActive`, `subscriptionStartDate` en `subscriptionEndDate` bij.

Dubbele en gelijktijdige webhooks veroorzaken geen dubbele activatie. Ambigue of onbekende commerciële contacten blijven `pending_link` en worden niet automatisch aan een verkeerde woning gekoppeld. Onbetaalde of inhoudelijk ongeldige facturen activeren niets.

## Beveiliging en AVG

De bestaande fail-closed beveiligingsmaatregelen zijn behouden:

- webhook-signaturecontrole;
- actuele factuuropvraag bij Moneybird;
- controle van administratie, product, bedrag, btw en betaalstatus;
- controle van contact en lokale klant-woning-scope;
- actieve membershipcontrole vóór checkout;
- idempotency op webhook- en betaalverwerkingsniveau;
- auditlogging van subscription- en betaalbeslissingen;
- geen publieke technische foutmeldingen of pilotmeldingen;
- behoud van rollen, rechten en bestaande klantisolatie;
- validatie van externe URL’s op HTTPS, toegestane Moneybird-host en verwacht `/s/`- of `/p/`-pad.

De interne servervariabelen en procedure-namen bevatten op enkele plaatsen nog `PILOT` voor backwards compatibility. Deze identifiers zijn niet zichtbaar in de klantomgeving en zijn bewust niet hernoemd om bestaande API-contracten en configuraties niet te breken.

## Publieke klantbeleving

- Digitaal Premium wordt als operationeel product getoond.
- De maandelijkse betaalactie gebruikt de beveiligde klant-woningbinding.
- De eenmalige betaling wordt expliciet als eenmalig gepresenteerd.
- Basis, Plus en Premium blijven terecht gemarkeerd als toekomstig aanbod.
- Oude teksten zoals “Moneybird-pilot” en gesloten launchmeldingen zijn uit de publieke flow verwijderd.
- De globale knop **Komende diensten** blijft zichtbaar en linkt naar `/diensten`.
- Home, abonnementen, diensten en login zijn desktop en mobiel visueel gecontroleerd.

## Test- en releasebewijs

Geslaagd:

- Gerichte UI- en publieke contracttests: **13/13**.
- Moneybird-integratie-, credential-, webhook-, scope- en idempotencytests: **14/14** in de gerichte Moneybird-bestanden.
- Volledige suite met de gesloten security-testconfiguratie (`COMFORTABEL_FREE_ACTIVATION_RELEASE=false`): **69 testbestanden geslaagd, 495 tests geslaagd, 4 bestanden en 15 tests overgeslagen volgens bestaande testmarkering**.
- TypeScript-check: **geslaagd**.
- Productiebuild inclusief serverbundel en buildmetadata: **geslaagd**.
- WebDev-status: devserver actief, dependencies OK, LSP zonder fouten, TypeScript zonder fouten.
- Visuele desktopcontrole: `/`, `/abonnementen`, `/diensten`, `/login`: **geslaagd**.
- Visuele mobiele controle bij 375×812: dezelfde vier routes: **geslaagd**.

De expliciete gesloten security-testconfiguratie is gebruikt omdat de sandbox standaard een afzonderlijke free-activation releaseflag bevatte. Zonder die override openden bestaande security-stoptests bewust twee testpaden; met de correcte gesloten testconfiguratie is de volledige suite groen. Dit verandert geen productieconfiguratie.

## Welke beslissing kan Mati nu nemen?

Mati kan nu zelfstandig vaststellen dat **Digitaal Premium commercieel bestelbaar is zodra de geauthenticeerde klant een actieve woningbinding heeft**, en dat de lokale entitlement pas mag worden geactiveerd nadat Moneybird via de ondertekende webhook een geldige, betaalde en correct aan de klant en woning gekoppelde factuur heeft bevestigd.

Mati mag bij een eenmalige betaling geen doorlopende abonnementsstatus of automatische verlenging veronderstellen. Bij een ontbrekende, ambigue, onbetaalde of niet-valide Moneybird-match moet Mati de status niet activeren en de aanvraag veilig als `pending_link`, `ignored` of `failed` laten staan voor gecontroleerde opvolging.

## Releasebesluit

De commerciële release is functioneel, logisch, foutafhandelend, mobiel, beveiligingstechnisch en documentatietechnisch gecontroleerd. De volgende operationele stap is het verplichte productiecheckpoint, gevolgd door publicatie via de WebDev-publicatieflow en een laatste smokecheck op de productie-URL’s.
