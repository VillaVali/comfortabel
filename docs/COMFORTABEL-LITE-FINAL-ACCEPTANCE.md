# COMFORTABEL — LITE FINAL ACCEPTANCE

**Onderwerp:** Revocation Confirmation Smoke Test  
**Checkpoint:** `ab1ceea0`  
**Controle uitgevoerd:** 15 november 2026  
**Status:** **BLOCKED — geen echte verzending uitgevoerd**

## 1. Functiecontrole

| Onderdeel | Status | Bewijs |
|---|---|---|
| `revocation_confirmation`-template | VERIFIED | `server/email.ts`: `renderRevocationConfirmationEmail` en `sendRevocationConfirmationEmail` |
| Referentienummer en ontvangstdatum | VERIFIED | Bestaande herroepingsroute in `server/revocation.ts` |
| Mockstatus en e-mailstatus | VERIFIED | `mocked`, `not_sent`, `pending`, `sent` en `failed` zijn ondersteund |
| Mislukte e-mail maakt herroeping ongeldig | VERIFIED (code/test) | Databasepad retourneert de opgeslagen herroeping ook bij e-mailstatus `failed` |
| Auditregistratie | VERIFIED | `revocation.request_received` en `revocation.email` gebruiken de centrale auditlog |
| Superadmin-weergave | VERIFIED | Control Center toont referentie, datum, verwerkingsstatus, e-mailstatus, foutmelding en auditgebeurtenissen |
| Algemene e-mailgate | CLOSED | `server/featureGates.ts`; geen algemene vrijgave uitgevoerd |
| `revocation_confirmation`-release | BLOCKED | Er bestaat nog geen afzonderlijke release-ID voor deze doelstelling |

## 2. Provider- en afzendercontrole

- Actieve codeconfiguratie meldt `RESEND_FROM=info@villavali.nl`.
- Dit is **niet** het gewenste afzenderadres `info@comfortabel.org`.
- `RESEND_API_KEY` is aanwezig; de waarde is niet opgenomen.
- Read-only controle van de Resend-domeinlijst retourneerde geen geregistreerde domeinen. Een verificatie van `comfortabel.org` kon daarom niet worden aangetoond.
- Provideracceptatie en daadwerkelijke mailboxontvangst zijn niet getest, omdat de noodzakelijke afzender- en releasevoorwaarden ontbreken.

## 3. Smoke-teststatus

| Controle | Status |
|---|---|
| Exact één testmailadres bevestigd | BLOCKED — niet aangeleverd |
| Menselijke GO met exact ontvangstadres | BLOCKED — niet ontvangen |
| Afzender `info@comfortabel.org` providerbevestigd | BLOCKED / UNKNOWN |
| Tijdelijke release-scope | BLOCKED — niet geconfigureerd |
| `REVOCATION_EMAIL_MODE=live` | Niet geactiveerd |
| Provideracceptatie | Niet uitgevoerd |
| Mailboxontvangst | Niet uitgevoerd |
| Productie-capabilitygates | CLOSED |
| Productiepublicatie | Niet uitgevoerd |

## 4. Exact benodigd voor overdracht naar Manus MAX

1. Verifieer en configureer `comfortabel.org` in Resend en leg vast dat het domein actief is voor verzending.
2. Configureer de afzender exact als `Comfortabel <info@comfortabel.org>`; wijzig `info@villavali.nl` niet stilzwijgend.
3. Voeg een afzonderlijke tijdelijke release-ID toe uitsluitend voor `revocation_confirmation`, met maximaal één gebruik en één exact ontvangstadres.
4. Leg schriftelijk vast: **GO**, het exacte testmailadres en de eigenaar van de mailbox.
5. Voer één verzending uit, controleer provideracceptatie en mailboxontvangst, registreer referentie/tijdzone/inhoud/audit en sluit de release direct.

## 5. Eindbesluit LITE

**NO-GO voor de echte e-mailsmoketest.**

De bestaande functie is technisch voorbereid en mock-getest. De test mag niet worden uitgevoerd voordat de afzender/providerstatus en het exacte gecontroleerde ontvangstadres afzonderlijk zijn bevestigd. Alle overige e-mail-, registratie-, AI-, betalings- en importgates blijven gesloten.

**Geen e-mail verzonden. Geen productiepublicatie uitgevoerd. Geen productiegegevens gewijzigd.**
