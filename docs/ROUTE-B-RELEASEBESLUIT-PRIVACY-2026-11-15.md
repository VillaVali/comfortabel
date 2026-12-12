# Route B — privacy- en registratie-releasebesluit

## Huidige status

**Technisch voorbereid — nog geen productie-GO.** De privacyverklaring v1.4 is als versieerbare bron toegevoegd en de registratie-UX toont voorwaardenacceptatie en een afzonderlijke, standaard uitgeschakelde marketingopt-in. De juridische registratiegate, e-mail-, AI-, opslag- en accountactivatiegates blijven gesloten.

## Besluiten per onderdeel

| Onderdeel | Status | Bevoegde beslissing |
|---|---|---|
| Privacy v1.4 publiek publiceren | READY FOR PUBLICATION, nog niet gepubliceerd | Patrick als business owner, met bevestiging dat de aangeleverde juristenversie de juiste definitieve tekst is |
| Platformvoorwaarden | NO-GO / concept | Manon/CLO of formeel bevoegde jurist |
| Registratie | NO-GO zolang voorwaarden en routevrijgave niet rond zijn | Patrick + security/release authority |
| E-mail | GESLOTEN | Provider/DPA/regio/retentie bewijs en e-mail release owner |
| Accountactivatie | GESLOTEN | CISO/release authority met synthetische testscope |
| MATI | GESLOTEN | AI/privacy owner met provider- en guardrailbewijs |
| Documentopslag | GESLOTEN | Security/privacy owner met delete- en back-upbewijs |
| Historical import | GESLOTEN en buiten deze release | Afzonderlijk besluit; geen afhankelijkheid voor registratie |

## Technische volgorde

1. Bevestig definitieve privacy- en voorwaardenversies.
2. Publiceer uitsluitend de juridische pagina's na controle van domein, versie en build.
3. Verkrijg providerbewijs voor database, storage, e-mail en AI.
4. Geef alleen de strikt benodigde capability vrij met allowlist, timebox, audit en directe rollback.
5. Test synthetisch: registratie → login → eigen dossier → logout/relogin → cross-account isolation.
6. Test daarna afzonderlijk e-mail en MATI; geen echte klantdata.

Geen productiepublicatie, provider-call of gate-opening is door dit document automatisch toegestaan.
