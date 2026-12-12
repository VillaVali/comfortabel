# Comfortabel Partner Intake Contract v1

**Status:** synthetische CTO-validatie, niet gepubliceerd als extern productiecontract  
**Versie:** `comfortabel.partner-intake/v1`  
**Doel:** technische partners kunnen broninformatie aanleveren voor een **inactief concept** in het Invoercentrum. Dit contract activeert nooit een klant, woning, abonnement, score, uitnodiging of onderhoudsuitvoering.

## 1. Toegang en tenantgrens

De REST-adapter staat uitsluitend onder `/api/partner/v1`. Iedere request heeft een technische partnercredential nodig:

```http
Authorization: PartnerKey {keyId}.{secret}
Idempotency-Key: {unieke-sleutel-per-transport}
X-Correlation-Id: {optioneel, maximaal 120 tekens}
```

Secrets worden alleen als server-side scrypt-hash opgeslagen. Ze verschijnen niet in de UI, auditlog, partnerdashboard, foutmelding of export.

De credential bepaalt altijd:

- tenant;
- partnerorganisatie;
- toegestane kanalen (`csv`, `json`, `api_json`, `api_csv`);
- scopes (`submit:*`, `receipt:read`);
- request- en rijquotum;
- intrekking en vervaldatum.

Een tenant- of partner-ID in de payload die niet aansluit op de credential geeft een `403`. Onbevoegde requests krijgen vóór payloadverwerking een `401`.

## 2. Ondersteunde kanalen

| Kanaal | Content type | Doel | Validatie |
|---|---|---|---|
| CSV | `text/csv` | Gestructureerde regelimport | Exacte v1-header, max. 100 rijen, max. 256 KB |
| JSON | `application/json` | Partnerportaal of handmatige systeemkoppeling | Strict JSON Schema / Zod-validatie |
| API | `application/json` of `text/csv` | Versieerbare REST-koppeling | Dezelfde contract- en tenantgrens |

Alle adapters normaliseren naar hetzelfde interne envelope-model. Partnerkanalen kunnen elkaar niet omzeilen.

## 3. Verplicht envelope-model

Een geldige payload bevat uitsluitend onderstaande domeinen:

- `contractVersion`: exact `comfortabel.partner-intake/v1`;
- `tenantId`, `partnerOrganizationId`, `submissionId`;
- `purpose`: uitsluitend `partner_concept_intake`;
- `allowedFields`: exact de serverpolicy;
- `retention`: classificatie en begrensde einddatum;
- `source`: systeem, account, document-ID, documentversie, documenttype, uitgiftedatum en optioneel werkdatum;
- `object`: externe objectreferentie plus optioneel werkadres;
- `workItems`: bronregel-ID, componentcode/-label, scope, statusvelden, betrouwbaarheid en bewijsmetadata.

Niet toegestaan zijn onder meer naam, e-mail, telefoon, eigenaarsinformatie, klant-ID, abonnementsstatus, uitnodigingsinformatie, actieve woning-ID, score en facturatiegegevens. Onbekende velden worden afgewezen; ze worden niet stilzwijgend genegeerd.

## 4. Statussemantiek

Deze velden zijn bewust onafhankelijk:

| Veld | Betekenis | Niet gelijk aan |
|---|---|---|
| `offerState` | Aangeboden werk | Acceptatie of uitvoering |
| `acceptanceState` | Door bron gemelde acceptatie | Uitvoering of technische verificatie |
| `completionState` | Niet voltooid, completion claim, onbekend of betwist | Bewijs van uitgevoerde werkzaamheden |
| `verificationState` | Bron- of menselijk geverifieerde status | Automatische publicatie |
| `reviewStatus` | Wachtrij voor menselijke beoordeling | Actief WoningPaspoort |

`completed_claimed` wordt nooit automatisch `completed_verified`. Dat kan uitsluitend na bewijs met de rol `completion` én een menselijke review. Ook dan blijft een activatie naar een actief WoningPaspoort buiten dit contract.

## 5. Evidence en herkomst

Elke bewijskoppeling heeft minimaal:

- bronbewijs-ID en versie;
- oorspronkelijke SHA-256;
- MIME-type (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`);
- rol (`offer`, `acceptance`, `completion`, `supporting`);
- afgeleide immutable integriteitshash en lineage-key.

De Sprint 6-validatie registreert alleen synthetische bewijsmetadata. Er worden geen externe objecten, publieke URLs of bestandsbytes geaccepteerd of getoond. Ontbrekende bewijsmetadata komt in de uitzonderingsbak.

## 6. Idempotentie, versies en verwerking

1. `Idempotency-Key` beschermt dezelfde transportaanvraag. Dezelfde sleutel met andere inhoud geeft een conflict.
2. Een exact identieke bronversie wordt als `duplicate` geregistreerd; er ontstaan geen nieuwe afgeleiden.
3. Dezelfde bronversie met een andere canonieke payloadhash komt als `SOURCE_VERSION_CONTENT_CONFLICT` in review.
4. Een nieuwe bronversie wordt als nieuwe, herleidbare conceptlijn verwerkt.
5. De durable intakejob claimt lease-gewijs en is alleen terminal na volledige transactie inclusief audit.

De verwerking schrijft alleen naar de afgeschermde conceptlaag: partner-submission, bron, objectreferentie, assertion, bewijsmetadata, uitzonderingen, audit en inactieve conceptafgeleiden.

## 7. Response en receipt

`POST /api/partner/v1/submissions` antwoordt met `202` bij nieuwe ontvangst of `200` bij transportreplay.

```json
{
  "receiptKey": "s6r_...",
  "status": "accepted_for_review",
  "replayed": false,
  "activePropertyChanged": false,
  "exceptions": [],
  "contractVersion": "comfortabel.partner-intake/v1"
}
```

`GET /api/partner/v1/submissions/{receiptKey}` is tenant- en partnergescheiden. Een partner kan nooit receipts van een andere tenant lezen.

## 8. Fouten, quota en audit

| Situatie | HTTP | Gedrag |
|---|---:|---|
| Geen of ongeldige credential | 401 | Geen payloadverwerking |
| Scope-, kanaal- of tenantbreuk | 403 | Afgewezen; alleen redacted auditmetadata |
| Ongeldig contract / schema / CSV | 400 | Geen conceptafgeleiden |
| Payload te groot | 413 | Geen verwerking |
| Idempotency-conflict | 409 | Geen overschrijving |
| Quota bereikt | 429 | `Retry-After: 60`; quota-audit zonder payload |
| Onbekend receipt | 404 | Geen tenantinformatie vrijgegeven |

Audit schrijft binnen de geslaagde verwerkingstransactie. Als die write faalt, rolt de verwerking terug. Bij security-afwijzingen wordt uitsluitend minimalistische, geredigeerde metadata vastgelegd.

## 9. Releasegrens

Dit document specificeert een gevalideerd **synthetisch** contract. Voor koppeling van een echte partner is nog nodig: partner-onboarding, echte key lifecycle/KMS, contractuele AVG-verwerkersafspraken, dataclassificatie, retentiebeleid, operationele monitoring, per-tenant abuse-detectie en een expliciete productievrijgave.
