# VV-2026-007 — Final Technical Readiness

**Datum:** 19 oktober 2026  
**Scope:** laatste technische voorbereiding voor een gecontroleerde import van één historische klant, uitsluitend met volledige synthetische fixtures.  
**Besluitstatus:** **FIX uitgevoerd voor ownership-projectie en synthetische keten; NO-GO voor een echte klantimport.**

## 1. Exacte bronversie en afbakening

| Onderdeel | Waarde | Classificatie |
|---|---|---|
| Werkbranch | `feature/intelligent-invoercentrum-sprint-a` | VERIFIED |
| Opgegeven referentie | `66ec9de21cf48d314bdddcee203dabb5dbba1998` | VERIFIED — ancestor van de werkbasis |
| Startbasis | `14505ce33e23…` | VERIFIED |
| Uitgevoerde fix | `4050d580b65016cd92570f7ed59735379e51987a` | VERIFIED — lokaal gecommit, niet gepusht |
| Runtime-/provideractie | Geen | VERIFIED |
| Productiepublicatie | Geen | VERIFIED |

Er is geen GitHub-remote gewijzigd, geen push gedaan en geen production deployment uitgevoerd.

## 2. Opdracht 1 — ownership en toegangsrechten

### Herstelde fout

`properties.myProperties` voegde eerder `pending` memberships bij de zichtbare woninglijst. Daardoor kon een `pending_applicant` de volledige `properties`-rij ontvangen vóór claimbevestiging. Bovendien kon een niet-geautoriseerde membership in een conditionele situatie terugvallen op de legacy `customers.userId → properties.customerId`-relatie.

### Herstel in commit `4050d58`

- Eén server-side zichtbaarheidshulp is toegevoegd voor klantprojecties.
- Alleen een **actieve, niet-`pending_applicant` membership** geeft een volledig WoningPaspoort terug.
- De legacy-brug blijft alleen beschikbaar wanneer voor die combinatie gebruiker/woning **geen membershiprij** bestaat.
- `properties.myProperties`, `passport.myPassports` en de niet-staff tak van `properties.listByCustomer` gebruiken nu dezelfde regel.
- `myPendingClaims` retourneert alleen ontvangst-/statusmetadata; geen woning-ID, adres, technische, juridische of financiële woningdata.
- Het dashboard toont bij een alleen-pending aanvraag een neutrale statusmelding, geen woningkaart en geen misleidende CTA voor een nieuwe claim.

### Bewijs

De gerichte integratiesuite bewijst:

| Scenario | Resultaat |
|---|---|
| Pending claimant | `myProperties` en `myPassports` geven `[]`; receipt bevat geen property- of adresvelden. |
| Defensieve fouttoestand `pending_applicant/active` | Eveneens geen listing of detailtoegang. |
| Pending + legacy klantkoppeling | Geen listing, geen `listByCustomer`, geen detailtoegang (`FORBIDDEN`). |
| Bevestigde claim | Actieve tenant ziet beide woningprojecties en detailroute. |
| Legacy-eigenaar zonder membershiprij | Behoudt compatibele toegang. |

Dit is een server-side correctie; de UI is nadrukkelijk geen primaire beveiligingsgrens.

## 3. Opdracht 2 — complete synthetische klantimport

### Uitgevoerde keten

Een strikt test-lokale simulator is toegevoegd onder `server/test/`. Deze heeft **geen route**, importeert geen `getDb`, gebruikt geen `DATABASE_URL` en kan geen provider aanroepen. Hij accepteert uitsluitend de vijf vaste, fictieve Mini Pilot 5-casekeys en `.invalid`-identiteiten.

De fysieke transactiestap is wegens de unieke e-mailconstraint:

`CSV → synthetische klantidentiteit → user → customer → property → propertyMembers → onderhoudshistorie`

Dat is functioneel de gevraagde keten; `propertyMembers` is daarin de leidende autoriteitslaag. Iedere transactie gebruikt de bestaande in-memory `FakeDb`, dus niet de ontwikkel- of productiedatabase.

### Synthetische scenario’s

| ID | Scenario | Aantoonbaar resultaat |
|---|---|---|
| S1 | Nieuwe fictieve klant + nieuwe fictieve woning | Precies één user, customer, property, actieve owner-membership en reviewed historisch uitvoeringspunt. |
| S2 | Bestaande fictieve klant + bestaande fictieve woning | Hergebruik van dezelfde vier IDs; alleen één nieuwe unieke historische werkregel. |
| S3 | Dubbel aangeboden dossier | Tweede verwerking is `replayed`; nul extra user-, customer-, property-, membership- of onderhoudsrijen. |
| S4 | Conflicterende woningclaim | `CONFLICT` vóór een target-write; de volledige in-memory database blijft gelijk. |
| S5 | Historische offerte, factuur en uitvoering | Factuur wordt nooit als uitvoering geprojecteerd; alleen `completed_claimed` met completion-metadata én gesimuleerde menselijke review wordt `uitgevoerd`. |
| R1–R5 | Foutinjectie na user, customer, property, membership en vóór historie | Iedere transactie rolt volledig terug. |

