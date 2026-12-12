# Comfortabel — Quick Activate V1, definitieve ongepubliceerde kandidaat

**Besluit:** FINAL RELEASE EXECUTION, 12 december 2026. **Werkbranch:** `feature/quick-activate-v1-20261212`. **Behouden livebasis:** `623855d4af03c233c50fb224c485d0de88846abc`. **Ontwikkelbasis:** Execution003 `50203c761af7650a9bdacb8bfda3d7ae35f3a016`, Quick Activate `e62b30a84036a6d49c3f3107749e8692308880b2`, fase 2 `f9c16cebf0658ea9c9a09c8b2cb2d88307f0f722`.

Deze kandidaat wordt niet automatisch gepubliceerd. Productiemigratie, echte deelnemerregistratie, echte mail, financiële acties en nieuwe kosten zijn niet uitgevoerd. De definitieve test- en commitidentiteit staan in het meegeleverde releasebewijs; historische fase-2-resultaten blijven afzonderlijk behouden.

## Eén MijnComfortabel-origin

De publieke activatieroute wordt `https://mijncomfortabel.nl/activeer`. Self-service, `/activeer/begeleid`, `/activeer/bevestigen`, login, wachtwoordherstel, paspoort en beheer blijven binnen het bestaande platform. Beoogde waarden zijn `QUICK_ACTIVATE_APP_ORIGIN=https://mijncomfortabel.nl` en `LANDING_PUBLIC_ORIGIN=https://mijncomfortabel.nl`.

Stefan, Comfortabel.org, externe redirects, padproxy's en nieuwe domeinkoppelingen zijn geen releaseafhankelijkheid meer. Dit vervalt door directiebesluit, niet door een geslaagde productietest. Bestaande Resend-, transactionele mail- en DNS-configuraties blijven intact. Contentstatus `published` in het register betekent alleen dat de goedgekeurde pagina kan renderen; het publiceert geen website en opent geen aanvraagpoort.

## Bestaande activatieketen behouden

De drie stappen blijven: exact adresbewijs, bewoner met actuele akkoordversies, expliciete e-mailbevestiging. Geen wachtwoord of betaling tijdens aanvraag. Adresbewijs is 15 minuten geldig; bevestiging gebruikt een eenmalige gehashte token van maximaal 24 uur. GET of mailpreview activeert niets.

Een nieuw leeg paspoort krijgt Free en wacht op woningvalidatie. Bij een bestaand dossier wordt uitsluitend een pending claim gemaakt, tenzij een bestaand actief lidmaatschap al inzage toestaat. E-mail is geen eigendomsbewijs. Bestaande accounts worden niet overschreven, gedupliceerd of geheractiveerd. `propertyMembers` blijft gezaghebbend.

Begeleid aanvragen vereist een echte actieve medewerkerssessie en afzonderlijke bewonerinstemming. De operator komt nooit uit URL of body. Geen nieuw medewerkerslidmaatschap. Persoonsgegevens verdwijnen uit het formulier na verzenden; de volgende aanvraag begint met nieuwe UUID's en analytics uit. Bewonerbevestiging mag de medewerkerssessie niet vervangen.

## Besloten deelnemerspoort

Iedere Quick Activate-adresopvraging, aanvraag en bevestiging vereist bewijs voor de juiste deelnemer en het actuele venster. Een algemene flag is onvoldoende. De strikte policy bevat een venster, precies twee gecontroleerde bewoners, één nieuw en één bestaand account, en één actieve operator. Duur maximaal 60 minuten en maximumdeelnemers 2–5 zijn voorbereide grenzen; de directie moet de echte identities, het tijdvak en de uitvoering nog vaststellen.

Een persoonlijke invite staat uitsluitend in het URL-fragment. De client wist het fragment voordat netwerk-/analyticswerk begint en wisselt het één keer om. De server bewaart geen raw invite, maar een minimale hash-only ledger in `quickActivateRequests`. De capabilitycookie is HttpOnly, Secure, SameSite Strict, path `/api`. Dubbele invite-uitwisseling wordt geweigerd. Geen openbaar deelnemersregister of production-signendpoint.

