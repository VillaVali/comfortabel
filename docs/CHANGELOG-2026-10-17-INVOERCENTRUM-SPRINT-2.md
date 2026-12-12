# Changelog — Intelligent Invoercentrum Sprint 2

**Datum:** 17 oktober 2026  
**Branch:** `feature/intelligent-invoercentrum-sprint-a`  
**Scope:** uitsluitend afgeschermde, synthetische foto/PDF-bewijsketen in de bestaande Invoercentrum-module.  
**Publicatie:** niet uitgevoerd.

## Opgeleverd

Sprint 2 vervangt de metadata-only evidence-draft in het Invoercentrum door een server-side private bewijsketen voor gemarkeerde synthetische PDF- en fotofixtures. De keten gebruikt geen actieve WoningPaspoorten, klantrecords, accounts, memberships, uitnodigingen, e-mails, Moneybird-aanroepen of productiepublicatie.

De server controleert rol, vaste testbatch, werkelijke bytegrootte, verklaard MIME-type, bestandsheader en verplichte synthetische marker. Daarna berekent de server SHA-256 over de bytes, bepaalt een server-side versie, voorkomt een exact duplicaat per batch, schrijft alleen een onvoorspelbare private objectkey weg en registreert een fail-closed auditactie. De UI ontvangt nooit die objectkey, permanente opslag-URL of metadata-payload.

De beheerinterface bevat een mobiele private PDF/foto-testinvoer met ingebouwde synthetische fixtures en een afzonderlijke menselijke bewijsreview: accepteren, afwijzen of aanvullend bewijs vragen. Geen reviewactie publiceert naar een actief WoningPaspoort.

## Wijzigingen

| Onderdeel | Wijziging |
|---|---|
| `drizzle/schema.ts` | Private evidencemetadata, SHA-256-algoritme, lineage/versie, private storagereferentie en reviewerstatus toegevoegd; unieke constraints per batch/checksum en lineage/versie. |
| `drizzle/migrations/0019_large_risque.sql` | Niet-destructieve migratie toegepast op uitsluitend `evidenceRecords`. |
| `server/invoercentrumEvidence.ts` | Nieuwe private evidence-service: file-signaturecontrole, synthetic-only gate, server-SHA-256, versiebeheer, deduplicatie, private dashboardredactie, review en audit. |
| `server/invoercentrumEvidenceUpload.ts` | Nieuwe Express-route `/api/invoercentrum/evidence`, alleen voor actieve manager/adminsessies en uitsluitend de CTO-testbatch. |
| `server/invoercentrum.ts` | Metadata-only mutation verwijderd uit de actieve UI-flow; veilige evidenceweergave, evidence-review en veilige export toegevoegd. |
| `server/index.ts` | Afgeschermde evidence-route vóór tRPC/Vite geregistreerd. |
| `client/src/pages/admin/Invoercentrum.tsx` | UI vernieuwd van metadata-quarantaine naar synthetische private PDF/foto-invoer en bewijsreview. |
| `shared/invoercentrum.ts` | Testbatchisolatie en PDF-only contract toegevoegd. |
| `vitest.config.ts` | Sequentiële workerconfiguratie voor betrouwbare MySQL-integratiefixtures. |
| Tests | 10 nieuwe byte-/integriteitsvarianten plus review- en rolgrensdekking. |

## Veiligheidsgrenzen

- Alleen server-side SHA-256; geen clientchecksum, bestandsnaam of timestamp als integriteitsbron.
- Alleen gemarkeerde synthetische fixtures; echte bestanden worden door de Sprint 2-route geweigerd.
- Private objectkeys blijven server-side; de dashboard- en exportoutput redigeert keys en metadata.
- Download vereist eerst manager/admin-authenticatie en evidence-ID binnen de testbatch.
- De runtime-opslagadapter gebruikt uitsluitend projectopslag voor handmatig gekozen synthetische testbytes. Geautomatiseerde tests gebruiken fake private storage en doen geen objectupload.
- Bestanden worden niet gekoppeld aan de algemene `documents`-tabel en raken geen actief WoningPaspoort.

## Validatie

- Tien Sprint 2-varianten: PASS.
- Sprint 2 evidence-integratie: 10/10 PASS.
- Sprint 1 plus Sprint 2 database-integraties sequentieel: 18/18 PASS.
- Volledige suite: 228 tests PASS, 1 bestaande opt-in providercheck overgeslagen.
- TypeScript: PASS.
- Productiebuild: PASS; alleen bestaande waarschuwing over een grote frontendbundle.
- Ongeldig of niet-ingelogd uploadverzoek: server-side geweigerd.

## Open, bewust niet uitgevoerd

1. Een actuele mobiele en desktopscreenshot van de nieuwe admin-UI vereist een bestaande adminsessie in de preview. De afgeschermde browser heeft die sessie niet; er zijn geen accountgegevens gevraagd of gebruikt.
2. Malware-/virus-scanning, private object lifecycle/retentie en EXIF-verwijdering zijn bewust geen Sprint 2-releaseclaim. Voor echte bestanden is een aparte CISO/CLO/CRiO- en productiegate nodig.
3. Geen productiepublicatie uitgevoerd.
