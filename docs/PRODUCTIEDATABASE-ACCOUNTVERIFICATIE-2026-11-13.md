# Comfortabel — productiedatabase & accountverificatie

**Datum:** 13 november 2026  
**Scope:** uitsluitend read-only diagnostiek; geen instellingen, records, databases of providers gewijzigd.  
**Versie:** lokale broncommit `baa1abd31f5bb35dcd35a0ff3a07fde368916b93` / checkpoint `baa1abd3`.

## 1. Omgevingen

| Omgeving | Identificatie | Buildstatus | Databron / authenticatie | Status |
|---|---|---|---|---|
| WebDev-preview | `https://3000-i1de53e23xm9be1u9qfi8-831e601f.us1.manus.computer` | development, server gestart op 13-11-2026 | Previewproces gebruikt TiDB-host `gateway06.us-east-1.prod.aws.tidbcloud.com`, database `a8mtKNzoQHQb2xC9nTShme`; lokale e-mail/wachtwoord-auth via `/api/auth` en `users` | **VERIFIED** |
| Gepubliceerde Manus-projectdomeinen | `mijncomfort-a8mtknzo.manus.space` en `comfortabel.manus.space` | production, dezelfde commit `baa1abd3`; dezelfde serverbundlehash op beide domeinen | Zelfde WebDev-project `a8mtKNzoQHQb2xC9nTShme`; runtime gebruikt dezelfde applicatie-`getDb()`-architectuur. Projectspecifieke productie-DB-host is niet via een publiek endpoint uitleesbaar | **VERIFIED / deels UNKNOWN** |
| Custom `comfortabel.org` | `https://comfortabel.org` | Geen `/api/build-info`; HTML bevat een aparte Netlify Identity-widget en statische frontend-assets | Afzonderlijke oudere/legacy statische omgeving; niet aantoonbaar dezelfde MijnComfortabel-applicatie of database | **VERIFIED als afzonderlijke omgeving** |
| Synthetische testomgeving | Alleen expliciete loopback-URL’s in testscripts, bijvoorbeeld `127.0.0.1:3307`; tests weigeren publieke databases | Alleen actief wanneer expliciet gestart met testmodus en test-DB-URL | Fictieve lokale MySQL; niet de actieve WebDev-preview | **VERIFIED als afgeschermd patroon; actuele test-run niet gestart** |

**Projectidentiteit:** Manus/WebDev-project `WJw4ZeLs7ebcnBD8dgSpF6` / WebDev-project `a8mtKNzoQHQb2xC9nTShme`. Branch: `feature/intelligent-invoercentrum-sprint-a`.

## 2. Databron van de dashboardaantallen

De huidige adminprocedures lezen rechtstreeks uit de actieve database via `getDb()`:

- `users.list` leest de tabel `users`;
- `customers.list` leest de tabel `customers`;
- `properties.list` leest de tabel `properties`;
- `properties.getStats` leest rechtstreeks `properties` voor abonnementsstatistieken.

Er is in deze procedures geen voorbeelddata, hard-coded telling of client-side cache als bron aangetroffen. De read-only telling op de actieve projectdatabase is:

| Object | Totaal | Actief / relevant |
|---|---:|---:|
| `users` | 11 | 11 actief |
| `customers` | 11 | 11 actief |
| `properties` | 11 | 11 aanwezig |
| `propertyMembers` | 10 | 10 active memberships |
| `creditAccounts` | 1 | Geen creditaccount voor Test Vali |
| `creditReservations` | 0 | 0 |
| `creditTransactions` | 1 | 1 totaal |

**Conclusie:** de zichtbare aantallen 11 gebruikers, 11 klanten en 11 woningen corresponderen met de actuele records in dezelfde projectdatabase. Ze zijn niet alleen cosmetische voorbeelddata.

## 3. Authenticatie, MATI en credits

De actieve MijnComfortabel-app gebruikt de lokale serverroutes:

- `POST /api/auth/login` zoekt genormaliseerd (`lowercase` + `trim`) in `users.email`;
- sessies worden als `mc_session`-JWT uitgegeven en daarna opnieuw gevalideerd tegen de actieve `users`-tabel;
- de server monteert `authRouter` onder `/api/auth`;
- in de actuele `server/index.ts` is geen actieve `/api/oauth`-mount aangetroffen.

De aanwezigheid van `OAUTH_SERVER_URL=https://api.manus.im` in de runtime betekent daarom niet dat deze route in de huidige applicatie actief wordt gebruikt. Voor de huidige login is de feitelijke bron de lokale `users`-tabel.

MATI (`server/chat.ts`) en de creditmotor (`server/credits.ts`) importeren beide dezelfde `getDb()` uit `server/db.ts`. Zij gebruiken dus dezelfde runtime-database als de portal- en adminprocedures. MATI blijft bovendien achter de bestaande AI-gate en autorisatiecontroles.

