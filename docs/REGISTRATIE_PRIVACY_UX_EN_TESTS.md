# Registratie, privacy-UX en tests

**Status:** technisch voorbereid, registratiegate blijft OFF.

## Getoonde keuzes

De registratie vraagt naam, e-mailadres, wachtwoord en wachtwoordbevestiging. De gebruiker krijgt een afzonderlijke link naar privacyversie `privacy-1.4-2026-11-13` en accepteert de platformvoorwaarden versie `platform-terms-2026-11-13`. Privacy is informatie; voorwaardenacceptatie is verplicht wanneer registratie is vrijgegeven. Marketing staat in een apart vakje en is standaard uit.

De server accepteert registratie alleen wanneer de versies exact overeenkomen, voorwaardenacceptatie waar is en de centrale juridische registratiegate of een reeds bestaande strikt beperkte synthetische vrijgave dat toestaat. Bij een fout wordt geen account geactiveerd. De juridische keuzes worden vastgelegd in de bestaande `consents`-tabel en de bestaande `auditLog`.

## Accountfasen

De huidige bestaande flow ondersteunt technisch: registratie-aanvraag, optionele uitnodiging, gebruikersrecord, klantkoppeling bij geldige uitnodiging en een Eigen Huis Dossier-profiel. E-mailverificatie, zelfstandige woningclaim en betaald lidmaatschap zijn afzonderlijke stappen en worden niet door deze wijziging automatisch geopend.

## Teststatus

Typecheck is groen. De registratiegate, consentcontracten en gesloten capabilitygrenzen moeten in de gerichte tests worden gecontroleerd. Productiepublicatie, echte registratie, e-mail en AI blijven buiten scope.
