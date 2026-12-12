/** Content-only campaign registry: never HTML, arbitrary scripts or URL-derived copy. */
export const CAMPAIGNS = [
  { id: "inner-circle", label: "Inner circle" },
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
  { id: "patrick", label: "Patrick" },
  { id: "manon", label: "Manon" },
  { id: "villa-vali", label: "Villa Vali" },
  { id: "qr", label: "QR" },
  { id: "referrals", label: "Doorverwijzingen" },
  { id: "organic", label: "Organisch" },
] as const;
export type CampaignId = (typeof CAMPAIGNS)[number]["id"];

export const UTM_SOURCES = ["inner-circle", "instagram", "facebook", "patrick", "manon", "villa-vali", "qr", "referrals", "organic", "comfortabel"] as const;
export const UTM_MEDIUMS = ["social", "paid-social", "organic-social", "email", "qr", "referral", "direct", "organic", "assisted"] as const;
export const UTM_CONTENTS = ["hero", "cta", "footer", "bio", "story", "post", "reel", "qr", "link", "button", "activeer", "free-passport", "woningpaspoort"] as const;
export type AcquisitionUtm = {
  source?: (typeof UTM_SOURCES)[number];
  medium?: (typeof UTM_MEDIUMS)[number];
  campaign?: CampaignId;
  content?: (typeof UTM_CONTENTS)[number];
};

export interface LandingPageDefinition {
  readonly id: string;
  readonly slug: string;
  readonly path: string;
  readonly campaignId: CampaignId;
  readonly status: "published" | "draft";
  readonly title?: string;
  readonly subtitle?: string;
  readonly hero: {
    readonly images: readonly { readonly src: string; readonly alt: string }[];
    readonly video?: { readonly src: string; readonly poster?: string; readonly title: string };
  };
  readonly usps: readonly string[];
  readonly cta: { readonly label: string; readonly action: "quick_activate"; readonly href: string };
  readonly form: {
    readonly id: "quick-activate";
    readonly fields: readonly {
      readonly name: "postalCode" | "houseNumber" | "houseNumberAddition" | "email" | "firstName" | "lastName";
      readonly label: string;
      readonly type: "text" | "email";
      readonly required: boolean;
      readonly autocomplete?: string;
    }[];
    readonly marketingConsent: "optional";
    readonly analyticsConsent: "optional-default-off";
  };
  readonly seo: {
    readonly title: string;
    readonly description: string;
    readonly canonicalPath: string;
    readonly og: { readonly title: string; readonly description: string; readonly image?: string };
  };
  readonly campaignIds: readonly CampaignId[];
}

const subtitle = "Alle belangrijke informatie over jouw woning overzichtelijk op één plek. Ontdek het gratis WoningPaspoort van Comfortabel®.";

export const LANDING_PAGES: readonly LandingPageDefinition[] = [
  {
    id: "free-passport",
    slug: "free-passport",
    path: "/activeer",
    campaignId: "organic",
    // Content is ready; the server's private participant gate still governs intake.
    status: "published",
    title: "Jouw woning. Alles geregeld.",
    subtitle,
    // Assets are optional and owner-controlled. No made-up stock image URLs.
    hero: { images: [] },
    usps: [
      "Alle woninggegevens op één plek.",
      "Grip op woningonderhoud.",
      "Een overzichtelijke woninghistorie.",
      "Gratis en vrijblijvend.",
      "Eenvoudig digitaal toegankelijk.",
    ],
    cta: { label: "Activeer mijn gratis WoningPaspoort", action: "quick_activate", href: "#activeren" },
    form: {
      id: "quick-activate",
      fields: [
        { name: "firstName", label: "Voornaam", type: "text", required: true, autocomplete: "given-name" },
        { name: "lastName", label: "Achternaam", type: "text", required: true, autocomplete: "family-name" },
        { name: "postalCode", label: "Postcode", type: "text", required: true, autocomplete: "postal-code" },
        { name: "houseNumber", label: "Huisnummer", type: "text", required: true },
        { name: "houseNumberAddition", label: "Toevoeging", type: "text", required: false },
        { name: "email", label: "E-mailadres", type: "email", required: true, autocomplete: "email" },
      ],
      marketingConsent: "optional",
      analyticsConsent: "optional-default-off",
    },
    seo: {
      title: "Gratis WoningPaspoort activeren | Comfortabel®",
      description: subtitle,
      canonicalPath: "/activeer",
      og: { title: "Jouw woning. Alles geregeld.", description: subtitle },
    },
    campaignIds: CAMPAIGNS.map(campaign => campaign.id),
  },
];

