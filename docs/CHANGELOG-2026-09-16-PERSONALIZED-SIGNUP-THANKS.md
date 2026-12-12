# Changelog — gepersonaliseerde bedankpagina na aanmelding

## Wijziging

De algemene aanmeldroute `/aanmelden` leidt nu naar een contextafhankelijke bedankpagina op `/aanmelden/bedankt`. De pagina spreekt de aanmelder, wanneer beschikbaar, met de tijdelijk lokaal opgeslagen voornaam aan en maakt de eerstvolgende waardevolle handeling zichtbaar.

## Primaire vervolgstap

De primaire call-to-action luidt **Account maken & profiel aanvullen**. Deze verwijst naar de bestaande accountaanmaakroute `/registreren`. Daarmee blijft de belofte technisch eerlijk: een leadaanmelding maakt nog geen gebruikersaccount aan. Na accountaanmaak leidt de bestaande flow door naar de onboarding en vervolgens naar het woningportaal.

## UX-grenzen

De bedankpagina geeft uitleg over waarom het aanvullen van het profiel waardevol is: sneller zien wat al bekend is en waar een volgende stap waarde toevoegt. De gebruiker kan de stap overslaan; de aanmelding blijft geregistreerd. Er is geen nieuwe databaseopslag, geen duplicatie van profieldata en geen automatische commerciële claim toegevoegd.

## Compatibiliteit

De Founding 100-route behoudt de bestaande bedankpagina-context. De algemene route gebruikt dezelfde component met aangepaste copy. Bestaande servervalidatie, leadopslag, toestemmingen, attributie, notificaties en auditlogging blijven ongewijzigd.

## Validatie

Typecheck, Founding 100-regressies en productiebuild zijn geslaagd. De algemene bedankpagina is mobiel visueel gecontroleerd op 375 × 812 pixels. De CTA is zichtbaar, begrijpelijk en bereikbaar zonder extra uitleg.
