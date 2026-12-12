# VV-2026-006 — Verificatie platformbeheer MijnComfortabel

**Datum en tijd:** 17 oktober 2026, 22:36 CEST  
**Scope:** uitsluitend bestaande Manus-projectconfiguratie, WebDev-projectmetadata en broncode-/schemastructuur van MijnComfortabel.  
**Niet uitgevoerd:** geen rechtenwijziging, productiepublicatie, klantdossier-, incidentpayload-, supportticket- of sessieloginspectie.

## Statuslegenda

| Status | Betekenis |
|---|---|
| **VERIFIED** | Rechtstreeks vastgesteld uit de actuele lokale projectconfiguratie, Manus-projectlijst of broncode. |
| **USER-REPORTED** | Door Patrick Valpoort verklaard, maar niet door een Manus-platformrol-API bevestigd. |
| **UNKNOWN** | Niet zichtbaar in de beschikbare read-only configuratie, of alleen door Manus-platformsupport verifieerbaar. |

## 1. Identificatie

| Onderdeel | Status | Feit / waarde | Bewijsreferentie |
|---|---|---|---|
| Manus Project-ID | **VERIFIED** | `WJw4ZeLs7ebcnBD8dgSpF6` — projectnaam `Comfortabel` | `/home/ubuntu/.manus/config/config.json`, sleutel `projectUid`; Manus Tasks `list_projects` |
| WebDev-project-ID | **VERIFIED** | `a8mtKNzoQHQb2xC9nTShme` — projectnaam `Comfortabel 1.0` | omgevingsvariabele `MANUS_WEBDEV_PROJECT_ID`; actuele WebDev-status |
| Workspace-/tenant-ID van Manus | **UNKNOWN** | Geen dergelijke identifier is beschikbaar in de geladen projectconfiguratie of niet-geheime omgevingsmetadata. | Read-only configinspectie; geen platformtenant-API beschikbaar |
| Projecttoegang van de huidige sessie | **VERIFIED** | De sessie is geladen als `sessionType: project` voor het genoemde Comfortabel-project. | `/home/ubuntu/.manus/config/config.json`, sleutels `sessionType` en `projectUid` |
| Patrick als Human CEO / beheerder | **USER-REPORTED** | Patrick Valpoort heeft deze rol formeel verklaard in de opdracht. | Opdrachttekst van 17 oktober 2026 |

**Belangrijk:** een WebDev-project-ID is niet hetzelfde als een Manus Project-ID. De synthetische `tenantKey`-velden in het Invoercentrum zijn uitsluitend applicatie-testisolatie en zijn géén Manus-tenant-ID.

## 2. Rol en bevoegdheden

| Vraag | Status | Feitelijke conclusie |
|---|---|---|
| Is Patrick formeel Manus Owner/Admin? | **UNKNOWN** | De beschikbare read-only Manus-tools tonen dat het Comfortabel-project toegankelijk is, maar exposen geen project-owner-, collaborator- of workspace-role-attributen. Een aanwezige `OWNER_OPEN_ID` is alleen als niet-lege omgevingsvariabele vastgesteld; de identiteit is niet uitgelezen of gekoppeld aan Patrick. |
| Kan Patrick binnen de app gebruikersrechten beheren? | **UNKNOWN voor Patrick persoonlijk; VERIFIED voor de applicatierol** | In MijnComfortabel mag de rol `manager` of `admin` via `users.setRole` gebruikersrollen instellen. De huidige gebruikersrij van Patrick is niet geopend en daarom niet geverifieerd. |
| Welke applicatierollen bestaan? | **VERIFIED** | `user`, `comfortabel_employee`, `manager`, `admin`. `admin` is vereist voor admin-only procedures; `manager` en `admin` mogen gebruikersrollen beheren. |
| Huidige appbeheersessie | **VERIFIED, niet persoonsgebonden** | Er is een geauthenticeerde beheerweergave van MijnComfortabel toegankelijk in de bestaande browsercontext. Dit bewijst geen formele Manus Owner-status en identificeert Patrick niet als persoon. |

**Bronnen:** `server/context.ts` regels 13–21 en 85–90; `server/routers.ts` regels 47–70 en 921–1013.

## 3. Sessie-, audit- en toegangslogs

### Applicatielaag MijnComfortabel

| Onderdeel | Status | Beschikbare metadata / toegang |
|---|---|---|
| Sessiemodel | **VERIFIED** | HTTP-only cookie `mc_session`, server-side JWT-verificatie, vervalt na 7 dagen. De sessiecontext bevat gebruikers-ID, naam, e-mail, rol, activestatus en `lastSignedIn`. |
| Applicatie-auditlog | **VERIFIED** | Tabel `auditLog` registreert actor-gebruikers-ID, actie, entitytype/-ID, vorige/nieuwe JSON-waarde, IP-adres en tijdstip. |
| Gevoelige S7A-mutaties | **VERIFIED** | Sprint 7A gebruikt aanvullende fail-closed auditwrites: een auditwrite-fout blokkeert de onboardingactie. |
| Wie kan auditlogs via de app bekijken? | **VERIFIED** | Er is geen tRPC/REST endpoint of UI-route gevonden die `auditLog` uitleest of exporteert. Dus geen bestaande eindgebruikers-, manager- of adminfunctie voor auditloglezing. |
| Wie kan auditlogs op infrastructuurniveau lezen? | **UNKNOWN** | Dit hangt af van toegang tot de database en het Manus/WebDev-infrastructuurbeheer. De huidige read-only inspectie toont geen personen, groups of rechtenmatrix. |
| Generieke auditbewaartermijn | **UNKNOWN** | De `auditLog`-structuur heeft geen TTL-, expiry- of retentieveld. Er is geen generieke cleanup- of bewaartermijn in de gecontroleerde applicatiecode gevonden. |

