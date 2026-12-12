# MATI/YEPI — afzonderlijke implementatiebacklog

De geslaagde Execution002-voorbereiding blijft behouden. Deze backlog is geen nieuwe actieve functie en blokkeert de huidige betaalarchitectuur niet. Er worden in Execution003 geen modelcalls, kennisbankmigraties of intakefeatures gebouwd.

| ID | Implementatie en acceptatie | Afhankelijkheid | Beslissing die MATI daarna kan nemen |
|---|---|---|---|
| MATI-01 | Versiebeheerde kenniskaarten met bron-URL, controledatum, inhoudshash, reviewer en status draft/approved/retired. Alleen de goedgekeurde actuele versie kan de input bereiken. Autorisatie en review-audit testen. | Inhoudelijke reviewer en publicatiebeleid. | Een algemene bron als bruikbaar of onbruikbaar selecteren. |
| MATI-02 | Retrieval met onderwerpselectie en herkomstbewijs. VAKKENNIS apart van WONINGPASPOORT. Bij draft/no-match nul bronclaims. Voor de condensvraag geen adres, WOZ, aankoopprijs of identiteit meesturen. | MATI-01; bestaande chatrollen en creditgates behouden. | Veilig algemene ventilatiekennis aanbieden zonder woningdiagnose te verzinnen. |
| MATI-03 | Normale woningvalidatie koppelen aan expliciete review-/inspectiestatus. Regels voor telefonische intake en aanvullende foto’s vastleggen. Wachtende/ongeldige statussen server-side sluiten. Afzonderlijke 0-meting en validatie auditbaar verbinden. | Productbesluit en valide bewijscriteria; nooit bestaande woningen automatisch goedkeuren. | Gericht ontbrekend bewijs vragen of gevalideerde woningkennis gebruiken. |
| YEPI-01 | Hernoembare, hervatbare telefonische intake-state-machine: bron één keer vastleggen, ontbrekende informatie uitvragen, 10–15 gerichte foto’s en overdracht naar menselijke review. Geen demo als actieve coach presenteren. | Besluit: intakespecialist voor bewoners of veldassistent voor partners; privacy-/opnamebeleid. | Na iedere module een vervolgvraag of reviewactie voorstellen. |
| MATI-04 | Drie synthetische echte antwoordproeven: approved, draft, no-match. Exacte prompts en antwoorden bewaren; bronnen, veilige vervolgstap, geen verzonnen diagnose, datascope en creditlimiet toetsen. | Expliciet kostenakkoord, actuele modelcatalogus en bovengenoemde contracts. | Een onderbouwde veilige vervolgstap geven of aangeven dat bewijs ontbreekt. |

## Hergebruik

Execution002 heeft 29 offline inputcontracttests en 32 bestaande producttests PASS. De proefkaart staat onder `/home/ubuntu/execution-002-20261210/rel06/fixtures/condens-op-het-raam.json`. Milieu Centraal is op 10 december 2026 als algemene ventilatiebron gecontroleerd. Dit is voorbereid testbewijs, geen productiekaartgoedkeuring of werkelijk MATI-antwoord.

De bestaande woningcontext, autorisaties, quota en creditledger blijven bestaan. Geen brede dossiercontext naar het model sturen voor de beperkte condensvraag. Documenteer toekomstige bronselectie, versie-/reviewwijzigingen en de precieze modelinputs afzonderlijk.

**Eigenaren:** CTO/productowner, intakeverantwoordelijke en inhoudelijke kennisreviewer; directie/AI-privacyowner voor kosten en verwerking. **Nu gemaakte extra externe kosten:** €0. **Prioriteit:** na de noodzakelijke betaalarchitectuur; geen automatische productieactivatie.
