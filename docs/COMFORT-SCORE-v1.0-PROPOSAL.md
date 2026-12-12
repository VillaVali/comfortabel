# Comfort Score v1.0 — Voorstel

## Positionering

De Woning Score moet een **Comfort Score voor wonen** zijn. Zij is geen officiële bouwkundige keuring, geen veiligheidscertificaat, geen waardebepaling en geen garantie dat gebreken afwezig zijn. De score beschrijft uitsluitend wat Comfortabel betrouwbaar over comfort en bekende risico’s kan onderbouwen.

## Huidige baseline

Golden Case #001 heeft de bestaande opgeslagen score 64/100, grade C. De vijf deelcijfers zijn installaties 90, bouwkundig 70, veiligheid 33, vocht/ventilatie 38 en energie 88. De huidige totaalscore is het afgeronde rekenkundige gemiddelde: 63,8 → 64.

De baseline blijft behouden voor vergelijkbaarheid. De huidige score is echter handmatig en niet automatisch gekoppeld aan alle woningvelden, inspectie-antwoorden, documenten of onderhoudsdata.

## Consumenteninterpretatie

| Score | Publieke betekenis |
|---:|---|
| 90–100 | Uitstekend wooncomfort |
| 80–89 | Zeer comfortabel |
| 70–79 | Comfortabel |
| 60–69 | Redelijk comfortabel |
| 50–59 | Matig comfortabel |
| 35–49 | Beperkt wooncomfort |
| 0–34 | Veel verbetering mogelijk |

Voor Golden Case #001 betekent 64: **Redelijk comfortabel**, met sterke installaties- en energie-indicatoren, maar duidelijke aandacht voor veiligheid en vocht/ventilatie. Dit is geen uitspraak dat de woning bouwkundig veilig of vrij van gebreken is.

## Vergelijking van wegingsmodellen

### Model A — gelijke weging

Installaties, bouwkundig, veiligheid, vocht/ventilatie en energie tellen elk voor 20%. Voor Golden Case #001 is de uitkomst 63,8 → 64.

### Model B — gewogen pijlers

Een eerste conceptweging is installaties 20%, bouwkundig 20%, veiligheid 25%, vocht/ventilatie 20% en energie 15%. Op de huidige deelcijfers komt dit indicatief uit op 61,05 → 61. Dit model erkent dat veiligheid en binnenklimaat zwaarder drukken op ervaren comfort dan energie alleen.

### Model C — gewogen pijlers met safety guardrails

Model C gebruikt de gewogen pijlers van Model B en voegt een plafond of statusvlag toe wanneer een ernstige, bevestigde veiligheids- of gezondheidskwestie aanwezig is. Een hoge energiescore kan dan niet zelfstandig leiden tot de kwalificatie “zeer comfortabel” wanneer een kritieke veiligheidskwestie de woning feitelijk beperkt.

De guardrail mag niet gebaseerd worden op een lage deelcijferwaarde alleen. Eerst moet duidelijk zijn of het een bevestigd veiligheidsissue, een onbevestigde observatie of ontbrekende informatie betreft. Ontbrekende informatie verlaagt de certainty, maar mag niet automatisch als vastgesteld risico worden bestraft.

## Aanbevolen v1-richting

Voor de eerstvolgende productversie adviseer ik **Model C als conceptueel kader, nog niet als automatische productscore**. De bestaande 64 blijft de baseline. Eerst moeten per pijler de scorebron, inspectie-items, status, bewijsniveau en eventuele conflicten worden vastgelegd. Daarna kan een beperkte offline vergelijking op meerdere cases plaatsvinden.

De reden is eenvoudig: een nieuw algoritme zonder betere brondata zou vooral schijnprecisie toevoegen. De huidige grootste tekortkoming is niet het gemiddelde zelf, maar dat de herkomst en datagevoeligheid van de vijf deelcijfers onvoldoende zichtbaar zijn.

## Verklaarbaarheid

Elke toekomstige score moet ten minste antwoord geven op vijf vragen:

| Vraag | Vereiste output |
|---|---|
| Waarom deze score? | Deelcijfers, weging en gebruikte inspectie/evidence |
| Wat gaat goed? | Hoogste pijlers met bron en datum |
| Wat verlaagt comfort? | Laagste pijlers en concrete geregistreerde issues |
| Wat weten jullie niet? | Ontbrekende, onbevestigde of conflicterende gegevens |
| Wat kan ik verbeteren? | Geprioriteerde acties met onzekerheid en verwachte comfortbijdrage |

## Comfortpotentieel

Comfortpotentieel mag niet worden gepresenteerd als een gegarandeerde toekomstige score. Het moet een scenario zijn met expliciete aannames:

1. huidige score;
2. concrete interventie;
3. welke pijler daardoor mogelijk verbetert;
4. bewijs dat de interventie relevant is;
5. onzekerheidsbandbreedte;
6. menselijke controle na uitvoering.

Voorbeeld voor Golden Case #001: een actieve onderhoudsactie rond een lekkagemelding kan bouwkundig comfort en binnenklimaat verbeteren, maar het exacte effect kan pas na uitvoering en controle worden vastgesteld. Een getal als “64 naar 78” mag daarom alleen als scenario-range verschijnen, niet als belofte.

## Niet implementeren in deze sprint

Er wordt geen volledig nieuw score-algoritme gebouwd op basis van één klantcase. Er wordt geen veiligheidskeuringsclaim toegevoegd en geen automatische comfortwinst berekend zonder bron- en onzekerheidsmodel. De bestaande score wordt zichtbaar verklaard en als baseline behouden totdat meerdere cases voldoende referentie leveren.
