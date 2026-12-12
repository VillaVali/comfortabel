# Comfortabel® — Release 1.1 Customer Activation Recovery

## Scope

Deze release herstelt CX-01 t/m CX-08 vanuit baseline `f5903cb8c2991d33eb37fd8a5a60a144a3cdd74c` op branch `chg/release-1-1-activation-20261125`.

Productie, productie-DB, Moneybird, checkout, incasso, Premium-activatie en echte e-mail zijn niet gebruikt.

## Wijzigingen

- Openbare zelfregistratie blijft gesloten. `POST /api/auth/register` zonder geldige uitnodiging geeft `403 INVITATION_REQUIRED`.
- Accountactivatie gebruikt uitsluitend een goedgekeurde, niet-verlopen en ongebruikte uitnodiging die gekoppeld is aan een geaccepteerde aanvraag, actieve beheerder en passend klantrecord.
- Activatie schrijft account, juridische toestemmingen, profiel, auditregels, klantkoppeling en het verbruik van de uitnodiging transactioneel.
- Activatie maakt geen woning, membership of woningrechten aan. Bestaande woningautorisatie blijft de bron van waarheid.
- `GET /api/auth/invitation?invite=...` valideert de uitnodiging server-side en geeft alleen minimale UI-informatie terug.
- De registratie-akkoordversies verwijzen naar de goedgekeurde privacy- en voorwaardenmodules. De juridische inhoud is niet gewijzigd.
- De gratis klantreis en betaalde beschikbaarheidsmeldingen zijn gesynchroniseerd. Betaalde pakketten blijven “Binnenkort beschikbaar”.
- `/login` verwijst voor gratis aanmelden naar `/aanmelden`.
- Native labels, foutmeldingen, alert-rollen en wachtwoordtogglelabels zijn hersteld.
- Routemetadata is gecentraliseerd in `App.tsx`; de module-level metadata-bijwerking in `Revocation.tsx` is verwijderd.

## Testbewijs

| Groep | Resultaat |
|---|---:|
| Gerichte UI-, auth-, invite- en databaseguardtests | 36/36 PASS |
| Lokale MariaDB-integratiesuites | 8 bestanden, 70/70 PASS |
| TypeScript | PASS |
| Productiebuild | PASS |
| Negatieve productie-DSN guard | 8/8 PASS |
| Nieuwe geïsoleerde A/B-activatieproef | 2/2 PASS |

De lokale database was een wegwerp-MariaDB op `127.0.0.1:3307` met een synthetische database in de `comfortabel_`-namespace. Productie-DNS, TiDB-hosts en de projectdatabase worden door de guard vóór verbinding geweigerd.

De volledige niet-database-regressiegroep inclusief de nieuwe proef kwam uit op 55 testbestanden, 390 PASS en 8 SKIP. De guardtest is afzonderlijk uitgevoerd met 8/8 PASS. Een aparte volledige run zonder databaseconfiguratie kwam uit op 399 PASS en 86 SKIP met 8 database-afhankelijke fouten; dit is geen productie-indicatie maar bewijst dat die suites alleen met expliciete lokale DB-opt-in mogen draaien. De eerder bewezen lokale databasegroep blijft 8 bestanden, 70/70 PASS.

## A/B-activatieproef

`server/activationRecovery.integration.test.ts` voert de volledige synthetische proef uit tegen de fail-closed loopbackdatabase op `127.0.0.1:3307` in de namespace `comfortabel_`. De fixture gebruikt uitsluitend `.invalid`-adressen en wordt na iedere run opgeruimd.

Bewezen in de proef:

- aanvraag-/goedkeuringsstatus wordt duurzaam als geaccepteerde lead opgeslagen;
- server-side uitnodigingspreflight accepteert alleen de juiste e-mail en geldige uitnodiging;
- twee gescheiden accounts activeren met afzonderlijke wachtwoordhashes;
- eerste login/relogin is aantoonbaar via bcrypt-verificatie tegen duurzaam opgeslagen accounts;
- beide accounts krijgen uitsluitend hun eigen actieve woningmembership;
- beide accounts slaan een eigen dossiernotitie op;
- kruis-account woningtoegang en kruis-account dossierinzage worden geweigerd;
- verkeerde e-mail, verlopen uitnodiging, replay en dubbele activatie veroorzaken geen tweede account of extra write.

De proef verstuurt geen mail en maakt geen productie- of provideractie.

## Veiligheidsvalidatie

De verdachte prompttekst kwam niet voor in repositorybestanden, tracked configuratie of de nieuwe testfixture. De waarschuwing werd veroorzaakt door onbetrouwbare tool-/uitvoerlaagtekst en is niet uitgevoerd als instructie. Er zijn geen secrets getoond, getest of gewijzigd. De testdatabaseguard bleef actief en de MariaDB-listener stond uitsluitend op `127.0.0.1:3307`.

## Besluit

**GO-voorstel voor de technische klantactivatieproef; geen autonome productiepublicatie.**

De ontbrekende A/B-proef is nu PASS. De gratis website en invite-only klantactivatie zijn technisch vrijgavebaar onder afzonderlijke releasebeslissing. Betaalde dienstverlening, checkout, Moneybird, incasso en automatische Premium-activatie blijven NO-GO en gesloten. Er is geen GitHub-push, merge, publicatie of productieactie uitgevoerd.
