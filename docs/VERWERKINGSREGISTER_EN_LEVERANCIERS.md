# Verwerkingsregister en leveranciers — Route B

**Status:** intern werkdocument; providerstatus is geen contractuele attestatie.

| Doel | Gegevens | Leverancier/verwerker | Status |
|---|---|---|---|
| Account, klant en woningdossier | naam, e-mail, account-ID, woning- en toegangsgegevens | Manus/WebDev-hosting en actieve projectdatabase | Code bevestigd; projectspecifieke DPA, regio, back-up en deletegedrag nog providerbevestiging nodig |
| Bestanden en foto's | documentmetadata, bestandsreferenties en bytes wanneer opslagroute open is | Manus/Forge storage | Codepad bestaat; delete-API, versiebeheer, retentie en back-ups niet onafhankelijk bewezen |
| Functionele e-mail | adres, naam, verificatie-/herstel- en meldingsinhoud | Resend | Account/DPA en domeincontrole beschikbaar; concrete productie-release en ontvangstproef blijven afzonderlijk vereist |
| MATI | vraag en noodzakelijke geautoriseerde woningcontext | Manus/Forge AI en achterliggende modelprovider | Capability `ai` blijft OFF; provider-/DPA-/regio-/retentie- en guardrailbewijs vereist |
| Betaling/boekhouding | financiële administratie indien later geactiveerd | Moneybird | Geen actieve koppeling aangetoond in deze sprint; buiten scope |
| Analytics | geen niet-noodzakelijke analytics in huidige frontendconfiguratie | Umami | Uitgeschakeld; geen externe tracking activeren |

**Verantwoordelijke:** Villa Vali Projects B.V. (KvK 99533162). Privacycontact: `info@comfortabel.org`. Publieke claims worden pas aangepast nadat de projectspecifieke providerfeiten zijn bevestigd.
