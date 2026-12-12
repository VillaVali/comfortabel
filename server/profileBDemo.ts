import { isCapabilityOpen, type ProtectedCapability } from "./featureGates";

export type ProfileBDemoTruth = "werkt_synthetisch" | "gesimuleerd" | "geblokkeerd";

export type ProfileBDemoStage = {
  id: "account" | "mijn_huis" | "woningpaspoort" | "yepi" | "mati" | "onderhoudsadvies";
  title: string;
  truth: ProfileBDemoTruth;
  explanation: string;
  output: readonly string[];
  requiredCapabilities: readonly ProtectedCapability[];
};

/**
 * Internal-only, read-only walkthrough for Profile B.
 *
 * This module makes no database, network, provider, storage, notification or
 * audit call. It is intentionally not the existing synthetic Invoercentrum,
 * because that environment writes isolated test records.
 */
export function getProfileBDemoJourney() {
  const stages: readonly ProfileBDemoStage[] = [
    {
      id: "account",
      title: "Account",
      truth: "gesimuleerd",
      explanation: "Pseudonieme demo-identiteit. Er wordt geen gebruiker, sessie of uitnodiging aangemaakt.",
      output: ["Demo-profiel: DEMO-001", "Actieve accounts aangemaakt: 0"],
      requiredCapabilities: ["customer_activation", "email"],
    },
    {
      id: "mijn_huis",
      title: "Mijn Huis",
      truth: "gesimuleerd",
      explanation: "Lokale scenarioverwijzing zonder echt adres, eigenaar, woningrecord of openbare bronquery.",
      output: ["Testwoning: Woning 001", "Adres: niet opgeslagen", "Externe bronquery: 0"],
      requiredCapabilities: ["customer_activation", "public_data"],
    },
    {
      id: "woningpaspoort",
      title: "WoningPaspoort",
      truth: "werkt_synthetisch",
      explanation: "In-memory paspoortstructuur met uitsluitend vaste testfeiten; geen actieve property of dossiermutatie.",
      output: ["FEIT: bouwperiode onbekend", "AFLEIDING: niet beschikbaar zonder bron", "ONBEKEND: installaties en onderhoudshistorie"],
      requiredCapabilities: ["customer_activation", "public_data"],
    },
    {
      id: "yepi",
      title: "YEPI-intake",
      truth: "gesimuleerd",
      explanation: "Deterministische intakevolgorde toont welke gegevens nodig zouden zijn. YEPI is nog geen productfeature; er is geen spraak-, foto- of documentverwerking.",
      output: ["Vraag 1: welk woningonderdeel wilt u aanvullen?", "Vraag 2: is er een bewijsbron?", "Uitkomst: handmatige review nodig"],
      requiredCapabilities: ["document_storage", "ai"],
    },
    {
      id: "mati",
      title: "MATI-analyse",
      truth: "geblokkeerd",
      explanation: "De AI-gate staat server-side dicht. De weergegeven uitleg is geen modelantwoord en er wordt geen provider aangeroepen.",
      output: ["Modelaanroep: geblokkeerd", "Providercall: 0", "Veilige vervolgstap: handmatige review of later geautoriseerde analyse"],
      requiredCapabilities: ["ai"],
    },
    {
      id: "onderhoudsadvies",
      title: "Onderhoudsadvies",
      truth: "gesimuleerd",
      explanation: "Deterministische democopy op basis van onbekende gegevens; geen offerte, boeking, e-mail of partneroverdracht.",
      output: ["Adviesstatus: onvoldoende bewijs voor onderhoudsbesluit", "Actie: verzamel bewijs na vrijgave", "Serviceverzoek aangemaakt: 0"],
      requiredCapabilities: ["partner_intake", "email", "customer_activation"],
    },
  ];

  const closedCapabilities = Array.from(
    new Set(stages.flatMap((stage) => stage.requiredCapabilities))
  ).filter((capability) => !isCapabilityOpen(capability));

  return {
    profile: "B_internal_synthetic_demo" as const,
    sourceData: "none" as const,
    accountCreated: false,
    activePropertyChanged: false,
    providerCalls: 0,
    stages,
    gates: closedCapabilities.map((capability) => ({ capability, open: false })),
    nextTechnicalDependency: "Geautoriseerde release van afzonderlijke capabilities na provider- en securityattestaties.",
  };
}
