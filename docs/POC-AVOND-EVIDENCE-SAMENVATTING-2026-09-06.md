# Comfortabel PoC — Avond-evidence-samenvatting

**Doel:** vastleggen wat vóór de vijf-gebruikersmeetdag al bewezen is, zonder gebruikersresultaten vooruit te lopen.

## Technische status

De huidige technische basis is geschikt voor gecontroleerde pilotvalidatie. De bestaande regressiesuite telt 175 groene tests; typecheck en productiebuild zijn geslaagd. Dit bewijst technische regressiestabiliteit, maar niet automatisch brede gebruikersadoptie, retentie of commerciële levensvatbaarheid.

| Werkstroom | Wat is aantoonbaar | Wat blijft open |
|---|---|---|
| MATI Trust | FEIT/AFLEIDING/ONBEKEND, verify-before-ask, scorebegrenzing en afwezigheidsformulering zijn technisch/regressief getest; 6/6 chat-guardrails en 16/16 gerichte regressies zijn groen | Volledige live-capture van de vaste 36 vragen |
| Public Data | De afgesproken 14-veldenbasis is gekwantificeerd: Auto-fill 64,3%, Ask 35,7%; adresprovenance en resetregels zijn getest | Nieuwe echte gebruikerscases en bredere databronclaims |
| Onderhoud | Eén echte end-to-end keten is bewezen: issue, gepland, uitgevoerd, bewijs, uitvoerder, datum, afgerond en audit/woninghistorie | Automatische scorekoppeling; geen automatische kwaliteitsclaim |
| Model C | Offline referentiemodel met broncontext, safety-gates en comfortpotentieelregels | Productie- of klantzichtbaarheid; aanvullende cases |
| Golden Cases | #001 best-case en #002 low-data zijn gedocumenteerd; Darryl heeft basisactivatie bewezen maar case #003 is PARKED | Vijf echte gebruikers en nieuwe casevariatie |

## Niet vooraf invullen

De volgende waarden blijven leeg tot na de meetdag: activation rate, tweede sessie, concrete actie, trustscore, retentie binnen dertig dagen, betalingsbereidheid, pakketvoorkeur en willingness-to-use-Comfortabel-maintenance. Een technische test, screenshot of login is geen vervanging voor een gebruikersantwoord.

## Besluit voor vanavond

De status blijft **CONDITIONAL GO voor gecontroleerde pilotvalidatie**. Er wordt vanavond geen nieuwe grote functionaliteit gebouwd. De eerstvolgende waardevolle activiteit is de echte meetdag met vijf gebruikers, volgens het bestaande pilotmeetplan. Darryl en Golden Case #003 blijven geparkeerd totdat een aparte inhoudelijke testcase wordt besloten.

## Morgen-gate

Voor iedere gebruiker worden minimaal vastgelegd: accountactivatie, woningkoppeling, onboardingstatus, Woningpaspoort bekeken, Mati gebruikt, begrip van feit versus onzekerheid, vertrouwen, concrete woningactie, tweede sessie-afspraak of terugkeer, en commerciële intentie. De antwoorden worden per gebruiker als **BEWEZEN**, **AANNEMELIJK**, **ONBEKEND** of **GEFAALD** geclassificeerd.
