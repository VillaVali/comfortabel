# Testmatrix — juridische identiteit & merkconfiguratie

**Datum:** 18 oktober 2026  
**Scope:** uitsluitend ontwikkelomgeving; geen klantdossiers, live e-mails, productiepublicatie of echte registratie.

| ID | Controle | Resultaat |
|---|---|---|
| L01 | Centrale configuratie bevat Villa Vali Projects B.V. en KvK 99533162 | PASS |
| L02 | Comfortabel blijft merk/product, geen huidige eigen B.V. | PASS |
| L03 | Toekomstige B.V.-overgang blijft ook met alle hypothetische bewijsvelden `false` | PASS |
| L04 | Privacy en voorwaarden zijn versieerbare concepten met SHA-256 | PASS |
| L05 | Conceptdocumenten zijn `not_published` en blijven niet-aanvaardbaar | PASS |
| L06 | Nieuwe registratie is server-side fail-closed | PASS — HTTP 503 / `LEGAL_PUBLICATION_REQUIRED` |
| L07 | Website-, pricing-, login-, onboarding- en Founding-footers gebruiken centrale config | PASS |
| L08 | E-mailtemplates gebruiken centrale footer en geen ongeverifieerd supportadres | PASS |
| L09 | WoningPaspoort-rapportfooter gebruikt centrale juridische entiteit | PASS |
| L10 | Synthetische partner-API retourneert centrale juridische context | PASS |
| L11 | Oude actieve verwijzingen naar Villa Vali Bouwgroep / huidige Comfortabel B.V. | PASS — alleen expliciete toekomstige, uitgeschakelde migratievermelding resteert |
| L12 | Historische privacy/voorwaardenbronnen intact | PASS — lokaal archief + SHA-256 manifest |
| L13 | Adminkaart toont uitsluitend concept-/blokkeerstatus, geen publicatieactie | PASS |
| L14 | Volledige regressie, typecheck, productiebuild | PASS — 282 tests, 1 bestaande opt-in skip |

## Niet getest / bewust buiten scope

- Juridische inhoudelijke geldigheid, grondslagen, bewaartermijnen en contractvorming.
- Echte e-mailverzending en echte klantacceptatie.
- Migratie naar een nieuwe Comfortabel B.V.
- Productiepublicatie.

Deze punten vereisen formele Manon/CLO-review en daarna een afzonderlijke gecontroleerde release.