// Recursively freeze the registry so request handlers cannot change publication,
// scripts, attribution allowlists or content at runtime.
function freezeRegistry(value: unknown): void {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeRegistry);
    Object.freeze(value);
  }
}
freezeRegistry(CAMPAIGNS);
freezeRegistry(LANDING_PAGES);
freezeRegistry(UTM_SOURCES);
freezeRegistry(UTM_MEDIUMS);
freezeRegistry(UTM_CONTENTS);

const safeSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*(?![\s\S])/;
export function isSafeAcquisitionSlug(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 && safeSlug.test(value);
}
export function isCampaignId(value: unknown): value is CampaignId {
  return isSafeAcquisitionSlug(value) && CAMPAIGNS.some(campaign => campaign.id === value);
}
export type LandingPageLookupOptions = { preview?: boolean; environment?: "production" | "development" | "test" };
export function isLandingPageVisible(page: LandingPageDefinition, options: LandingPageLookupOptions = {}): boolean {
  return page.status === "published" || (options.preview === true && (options.environment === "development" || options.environment === "test"));
}
export function getLandingPage(slug: unknown, options: LandingPageLookupOptions = {}): LandingPageDefinition | undefined {
  if (!isSafeAcquisitionSlug(slug)) return undefined;
  const page = LANDING_PAGES.find(candidate => candidate.slug === slug);
  return page && isLandingPageVisible(page, options) ? page : undefined;
}

/** Exact catalog values only. Never retain arbitrary safe-looking slugs/PII.
 * Accepts a URLSearchParams, a parsed query, or the four-field first-party object.
 * Duplicate/array values, query strings, email, addresses and all other keys drop.
 */
export function sanitizeAcquisitionUtm(input: unknown): AcquisitionUtm {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const read = (key: string): unknown => {
    if (input instanceof URLSearchParams) {
      const values = input.getAll(`utm_${key}`);
      return values.length === 1 ? values[0] : undefined;
    }
    const object = input as Record<string, unknown>;
    // Ambiguous spellings are not resolved using caller-controlled precedence.
    if (Object.hasOwn(object, key) && Object.hasOwn(object, `utm_${key}`)) return undefined;
    return Object.hasOwn(object, key) ? object[key] : object[`utm_${key}`];
  };
  const result: AcquisitionUtm = {};
  const source = read("source");
  const medium = read("medium");
  const campaign = read("campaign");
  const content = read("content");
  if (isSafeAcquisitionSlug(source) && (UTM_SOURCES as readonly string[]).includes(source)) result.source = source as AcquisitionUtm["source"];
  if (isSafeAcquisitionSlug(medium) && (UTM_MEDIUMS as readonly string[]).includes(medium)) result.medium = medium as AcquisitionUtm["medium"];
  if (isCampaignId(campaign)) result.campaign = campaign;
  if (isSafeAcquisitionSlug(content) && (UTM_CONTENTS as readonly string[]).includes(content)) result.content = content as AcquisitionUtm["content"];
  return result;
}

/** An explicit deployment setting, never inferred from a request or browser URL. */
export function getLandingPublicOrigin(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash ? url.origin : undefined;
  } catch { return undefined; }
}