## 4. Test Vali: feitelijke read-only uitkomst

De eerdere dry-run keek uitsluitend eerst naar `users.email`. Daar werd geen gebruikersaccount gevonden en de procedure stopte toen met `NOT_FOUND`. Dat resultaat betekende niet dat er geen klantprofiel bestond.

De aanvullende read-only controle op dezelfde actieve projectdatabase vond:

| Controle | Uitkomst |
|---|---|
| Match in `users.email` na `trim` + lowercase | **NIET GEVONDEN** |
| Match in `users.openId` | **NIET GEVONDEN** |
| Match in `customers.email` na `trim` + lowercase | **GEVONDEN: 1 actief klantprofiel** |
| Klantprofiel gekoppeld aan `users` | **NEE; `userId` is leeg** |
| Gekoppelde woning via `properties.customerId` | **0** |
| Gekoppelde memberships | **0** |
| Gekoppelde documenten, inspecties en onderhoudsrecords | **0** |
| Gekoppelde gebruikerscreditaccount | **0** |

## 5. Exacte oorzaak van de eerdere afwijking

**Oorzaak vastgesteld: scope-/queryverschil in de dry-run, niet een tweede database.**

De eerder gebruikte erasure-dry-run ondersteunt momenteel een account-gecentreerde lookup:

1. zoek een record in `users` op genormaliseerd e-mailadres;
2. stop met `Account niet gevonden` als die gebruikersrij ontbreekt;
3. onderzoek pas daarna klanten, woningen, dossiergegevens, credits en bestanden via de gevonden `user.id`.

Test Vali bestaat in de actieve database alleen als losstaand klantprofiel. Omdat er geen `users`-rij en geen `userId`-koppeling is, bereikte de oude dry-run de klantprofieltabel niet. De eerdere formulering “geen klantrecord” was daardoor te ruim en wordt door dit document gecorrigeerd.

## 6. Databronvergelijking

- **Dezelfde actieve projectdatabase:** de WebDev-preview gebruikt rechtstreeks TiDB Cloud-host `gateway06.us-east-1.prod.aws.tidbcloud.com`, database `a8mtKNzoQHQb2xC9nTShme`. De read-only accountcontrole is op deze projectdatabase uitgevoerd.
- **Geen aanwijzing voor een tweede dataset:** de 11/11/11-aantallen en de gevonden klantmatch komen uit dezelfde actieve projectdatabase.
- **Preview is niet data-geïsoleerd:** de actuele previewserver heeft dezelfde `DATABASE_URL`-database-identiteit als de projectruntime. Daarom mogen previewtests nooit als onschuldige synthetische tests worden beschouwd wanneer zij database-mutaties uitvoeren.
- **Legacy custom domain:** `comfortabel.org` is geen betrouwbare bron voor MijnComfortabel-accountverificatie; het domein toont een aparte statische Netlify-frontend.

## 7. Veiligste vervolgstap

Voer nu **geen verwijdering** uit. De juiste vervolgstap is een nieuwe, read-only erasure-dry-run die zowel `users` als `customers` op genormaliseerd e-mailadres onderzoekt en expliciet onderscheid maakt tussen:

1. een gebruikersaccount;
2. een losstaand klantprofiel;
3. gekoppelde woning- en dossierdata;
4. gedeelde versus exclusieve gegevens.

Voor deze concrete uitkomst staat momenteel alleen één losstaand actief klantprofiel zonder gebruikersaccount, woning, membership of dossierrelatie vast. Patrick moet daarom eerst bevestigen of uitsluitend dit verweesde klantprofiel verwijderd moet worden. Dat is niet hetzelfde als “account plus woning en dossier” verwijderen.

Daarna blijven de bestaande productieblokkades gelden: geen directe SQL-delete, geen productie-erasure zonder Superadmin-vrijgave, geen opslag-byte-delete zonder geauthenticeerde providerfunctie en geen uitvoering zonder backup/restore-reconciliatie.

## 8. Eindstatus

**Productiedatabase en accountverificatie: DIAGNOSE COMPLEET — READ-ONLY.**

- Geen records gewijzigd.
- Geen databasekoppeling aangepast.
- Geen provideractie uitgevoerd.
- Geen productiepublicatie uitgevoerd.
- Bestaande accountverwijderingsbeveiliging en auditgrenzen behouden.

**Besluit:** Test Vali is niet verdwenen uit de database; het is geen gebruikersaccount maar een losstaand klantprofiel. De eerdere dry-run was te smal en moet vóór elke verwijdering worden gecorrigeerd naar een gecombineerde user/customer-scope.
