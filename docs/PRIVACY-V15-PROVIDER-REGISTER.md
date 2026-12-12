# Privacy v1.5 — leveranciers- en gegevensregister

Status: concept; niet gepubliceerd. Dit register ondersteunt de juridische beoordeling en is geen bewijs dat een nog gesloten commerciële dienst actief is.

| Partij of bron | Beoogde functie | Rol | Gegevenscategorieën | Status | Doorgifte / bewijs vóór activatie |
|---|---|---|---|---|---|
| Villa Vali Projects B.V. | Comfortabel.org, MijnComfortabel, klant- en woningdossiers | Verwerkingsverantwoordelijke voor eigen diensten | Account-, contact-, woning-, dossier-, aanvraag- en servicegegevens | Actief voor bestaande functies | Eigen AVG-verantwoordelijkheid; verwerkingsregister en retenties vastleggen |
| Manus / Forge | Platform, API's, authenticatiecontext, opslag, AI- en kaartproxy's voor zover gebruikt | Platformleverancier; exacte contractuele rol per dienst bevestigen | Technische gegevens, sessies, opslagobjecten, prompts/uitvoer en kaartaanvragen voor geactiveerde functies | Deels actief / deels gate-afhankelijk | Contract, subverwerkers, opslaglocatie, retentie en doorgiftemechanisme verifiëren |
| Resend | Transactionele e-mail voor geactiveerde flows | Verwerker voor e-maildienst | E-mailadres, berichtinhoud, bezorg- en loggegevens | Code aanwezig; operationele gate niet algemeen geopend | Resend DPA, SCC/DPF, retentie en subprocessorlijst controleren per release |
| Moneybird | Klantadministratie, facturatie en abonnementen voor betaalde release | Waarschijnlijk verwerker voor Comfortabel-administratie; Moneybird/financiële partijen kunnen eigen verantwoordelijke zijn voor eigen wettelijke taken | Contact-, factuur-, abonnement-, betaalstatus- en webhookgegevens | Betaalroute gesloten; niet operationeel voor eindklanten | Moneybird-DPA accepteren, financiële rollen vastleggen, providerketen en doorgifte controleren |
| Betalingsdienstverlener(s) | iDEAL, SEPA, incasso, terugbetaling, stornering | Nog niet definitief vastgesteld; kan zelfstandige verantwoordelijke en/of verwerker zijn | Betaalidentificatie, betaalstatus, machtiging, transactie- en fraudedata | Niet vrijgegeven | Exacte providernaam, contract, DPA/rol, doorgifte en bewaarbeleid vereist |
| PDOK / BAG | Adres- en objectvalidatie | Openbare bron / zelfstandige publieke verantwoordelijke | Adres- en objectidentificatie | Actief gebruikt voor adresfunctionaliteit | Bronvoorwaarden en minimale gegevensgebruik documenteren |
| Kadaster | Mogelijke woning-/eigendomsbron | Zelfstandige verantwoordelijke / bronhouder | Vastgoed- en objectgegevens indien geraadpleegd | Alleen opnemen bij feitelijke activatie | Exacte API/gebruiksvorm en bronvoorwaarden controleren |
| WOZ-waardeloket | Mogelijke openbare woningbron | Zelfstandige publieke bron | WOZ-/objectgegevens indien geraadpleegd | Link/bronverwijzing; server-side gebruik niet algemeen bewezen | Feitelijke integratie vóór publicatie bevestigen |
| Energielabelregister / RVO | Mogelijke energiedata | Zelfstandige bronhouder | Energielabel- en objectgegevens | Bronverwijzingen aanwezig; actieve server-side stroom niet algemeen bewezen | Integratie en voorwaarden vóór claim controleren |
| Uitvoerende onderhouds- en installatiepartners | Levering van fysieke diensten | Verwerker of zelfstandig verantwoordelijke afhankelijk van opdracht en eigen doel | Naam, contact, adres, opdracht-, plannings- en relevante woningdata | Commerciële scope; per partner te bepalen | Partnercontract, geheimhouding, subverwerkers, rol en verwijdering vastleggen |
| Google Fonts / overige externe webdiensten | Lettertypen of bezoekfunctionaliteit indien extern geladen | Zelfstandige verantwoordelijke | IP-/request- en browsergegevens voor zover extern geladen | Technisch controleren; lokaal hosten heeft voorkeur | Cookie-/derdepartijbeoordeling en AVG/ePrivacy-grondslag |

## Publicatieblokkades

1. De exacte betaaldienstverlener(s) en de rolverdeling met Moneybird zijn nog niet formeel bewezen in de huidige releasecontext.
2. De formele Manus/Forge-contractuele gegevens voor opslag, AI, kaartproxy, subprocessors, bewaartermijnen en internationale doorgifte moeten in het interne register worden bevestigd.
3. Voor iedere uitvoerende partner is een afzonderlijke contract- en gegevensdelingsbeoordeling nodig.
4. De feitelijke activering van AI, e-mail, betalingen en fysieke dienstverlening moet worden gekoppeld aan de bijbehorende capability release. Deze privacytekst opent geen gate.

## Besluit

Privacy v1.5 kan als inhoudelijk concept worden voorgelegd aan de bevoegde juridische/directiebeoordelaar. Zij kan nog niet als formeel goedgekeurd of gepubliceerd worden gemarkeerd zolang de bovenstaande providerbewijzen en de formele goedkeuring ontbreken.
