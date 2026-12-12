# Platformvoorwaarden v1.3 — definitieve juridische status

**Project:** MijnComfortabel / Comfortabel  
**Versie:** `platform-terms-2026-11-15-v1.3`  
**Datum goedkeuring:** 15 november 2026  
**Status:** **DEFINITIEF / APPROVED** — inhoudelijk goedgekeurd door Manon/CLO volgens het besluit van Patrick.  
**Publicatiestatus:** **niet gepubliceerd**; afzonderlijk technisch releasebesluit blijft nodig.

## Vastgelegde definitieve bepalingen

- Aanbieder: Villa Vali Projects B.V., KvK 99533162.
- Adres: Cor Bruijnweg 94, 1521 MC Wormerveer.
- Contact voor opzegging en herroeping: `info@comfortabel.org`.
- Privacyverzoeken en algemene vragen: `inschrijving@comfortabel.org`.
- Abonnementen zijn maandelijks opzegbaar.
- Opzegging per e-mail is kosteloos en heeft dezelfde geldigheid als iedere andere toegestane opzeggingswijze. Ontvangst en einddatum moeten worden bevestigd.
- Wettelijk herroepingsrecht blijft volledig van toepassing; herroeping per e-mail blijft mogelijk.
- Landelijke postcodeactivatie blijft onderdeel van de dienstscope na geldige postcodecontrole.
- MATI: standaardvraag 2 credits, uitgebreide analyse 4 credits en e-mailherinnering 1 credit wanneer die functies zijn vrijgegeven. De actuele maandelijkse configuratie is maximaal 10 credits binnen de toepasselijke dienstvoorwaarden.
- Prijzen inclusief btw: Free €0, Digital €9,95, Basis €49, Plus €89 en Premium €129 per maand per woning. De nulmeting staat als afzonderlijke dienst op €99 inclusief btw.

## Goedkeuring en hash

- Menselijke goedkeuring: **Manon/CLO**.
- Goedkeuringsdatum: **2026-11-15**.
- Registratie in code: `shared/legalConfig.ts`.
- Canonieke SHA-256-documenthash: `a8d31408c4c3079edbdab02bc868d1e0c21278cb4cc3712c9d338871b7f55380`.
- Historische juridische bronnen zijn niet gewijzigd; v1.3 is een nieuwe versioned release.

## Minimale herroepingsfunctie

De bestaande `/aanmelden`-component (`client/src/pages/Founding100.tsx`) kan visueel worden hergebruikt voor veldvalidatie en bevestigingsfeedback, maar is functioneel geen herroepingsroute: hij registreert een aanvraag/lead en maakt geen duurzaam herroepingsbewijs.

De minimaal noodzakelijke toekomstige functie vóór online afsluiten van een consumentenovereenkomst is daarom:

1. een publiek toegankelijk online herroepingsformulier zonder verplichte login;
2. velden voor identificatie van de overeenkomst en contactgegevens;
3. server-side opslag met ontvangsttijdstip en aanvraagreferentie;
4. automatische ontvangstbevestiging met duurzame kopie van de herroeping;
5. status- en einddatumbevestiging door Comfortabel;
6. auditlogging en toegangsbescherming.

Een uitgebreid abonnementen- of betalings- en herroepingssysteem is nu niet gebouwd. Omdat online contractsluiting en betaling nog niet zijn vrijgegeven, is dit geen blokkade voor de huidige fictieve registratieproef; het wordt wel een harde voorwaarde vóór een echte online betaalde consumentenafsluiting.

## Test- en releasebesluit

- Gerichte juridische/registratietests: **28/28 groen**.
- Typecheck: **groen**.
- Publieke juridische regressieroutes: **groen**.
- Registratiegate: **OFF**.
- E-mail-, AI-, betaling-, opslag- en historische-importgates: **OFF**.
- Productiepublicatie: **niet uitgevoerd**.
- Echte klantdata: **niet gebruikt**.

**GO voor één fictieve, read-only registratieproef.**  
**NO-GO voor productiepublicatie, echte registratie, online contractsluiting, betalingen en klantactivatie** totdat daarvoor afzonderlijke releasebesluiten zijn genomen en de minimale herroepingsfunctie vóór online contractsluiting aantoonbaar werkt.
