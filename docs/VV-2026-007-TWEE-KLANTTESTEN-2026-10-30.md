# VV-2026-007 — twee fictieve klanttests

**Datum:** 30 oktober 2026
**Omgeving:** actuele afgeschermde WebDev-testomgeving
**Bronversie:** `864387c832311fb7850ff554f2e8ef392f3a3128` op `feature/intelligent-invoercentrum-sprint-a`
**Scope:** uitsluitend fictieve QA-gegevens; geen productiepublicatie, echte klantdata, gate-opening of provideroproep.

## Test A — `/aanmelden`

| Stap | Status | Aantoonbaar bewijs |
|---|---|---|
| Formulier invullen | **WERKT** | Publieke `/aanmelden`-pagina geladen; verplichte privacy- en contactkeuze geaccepteerd. Marketing bleef vrijwillig uit. |
| Opslag aanvraag | **WERKT** | Fictieve lead is opgeslagen als `new`; privacy- en contactmoment zijn vastgelegd; marketingkeuze = `false`; één ontvangst-auditregel aangemaakt. |
| Interne melding naar `inschrijving@comfortabel.org` | **GEBLOKKEERD** | Centrale `email`-gate staat dicht. Geen Resend/providercall; `internalNotificationSentAt` bleef leeg en foutstatus is vastgelegd. |
| Bevestiging aan aanvrager | **GEBLOKKEERD** | Zelfde gesloten `email`-gate; `confirmationEmailSentAt` bleef leeg. |
| Gebruikersfeedback | **WERKT** | UI toont eerlijk: aanvraag opgeslagen, maar bevestiging kon niet volledig worden verzonden. Geen onterechte account- of e-mailbelofte. |
| Opruiming | **WERKT** | De fictieve lead en bijbehorende auditregel zijn verwijderd; reststand: 0 QA-leads, 0 QA-audits. |

**Test A-conclusie:** opslag, toestemming en audit werken. Een volledig ontvangen aanvraagdienst is nog **niet compleet** omdat `email` bewust gesloten is. Vereiste handeling: CISO/releasebevoegde moet een afzonderlijk, beperkt e-mail-releasebesluit nemen nadat provider-/DPA-/regio-/retentie-evidence en mailboxproefvoorwaarden zijn geaccepteerd. Daarna volgt één gecontroleerde fictieve mailboxproef met cleanupbewijs.

## Test B — MijnComfortabel en MATI

| Stap | Status | Aantoonbaar bewijs |
|---|---|---|
| Nieuwe klant / gecontroleerde accountactivatie | **GEBLOKKEERD** | Admin-aanroep stopt met `PRECONDITION_FAILED`: `customer_activation` staat dicht; vóór database-, mail- of klantmutatie. |
| Inloggen als nieuwe klant | **GEBLOKKEERD** | Niet uitvoerbaar zolang geen account geactiveerd mag worden. Dit is een releasegrens, geen loginfout. |
| Eigen woningdossier | **WERKT (synthetisch)** | Bestaande integratieregressie bevestigt: na actieve, bevestigde membership is uitsluitend het eigen dossier zichtbaar. |
| Tweede klant ziet eerste dossier niet | **WERKT (synthetisch)** | `integration.test.ts` bevestigt pending/ongeautoriseerde klant: geen properties, geen paspoorten en `FORBIDDEN` op directe woningtoegang. |
| MATI-vraag / antwoord | **GEBLOKKEERD** | `POST /api/chat/999991` retourneerde `503` met `SECURITY_RELEASE_STOP`; geen AI-providercall. |
| Uitloggen / opnieuw inloggen | **DEELS WERKT / runtime geblokkeerd** | `auth.logout` is gedekt in de regressiesuite. Een volledige nieuwe-klant herlogin is pas testbaar na geautoriseerde accountactivatie. |

**Gerichte regressies:** 8 bestanden / **94 tests groen**: aanvraag/e-mail 23; toegang, eigendomsisolatie, security, chat en logout 71. Er is geen productiedata of echte klantdata gebruikt.

## Kortste afwerklijst voor één complete klantdienst

1. **CISO + releasebevoegde:** expliciet, beperkt releasebesluit voor `email`, `customer_activation` en daarna afzonderlijk `ai`; gates nooit als bundel openen.
2. **Manon/CLO/DPO + Patrick:** formele privacy-, bronbevoegdheid-, retentie- en klantcommunicatiebesluiten, inclusief toegewezen handmatige retentiecontrole.
3. **Providerbeheerder:** schriftelijk bewijs voor mail/AI/database hosting, DPA, regio, subprocessors, doorgifte, retentie en back-upverwijdering; deze feiten zijn nog niet door een handtekening opgelost.
4. **Technische uitvoerder:** per gate één fictieve end-to-end proef: opslag → notificatie/ontvangst → cleanup, daarna account → eigen dossier → MATI → logout/relogin → isolatiecheck. Pas na geslaagde bewijsproef kan één echt dossier afzonderlijk worden voorgesteld.

## Indicatie

Na alle voorafgaande besluiten en providerbewijzen is de technische, beperkte fictieve eindproef **circa 1 werkdag**. De tijd tot die besluiten is extern en dus niet verantwoord te voorspellen. De actuele creditstand is niet uitleesbaar; voor deze twee tests zijn geen betaalde provider- of AI-aanroepen uitgevoerd. Creditverbruik is daarom **UNKNOWN**, niet geschat, binnen de harde bovengrens van 5.000 credits.

**Leidende status:** `NO-GO VOOR ECHTE KLANTDIENST` — niet uitsluitend wegens ontbrekende handtekeningen, maar ook wegens gesloten capabilities, ontbrekende provider-/retentie-evidence en nog niet uitgevoerde beperkte gateproeven.