Unieke aanvraagkey en echte database-rowlocks serialiseren uitwisseling en mailquota. Iedere deelnemer heeft maximaal één activatiemailpoging en één herstelmailpoging. Een onzekere providerrespons, retry, gelijktijdige aanvraag of nieuwe serververbinding herstelt dit budget niet. Gewone adrescorrecties gebruiken de bestaande begrensde IP-limiter, geen extra een-adresquota. Verkeerde identities, gewijzigde policy, verlopen venster of inactieve operator sluiten de poort.

De bewoner kan de echte bevestigingslink in een afzonderlijk browserprofiel openen. Pas na de expliciete bevestigingsknop wisselt de client het geldige mailtoken om voor eigen deelnemercapability, gevolgd door `/confirm`. Bij cookie-loze uitwisseling wordt de oude capability éénmaal onder database-rowlock vervangen; de operatorsessie blijft intact. Verkeerde cookies, herhaling en reeds bevestigde tokens worden geweigerd. GET verricht geen uitwisseling, mailactie of activatie.

De bestaande resetroute reserveert voor geconfigureerde proefadressen vóór account-, token- en mailwerk. Niet-pilotgebruikers behouden de bestaande route. Bij sluiting wordt de pilotpolicy gecontroleerd uit de actieve runtime verwijderd zodat normaal wachtwoordherstel voor deelnemers weer werkt; eerst worden pilotflag en invites gesloten. Een reeds uitgegeven normale resetlink blijft via de bestaande verbruiksroute bruikbaar.

## API-register

| Methode en route | Contract |
|---|---|
| GET `/api/quick-activate/config` | Alleen enabled, privatePilot, preview=false, juridische versies en vaste publieke origin; geen identity of token. |
| POST `/api/quick-activate/pilot/exchange` | Strict `{invite}`, exact HTTPS/origin, eenmalig, durable ledger en beveiligde cookie. |
| POST `/api/quick-activate/address` | Deelnemerpoort vóór bronlookup; postcode, huisnummer, toevoeging; exact BAG-match en signed addressproof gebonden aan deelnemer/policy. |
| POST `/api/quick-activate/requests` | Strict gegevens, akkoordversies, requestkey, mode/campagne; actieve operator of geldige self-service; duurzame één-mailpoging. |
| POST `/api/quick-activate/pilot/confirmation-exchange` | Strict `{token}`; echte verzonden, onbevestigde en onverlopen aanvraag in het venster, actieve operator en durable éénmalige capabilityrotatie. Geen sessie-, mail- of budgetmutatie. |
| POST `/api/quick-activate/confirm` | Expliciete tokenbevestiging, geldige deelnemer/venster en transactionele account-/woningbinding; geen staffsessievervanging. |
| POST `/api/quick-activate/withdraw` | Exact serverorigin, normale resolved resident session of unbound geldig requesttoken; opt-in intrekking of annulering, geen accountdelete. |
| POST `/api/scheduled/quick-activate-retention` | Native scheduler-JWT, project/expiry en officiële taskUid-lookup; één begrensde hervatbare batch, productie standaard uit. |
| POST `/api/auth/forgot-password` | Bestaande route met vast apporigin; uitsluitend proefadressen krijgen duurzaam één-resetbudget. |
| GET `/api/acquisition/pages/:slug` | Goedgekeurde content; draftpreview uitsluitend expliciete niet-productieconfig. |
| GET `/api/acquisition/session` | Normale signed staffsessie, minimale assistedAllowed. |
| POST `/api/acquisition/events` | Drie clientstadia, vrijwillige analyticskeuze en bekende campagne; geen PII. |
| GET `/api/acquisition/admin/summary` | Actieve admin, UTC-meetvenster en voorlopige aggregatie; geen gefingeerde cohortconversie. |

Routeparsers blijven vóór global JSON: acquisition 4 kB, Quick Activate 16 kB. Malformed JSON 400, oversized 413, veilige foutcodes. Native privacyrestorequarantaine staat vóór private routes. Moneybird raw-bodyparser, betalingen, webhooks, Resend-configuratie en bestaande auth zijn behouden.

## Eén additief migratiemanifest

