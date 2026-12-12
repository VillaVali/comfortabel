# Operatorhandleiding — Importeer nulmeting

**3 november 2026 — lokale synthetische demo, geen klantrelease.** De bestaande elf accounts staan in de gewone projectomgeving; de afzonderlijke demo gebruikt alleen fictieve testaccounts in `comfortabel_import_test` op loopback-poort 3307.

## 1. Bestand kiezen en object controleren

Open in de afzonderlijke demo **Beheer → Importeer nulmeting** (`/admin/importeer-nulmeting`). Vul het bestaande fictieve object-ID in en kies het canonieke JSON-pakket. Het dossier wordt aan hetzelfde bestaande object gekoppeld; er wordt geen tweede WoningPaspoort, klant, gebruiker, factuur of uitnodiging aangemaakt.

Straat, nummer, **toevoeging**, postcode en plaats moeten exact overeenkomen. Geef een herkenbaar fictief `SYN-`-import-ID, bronversie en toestemmingsreferentie op. Een identiek pakket is een herhaling zonder nieuwe bevindingen; dezelfde ID met andere inhoud geeft een conflict. De oorspronkelijke bron blijft intact.

**Nu werkend:** JSON via dit scherm; CSV en Markdown met expliciet JSON-register via de geteste serveradapter. CSV gebruikt dezelfde tokenizer als het bestaande Invoercentrum en vereist afzonderlijke object-/inspectiemetadata. **Nog niet operationeel:** één Drive-folder vanuit de app automatisch ophalen; PDF/vrije tekst als feiten laten interpreteren; grote video’s automatisch transcoderen. Bewijs verwijst naar bron-ID, origineelnaam en tijdcode, niet naar een publieke opslag-URL.

## 2. Controleren

Controleer de bevindingcodes, locaties, waarnemingen, oorzaakvermoedens, risico’s, adviezen, verantwoordelijkheid, budgetbandbreedte/prijsstatus en ontbrekende beeldmatches. Deelacties tellen niet als nieuwe hoofdbevinding. De demo bevat 19 fictieve hoofdbevindingen V1–V7/G1–G5/A1–A7, **niet** de echte inhoud van Lomanstraat.

Kies per bevinding **Goedkeuren**, **Meer bewijs** of **Afwijzen**. Reviewgoedkeuring bevestigt de weergave, niet dat onbekende technische feiten bewezen zijn. Onbekende bronstatus en ontbrekend bewijs blijven zichtbaar. Interne notities gaan niet naar eigenaar of PDF.

## 3. Rapportversie vrijgeven

Een beheerder kan pas na review van **alle** bevindingen een synthetische revisie vastleggen. Dit is geen productiepublicatie. Portaal en PDF gebruiken dezelfde gehashte databasemomentopname. Download v1; wijzig bijvoorbeeld G1, review opnieuw en leg v2 vast. V1 blijft onveranderd. QR en bevindinglinks vereisen de bestaande login en objectautorisatie; de QR bevat geen persoonsgegevens, token of mediakey.

## 4. Monitoring en uitnodiging

Registreer per ronde `ongewijzigd`, `verbeterd`, `verslechterd` of `niet_gecontroleerd`, met notitie en bewijsreferentie. Geen oude ronde overschrijven. V1/V2 mogen niet als uitgevoerd/afgerond eindigen zonder gecontroleerde schriftelijke deskundige vrijgave. In de demo zijn 12 kwartaalrondes voorgesteld **inclusief de nulmeting** (11 vervolgrondes). Bevestig deze contractinterpretatie vóór echte planning; voorstellen zijn geen afspraken.

Bekijk het **uitnodigingsconcept**. Er is alleen tekst en een dossierpad: geen token gegenereerd, geen uitnodiging opgeslagen, geen account geactiveerd en geen mail verstuurd. Een werkelijke tijdgebonden uitnodiging blijft afhankelijk van de afzonderlijke activatie-/e-mailvrijgave.

## Lomanstraat: exact nodig vóór vervolg

Lever `Comfortabel_Lomanstraat_13-2_bevindingen.json` (of het CSV-register met metadata), het genoemde aanvullende advies en de conceptbron aan. Het gevonden Google-concept is leeg, ook inclusief tabs. Bevestig of toevoeging **2** hetzelfde object is als Drive-map **13bv**. De map bevat 33 foto’s en 18 videoentries, waarvan één checksumduplicaat: 17 unieke video’s. Zonder register is geen betrouwbare match of technisch rapport mogelijk.

Vervolgens zijn een passende echte-dataomgeving/private-opslagroute en toepasselijke privacy-/media-/conceptimportvrijgave nodig. Niet door deze handleiding of een fictieve review vervangen. Specialist-scoping en echte grote-videoverwerking zijn nog geen opgeleverde productievoorzieningen.

**Welke beslissing kan Mati nu nemen?** Bron-/bewijsleemtes en open veiligheidsacties signaleren. Geen veiligheidsoordeel of feitelijk Lomanstraat-advies. Externe AI blijft gesloten.