De huidige CSV-v1 bevat nog geen versieerbare `workDate`-kolom. De uitvoerdatum in S1/S2/S5 is daarom expliciet een vaste **testfixture**, geen bronfeit en geen bewijs dat een historische datum vanuit CSV naar productie kan worden geprojecteerd.

### Fail-closed grenzen

In de complete lokale simulatie bleven alle capabilities technisch gesloten:

`customer_activation`, `email`, `public_data`, `document_storage`, `ai` en `partner_intake`.

Er zijn geen uitnodigingen, e-mails, documenten, uploads, PDOK-calls, AI-calls, partnercalls of actieve runtime-routes toegevoegd.

## 4. Testresultaten

| Controle | Uitkomst |
|---|---|
| Gerichte ownership + synthetische-importtest | **2 bestanden, 36 tests groen** |
| TypeScript | `pnpm check` groen |
| Volledige regressiesuite | **36 bestanden, 307 tests groen; 2 bestaande opt-in checks overgeslagen** |
| Productiebuild | `pnpm build` groen |
| Diffkwaliteit | `git diff --check` groen vóór commit |
| Actieve basis vóór/na test | **ongewijzigd:** 11 actieve users, 11 actieve customers, 11 actieve properties, 10 membership-rijen |

De twee overgeslagen tests zijn bestaande opt-in controles voor Resend-credentials en de live sessieruntime. Zij zijn geen positieve providerattestatie.

Bestaande niet-blokkerende buildwaarschuwingen: pnpm-configdeprecatie, Vite-chunk groter dan 500 KB en verouderde `baseline-browser-mapping`-data.

## 5. Wat nu volledig werkt, gedeeltelijk werkt en ontbreekt

| Status | Onderdeel | Feitelijke betekenis |
|---|---|---|
| **WERKT** | Pending-claim privacygrens | Volledige woningprojectie is server-side verborgen tot actieve bevestiging. |
| **WERKT** | Membership-autoriteit | Niet-geautoriseerde memberships kunnen niet terugvallen op de legacy-koppeling. |
| **WERKT** | Volledige synthetische keten | CSV-structuur naar fictieve identity/customer/property/member/onderhoud, replay/conflict/rollback. |
| **GEDEELTELIJK** | Historische bronsemantiek | Offerte, factuur en reviewed completion zijn onderscheiden; echte bron-datumprojectie ontbreekt. |
| **ONTBREEKT** | Afzonderlijke gemigreerde testdatabase | Geen aparte credential/schema voor MySQL-FK-, unique- en concurrencybewijs. |
| **ONTBREEKT** | Persistent veilige actieve importorchestrator | Geen gated transactie/ledger voor projectie naar actieve tabellen. |
| **ONTBREEKT** | Canonieke klantdeduplicatie | `customers.email` is niet database-uniek; alleen `users.email` is uniek. |
| **ONTBREEKT** | Maintenance-lineage ledger | Geen unieke bronregel/projectie-ID op actieve onderhoudsregels voor persistente retryveiligheid. |
| **ONTBREEKT** | Versieerbare CSV-werkdatum | CSV-v1 mapt nog geen bronwerkdatum naar onderhoudshistorie. |

## 6. Noodzakelijke menselijke goedkeuringen vóór eerste echte klantimport

1. **Human CEO/CTO:** expliciete keuze voor een aparte, disposable en gemigreerde testdatabase met eigen credential, plus toestemming voor de beperkte volgende ontwikkelopdracht.  
2. **CISO:** beoordeling van de ownershipfix en goedkeuring van een gated, audit-afhankelijke actieve projectieketen; geen massale reconciliatie van bestaande pending memberships zonder afzonderlijke review.  
3. **CLO/DPO:** rechtsgrond, doelbinding, DPIA, bron-/klanttoestemming, bewaartermijnen en contractuele bronverwerking.  
4. **Provider-/platformbeheerders:** de al openstaande formele bewijsstukken voor KMS/secret lifecycle, WAF/distributed rate limiting, observability, object-/backupverwijdering, DPA/regio/subprocessors/retentie en platformlog-/rolbeheer.  
5. **Gerichte capability-vrijgave:** afzonderlijke, gedocumenteerde releasebesluiten per benodigde capability. De huidige fail-closed gates blijven dicht.

## 7. Eindbesluit

**FIX:** de kritieke pending-ownershipprojectie is aantoonbaar hersteld en de gevraagde volledige klantkoppeling is transactioneel bewezen in een strikt geïsoleerde, synthetische in-memory testdatabase.

**NO-GO:** één echte historische klant mag nog niet worden geïmporteerd. De synthetische test is geen bewijs voor een echte database, echte bron, echte klantidentiteit, persistent retrygedrag, providerverwerking of productieautorisatie.

**Stopstatus:** geen automatische volgende stap, geen echte klantimport, geen accountactivatie, geen gate-opening en geen deployment. Wacht op de hierboven genoemde beoordeling en gerichte vrijgave.