**Bronnen:** `drizzle/schema.ts` regels 435–449; `server/lib/audit.ts`; `server/context.ts` regels 30–90; codezoekopdracht op audit-read/export-routes.

### Manus-platformlaag

| Onderdeel | Status | Conclusie |
|---|---|---|
| Platformsessielogs | **UNKNOWN** | Niet beschikbaar via projectconfiguratie, WebDev-status of beschikbare read-only tools. |
| Platformaudit-/toegangslogs | **UNKNOWN** | Niet beschikbaar via de huidige tools. De applicatie-auditlog is nadrukkelijk niet hetzelfde als een Manus-platformauditlog. |
| Bevoegde personen voor Manus-platformlogs | **UNKNOWN** | Alleen Manus kan de actuele platformrollen, supporttoegang en logtoegangsregeling bevestigen. |

## 4. Onafhankelijke read-only/no-export-reviewrol

**Huidige situatie — VERIFIED:** er bestaat geen globale `auditor`- of `read_only_reviewer`-rol in de applicatie. Een `manager` is niet onafhankelijk read-only, omdat die rol gebruikers kan maken/wijzigen en rollen kan toekennen. Property-membershiprollen zoals `partner` en `business_manager` zijn adres-/paspoortgebonden en vormen geen platformbrede no-export-reviewrol. Er is bovendien geen bestaande auditlog-reader of auditlog-exportfunctie.

**Technisch oordeel — VERIFIED:** een onafhankelijke read-only/no-export-reviewrol is technisch realiseerbaar, maar bestaat nu **niet** als afdwingbaar bestaand recht. Hiervoor zijn minimaal nodig: een afzonderlijke applicatierol, server-side allowlist van uitsluitend geredigeerde readprocedures, verbod op mutaties en exportendpoints, aparte identiteit/credential, audit op iedere raadpleging en een onafhankelijke periodieke access-review. Dit valt buiten deze read-only verificatie en is niet geïmplementeerd.

## 5. Beschikbare retentie- en toegangsbeperkingen

| Onderdeel | Status | Feit |
|---|---|---|
| Sessie-expiry | **VERIFIED** | JWT-sessies vervallen na 7 dagen. |
| Uitnodigingstokens | **VERIFIED** | Uitnodigingen kennen een applicatie-expiry van 7 dagen. |
| Partner-synthetische intake | **VERIFIED, beperkt tot testlaag** | De testpartnerorganisatie heeft een maximum-retentie van 30 dagen; partner-submissions/evidence gebruiken een `retentionUntil`. Dit is geen generiek productiebeleid. |
| Toegang tot klantlijsten | **VERIFIED** | Alleen `admin` kan de algemene klantenlijst lezen; staff heeft toegang tot gebruikerslijstvelden. |
| Toegang tot Invoercentrum | **VERIFIED** | Afgeschermde tRPC-routes hanteren admin/manager-grenzen per actie; Sprint 7A mutaties zijn admin-only. |
| Exportbeperking | **VERIFIED als afwezigheid** | Geen generieke audit-export of no-export-control is aanwezig. De bestaande synthetische testrapport-export is geen audit-export en is niet geschikt voor onafhankelijke review. |

## 6. Wat uitsluitend officiële Manus-platformsupport kan bevestigen

De volgende punten vallen buiten de aantoonbare applicatie- en projectconfiguratie en moeten, indien voor CUE/CISO vereist, formeel bij Manus worden bevestigd:

1. De formele Manus workspace-/tenant-ID en de actuele owner-, admin- en collaboratorrollen voor project `WJw4ZeLs7ebcnBD8dgSpF6`.
2. De relatie tussen Patrick Valpoort, de accountidentiteit en de formele project-ownerstatus.
3. Welke Manus-medewerkers of supportrollen toegang kunnen krijgen tot platformsessie-, audit- of toegangslogs.
4. Retentie, export-, verwijderings-, incidentresponse- en toegangsbeleid voor Manus-platformlogs en WebDev-infrastructuurlogs.
5. Beschikbaarheid van een formele onafhankelijke read-only reviewerrol op Manus-platformniveau.
6. Een eventuele bestaande supportcase, case-ID en voortgang.

Voor formele supportbevestiging of een bestaande supportcase: <https://help.manus.im>.

## 7. Bestaande supportaanvraag

**Status: UNKNOWN.** De beschikbare projectconfiguratie, WebDev-metadata en Manus Tasks-tool bieden geen supportticketregister. Conform de systeemgrens is geen supportportaal of case-inhoud geraadpleegd. Alleen officiële Manus Support kan bevestigen of er al een case loopt.

## Conclusie voor CUE/CISO

Er is aantoonbaar een toegankelijk Manus-project en een afzonderlijk WebDev-project, plus een technisch afgedwongen applicatierollenmodel en een applicatie-auditstructuur. Dat is **geen** formeel bewijs dat Patrick in Manus Owner/Admin is, en het bewijst evenmin wie platformlogs mag raadplegen. Voor VV-2026-006 is de veilige conclusie: gebruik de bestaande app- en Sprint 7A-staginglaag alleen voor fictieve of expliciet geautoriseerde gegevens; behandel de formele Manus-beheer- en platformlogbevestiging als een open support- en governancegate.
