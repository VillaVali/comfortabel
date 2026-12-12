# Arjan ten Broecke — Lomanstraat 13bv
## Verwijderfunctie en vrijgavebeslissing

**Datum:** 12 november 2026  
**Status:** voorbereiding; geen implementatie, verwijdering of publicatie uitgevoerd.

## Case voor volgende sprint

- Eigenaar: **Arjan ten Broecke**.
- Object: **Lomanstraat 13bv**; de eerder aangeleverde objectidentiteit `Lomanstraat 13-2` moet nog formeel worden bevestigd met postcode, BAG-identiteit en bestaand `propertyId`.
- Vervolg: gecontroleerde 0-meting verwerken, rapport opmaken, eigenaar onboarden en uitsluitend het bevestigde adres activeren.
- De bestaande nulmetingbron blijft concept/private totdat bron-, object- en publicatievrijgave zijn vastgelegd.

## Verwijderfunctie — actuele beoordeling

**Eindbesluit: NIET DIRECT GROEN.** De bestaande code heeft accountstop en beperkte accountanonimisering, maar geen bewezen volledige erasure van alle persoonsgegevens, bestandbytes, versies en back-ups.

| Controle | Status | Feitelijk bewijs |
|---|---|---|
| Runtime-databaseprovider | **BEVESTIGD, technisch** | `DATABASE_URL` wijst naar `gateway06.us-east-1.prod.aws.tidbcloud.com:4000`; de database-engine is TiDB Cloud/MySQL-compatibel. Projectspecifieke contract-, account- en backupinstellingen zijn niet uit de app-configuratie af te leiden. |
| Database-regio | **BEVESTIGD als endpointregio, niet als volledige datalocatie** | Endpoint bevat `us-east-1`; replica-/backupregio blijft onbekend. |
| Database hard delete | **CODE-ONLY / ONVOLDOENDE** | `users.delete` anonimiseert account en revoket memberships, maar bewaart woninghistorie en verwijdert niet aantoonbaar profiel-, consent-, chat-, usage- en overige gekoppelde data. |
| Database back-ups en restore | **ONBEKEND PROJECTSPECIFIEK** | TiDB Cloud documenteert automatische back-ups en point-in-time restore. De publieke TiDB-documentatie noemt voor automatische backups een standaard van 7 dagen en geen vervaldatum voor handmatige backups; de instelling van dit project is niet bevestigd. |
| Forge-bestandsopslag | **BEVESTIGD als integratie; onderliggende opslag en deletecontract ONBEKEND** | `server/storage.ts` gebruikt `https://forge.manus.ai/v1/storage/upload`; alleen upload is geïmplementeerd. |
| Definitieve file-delete API | **ONBEKEND / BLOKKER** | Geen officiële delete-endpoint of projectspecifieke delete-attestatie gevonden. `documents.delete` blijft bewust geblokkeerd. |
| Resend-retentie | **ALGEMEEN PROVIDERBEWIJS** | Resend vermeldt VS-opslag, 30 dagen email/logdata tijdens actief gebruik, accountdata-verwijdering binnen 90 dagen na beëindiging, en 7 dagen backupretentie na accountverwijdering. Dit is niet hetzelfde als verwijdering van individuele berichten via de applicatie; daarvoor bestaat geen individuele delete-API. |
| Manus-platformretentie | **ALGEMEEN PROVIDERBEWIJS** | Manus Trust Center vermeldt US/Singapore-opslag en dat volledige accountdatawijdering via `privacy@manus.im` moet worden aangevraagd. Projectspecifieke WebDev/Forge-database- en storageattestatie ontbreekt. |
| 90-dagenjob | **GEBLOKKEERD** | De code berekent retentiedeadlines maar voert geen automatische verwijdering uit zolang storage-, database-backup- en restoregedrag niet zijn bewezen. |

## Nodig vóór groen

1. Manus Support/platformbeheerder: schriftelijke bevestiging van de concrete database- en Forge-storageprovider, projectregio, replica’s, backupretentie, restoregedrag, object-delete API en verwijdering van versies/back-ups.
2. TiDB Cloud-accountbeheerder: projectspecifieke backupinstellingen, automatische versus handmatige backups, recycle-binretentie en restoreprocedure.
3. Manus accountbeheerder: toepasselijke DPA, actuele subprocessors en schriftelijk deletion/restore-attest voor WebDev/Forge.
4. Daarna een beperkte technische implementatie: transactionele account-erasure, geauthenticeerde byte-delete, auditbewijs, restore-reconciliation en pas daarna de 90-dagenjob.
5. Alleen fictieve testrecords gebruiken; productiepublicatie en echte klantverwijdering blijven gesloten.

## Beslissing

De verwijderfunctie kan **niet nu al als volledig groen** worden vrijgegeven. De veilige status is **SPECIFIC TECHNICAL HOLD — provider-, storage-delete- en backup/restorebewijs ontbreekt**. De Arjan/Lomanstraat-case blijft apart van deze verwijdervrijgave.

## Uitgevoerde lokale stap

Er is een niet-gerouteerde `eraseSyntheticAccountData`-functie toegevoegd voor uitsluitend een loopback-testdatabase, met een expliciete testvlag en uitsluitend `.invalid`-accounts. De proef verwijdert directe accountdata en sessie-/gebruikersgerelateerde records, anonimiseert de klantrelatie, trekt memberships in en behoudt audit-, toestemmings- en privacycasusmetadata. Bestandmetadata en bytes worden bewust niet verwijderd.

Bewijs: `server/syntheticErasure.test.ts` — **3/3 tests groen**; bestaande privacy-/ownershipregressie — **32/32 tests groen**; `pnpm check` — **groen**; `git diff --check` — **groen**. Er is geen productieverbinding gebruikt, geen provider-delete aangeroepen en geen route of gate geopend.

## Officiële bronnen

- [1] [Resend GDPR](https://resend.com/security/gdpr)
- [2] [Resend Choosing a Region](https://resend.com/docs/dashboard/domains/regions)
- [3] [Resend DPA](https://resend.com/legal/dpa)
- [4] [TiDB Cloud High Availability and backups](https://docs.pingcap.com/tidbcloud/serverless-high-availability/)
- [5] [TiDB Cloud glossary — Recycle Bin and backup retention](https://docs.pingcap.com/tidbcloud/glossary/)
- [6] [Manus Data Processing Addendum](https://manus.im/policies/data-processing-addendum)
- [7] [Manus Trust Center FAQ](https://trust.manus.im/faq)
- [8] [Manus subprocessors](https://trust.manus.im/subprocessors)
