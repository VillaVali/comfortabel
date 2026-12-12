# Invoercentrum — Sprint 3: synthetische video-nulmeting

**Datum:** 17 oktober 2026  
**Status:** uitgevoerd in de afgeschermde ontwikkelomgeving; geen productiepublicatie

## Opgeleverd

Sprint 3 voegt een strikt synthetische video-bewijsketen toe aan het bestaande Invoercentrum. De keten werkt uitsluitend voor `sprint3-video-verify-2026-10-17` en voor twee server-gecontroleerde fixture-ID's. Een browser kan geen camera-, galerij- of willekeurige MP4 uploaden.

De flow bestaat uit:

1. een server-gecreëerde videosessie met vaste fixture-ID;
2. hervatbare private chunks met server-side SHA-256;
3. een gapless-manifestcontrole vóór finalisatie;
4. een immutable `evidenceRecords`-versie voor de finale video;
5. een expliciete `transcription_unavailable`-status en auditbare jobrecord;
6. een handmatig, tijdgebonden video-observatievoorstel;
7. menselijke acceptatie, afwijzing of verzoek om meer bewijs.

## Veiligheids- en datagrenzen

- Alleen `admin` en `manager` mogen de REST- en tRPC-routes gebruiken.
- Alleen synthetische testbatch en server-gecontroleerde fixture-ID's zijn toegestaan.
- Chunks, finale video en hun objectkeys blijven privé. Dashboard- en exportuitvoer bevatten geen storage keys, signed URLs of metadata.
- SHA-256 is vastgesteld voor chunks en de finale fixture.
- De keten maakt geen actieve woning, klant, account, membership, document, e-mail, uitnodiging, abonnement, score of onderhoudsclaim.
- Een video-observatie heeft altijd `executionStatus: not_confirmed`.
- Er is geen transcriptieprovider, LLM, AI-videoanalyse, camera-opname of externe media-service aangeroepen.
- Reset verwijdert alleen de databaseverwijzingen binnen de synthetische batch; opslagobjecten worden daarmee onbereikbaar, conform de opslaglaag zonder delete-API.

## Gewijzigde onderdelen

- `drizzle/schema.ts` en migraties `0020` t/m `0023`: video-sessies, chunks, verwerkingsjobs, tijdlijnvoorstellen en finale evidencekoppeling.
- `shared/invoercentrum.ts`: Sprint 3-batch, limieten en fixture allowlist.
- `server/storage.ts`: server-side opslaghelper met opaque key-contract.
- `server/invoercentrumVideo.ts`: state machine, SHA-256, private storage, finalisatie, review en dashboardredactie.
- `server/invoercentrumVideoUpload.ts`: afgeschermde REST-routes voor de servergegenereerde chunk-simulator.
- `server/index.ts`: routerregistratie vóór tRPC/Vite.
- `server/invoercentrum.ts`: videodashboard/review/reset en FK-veilige batchresetvolgorde.
- `client/src/pages/admin/Invoercentrum.tsx`: compacte adminbediening voor de synthetische keten en menselijke review.
- `server/invoercentrumVideo.integration.test.ts` en `server/invoercentrumAccess.test.ts`: regressiedekking.

## Bewuste beperkingen

Deze sprint is geen productie-videoproduct. Echte video-, audio- of camera-invoer, transcoding, malware scanning, thumbnailing, transcriptie, AI-extractie, DPIA/retentie voor echte media en publicatie naar een WoningPaspoort vereisen een aparte, expliciete gate.

## Visuele beheerderstest

De geauthenticeerde beheerpagina is op 17 oktober 2026 gecontroleerd met het bestaande Villa Vali-adminaccount. De test toonde de Sprint 3-kaart, startte uitsluitend de servergegenereerde drie-chunkfixture, liet `transcription_unavailable` zien, voegde één tijdlijnvoorstel toe en bevestigde de menselijke reviewactie. Daarna is uitsluitend de Sprint 3-testbatch gereset; de beheerweergave bevestigde nul videosessies en nul Sprint 1-concepten. Geen klant-, woning- of productiedata is geopend of gewijzigd.