`drizzle/release-quick-activate/manifest.json` en `additive.sql` zijn de enige release-DDL. Veertien nieuwe tabellen: `billingBindings`, `billingEntitlements`, `billingEvents`, `billingInvoices`, `privacyRestoreEpochs`, `privacyRestoreJobs`, `acquisitionEvents`, `quickActivateRequests`, `inspectionImportRuns`, `inspectionFindingDetails`, `inspectionEvidenceLinks`, `inspectionReportVersions`, `inspectionMonitoringRounds`, `inspectionMonitoringResults`.

Het manifest vergelijkt bestaande tabelset, shapes, keys, defaults, collations, historische migratierijen en fingerprint vóór uitvoering. Geen ALTER van bestaande tabellen, DML/backfill, DROP/TRUNCATE of blind db:push. Oude historische migraties worden niet gereplayed of achteraf als uitgevoerd geregistreerd. Alleen exact bestaande shapes worden bij resume overgeslagen. MySQL DDL is niet transactioneel: gecommitteerde CREATEs blijven na onderbreking bestaan.

Lokaal is een volledig nieuw metadata-schema met 79 tabellen en synthetische sentinels opgebouwd. Na drie gecommitteerde CREATEs is uitvoering onderbroken; resume voegde elf toe, rerun nul. Einde 93 tabellen. Alle 79 basistabelbytes/aantallen, twee historische migratierijen en oorspronkelijke rechten bleven gelijk. De acht nullable private requestvelden en negen pilotkolommen zitten direct in de nieuwe CREATE. Zie `QUICK-ACTIVATE-MIGRATIE.md`.

MariaDB-bewijs is geen TiDB-enginebewijs. De geleverde CLI staat uitsluitend de eigen loopbacknamespace toe. Een productie-uitvoeringsadapter, provider-DDL-contract en bevoegd operator moeten vóór productie worden vastgesteld; geen productiemigratie wordt tijdens deploy automatisch uitgevoerd.

## Retentie, intrekking en echte scrub

Het beleid `quick-activate-retention-proposed-v1` is PROPOSED. Productie-uitvoering vereist afzonderlijke beleidsgoedkeuring en flag. Ongebonden onbevestigde aanvragen en first-party events hebben voorgesteld maximaal 90 dagen. Replaykey krijgt afzonderlijk 90 dagen; tokens/payload/contact/adres van bevestigde aanvragen worden na tokenexpiry geminimaliseerd. Financiële/juridische versies, tijden, actors en echte user/property-joins blijven behouden; hun wettelijke bewaartermijn wordt niet verkort door deze module.

Scrub schrijft echte NULL-waarden voor private velden, geen fictieve hashes of namen. Privacyerase wist ook pilotpseudoniemen op echte requests. Actieve hash-only pilotledgers worden niet als unbound bewonersaanvraag gewist; na vensterexpiry worden pseudoniemen verwijderd, later de ledger. Juridische holds en releases zijn append-only auditbewijzen en serialiseren met cleanup onder dezelfde rowlock.

Accountgebonden privacyprovenance is uitsluitend `quickActivateRequests.userId`. Staff-ID, e-mail of adres levert geen subjectbevoegdheid. Events worden alleen vanuit een uniek requestfunnel gewist; ambiguïteit, oversized scope en holds sluiten erase. Opt-in intrekking verandert toestemming, maar wist geen account/paspoort. Herverwijdering na restore gebruikt de bestaande privacyrestoretransactie, echte scrub en absence-verificatie. De onafhankelijke wisjournal- en permanente providerstorageverwijdering blijven providerafhankelijk.

De privacyexport gebruikt eveneens uitsluitend de echte `userId`-binding en sluit pilotledgers uit. Ook een geverifieerd gelijk e-mailadres geeft geen exportrecht op ongebonden aanvragen of requests van een ander account. Dit is daadwerkelijk met een echte rollback-MySQL-test gecontroleerd.

De native callback verifieert `app_session_id` HS256 met platformsecret, project en expiry, daarna officiële `GetUserInfoWithJwt` en exact geconfigureerde taskUid. De body selecteert geen account, taak of cursor. Een minimale gecommitteerde auditreceipt bewaart keysetprogress; writes en cursor committen samen. Eindpagina start een nieuwe sweep zodat jonge/held records later opnieuw worden beoordeeld. Geen containerinterval of agenttimer. Schedulerregistratie is voorbereid, niet uitgevoerd op de ongepubliceerde versie.

