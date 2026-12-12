# Sprint 2 — testmatrix private foto/PDF-bewijsketen

**Testcontext:** afgescheiden MySQL-testbatches en fake private storage; uitsluitend in code gegenereerde synthetische bytes.  
**Resultaat:** alle tien varianten PASS.

| Nr. | Synthetische variant | Resultaat | Aantoonbare grens |
|---:|---|---|---|
| V01 | Geldige gemarkeerde JPEG | PASS | Server berekent 64-teken SHA-256 en schrijft alleen een private objectreferentie. |
| V02 | Geldige gemarkeerde PDF | PASS | PDF gaat via dezelfde afgeschermde keten zonder publieke URL. |
| V03 | PDF-bytes met JPEG-MIME | PASS | Hard afgewezen vóór objectopslag of evidence-record. |
| V04 | Bestand groter dan 20 MB | PASS | Hard afgewezen op werkelijke bytegrootte vóór opslag. |
| V05 | JPEG-signature zonder synthetic marker | PASS | Hard afgewezen: alleen gemarkeerde testfixtures toegestaan. |
| V06 | Exacte herupload van dezelfde bytes | PASS | Bestaand evidence-ID hergebruikt; geen extra object of record. |
| V07 | Eén byte gewijzigd binnen dezelfde bewijslineage | PASS | Nieuwe immutable versie met nieuwe SHA-256; versie 1 blijft intact. |
| V08 | Executable-achtige bytes als PDF | PASS | Signaturecontrole weigert vóór storage. |
| V09 | Private key versus dashboardoutput | PASS | Private objectkey alleen server-side; dashboard retourneert geen key of metadata. |
| V10 | Bewijsreview | PASS | Accepteren schrijft auditstatus, maar verandert geen actieve klant-, woning-, document-, mail- of uitnodigingstabel. |

## Extra controles

- Ongeauthenticeerde private upload wordt op serverniveau geweigerd.
- Gewone klant- en employee-rollen kunnen geen bewijsreview uitvoeren.
- Manager/admin blijft beperkt tot de afgeschermde testbatch.
- Beide synthetische batches worden na integratietests gereset.
- Er zijn geen live Moneybird-calls, geen mails, geen invites en geen productiewrites uitgevoerd.
