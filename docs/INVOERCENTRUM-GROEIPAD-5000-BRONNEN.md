# Invoercentrum — groeipad naar 5.000 bronnen

De huidige CTO-verificatiesprint verwerkt één synthetische offerte synchronisch en transactioneel naar de afgeschermde conceptlaag. `sourceImports` is daarbij de idempotente bronadministratie: de unieke sleutel is `sourceSystem + sourceAccount + externalRecordId + sourceVersion`; `sourceLineageKey` groepeert opeenvolgende versies. Dit model blijft de functionele kern bij opschaling.

Voor 5.000 bronnen komt vóór deze processor een `ingestionJobs`-queue met `batchId`, partner-/tenant-id, versleutelde bronverwijzing, idempotency key, status en checkpoint. De worker haalt uitsluitend geautoriseerde, tenantgescheiden gegevens op, valideert en roept vervolgens dezelfde `processSyntheticOffer`-processor aan. De processor blijft de enige component die een bron naar een concept omzet; daardoor blijft de audit- en privacygrens eenduidig.

Elke job doorloopt `queued → leased → processing → succeeded | retry_wait | dead_letter`. Een lease met heartbeat voorkomt dubbel werk. Tijdelijke fouten krijgen begrensde exponential backoff; ongeldige brondata eindigt direct in een handmatige uitzonderingsbak met foutcode, zonder gedeeltelijke conceptdata. Een batch kan veilig hervatten vanaf de laatste bevestigde idempotency key. Rate limits gelden per partner en per tenant, niet globaal, zodat één trage of foutieve bron geen andere partners blokkeert.

Monitoring toont per batch aantallen ontvangen, verwerkt, duplicate, unbound-review, afgewezen, retry en dead-letter, met verwerkingstijd en foutpercentages. Alleen geaggregeerde operationele metrics verlaten de tenantgrens. Audit blijft append-only en volgt iedere import, herverwerking, review, reset en latere publicatievrijgave. Video/PDF/fotoverwerking krijgt een aparte quarantine-/opslag- en retentieflow; die hoort niet in de huidige synchronische offerteprocessor.

Dit is een architectuurvoorbereiding, geen geactiveerde partner-API, queue, live Moneybird-koppeling of productie-import.