## Runtime en grenzen

Beoogde beveiligde velden: apporigin, landingorigin, afzonderlijke session-/address-/pilotkeys, strikte hash-only policy, pilotautorisatie, accepted mail/address-contract, revokeflag, retentiepolicy/enable/taskUid. Productiestandaard gesloten. Sleutels, deelnemersgegevens en tokens worden nooit in code, docs, Git, ZIP of chat geplaatst. Bestaande betaalflags en overige secrets niet wijzigen.

De echte PDOK-defaultadapter heeft nog een code-closed `public_data`-gate. Een accepted-contractflag opent die niet. Dit is een concrete resterende technische releaseblokker: de bevoegde bronvrijgave moet scoped worden geïmplementeerd en getest nadat Security/Privacyvoorwaarden gesloten zijn. Lokale fixtures bewijzen de applicatieroute, niet echte PDOK of Resend-bezorging.

De begrensde IP-limiters zijn per proces. Het pilotmailbudget is duurzaam in MySQL. `trust proxy=1` is behouden; directe backendafscherming, forwardingstripping, bron-IP en replica-overlap zijn providerbewijs. Geen extra Redis of hostingdienst. Metricool-campagneautomatisering blijft uit; deze release opent geen betaalfunctionaliteit of AI-provider.

## Publicatiechecklist

- [ ] Directie stelt deze concrete kandidaat, retentiebeleid en het beperkte venster vast.
- [ ] Databasebeheerder, rotatie/intrekking, toegangslogonderzoek en DPA-ontvangst zijn bevestigd.
- [ ] Recent productieherstelpunt, restore-/permanent-delete-rechten en onafhankelijke journal zijn bewezen.
- [ ] Exact productie-DDL-contract en bevoegd operator zijn vastgesteld; manifestpreflight slaagt op actuele metadata.
- [ ] Beoogde origins en afzonderlijke secrets zijn veilig ingevoerd; bestaande mail/DNS blijven behouden.
- [ ] Code-closed publieke-datagate en echte scoped bron-/maildelivery zijn aantoonbaar vrijgegeven.
- [ ] Proxy-/replicacontract en normale HTTPS/cookies op daadwerkelijke hosting zijn bewezen.
- [ ] Pilotidentities/accountbindingen/operator zijn vooraf gecontroleerd zonder gewone klantaccounts te veranderen.
- [ ] Expliciet akkoord voor publicatie en gecontroleerde productieproef is ontvangen.
- [ ] Na publicatie: max één mail per doel per adres, eigen-dossierrechten, reset/herlogin, audit en sluiting controleren.

Stefan/org/proxykoppeling: **vervallen door directiebesluit**. Geen testcheckbox of nieuwe domeinafhankelijkheid.

## Terugval en sluiten

1. Sluit Quick Activate en trek het pilotvenster in; stop campagnes. Metricool blijft uit.
2. Pauzeer de retentiescheduler en sluit retentie-execution. Bewaar controles/audits.
3. Verwijder na sluiting de actieve pilotpolicy gecontroleerd uit runtime om normaal herstel voor deelnemers te herstellen. De ledger mag mailquota niet tijdens een actief venster resetten.
4. Rol code via een normale forwardrollback naar de vooraf gecontroleerde vorige liveversie terug; geen force/reset van canonical main. Een ontwikkelcommit is geen databaseherstelpunt.
5. Laat alle veertien additieve tabellen, geldige account-/woningbindingen en juridische/financiële evidence staan. Geen DROP/TRUNCATE.
6. Controleer login, eigen woningen, privacyquarantaine en bestaande betaalgates. Een databaseherstel vereist apart akkoord, bewezen back-up en quarantainerestore met herverwijdering.

## Welke beslissing kan Mati nu nemen?

Mati kan aangevraagd, bevestigd, pending claim en werkelijk gebruikt paspoort onderscheiden. Hij kan vervolgvragen kiezen zonder campagneherkomst of e-mail als eigendomsbewijs te gebruiken. Deze release voegt geen AI-diagnose of nieuwe module toe.
