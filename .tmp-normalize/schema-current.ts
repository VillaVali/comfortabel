import {
  boolean,
  int,
  mysqlEnum,
  mysqlTable,
  foreignKey,
  text,
  timestamp,
  uniqueIndex,
  index,
  varchar,
  float,
} from "drizzle-orm/mysql-core";

// ─── Users (auth) ─────────────────────────────────────────────────────────────

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  // Legacy OAuth column — kept for DB compatibility, not used in new auth
  openId: varchar("openId", { length: 64 }),
  name: varchar("name", { length: 200 }).notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  loginMethod: varchar("loginMethod", { length: 64 }),
  passwordHash: varchar("passwordHash", { length: 255 }),
  // Account-level role. Property-level roles live in propertyMembers.
  role: mysqlEnum("role", ["user", "comfortabel_employee", "manager", "admin"])
    .default("user")
    .notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  isFoundingMember: boolean("isFoundingMember").default(false).notNull(),
  onboardingCompletedAt: timestamp("onboardingCompletedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn"),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ─── MATI Credits V1 ─────────────────────────────────────────────────────────
// Account-level ledger. Balance mutations are performed transactionally in
// server/credits.ts; existing subscription/payment flows remain untouched.
export const creditAccounts = mysqlTable("creditAccounts", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id)
    .unique(),
  subscriptionType: mysqlEnum("subscriptionType", [
    "free",
    "digital",
    "basis",
    "plus",
    "premium",
  ])
    .default("free")
    .notNull(),
  availableCredits: int("availableCredits").default(0).notNull(),
  reservedCredits: int("reservedCredits").default(0).notNull(),
  lastGrantedPeriod: varchar("lastGrantedPeriod", { length: 7 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type CreditAccount = typeof creditAccounts.$inferSelect;
export type InsertCreditAccount = typeof creditAccounts.$inferInsert;

export const creditReservations = mysqlTable("creditReservations", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId")
    .notNull()
    .references(() => creditAccounts.id),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  actionType: varchar("actionType", { length: 64 }).notNull(),
  amount: int("amount").notNull(),
  idempotencyKey: varchar("idempotencyKey", { length: 128 }).notNull().unique(),
  status: mysqlEnum("status", ["reserved", "committed", "released"])
    .default("reserved")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  resolvedAt: timestamp("resolvedAt"),
});
export type CreditReservation = typeof creditReservations.$inferSelect;

export const creditTransactions = mysqlTable("creditTransactions", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId")
    .notNull()
    .references(() => creditAccounts.id),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  type: mysqlEnum("type", [
    "grant",
    "reserve",
    "commit",
    "release",
    "adjustment",
  ]).notNull(),
  amount: int("amount").notNull(),
  actionType: varchar("actionType", { length: 64 }),
  reservationId: int("reservationId").references(() => creditReservations.id),
  referenceKey: varchar("referenceKey", { length: 128 }).unique(),
  note: varchar("note", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CreditTransaction = typeof creditTransactions.$inferSelect;

// ─── Admin Control Center V1 ────────────────────────────────────────────────
// Feature state is separate from subscriptions and credits. Security gates
// remain authoritative and cannot be bypassed by these pilot controls.
export const adminFeatureStates = mysqlTable("adminFeatureStates", {
  id: int("id").autoincrement().primaryKey(),
  featureKey: varchar("featureKey", { length: 64 }).notNull().unique(),
  enabled: boolean("enabled").default(false).notNull(),
  updatedBy: int("updatedBy").references(() => users.id),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const adminUserFeatureOverrides = mysqlTable(
  "adminUserFeatureOverrides",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id),
    featureKey: varchar("featureKey", { length: 64 }).notNull(),
    enabled: boolean("enabled").notNull(),
    expiresAt: timestamp("expiresAt"),
    updatedBy: int("updatedBy").references(() => users.id),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    userFeatureUnique: uniqueIndex(
      "adminUserFeatureOverrides_user_feature_uq"
    ).on(table.userId, table.featureKey),
  })
);

// ─── Customers (klanten) ──────────────────────────────────────────────────────

export const customers = mysqlTable("customers", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").references(() => users.id),
  type: mysqlEnum("type", ["particulier", "bedrijf", "vastgoed"])
    .default("particulier")
    .notNull(),
  firstName: varchar("firstName", { length: 100 }),
  lastName: varchar("lastName", { length: 100 }),
  companyName: varchar("companyName", { length: 200 }),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 30 }),
  notes: text("notes"),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdBy: int("createdBy").references(() => users.id),
});

export type Customer = typeof customers.$inferSelect;
export type InsertCustomer = typeof customers.$inferInsert;

// ─── Properties (woningen) ────────────────────────────────────────────────────

export const properties = mysqlTable("properties", {
  id: int("id").autoincrement().primaryKey(),
  // customerId becomes nullable in 1.0: a passport is address-bound, not customer-bound.
  // Kept for backward compatibility and admin customer-administration linkage.
  customerId: int("customerId").references(() => customers.id),
  street: varchar("street", { length: 200 }).notNull(),
  houseNumber: varchar("houseNumber", { length: 20 }).notNull(),
  addition: varchar("addition", { length: 20 }), // toevoeging, e.g. "A", "bis"
  houseLetter: varchar("houseLetter", { length: 5 }), // huisletter
  postalCode: varchar("postalCode", { length: 10 }).notNull(),
  city: varchar("city", { length: 100 }).notNull(),

  // ── Adres-identiteit & duplicaatpreventie (1.0) ────────────────────────────
  // Deterministic normalized key: POSTCODE-HUISNR[-TOEVOEGING] uppercase, no spaces.
  // Unique constraint enforces: one physical address = at most one WoningPaspoort.
  normalizedAddressKey: varchar("normalizedAddressKey", {
    length: 64,
  }).unique(),
  bagId: varchar("bagId", { length: 32 }), // BAG pand-id
  bagObjectId: varchar("bagObjectId", { length: 32 }), // BAG verblijfsobject-id
  bagNumberDesignationId: varchar("bagNumberDesignationId", { length: 32 }), // BAG nummeraanduiding-id
  addressValidationStatus: mysqlEnum("addressValidationStatus", [
    "unvalidated",
    "validated",
    "manual",
    "conflict",
  ])
    .default("unvalidated")
    .notNull(),
  addressSource: mysqlEnum("addressSource", [
    "customer",
    "admin",
    "bag",
    "import",
    "migration",
  ])
    .default("customer")
    .notNull(),
  // Passport lifecycle status (shown to admin): concept / ingevuld / gevalideerd / aandacht.
  status: mysqlEnum("status", [
    "wacht_op_validatie",
    "concept",
    "ingevuld",
    "gevalideerd",
    "aandacht",
  ])
    .default("concept")
    .notNull(),
  createdByRole: mysqlEnum("createdByRole", [
    "user",
    "comfortabel_employee",
    "manager",
    "admin",
    "migration",
  ])
    .default("user")
    .notNull(),
  createdByUserId: int("createdByUserId").references(() => users.id),
  isActive: boolean("isActive").default(true).notNull(),
  buildYear: int("buildYear"),
  propertyType: mysqlEnum("propertyType", [
    "tussenwoning",
    "hoekwoning",
    "vrijstaand",
    "appartement",
    "bedrijfspand",
    "overig",
  ]).default("tussenwoning"),
  surfaceM2: int("surfaceM2"),
  residents: int("residents"),
  energyLabel: mysqlEnum("energyLabel", [
    "A+++",
    "A++",
    "A+",
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
  ]),
  subscriptionType: mysqlEnum("subscriptionType", [
    "free",
    "digital",
    "basis",
    "plus",
    "premium",
    "founding",
  ]).default("free"),
  subscriptionActive: boolean("subscriptionActive").default(true).notNull(),
  subscriptionStartDate: timestamp("subscriptionStartDate"),
  subscriptionEndDate: timestamp("subscriptionEndDate"),
  lastInspectionDate: timestamp("lastInspectionDate"),
  nextInspectionDate: timestamp("nextInspectionDate"),
  photoUrl: text("photoUrl"),
  notes: text("notes"),

  // ── Blok 2: Waarde & Financieel ───────────────────────────────────────────
  wozValue: int("wozValue"), // WOZ-waarde in €
  wozYear: int("wozYear"), // Peiljaar WOZ
  purchasePrice: int("purchasePrice"), // Koopsom bij aankoop in €
  purchaseYear: int("purchaseYear"), // Aankoopjaar
  vveContribution: int("vveContribution"), // VvE-bijdrage per maand in €
  mortgageProvider: varchar("mortgageProvider", { length: 200 }), // Hypotheekverstrekker
  erfpachtCanon: int("erfpachtCanon"), // Erfpachtcanon per jaar in €
  insuranceExpiry: timestamp("insuranceExpiry"), // Vervaldatum opstalverzekering

  // ── Blok 3: Juridisch & Omgeving ─────────────────────────────────────────
  ownershipType: mysqlEnum("ownershipType", [
    "volle_eigendom",
    "erfpacht",
    "appartementsrecht",
    "opstalrecht",
    "onbekend",
  ]).default("volle_eigendom"),
  kadastraleAanduiding: varchar("kadastraleAanduiding", { length: 100 }), // bijv. "Amsterdam B 1234"
  isMonument: boolean("isMonument").default(false), // Rijks- of gemeentelijk monument
  monumentType: mysqlEnum("monumentType", [
    "rijksmonument",
    "gemeentelijk",
    "geen",
  ]).default("geen"),
  hasErfpacht: boolean("hasErfpacht").default(false),
  hasBeslag: boolean("hasBeslag").default(false), // Beslag of hypotheekrecht
  bestemmingUrl: text("bestemmingUrl"), // Link naar omgevingsloket
  bestemmingCategory: varchar("bestemmingCategory", { length: 100 }), // bijv. "Wonen"
  buurtCode: varchar("buurtCode", { length: 20 }), // CBS buurtcode
  wijk: varchar("wijk", { length: 100 }), // Wijknaam

  // ── Blok 4: Technische Kenmerken ─────────────────────────────────────────
  foundationType: mysqlEnum("foundationType", [
    "paalfundering",
    "strookfundering",
    "plaatfundering",
    "onbekend",
  ]).default("onbekend"),
  roofType: mysqlEnum("roofType", [
    "zadeldak",
    "plat_dak",
    "mansardedak",
    "schilddak",
    "lessenaarsdak",
    "onbekend",
  ]).default("onbekend"),
  roofMaterial: mysqlEnum("roofMaterial", [
    "dakpannen",
    "bitumen",
    "zink",
    "riet",
    "leisteen",
    "onbekend",
  ]).default("onbekend"),
  wallType: mysqlEnum("wallType", [
    "spouwmuur",
    "massief",
    "houtskelet",
    "onbekend",
  ]).default("onbekend"),
  heatingSystem: mysqlEnum("heatingSystem", [
    "cv_ketel",
    "warmtepomp",
    "stadsverwarming",
    "elektrisch",
    "geen",
    "onbekend",
  ]).default("onbekend"),
  heatingYear: int("heatingYear"), // Bouwjaar CV/warmtepomp
  hotWaterSystem: mysqlEnum("hotWaterSystem", [
    "combiketel",
    "boiler",
    "zonneboiler",
    "warmtepomp",
    "onbekend",
  ]).default("onbekend"),
  hasSolarPanels: boolean("hasSolarPanels").default(false),
  solarPanelCount: int("solarPanelCount"),
  solarPanelYear: int("solarPanelYear"),
  hasEVCharger: boolean("hasEVCharger").default(false),
  hasGasConnection: boolean("hasGasConnection").default(true),
  glazingType: mysqlEnum("glazingType", [
    "enkel",
    "dubbel",
    "hr_plus",
    "hr_plus_plus",
    "triple",
    "gemengd",
    "onbekend",
  ]).default("onbekend"),
  wallInsulation: mysqlEnum("wallInsulation", [
    "aanwezig",
    "deels",
    "afwezig",
    "onbekend",
  ]).default("onbekend"),
  roofInsulation: mysqlEnum("roofInsulation", [
    "aanwezig",
    "deels",
    "afwezig",
    "onbekend",
  ]).default("onbekend"),
  floorInsulation: mysqlEnum("floorInsulation", [
    "aanwezig",
    "deels",
    "afwezig",
    "onbekend",
  ]).default("onbekend"),

  // ── Blok 5: Verduurzaming & Ambities ─────────────────────────────────────
  targetEnergyLabel: mysqlEnum("targetEnergyLabel", [
    "A+++",
    "A++",
    "A+",
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
  ]),
  gasVrijDoeljaar: int("gasVrijDoeljaar"), // Doeljaar aardgasvrij
  sustainabilityMeasures: text("sustainabilityMeasures"), // JSON array of taken measures
  subsidiesApplied: text("subsidiesApplied"), // JSON array of subsidies

  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Property = typeof properties.$inferSelect;
export type InsertProperty = typeof properties.$inferInsert;

// ─── Inspections / 0-metingen ─────────────────────────────────────────────────

export const inspections = mysqlTable("inspections", {
  id: int("id").autoincrement().primaryKey(),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),
  performedBy: int("performedBy").references(() => users.id),
  type: mysqlEnum("type", [
    "nulmeting",
    "jaarlijks",
    "tussentijds",
    "calamiteit",
  ])
    .default("nulmeting")
    .notNull(),
  status: mysqlEnum("status", ["concept", "in_uitvoering", "afgerond"])
    .default("concept")
    .notNull(),
  inspectionDate: timestamp("inspectionDate").defaultNow().notNull(),
  summary: text("summary"),
  internalNotes: text("internalNotes"),
  scoreInstallaties: int("scoreInstallaties"),
  scoreBouwkundig: int("scoreBouwkundig"),
  scoreVeiligheid: int("scoreVeiligheid"),
  scoreVochtVentilatie: int("scoreVochtVentilatie"),
  scoreEnergie: int("scoreEnergie"),
  totalScore: int("totalScore"),
  woningGrade: mysqlEnum("woningGrade", ["A", "B", "C", "D", "E"]),
  pdfUrl: text("pdfUrl"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Inspection = typeof inspections.$inferSelect;
export type InsertInspection = typeof inspections.$inferInsert;

// ─── Inspection Items (checklist antwoorden) ──────────────────────────────────

export const inspectionItems = mysqlTable("inspectionItems", {
  id: int("id").autoincrement().primaryKey(),
  inspectionId: int("inspectionId")
    .notNull()
    .references(() => inspections.id),
  category: varchar("category", { length: 100 }).notNull(),
  subcategory: varchar("subcategory", { length: 100 }),
  question: text("question").notNull(),
  answer: mysqlEnum("answer", [
    "goed",
    "aandacht",
    "urgent",
    "nvt",
    "onbekend",
  ]).default("onbekend"),
  notes: text("notes"),
  photoUrl: text("photoUrl"),
  sortOrder: int("sortOrder").default(0),
});

export type InspectionItem = typeof inspectionItems.$inferSelect;
export type InsertInspectionItem = typeof inspectionItems.$inferInsert;

// ─── Maintenance Issues (onderhoudspunten) ────────────────────────────────────

export const maintenanceIssues = mysqlTable("maintenanceIssues", {
  id: int("id").autoincrement().primaryKey(),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),
  inspectionId: int("inspectionId").references(() => inspections.id),
  title: varchar("title", { length: 300 }).notNull(),
  description: text("description"),
  category: varchar("category", { length: 100 }),
  priority: mysqlEnum("priority", ["laag", "normaal", "hoog", "urgent"])
    .default("normaal")
    .notNull(),
  status: mysqlEnum("status", [
    "open",
    "in_behandeling",
    "gepland",
    "uitgevoerd",
    "afgerond",
  ])
    .default("open")
    .notNull(),
  dueDate: timestamp("dueDate"),
  executedAt: timestamp("executedAt"),
  resolvedAt: timestamp("resolvedAt"),
  estimatedCost: float("estimatedCost"),
  notes: text("notes"),
  completionEvidence: text("completionEvidence"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type MaintenanceIssue = typeof maintenanceIssues.$inferSelect;
export type InsertMaintenanceIssue = typeof maintenanceIssues.$inferInsert;

// ─── Maintenance Planning (toekomstig onderhoud) ──────────────────────────────

export const maintenancePlanning = mysqlTable("maintenancePlanning", {
  id: int("id").autoincrement().primaryKey(),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),
  title: varchar("title", { length: 300 }).notNull(),
  description: text("description"),
  category: varchar("category", { length: 100 }),
  plannedYear: int("plannedYear"),
  horizon: mysqlEnum("horizon", [
    "1jaar",
    "3jaar",
    "5jaar",
    "10jaar",
    "mjop",
  ]).default("3jaar"),
  estimatedCost: float("estimatedCost"),
  status: mysqlEnum("status", ["gepland", "uitgevoerd", "uitgesteld"])
    .default("gepland")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type MaintenancePlanning = typeof maintenancePlanning.$inferSelect;
export type InsertMaintenancePlanning = typeof maintenancePlanning.$inferInsert;

// ─── Service Requests (handmatige ontzorgingsopvolging) ───────────────────────
// A user explicitly asks Comfortabel to help with one existing maintenance issue.
// This is not an automated booking, quote, or vendor assignment.
export const serviceRequests = mysqlTable("serviceRequests", {
  id: int("id").autoincrement().primaryKey(),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),
  maintenanceIssueId: int("maintenanceIssueId")
    .notNull()
    .references(() => maintenanceIssues.id),
  requestedBy: int("requestedBy")
    .notNull()
    .references(() => users.id),
  contactPreference: mysqlEnum("contactPreference", ["email", "phone", "none"])
    .default("email")
    .notNull(),
  note: varchar("note", { length: 500 }),
  status: mysqlEnum("status", [
    "aangevraagd",
    "in_behandeling",
    "afgerond",
    "geannuleerd",
  ])
    .default("aangevraagd")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ServiceRequest = typeof serviceRequests.$inferSelect;
export type InsertServiceRequest = typeof serviceRequests.$inferInsert;

// ─── Documents (documenten) ───────────────────────────────────────────────────

export const documents = mysqlTable("documents", {
  id: int("id").autoincrement().primaryKey(),
  propertyId: int("propertyId").references(() => properties.id),
  inspectionId: int("inspectionId").references(() => inspections.id),
  inspectionItemId: int("inspectionItemId").references(
    () => inspectionItems.id
  ),
  type: mysqlEnum("type", [
    "rapport",
    "offerte",
    "factuur",
    "keuring",
    "foto",
    "overig",
  ]).default("overig"),
  contextSource: mysqlEnum("contextSource", [
    "general",
    "admin_inspection",
    "customer_request",
  ])
    .default("general")
    .notNull(),
  title: varchar("title", { length: 300 }).notNull(),
  fileUrl: text("fileUrl").notNull(),
  fileKey: text("fileKey"),
  mimeType: varchar("mimeType", { length: 100 }),
  uploadedBy: int("uploadedBy").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Document = typeof documents.$inferSelect;
export type InsertDocument = typeof documents.$inferInsert;

// ─── Password Reset Tokens ────────────────────────────────────────────────────

export const passwordResetTokens = mysqlTable("passwordResetTokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  token: varchar("token", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type InsertPasswordResetToken = typeof passwordResetTokens.$inferInsert;

// ─── Chat Messages (AI Huismeester history) ───────────────────────────────────

export const chatMessages = mysqlTable("chatMessages", {
  id: int("id").autoincrement().primaryKey(),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  role: mysqlEnum("role", ["user", "assistant"]).notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ChatMessage = typeof chatMessages.$inferSelect;
export type InsertChatMessage = typeof chatMessages.$inferInsert;

// ─── AI Chat Usage (Free-tier quota tracking) ─────────────────────────────────

export const aiChatUsage = mysqlTable("aiChatUsage", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),
  monthYear: varchar("monthYear", { length: 7 }).notNull(), // e.g. "2026-06"
  questionCount: int("questionCount").default(0).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AiChatUsage = typeof aiChatUsage.$inferSelect;
export type InsertAiChatUsage = typeof aiChatUsage.$inferInsert;

// ─── Invitations (klant uitnodigingen) ────────────────────────────────────────

export const invitations = mysqlTable("invitations", {
  id: int("id").autoincrement().primaryKey(),
  customerId: int("customerId")
    .notNull()
    .references(() => customers.id),
  email: varchar("email", { length: 320 }).notNull(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  invitedBy: int("invitedBy").references(() => users.id),
  acceptedAt: timestamp("acceptedAt"),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Invitation = typeof invitations.$inferSelect;
export type InsertInvitation = typeof invitations.$inferInsert;

// ─── Email Logs (marketing sequentie tracking) ────────────────────────────────
export const emailLogs = mysqlTable("emailLogs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  emailType: varchar("emailType", { length: 64 }).notNull(), // "welcome", "day3", "day7", "day14", "day30", "monthly_score"
  sentAt: timestamp("sentAt").defaultNow().notNull(),
  resendId: varchar("resendId", { length: 128 }), // Resend message ID for tracking
  metadata: text("metadata"), // JSON: extra context (propertyId, score, etc.)
});
export type EmailLog = typeof emailLogs.$inferSelect;
export type InsertEmailLog = typeof emailLogs.$inferInsert;

// ─── Referral Codes (activatiecodes per lid) ──────────────────────────────────
export const referralCodes = mysqlTable("referralCodes", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id)
    .unique(),
  code: varchar("code", { length: 20 }).notNull().unique(), // e.g. "COMF-A3X9"
  referredBy: int("referredBy").references(() => users.id), // wie heeft deze user uitgenodigd
  referralCount: int("referralCount").default(0).notNull(), // hoeveel mensen via deze code
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ReferralCode = typeof referralCodes.$inferSelect;
export type InsertReferralCode = typeof referralCodes.$inferInsert;

// ─── Property Members (koppeltabel gebruiker ↔ paspoort, met rol) ─────────────
// Replaces customers.userId as the ownership/visibility driver in 1.0.
// One passport can have many members; one user can be member of many passports.
// A member only sees sensitive passport data once status = "active".
export const propertyMembers = mysqlTable(
  "propertyMembers",
  {
    id: int("id").autoincrement().primaryKey(),
    propertyId: int("propertyId")
      .notNull()
      .references(() => properties.id),
    userId: int("userId")
      .notNull()
      .references(() => users.id),
    role: mysqlEnum("role", [
      "pending_applicant", // claim ingediend, nog niet bevestigd — GEEN toegang tot gevoelige data
      "owner",
      "tenant",
      "partner",
      "business_manager",
      "comfortabel_employee",
      "manager",
      "admin",
    ])
      .default("pending_applicant")
      .notNull(),
    status: mysqlEnum("status", ["pending", "active", "revoked"])
      .default("pending")
      .notNull(),
    confirmedBy: int("confirmedBy").references(() => users.id),
    confirmedAt: timestamp("confirmedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("propertyMembers_property_user_unique").on(
      table.propertyId,
      table.userId
    ),
  ]
);

export type PropertyMember = typeof propertyMembers.$inferSelect;
export type InsertPropertyMember = typeof propertyMembers.$inferInsert;

// ─── Checkout request binding (pilot) ─────────────────────────────────────────
// Binds a hosted checkout attempt to one authenticated user and one passport
// before the provider can create its subscription identifier.
export const paymentCheckoutRequests = mysqlTable(
  "paymentCheckoutRequests",
  {
    id: int("id").autoincrement().primaryKey(),
    requestId: varchar("requestId", { length: 160 }).notNull().unique(),
    userId: int("userId")
      .notNull()
      .references(() => users.id),
    customerId: int("customerId")
      .notNull()
      .references(() => customers.id),
    propertyId: int("propertyId")
      .notNull()
      .references(() => properties.id),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerCustomerId: varchar("providerCustomerId", {
      length: 128,
    }).notNull(),
    providerSubscriptionId: varchar("providerSubscriptionId", { length: 128 }),
    status: mysqlEnum("status", [
      "pending_link",
      "linked",
      "consumed",
      "ambiguous",
      "rejected",
    ])
      .default("pending_link")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    linkedAt: timestamp("linkedAt"),
    consumedAt: timestamp("consumedAt"),
  },
  table => [
    index("paymentCheckoutRequests_contact_idx").on(
      table.provider,
      table.providerCustomerId
    ),
    index("paymentCheckoutRequests_scope_idx").on(
      table.userId,
      table.customerId,
      table.propertyId
    ),
  ]
);
export type PaymentCheckoutRequest =
  typeof paymentCheckoutRequests.$inferSelect;
export type InsertPaymentCheckoutRequest =
  typeof paymentCheckoutRequests.$inferInsert;

// ─── Subscription & payment simulation foundation (Sprint 2A) ───────────────
// Commercial status is deliberately separate from propertyMembers: a payment
// must never grant, revoke or mutate physical-property authorization.
export const subscriptions = mysqlTable(
  "subscriptions",
  {
    id: int("id").autoincrement().primaryKey(),
    customerId: int("customerId")
      .notNull()
      .references(() => customers.id),
    propertyId: int("propertyId").references(() => properties.id),
    planCode: mysqlEnum("planCode", [
      "free",
      "digital",
      "basis",
      "plus",
      "premium",
    ]).notNull(),
    status: mysqlEnum("status", [
      "pending",
      "active",
      "past_due",
      "cancelled",
      "expired",
    ])
      .default("pending")
      .notNull(),
    currency: varchar("currency", { length: 3 }).default("EUR").notNull(),
    amountMinor: int("amountMinor").notNull(),
    vatRateBps: int("vatRateBps").notNull(),
    vatAmountMinor: int("vatAmountMinor").notNull(),
    provider: varchar("provider", { length: 32 }).default("mock").notNull(),
    providerCustomerId: varchar("providerCustomerId", { length: 128 }),
    providerSubscriptionId: varchar("providerSubscriptionId", { length: 128 }),
    currentPeriodStart: timestamp("currentPeriodStart"),
    currentPeriodEnd: timestamp("currentPeriodEnd"),
    renewalAt: timestamp("renewalAt"),
    cancelAt: timestamp("cancelAt"),
    cancelledAt: timestamp("cancelledAt"),
    cancellationReason: varchar("cancellationReason", { length: 255 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("subscriptions_provider_subscription_uq").on(
      table.provider,
      table.providerSubscriptionId
    ),
    index("subscriptions_customer_idx").on(table.customerId),
    index("subscriptions_property_idx").on(table.propertyId),
  ]
);
export type Subscription = typeof subscriptions.$inferSelect;
export type InsertSubscription = typeof subscriptions.$inferInsert;

export const paymentTransactions = mysqlTable(
  "paymentTransactions",
  {
    id: int("id").autoincrement().primaryKey(),
    subscriptionId: int("subscriptionId")
      .notNull()
      .references(() => subscriptions.id),
    customerId: int("customerId")
      .notNull()
      .references(() => customers.id),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerPaymentId: varchar("providerPaymentId", { length: 128 }),
    mandateId: varchar("mandateId", { length: 128 }),
    transactionType: mysqlEnum("transactionType", [
      "initial",
      "renewal",
      "refund",
      "chargeback",
    ]).notNull(),
    status: mysqlEnum("status", [
      "pending",
      "paid",
      "failed",
      "charged_back",
      "refunded",
    ]).notNull(),
    currency: varchar("currency", { length: 3 }).default("EUR").notNull(),
    amountMinor: int("amountMinor").notNull(),
    idempotencyKey: varchar("idempotencyKey", { length: 160 })
      .notNull()
      .unique(),
    failureCode: varchar("failureCode", { length: 128 }),
    occurredAt: timestamp("occurredAt").defaultNow().notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("paymentTransactions_provider_payment_uq").on(
      table.provider,
      table.providerPaymentId
    ),
    index("paymentTransactions_subscription_idx").on(table.subscriptionId),
  ]
);
export type PaymentTransaction = typeof paymentTransactions.$inferSelect;
export type InsertPaymentTransaction = typeof paymentTransactions.$inferInsert;

export const paymentWebhookEvents = mysqlTable(
  "paymentWebhookEvents",
  {
    id: int("id").autoincrement().primaryKey(),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerEventId: varchar("providerEventId", { length: 160 }).notNull(),
    idempotencyKey: varchar("idempotencyKey", { length: 160 }).notNull(),
    eventType: varchar("eventType", { length: 80 }).notNull(),
    resourceId: varchar("resourceId", { length: 160 }).notNull(),
    status: mysqlEnum("status", [
      "received",
      "pending_link",
      "processed",
      "ignored",
      "failed",
    ])
      .default("received")
      .notNull(),
    payloadHash: varchar("payloadHash", { length: 64 }).notNull(),
    payload: text("payload"),
    requestId: varchar("requestId", { length: 160 }),
    errorMessage: varchar("errorMessage", { length: 255 }),
    receivedAt: timestamp("receivedAt").defaultNow().notNull(),
    processedAt: timestamp("processedAt"),
  },
  table => [
    uniqueIndex("paymentWebhookEvents_provider_event_uq").on(
      table.provider,
      table.providerEventId
    ),
    uniqueIndex("paymentWebhookEvents_idempotency_uq").on(
      table.provider,
      table.idempotencyKey
    ),
  ]
);
export type PaymentWebhookEvent = typeof paymentWebhookEvents.$inferSelect;
export type InsertPaymentWebhookEvent =
  typeof paymentWebhookEvents.$inferInsert;

export const subscriptionAuditEvents = mysqlTable(
  "subscriptionAuditEvents",
  {
    id: int("id").autoincrement().primaryKey(),
    subscriptionId: int("subscriptionId").references(() => subscriptions.id),
    customerId: int("customerId")
      .notNull()
      .references(() => customers.id),
    action: varchar("action", { length: 80 }).notNull(),
    fromStatus: varchar("fromStatus", { length: 32 }),
    toStatus: varchar("toStatus", { length: 32 }),
    reason: varchar("reason", { length: 255 }),
    correlationKey: varchar("correlationKey", { length: 160 })
      .notNull()
      .unique(),
    metadata: text("metadata"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("subscriptionAuditEvents_customer_idx").on(table.customerId),
    index("subscriptionAuditEvents_subscription_idx").on(table.subscriptionId),
  ]
);
export type SubscriptionAuditEvent =
  typeof subscriptionAuditEvents.$inferSelect;
export type InsertSubscriptionAuditEvent =
  typeof subscriptionAuditEvents.$inferInsert;

// ─── Change Requests (wijzigverzoeken op vergrendelde velden A/B) ─────────────
export const changeRequests = mysqlTable("changeRequests", {
  id: int("id").autoincrement().primaryKey(),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),
  requestedBy: int("requestedBy")
    .notNull()
    .references(() => users.id),
  fieldCategory: mysqlEnum("fieldCategory", ["A", "B"]).notNull(), // A=systeemdata, B=gevalideerde data
  fieldName: varchar("fieldName", { length: 100 }).notNull(),
  currentValue: text("currentValue"),
  proposedValue: text("proposedValue"),
  note: text("note"),
  status: mysqlEnum("status", ["open", "approved", "rejected"])
    .default("open")
    .notNull(),
  reviewedBy: int("reviewedBy").references(() => users.id),
  reviewedAt: timestamp("reviewedAt"),
  reviewNote: text("reviewNote"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ChangeRequest = typeof changeRequests.$inferSelect;
export type InsertChangeRequest = typeof changeRequests.$inferInsert;

// ─── Audit Log (wie deed wat, wanneer) ────────────────────────────────────────
export const auditLog = mysqlTable("auditLog", {
  id: int("id").autoincrement().primaryKey(),
  actorUserId: int("actorUserId").references(() => users.id),
  action: varchar("action", { length: 64 }).notNull(), // e.g. "property.create", "member.confirm", "field.update", "passport.merge"
  entityType: varchar("entityType", { length: 64 }).notNull(), // e.g. "property", "propertyMember", "user", "document"
  entityId: int("entityId"),
  previousValue: text("previousValue"), // JSON snapshot
  newValue: text("newValue"), // JSON snapshot
  ipAddress: varchar("ipAddress", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AuditLog = typeof auditLog.$inferSelect;
export type InsertAuditLog = typeof auditLog.$inferInsert;

// ─── User Profile (persoonsgebonden dossierlaag — stub voor 1.x) ──────────────
export const userProfile = mysqlTable("userProfile", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id)
    .unique(),
  phone: varchar("phone", { length: 30 }),
  preferredContact: mysqlEnum("preferredContact", [
    "email",
    "phone",
    "none",
  ]).default("email"),
  marketingOptIn: boolean("marketingOptIn").default(false).notNull(),
  birthYear: int("birthYear"),
  preferredContactTime: varchar("preferredContactTime", { length: 100 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type UserProfile = typeof userProfile.$inferSelect;
export type InsertUserProfile = typeof userProfile.$inferInsert;

// ─── Consents (toestemmingen voor data delen — stub voor 1.x) ─────────────────
export const consents = mysqlTable("consents", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  consentType: varchar("consentType", { length: 64 }).notNull(), // e.g. "data_sharing", "marketing", "ai_processing"
  granted: boolean("granted").default(false).notNull(),
  grantedAt: timestamp("grantedAt"),
  revokedAt: timestamp("revokedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Consent = typeof consents.$inferSelect;
export type InsertConsent = typeof consents.$inferInsert;

// ─── Privacy requests (AVG/DSR) ─────────────────────────────────────────────
// Minimal case metadata only. Raw documents, storage keys and audit snapshots do
// not belong in this register. Erasure stays blocked until object-byte deletion
// is independently provider-attested.
export const privacyRequests = mysqlTable(
  "privacyRequests",
  {
    id: int("id").autoincrement().primaryKey(),
    requesterUserId: int("requesterUserId")
      .notNull()
      .references(() => users.id),
    kind: mysqlEnum("kind", [
      "access",
      "rectification",
      "restriction",
      "portability",
      "account_stop",
      "erasure",
    ]).notNull(),
    status: mysqlEnum("status", [
      "submitted",
      "identity_verified",
      "in_review",
      "blocked_storage",
      "completed",
      "rejected",
      "cancelled",
    ])
      .default("submitted")
      .notNull(),
    requestNote: varchar("requestNote", { length: 500 }),
    resolutionCode: varchar("resolutionCode", { length: 120 }),
    handledByUserId: int("handledByUserId").references(() => users.id),
    verifiedAt: timestamp("verifiedAt"),
    completedAt: timestamp("completedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("privacyRequests_requester_status_idx").on(
      table.requesterUserId,
      table.status,
      table.createdAt
    ),
  ]
);
export type PrivacyRequest = typeof privacyRequests.$inferSelect;

export const privacyRequestEvents = mysqlTable(
  "privacyRequestEvents",
  {
    id: int("id").autoincrement().primaryKey(),
    privacyRequestId: int("privacyRequestId")
      .notNull()
      .references(() => privacyRequests.id),
    actorUserId: int("actorUserId").references(() => users.id),
    eventCode: varchar("eventCode", { length: 120 }).notNull(),
    redactedMetadata: varchar("redactedMetadata", { length: 1000 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("privacyRequestEvents_request_created_idx").on(
      table.privacyRequestId,
      table.createdAt
    ),
  ]
);
export type PrivacyRequestEvent = typeof privacyRequestEvents.$inferSelect;

// ─── Notifications (in-app meldingen — stub voor 1.x) ─────────────────────────
export const notifications = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  title: varchar("title", { length: 200 }).notNull(),
  body: text("body"),
  type: varchar("type", { length: 64 }).default("info").notNull(),
  isRead: boolean("isRead").default(false).notNull(),
  linkUrl: text("linkUrl"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Notification = typeof notifications.$inferSelect;
export type InsertNotification = typeof notifications.$inferInsert;

// ─── Dossier Notes (persoonlijke notities, niet aan één woning gebonden — stub) ─
export const dossierNotes = mysqlTable("dossierNotes", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  propertyId: int("propertyId").references(() => properties.id), // optioneel gekoppeld
  title: varchar("title", { length: 200 }),
  body: text("body"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type DossierNote = typeof dossierNotes.$inferSelect;
export type InsertDossierNote = typeof dossierNotes.$inferInsert;

// ─── Zero Measurement Requests (0-meting aanvragen) ──────────────────────────
export const zeroMeasurementRequests = mysqlTable("zeroMeasurementRequests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId")
    .notNull()
    .references(() => users.id),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),
  phone: varchar("phone", { length: 30 }).notNull(),
  preferredDate: varchar("preferredDate", { length: 30 }).notNull(), // ISO date string
  notes: text("notes"),
  status: mysqlEnum("status", [
    "aangevraagd",
    "capaciteit_in_review",
    "capaciteit_goedgekeurd",
    "capaciteit_afgewezen",
    "beschikbaar_bevestigd",
    "betaalverzoek_verzonden",
    "betaald",
    "ingepland",
    "uitgevoerd",
    "geannuleerd",
  ])
    .default("aangevraagd")
    .notNull(),
  capacityDecision: mysqlEnum("capacityDecision", [
    "pending",
    "approved",
    "rejected",
  ])
    .default("pending")
    .notNull(),
  capacityReviewedAt: timestamp("capacityReviewedAt"),
  capacityReviewedBy: int("capacityReviewedBy").references(() => users.id),
  availabilityConfirmedAt: timestamp("availabilityConfirmedAt"),
  availabilityConfirmedBy: int("availabilityConfirmedBy").references(
    () => users.id
  ),
  orderId: varchar("orderId", { length: 128 }).unique(),
  paymentStatus: mysqlEnum("paymentStatus", [
    "not_requested",
    "requested",
    "paid",
    "failed",
    "refunded",
  ])
    .default("not_requested")
    .notNull(),
  paymentRequestedAt: timestamp("paymentRequestedAt"),
  paymentConfirmedAt: timestamp("paymentConfirmedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ZeroMeasurementRequest =
  typeof zeroMeasurementRequests.$inferSelect;
export type InsertZeroMeasurementRequest =
  typeof zeroMeasurementRequests.$inferInsert;

// ─── Property Data Points (Trojan Horse — centraal datapunt-model) ────────────
// Every piece of property data is stored as an individual data point.
// The existing `properties` columns remain the source of truth for v1.0;
// this table is populated in parallel (sync-on-write) so that Fase 2 can
// migrate the UI to a pure datapunt-renderer without a data migration.
//
// Categories map to WoningPaspoort blokken:
//   identiteit | waarde_financieel | juridisch_omgeving | technisch | verduurzaming
//   dossier | inspectie | onderhoud | ai_analyse
//
// Sources reflect the intake channel:
//   klant | telefoon_intake | ai | foto | comfortabel | specialist | bag | import
//
// Confidence: 0–100 integer (0=onbekend, 50=klant-opgave, 80=foto-analyse, 100=fysiek-geverifieerd)
export const propertyDataPoints = mysqlTable("propertyDataPoints", {
  id: int("id").autoincrement().primaryKey(),
  propertyId: int("propertyId")
    .notNull()
    .references(() => properties.id),

  // ── Classificatie ────────────────────────────────────────────────────────
  category: varchar("category", { length: 64 }).notNull(), // e.g. "technisch"
  component: varchar("component", { length: 100 }).notNull(), // e.g. "heatingSystem"
  label: varchar("label", { length: 200 }), // human-readable label

  // ── Waarde ───────────────────────────────────────────────────────────────
  // Stored as text to support any type (enum value, number, boolean, JSON).
  // Consumers cast to the appropriate type based on component.
  value: text("value"),
  unit: varchar("unit", { length: 30 }), // e.g. "m2", "€", "jaar"

  // ── Herkomst & betrouwbaarheid ────────────────────────────────────────────
  source: mysqlEnum("source", [
    "klant",
    "telefoon_intake",
    "ai",
    "foto",
    "comfortabel",
    "specialist",
    "bag",
    "import",
  ])
    .default("klant")
    .notNull(),
  confidence: int("confidence").default(50).notNull(), // 0–100
  verificationStatus: mysqlEnum("verificationStatus", [
    "unverified",
    "self_reported",
    "photo_verified",
    "physically_verified",
    "ai_inferred",
  ])
    .default("self_reported")
    .notNull(),
  verifiedAt: timestamp("verifiedAt"),
  verifiedBy: int("verifiedBy").references(() => users.id),

  // ── Gekoppelde media ──────────────────────────────────────────────────────
  // JSON arrays of document/photo IDs or URLs
  linkedPhotoIds: text("linkedPhotoIds"), // JSON: number[]
  linkedDocumentIds: text("linkedDocumentIds"), // JSON: number[]

  // ── Onderhoud & risico ────────────────────────────────────────────────────
  maintenanceStatus: mysqlEnum("maintenanceStatus", [
    "goed",
    "aandacht",
    "urgent",
    "onbekend",
  ]).default("onbekend"),
  riskScore: int("riskScore"), // 0–100, null = not assessed
  urgencyScore: int("urgencyScore"), // 0–100, null = not assessed

  // ── AI-annotaties (Fase 2+) ───────────────────────────────────────────────
  aiNotes: text("aiNotes"), // Mati's observations about this data point
  aiFlags: text("aiFlags"), // JSON: { missing: bool, inconsistent: bool, followUpQuestion: string }

  // ── Metadata ─────────────────────────────────────────────────────────────
  createdBy: int("createdBy").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PropertyDataPoint = typeof propertyDataPoints.$inferSelect;
export type InsertPropertyDataPoint = typeof propertyDataPoints.$inferInsert;

// ─── Founding 100 Leads (pilot applicatie-formulier) ────────────────────────────
export const founding100Leads = mysqlTable("founding100Leads", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  phone: varchar("phone", { length: 30 }),
  postalCode: varchar("postalCode", { length: 10 }),
  message: text("message"),
  status: mysqlEnum("status", [
    "new",
    "contacted",
    "qualified",
    "accepted",
    "rejected",
  ])
    .default("new")
    .notNull(),
  customerId: int("customerId").references(() => customers.id),
  decisionBy: int("decisionBy").references(() => users.id),
  decidedAt: timestamp("decidedAt"),
  rejectionReason: text("rejectionReason"),
  privacyAcceptedAt: timestamp("privacyAcceptedAt").notNull(),
  contactConsentAt: timestamp("contactConsentAt").notNull(),
  marketingOptIn: boolean("marketingOptIn").default(false).notNull(),
  utmSource: varchar("utmSource", { length: 200 }),
  utmMedium: varchar("utmMedium", { length: 200 }),
  utmCampaign: varchar("utmCampaign", { length: 200 }),
  utmTerm: varchar("utmTerm", { length: 200 }),
  utmContent: varchar("utmContent", { length: 200 }),
  referrer: text("referrer"),
  landingPath: varchar("landingPath", { length: 500 }),
  confirmationEmailSentAt: timestamp("confirmationEmailSentAt"),
  internalNotificationSentAt: timestamp("internalNotificationSentAt"),
  notificationError: text("notificationError"),
  invitationLastSentAt: timestamp("invitationLastSentAt"),
  invitationError: text("invitationError"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Founding100Lead = typeof founding100Leads.$inferSelect;
export type InsertFounding100Lead = typeof founding100Leads.$inferInsert;

// ─── Public revocation requests ───────────────────────────────────────────────
// Publicly submitted legal requests are kept separate from marketing leads.
// No account, subscription, payment or customer record is created here.
export const revocationRequests = mysqlTable("revocationRequests", {
  id: int("id").autoincrement().primaryKey(),
  reference: varchar("reference", { length: 40 }).notNull().unique(),
  dedupeKey: varchar("dedupeKey", { length: 450 }).notNull().unique(),
  name: varchar("name", { length: 200 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  contractReference: varchar("contractReference", { length: 100 }).notNull(),
  reason: text("reason"),
  receivedAt: timestamp("receivedAt").notNull(),
  status: mysqlEnum("status", [
    "received",
    "in_review",
    "completed",
    "rejected",
  ])
    .default("received")
    .notNull(),
  emailStatus: mysqlEnum("emailStatus", [
    "not_sent",
    "pending",
    "sent",
    "failed",
    "mocked",
  ])
    .default("not_sent")
    .notNull(),
  emailSentAt: timestamp("emailSentAt"),
  emailError: varchar("emailError", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type RevocationRequest = typeof revocationRequests.$inferSelect;
export type InsertRevocationRequest = typeof revocationRequests.$inferInsert;

// ─── Intelligent Invoercentrum — isolated concept/evidence layer ──────────────
// These tables are deliberately not customer-facing and do not create accounts,
// memberships or active properties. Publication into the active passport model
// requires a separate, future release gate.
export const sourceImports = mysqlTable(
  "sourceImports",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    sourceSystem: varchar("sourceSystem", { length: 100 }).notNull(),
    sourceAccount: varchar("sourceAccount", { length: 160 }).notNull(),
    externalRecordId: varchar("externalRecordId", { length: 160 }).notNull(),
    sourceVersion: varchar("sourceVersion", { length: 80 }).notNull(),
    sourceLineageKey: varchar("sourceLineageKey", { length: 320 }).notNull(),
    offerNumber: varchar("offerNumber", { length: 160 }).notNull(),
    acceptanceMethod: varchar("acceptanceMethod", { length: 160 }).notNull(),
    acceptedAt: timestamp("acceptedAt").notNull(),
    sourceIntegrityStatus: mysqlEnum("sourceIntegrityStatus", [
      "synthetic_only",
    ])
      .default("synthetic_only")
      .notNull(),
    worksiteStatus: mysqlEnum("worksiteStatus", [
      "synthetic_verified",
      "unbound_review_required",
    ]).notNull(),
    status: mysqlEnum("status", [
      "unbound_review_required",
      "processed_to_draft",
      "rejected",
    ]).notNull(),
    payloadHash: varchar("payloadHash", { length: 128 }).notNull(),
    metadata: text("metadata"),
    // Normal UI activity retains a user id. Automated synthetic verification
    // deliberately creates no user account and uses this technical actor label.
    createdBy: int("createdBy").references(() => users.id),
    actorLabel: varchar("actorLabel", { length: 120 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("sourceImports_idempotency_unique").on(
      table.sourceSystem,
      table.sourceAccount,
      table.externalRecordId,
      table.sourceVersion
    ),
  ]
);
export type SourceImport = typeof sourceImports.$inferSelect;
export type InsertSourceImport = typeof sourceImports.$inferInsert;

export const passportDrafts = mysqlTable("passportDrafts", {
  id: int("id").autoincrement().primaryKey(),
  sourceImportId: int("sourceImportId").references(() => sourceImports.id),
  testBatchKey: varchar("testBatchKey", { length: 120 }),
  draftKey: varchar("draftKey", { length: 120 }).notNull().unique(),
  sourceSummary: varchar("sourceSummary", { length: 255 }).notNull(),
  status: mysqlEnum("status", [
    "concept",
    "review_nodig",
    "accepted_for_concept",
    "rejected",
    "published",
    "draft_inactive",
  ])
    .default("concept")
    .notNull(),
  // Address fields are nullable by design: an unlinked concept is valid staging data.
  street: varchar("street", { length: 200 }),
  houseNumber: varchar("houseNumber", { length: 20 }),
  addition: varchar("addition", { length: 20 }),
  houseLetter: varchar("houseLetter", { length: 5 }),
  postalCode: varchar("postalCode", { length: 10 }),
  city: varchar("city", { length: 100 }),
  normalizedAddressKey: varchar("normalizedAddressKey", { length: 64 }),
  candidatePropertyId: int("candidatePropertyId"),
  matchStatus: mysqlEnum("matchStatus", ["unmatched", "exact", "conflict"])
    .default("unmatched")
    .notNull(),
  privacyStatus: mysqlEnum("privacyStatus", ["inactief"])
    .default("inactief")
    .notNull(),
  customerLinkStatus: mysqlEnum("customerLinkStatus", ["none"])
    .default("none")
    .notNull(),
  createdBy: int("createdBy").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type PassportDraft = typeof passportDrafts.$inferSelect;
export type InsertPassportDraft = typeof passportDrafts.$inferInsert;

export const evidenceRecords = mysqlTable(
  "evidenceRecords",
  {
    id: int("id").autoincrement().primaryKey(),
    sourceImportId: int("sourceImportId").references(() => sourceImports.id),
    testBatchKey: varchar("testBatchKey", { length: 120 }),
    passportDraftId: int("passportDraftId")
      .notNull()
      .references(() => passportDrafts.id),
    evidenceType: mysqlEnum("evidenceType", [
      "moneybird_offer",
      "document",
      "photo",
      "video",
      "manual",
      "partner_batch",
      "public_data",
    ]).notNull(),
    sourceSystem: varchar("sourceSystem", { length: 100 }).notNull(),
    sourceAccount: varchar("sourceAccount", { length: 160 }).notNull(),
    externalRecordId: varchar("externalRecordId", { length: 160 }).notNull(),
    sourceVersion: varchar("sourceVersion", { length: 80 }).notNull(),
    originalName: varchar("originalName", { length: 255 }),
    mimeType: varchar("mimeType", { length: 120 }),
    sizeBytes: int("sizeBytes"),
    checksum: varchar("checksum", { length: 128 }),
    checksumAlgorithm: varchar("checksumAlgorithm", { length: 32 }),
    // Stable lineage per synthetic draft + file name; a changed SHA-256 becomes a new version.
    evidenceLineageKey: varchar("evidenceLineageKey", { length: 128 }),
    // Opaque private object reference. This key is never returned by the dashboard API.
    storageKey: varchar("storageKey", { length: 512 }),
    storageProvider: varchar("storageProvider", { length: 64 }),
    evidenceLocation: text("evidenceLocation"),
    metadata: text("metadata"),
    status: mysqlEnum("status", [
      "ontvangen",
      "gecontroleerd",
      "uitgelezen",
      "review_nodig",
      "goedgekeurd_voor_concept",
      "afgekeurd",
    ])
      .default("ontvangen")
      .notNull(),
    importedAt: timestamp("importedAt").defaultNow().notNull(),
    createdBy: int("createdBy").references(() => users.id),
    reviewerId: int("reviewerId").references(() => users.id),
    reviewedAt: timestamp("reviewedAt"),
    reviewerNote: text("reviewerNote"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    // Exact same bytes cannot enter the same synthetic batch twice.
    uniqueIndex("evidenceRecords_batch_checksum_unique").on(
      table.testBatchKey,
      table.checksum
    ),
    // New bytes under the same evidence lineage create a numbered version, never overwrite.
    uniqueIndex("evidenceRecords_lineage_version_unique").on(
      table.testBatchKey,
      table.evidenceLineageKey,
      table.sourceVersion
    ),
  ]
);
export type EvidenceRecord = typeof evidenceRecords.$inferSelect;
export type InsertEvidenceRecord = typeof evidenceRecords.$inferInsert;

// ─── Sprint 3 — isolated synthetic video intake ─────────────────────────────
// Video is a private, resumable source artifact. It never creates or updates
// an active property, user, customer or public passport record.
export const videoSessions = mysqlTable(
  "videoSessions",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    passportDraftId: int("passportDraftId")
      .notNull()
      .references(() => passportDrafts.id),
    sessionKey: varchar("sessionKey", { length: 128 }).notNull().unique(),
    fixtureId: varchar("fixtureId", { length: 120 }).notNull(),
    originalName: varchar("originalName", { length: 255 }).notNull(),
    declaredMimeType: varchar("declaredMimeType", { length: 120 }).notNull(),
    expectedBytes: int("expectedBytes").notNull(),
    expectedChunks: int("expectedChunks").notNull(),
    receivedBytes: int("receivedBytes").default(0).notNull(),
    receivedChunks: int("receivedChunks").default(0).notNull(),
    manifestChecksum: varchar("manifestChecksum", { length: 128 }),
    finalEvidenceId: int("finalEvidenceId").references(
      () => evidenceRecords.id
    ),
    checksumAlgorithm: varchar("checksumAlgorithm", { length: 32 })
      .default("sha256")
      .notNull(),
    status: mysqlEnum("status", [
      "created",
      "uploading",
      "ready_for_finalize",
      "transcription_unavailable",
      "review_nodig",
      "failed",
      "cancelled",
    ])
      .default("created")
      .notNull(),
    transcriptionStatus: mysqlEnum("transcriptionStatus", [
      "pending",
      "transcription_unavailable",
    ])
      .default("pending")
      .notNull(),
    failureCode: varchar("failureCode", { length: 120 }),
    createdBy: int("createdBy").references(() => users.id),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
    finalizedAt: timestamp("finalizedAt"),
  },
  table => [
    uniqueIndex("videoSessions_batch_session_unique").on(
      table.testBatchKey,
      table.sessionKey
    ),
  ]
);
export type VideoSession = typeof videoSessions.$inferSelect;
export type InsertVideoSession = typeof videoSessions.$inferInsert;

export const videoChunks = mysqlTable(
  "videoChunks",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    videoSessionId: int("videoSessionId")
      .notNull()
      .references(() => videoSessions.id),
    chunkIndex: int("chunkIndex").notNull(),
    sizeBytes: int("sizeBytes").notNull(),
    checksum: varchar("checksum", { length: 128 }).notNull(),
    checksumAlgorithm: varchar("checksumAlgorithm", { length: 32 })
      .default("sha256")
      .notNull(),
    storageKey: varchar("storageKey", { length: 512 }).notNull(),
    storageProvider: varchar("storageProvider", { length: 64 })
      .default("forge_private_object")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("videoChunks_session_index_unique").on(
      table.videoSessionId,
      table.chunkIndex
    ),
  ]
);
export type VideoChunk = typeof videoChunks.$inferSelect;
export type InsertVideoChunk = typeof videoChunks.$inferInsert;

// A job record makes an unavailable transcript explicit and auditable. Sprint 3
// deliberately never invokes an external transcription engine.
export const videoProcessingJobs = mysqlTable(
  "videoProcessingJobs",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    videoSessionId: int("videoSessionId")
      .notNull()
      .references(() => videoSessions.id),
    evidenceId: int("evidenceId")
      .notNull()
      .references(() => evidenceRecords.id),
    jobType: mysqlEnum("jobType", ["transcription"])
      .default("transcription")
      .notNull(),
    inputChecksum: varchar("inputChecksum", { length: 128 }).notNull(),
    status: mysqlEnum("status", [
      "queued",
      "transcription_unavailable",
      "failed_terminal",
    ])
      .default("queued")
      .notNull(),
    attemptCount: int("attemptCount").default(0).notNull(),
    failureCode: varchar("failureCode", { length: 120 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
    finishedAt: timestamp("finishedAt"),
  },
  table => [
    uniqueIndex("videoProcessingJobs_evidence_checksum_unique").on(
      table.evidenceId,
      table.jobType,
      table.inputChecksum
    ),
  ]
);
export type VideoProcessingJob = typeof videoProcessingJobs.$inferSelect;
export type InsertVideoProcessingJob = typeof videoProcessingJobs.$inferInsert;

export const videoTimelineProposals = mysqlTable(
  "videoTimelineProposals",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    videoSessionId: int("videoSessionId")
      .notNull()
      .references(() => videoSessions.id),
    evidenceId: int("evidenceId")
      .notNull()
      .references(() => evidenceRecords.id),
    timestampMs: int("timestampMs").notNull(),
    endTimestampMs: int("endTimestampMs"),
    component: varchar("component", { length: 120 }).notNull(),
    observation: text("observation").notNull(),
    closeupEvidenceId: int("closeupEvidenceId").references(
      () => evidenceRecords.id
    ),
    extractionStatus: mysqlEnum("extractionStatus", [
      "manual_reported",
      "transcription_unavailable",
    ])
      .default("manual_reported")
      .notNull(),
    executionStatus: mysqlEnum("executionStatus", ["not_confirmed"])
      .default("not_confirmed")
      .notNull(),
    reviewStatus: mysqlEnum("reviewStatus", [
      "proposed",
      "accepted",
      "rejected",
      "needs_more_evidence",
    ])
      .default("proposed")
      .notNull(),
    reviewerId: int("reviewerId").references(() => users.id),
    reviewedAt: timestamp("reviewedAt"),
    reviewerNote: text("reviewerNote"),
    createdBy: int("createdBy").references(() => users.id),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("videoTimeline_session_timestamp_component_unique").on(
      table.videoSessionId,
      table.timestampMs,
      table.component
    ),
  ]
);
export type VideoTimelineProposal = typeof videoTimelineProposals.$inferSelect;
export type InsertVideoTimelineProposal =
  typeof videoTimelineProposals.$inferInsert;

export const observationProposals = mysqlTable("observationProposals", {
  id: int("id").autoincrement().primaryKey(),
  testBatchKey: varchar("testBatchKey", { length: 120 }),
  passportDraftId: int("passportDraftId")
    .notNull()
    .references(() => passportDrafts.id),
  evidenceId: int("evidenceId")
    .notNull()
    .references(() => evidenceRecords.id),
  component: varchar("component", { length: 120 }).notNull(),
  observationType: varchar("observationType", { length: 120 }).notNull(),
  rawObservation: text("rawObservation").notNull(),
  extractedValue: text("extractedValue"),
  unit: varchar("unit", { length: 30 }),
  evidenceLocation: varchar("evidenceLocation", { length: 255 }).notNull(),
  verificationStatus: mysqlEnum("verificationStatus", [
    "unverified",
    "reported",
    "source_verified",
    "physically_verified",
    "disputed",
    "rejected",
  ])
    .default("unverified")
    .notNull(),
  workStatus: mysqlEnum("workStatus", [
    "offered",
    "accepted",
    "scheduled",
    "in_progress",
    "completed_verified",
    "unknown",
    "disputed",
  ])
    .default("unknown")
    .notNull(),
  executionStatus: mysqlEnum("executionStatus", ["not_confirmed", "confirmed"])
    .default("not_confirmed")
    .notNull(),
  confidence: int("confidence").default(50).notNull(),
  validFrom: timestamp("validFrom"),
  retentionClass: varchar("retentionClass", { length: 80 })
    .default("concept_standard")
    .notNull(),
  personalDataClass: varchar("personalDataClass", { length: 80 })
    .default("none")
    .notNull(),
  accessPolicy: varchar("accessPolicy", { length: 80 })
    .default("admin_only")
    .notNull(),
  reviewStatus: mysqlEnum("reviewStatus", [
    "proposed",
    "accepted",
    "corrected",
    "rejected",
    "needs_more_evidence",
    "conflict",
  ])
    .default("proposed")
    .notNull(),
  reviewerId: int("reviewerId").references(() => users.id),
  reviewedAt: timestamp("reviewedAt"),
  reviewerNote: text("reviewerNote"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type ObservationProposal = typeof observationProposals.$inferSelect;
export type InsertObservationProposal =
  typeof observationProposals.$inferInsert;

// ─── Sprint 4 — isolated resumable synthetic batch processing ───────────────
// These operational tables orchestrate only the fixed synthetic test corpus.
// They deliberately remain outside the active customer/property/passport model.
export const syntheticImportBatches = mysqlTable("syntheticImportBatches", {
  id: int("id").autoincrement().primaryKey(),
  testBatchKey: varchar("testBatchKey", { length: 120 }).notNull().unique(),
  expectedRecordCount: int("expectedRecordCount").notNull(),
  checkpointCursor: int("checkpointCursor").default(0).notNull(),
  resumeCount: int("resumeCount").default(0).notNull(),
  state: mysqlEnum("state", [
    "created",
    "running",
    "interrupted",
    "completed",
    "failed",
  ])
    .default("created")
    .notNull(),
  startedAt: timestamp("startedAt"),
  interruptedAt: timestamp("interruptedAt"),
  finishedAt: timestamp("finishedAt"),
  elapsedMs: int("elapsedMs").default(0).notNull(),
  createdBy: int("createdBy").references(() => users.id),
  actorLabel: varchar("actorLabel", { length: 120 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type SyntheticImportBatch = typeof syntheticImportBatches.$inferSelect;
export type InsertSyntheticImportBatch =
  typeof syntheticImportBatches.$inferInsert;

export const syntheticImportRecords = mysqlTable(
  "syntheticImportRecords",
  {
    id: int("id").autoincrement().primaryKey(),
    batchId: int("batchId")
      .notNull()
      .references(() => syntheticImportBatches.id),
    recordKey: varchar("recordKey", { length: 120 }).notNull(),
    sourceReference: varchar("sourceReference", { length: 160 }).notNull(),
    sourceVersion: varchar("sourceVersion", { length: 80 }).notNull(),
    sourceKind: mysqlEnum("sourceKind", [
      "moneybird_offer",
      "photo_report",
      "pdf_report",
      "inspection_result",
      "video_observation",
      "video_transcript_unavailable",
      "address_conflict",
      "missing_address",
      "invalid_source",
      "technical_retry",
    ]).notNull(),
    payloadHash: varchar("payloadHash", { length: 128 }).notNull(),
    expectedDisposition: mysqlEnum("expectedDisposition", [
      "process",
      "duplicate",
      "review",
      "reject",
      "retry_then_process",
    ]).notNull(),
    outcome: mysqlEnum("outcome", [
      "pending",
      "processed",
      "duplicate",
      "review_required",
      "rejected",
      "retry_required",
      "technical_failed",
    ])
      .default("pending")
      .notNull(),
    reasonCode: varchar("reasonCode", { length: 120 }),
    attemptCount: int("attemptCount").default(0).notNull(),
    sourceImportId: int("sourceImportId").references(() => sourceImports.id),
    passportDraftId: int("passportDraftId").references(() => passportDrafts.id),
    evidenceId: int("evidenceId").references(() => evidenceRecords.id),
    processedAt: timestamp("processedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("syntheticImportRecords_batch_record_unique").on(
      table.batchId,
      table.recordKey
    ),
  ]
);
export type SyntheticImportRecord = typeof syntheticImportRecords.$inferSelect;
export type InsertSyntheticImportRecord =
  typeof syntheticImportRecords.$inferInsert;

export const syntheticImportExceptions = mysqlTable(
  "syntheticImportExceptions",
  {
    id: int("id").autoincrement().primaryKey(),
    batchId: int("batchId")
      .notNull()
      .references(() => syntheticImportBatches.id),
    recordId: int("recordId")
      .notNull()
      .references(() => syntheticImportRecords.id),
    category: mysqlEnum("category", [
      "address_conflict",
      "missing_address",
      "invalid_source",
      "technical_retry",
    ]).notNull(),
    status: mysqlEnum("status", [
      "open_review",
      "retry_required",
      "resolved",
      "rejected",
    ]).notNull(),
    reason: varchar("reason", { length: 500 }).notNull(),
    retryable: boolean("retryable").default(false).notNull(),
    reviewerId: int("reviewerId").references(() => users.id),
    reviewedAt: timestamp("reviewedAt"),
    reviewerNote: text("reviewerNote"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("syntheticImportExceptions_record_category_unique").on(
      table.recordId,
      table.category
    ),
  ]
);
export type SyntheticImportException =
  typeof syntheticImportExceptions.$inferSelect;
export type InsertSyntheticImportException =
  typeof syntheticImportExceptions.$inferInsert;

// ─── Sprint 5 — durable, isolated synthetic queue ───────────────────────────
// Queue entities are an operational test plane. They are not tenant/customer
// data, cannot publish to properties and only accept the server-side 5k corpus.
export const syntheticQueueJobs = mysqlTable(
  "syntheticQueueJobs",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull().unique(),
    jobKey: varchar("jobKey", { length: 160 }).notNull().unique(),
    tenantKey: varchar("tenantKey", { length: 120 }).notNull(),
    fixtureSetVersion: varchar("fixtureSetVersion", { length: 120 }).notNull(),
    manifestHash: varchar("manifestHash", { length: 128 }).notNull(),
    expectedRecordCount: int("expectedRecordCount").notNull(),
    configuredConcurrency: int("configuredConcurrency").notNull(),
    maxAttempts: int("maxAttempts").notNull(),
    state: mysqlEnum("state", [
      "created",
      "running",
      "draining",
      "completed",
      "failed",
      "cancelled",
    ])
      .default("created")
      .notNull(),
    checkpointCursor: int("checkpointCursor").default(0).notNull(),
    terminalCount: int("terminalCount").default(0).notNull(),
    peakActiveWorkers: int("peakActiveWorkers").default(0).notNull(),
    peakHeapBytes: int("peakHeapBytes").default(0).notNull(),
    retryCount: int("retryCount").default(0).notNull(),
    deadLetterCount: int("deadLetterCount").default(0).notNull(),
    recoveredLeaseCount: int("recoveredLeaseCount").default(0).notNull(),
    resetGeneration: int("resetGeneration").default(0).notNull(),
    createdBy: int("createdBy").references(() => users.id),
    actorLabel: varchar("actorLabel", { length: 120 }).notNull(),
    startedAt: timestamp("startedAt"),
    lastHeartbeatAt: timestamp("lastHeartbeatAt"),
    finishedAt: timestamp("finishedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("syntheticQueueJobs_tenant_state_idx").on(
      table.tenantKey,
      table.state
    ),
  ]
);
export type SyntheticQueueJob = typeof syntheticQueueJobs.$inferSelect;
export type InsertSyntheticQueueJob = typeof syntheticQueueJobs.$inferInsert;

export const syntheticQueueItems = mysqlTable(
  "syntheticQueueItems",
  {
    id: int("id").autoincrement().primaryKey(),
    jobId: int("jobId")
      .notNull()
      .references(() => syntheticQueueJobs.id),
    ordinal: int("ordinal").notNull(),
    recordKey: varchar("recordKey", { length: 120 }).notNull(),
    sourceReference: varchar("sourceReference", { length: 160 }).notNull(),
    sourceVersion: varchar("sourceVersion", { length: 80 }).notNull(),
    sourceKind: varchar("sourceKind", { length: 120 }).notNull(),
    idempotencyKey: varchar("idempotencyKey", { length: 320 }).notNull(),
    payloadHash: varchar("payloadHash", { length: 128 }).notNull(),
    expectedDisposition: mysqlEnum("expectedDisposition", [
      "process",
      "duplicate",
      "review",
      "reject",
      "retry_then_process",
      "dead_letter",
    ]).notNull(),
    status: mysqlEnum("status", [
      "ready",
      "leased",
      "retry_wait",
      "processed",
      "duplicate",
      "review_required",
      "rejected",
      "dead_letter",
    ])
      .default("ready")
      .notNull(),
    attemptCount: int("attemptCount").default(0).notNull(),
    maxAttempts: int("maxAttempts").notNull(),
    nextAttemptAt: timestamp("nextAttemptAt"),
    leaseToken: varchar("leaseToken", { length: 128 }),
    leaseOwner: varchar("leaseOwner", { length: 120 }),
    leaseExpiresAt: timestamp("leaseExpiresAt"),
    claimGeneration: int("claimGeneration").default(0).notNull(),
    lastErrorCode: varchar("lastErrorCode", { length: 120 }),
    lastErrorHash: varchar("lastErrorHash", { length: 128 }),
    sourceImportId: int("sourceImportId").references(() => sourceImports.id),
    passportDraftId: int("passportDraftId").references(() => passportDrafts.id),
    evidenceId: int("evidenceId").references(() => evidenceRecords.id),
    terminalAt: timestamp("terminalAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("syntheticQueueItems_job_record_unique").on(
      table.jobId,
      table.recordKey
    ),
    uniqueIndex("syntheticQueueItems_job_idempotency_unique").on(
      table.jobId,
      table.idempotencyKey
    ),
    index("syntheticQueueItems_due_claim_idx").on(
      table.jobId,
      table.status,
      table.nextAttemptAt,
      table.id
    ),
    index("syntheticQueueItems_lease_expiry_idx").on(
      table.jobId,
      table.leaseExpiresAt
    ),
    index("syntheticQueueItems_ordinal_idx").on(table.jobId, table.ordinal),
  ]
);
export type SyntheticQueueItem = typeof syntheticQueueItems.$inferSelect;
export type InsertSyntheticQueueItem = typeof syntheticQueueItems.$inferInsert;

// Attempt records are append-only observability. They store only allowlisted
// status/error codes and a hash; raw payloads and errors are never persisted.
export const syntheticQueueAttempts = mysqlTable(
  "syntheticQueueAttempts",
  {
    id: int("id").autoincrement().primaryKey(),
    jobId: int("jobId")
      .notNull()
      .references(() => syntheticQueueJobs.id),
    queueItemId: int("queueItemId")
      .notNull()
      .references(() => syntheticQueueItems.id),
    attemptNumber: int("attemptNumber").notNull(),
    claimGeneration: int("claimGeneration").notNull(),
    workerId: varchar("workerId", { length: 120 }).notNull(),
    outcome: mysqlEnum("outcome", [
      "claimed",
      "processed",
      "duplicate",
      "review_required",
      "rejected",
      "retry_scheduled",
      "dead_letter",
      "lease_recovered",
    ]).notNull(),
    errorCode: varchar("errorCode", { length: 120 }),
    errorHash: varchar("errorHash", { length: 128 }),
    durationMs: int("durationMs"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("syntheticQueueAttempts_item_attempt_claim_unique").on(
      table.queueItemId,
      table.attemptNumber,
      table.claimGeneration,
      table.outcome
    ),
    index("syntheticQueueAttempts_job_outcome_idx").on(
      table.jobId,
      table.outcome
    ),
  ]
);
export type SyntheticQueueAttempt = typeof syntheticQueueAttempts.$inferSelect;
export type InsertSyntheticQueueAttempt =
  typeof syntheticQueueAttempts.$inferInsert;

export const syntheticQueueDeadLetters = mysqlTable(
  "syntheticQueueDeadLetters",
  {
    id: int("id").autoincrement().primaryKey(),
    jobId: int("jobId")
      .notNull()
      .references(() => syntheticQueueJobs.id),
    queueItemId: int("queueItemId")
      .notNull()
      .references(() => syntheticQueueItems.id),
    recordKey: varchar("recordKey", { length: 120 }).notNull(),
    idempotencyKey: varchar("idempotencyKey", { length: 320 }).notNull(),
    payloadHash: varchar("payloadHash", { length: 128 }).notNull(),
    finalAttemptCount: int("finalAttemptCount").notNull(),
    failureCode: varchar("failureCode", { length: 120 }).notNull(),
    failureHash: varchar("failureHash", { length: 128 }).notNull(),
    reviewStatus: mysqlEnum("reviewStatus", ["open", "replayed", "rejected"])
      .default("open")
      .notNull(),
    reviewedBy: int("reviewedBy").references(() => users.id),
    reviewedAt: timestamp("reviewedAt"),
    reviewerNote: text("reviewerNote"),
    deadLetteredAt: timestamp("deadLetteredAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("syntheticQueueDeadLetters_item_unique").on(table.queueItemId),
    index("syntheticQueueDeadLetters_job_review_idx").on(
      table.jobId,
      table.reviewStatus
    ),
  ]
);
export type SyntheticQueueDeadLetter =
  typeof syntheticQueueDeadLetters.$inferSelect;
export type InsertSyntheticQueueDeadLetter =
  typeof syntheticQueueDeadLetters.$inferInsert;

// ─── Sprint 6 — synthetic partner intake contract ────────────────────────────
// This is a separate, tenant-scoped staging plane. It deliberately has no FK to
// properties, customers, propertyMembers, documents or active passports.
export const partnerOrganizations = mysqlTable(
  "partnerOrganizations",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    tenantKey: varchar("tenantKey", { length: 120 }).notNull(),
    organizationId: varchar("organizationId", { length: 120 }).notNull(),
    displayName: varchar("displayName", { length: 200 }).notNull(),
    status: mysqlEnum("status", ["active", "revoked"])
      .default("active")
      .notNull(),
    allowedChannels: text("allowedChannels").notNull(),
    allowedPurposes: text("allowedPurposes").notNull(),
    retentionMaxDays: int("retentionMaxDays").default(30).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("partnerOrganizations_tenant_org_unique").on(
      table.tenantKey,
      table.organizationId
    ),
    uniqueIndex("s6_partnerOrganizations_identity_unique").on(
      table.id,
      table.tenantKey,
      table.testBatchKey
    ),
  ]
);
export type PartnerOrganization = typeof partnerOrganizations.$inferSelect;

export const partnerApiCredentials = mysqlTable(
  "partnerApiCredentials",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    partnerOrganizationId: int("partnerOrganizationId")
      .notNull()
      .references(() => partnerOrganizations.id),
    tenantKey: varchar("tenantKey", { length: 120 }).notNull(),
    keyId: varchar("keyId", { length: 80 }).notNull().unique(),
    secretHash: varchar("secretHash", { length: 255 }).notNull(),
    scopes: text("scopes").notNull(),
    requestLimitPerMinute: int("requestLimitPerMinute").default(20).notNull(),
    rowLimitPerDay: int("rowLimitPerDay").default(100).notNull(),
    windowStartedAt: timestamp("windowStartedAt"),
    requestCount: int("requestCount").default(0).notNull(),
    dayStartedAt: timestamp("dayStartedAt"),
    rowCount: int("rowCount").default(0).notNull(),
    lastUsedAt: timestamp("lastUsedAt"),
    expiresAt: timestamp("expiresAt"),
    revokedAt: timestamp("revokedAt"),
    revokedReason: varchar("revokedReason", { length: 160 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("partnerApiCredentials_tenant_org_idx").on(
      table.tenantKey,
      table.partnerOrganizationId
    ),
    foreignKey({
      name: "s6_credential_org_tenant_batch_fk",
      columns: [
        table.partnerOrganizationId,
        table.tenantKey,
        table.testBatchKey,
      ],
      foreignColumns: [
        partnerOrganizations.id,
        partnerOrganizations.tenantKey,
        partnerOrganizations.testBatchKey,
      ],
    }),
  ]
);
export type PartnerApiCredential = typeof partnerApiCredentials.$inferSelect;

export const partnerSubmissions = mysqlTable(
  "partnerSubmissions",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    receiptKey: varchar("receiptKey", { length: 120 }).notNull().unique(),
    tenantKey: varchar("tenantKey", { length: 120 }).notNull(),
    partnerOrganizationId: int("partnerOrganizationId")
      .notNull()
      .references(() => partnerOrganizations.id),
    credentialId: int("credentialId").references(
      () => partnerApiCredentials.id
    ),
    contractVersion: varchar("contractVersion", { length: 80 }).notNull(),
    channel: mysqlEnum("channel", [
      "csv",
      "json",
      "api_json",
      "api_csv",
    ]).notNull(),
    idempotencyHash: varchar("idempotencyHash", { length: 128 }).notNull(),
    payloadHash: varchar("payloadHash", { length: 128 }).notNull(),
    canonicalPayload: text("canonicalPayload").notNull(),
    purpose: varchar("purpose", { length: 80 }).notNull(),
    allowedFieldsSnapshot: text("allowedFieldsSnapshot").notNull(),
    retentionUntil: timestamp("retentionUntil").notNull(),
    status: mysqlEnum("status", [
      "queued",
      "processing",
      "accepted_for_review",
      "review_required",
      "rejected",
      "duplicate",
      "failed",
    ])
      .default("queued")
      .notNull(),
    sourceDocumentId: varchar("sourceDocumentId", { length: 160 }).notNull(),
    sourceDocumentVersion: varchar("sourceDocumentVersion", {
      length: 80,
    }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    processedAt: timestamp("processedAt"),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("partnerSubmissions_tenant_org_idempotency_unique").on(
      table.tenantKey,
      table.partnerOrganizationId,
      table.idempotencyHash
    ),
    index("partnerSubmissions_tenant_org_created_idx").on(
      table.tenantKey,
      table.partnerOrganizationId,
      table.createdAt
    ),
    foreignKey({
      name: "s6_submission_org_tenant_batch_fk",
      columns: [
        table.partnerOrganizationId,
        table.tenantKey,
        table.testBatchKey,
      ],
      foreignColumns: [
        partnerOrganizations.id,
        partnerOrganizations.tenantKey,
        partnerOrganizations.testBatchKey,
      ],
    }),
  ]
);
export type PartnerSubmission = typeof partnerSubmissions.$inferSelect;

export const partnerSourceDocuments = mysqlTable(
  "partnerSourceDocuments",
  {
    id: int("id").autoincrement().primaryKey(),
    submissionId: int("submissionId")
      .notNull()
      .references(() => partnerSubmissions.id),
    tenantKey: varchar("tenantKey", { length: 120 }).notNull(),
    partnerOrganizationId: int("partnerOrganizationId")
      .notNull()
      .references(() => partnerOrganizations.id),
    sourceSystem: varchar("sourceSystem", { length: 120 }).notNull(),
    sourceAccountId: varchar("sourceAccountId", { length: 160 }).notNull(),
    sourceDocumentId: varchar("sourceDocumentId", { length: 160 }).notNull(),
    sourceDocumentVersion: varchar("sourceDocumentVersion", {
      length: 80,
    }).notNull(),
    documentType: mysqlEnum("documentType", [
      "offer",
      "invoice",
      "acceptance",
      "completion_report",
      "inspection_report",
      "other",
    ]).notNull(),
    issuedAt: timestamp("issuedAt").notNull(),
    workDate: timestamp("workDate"),
    canonicalHash: varchar("canonicalHash", { length: 128 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("partnerSourceDocuments_version_unique").on(
      table.tenantKey,
      table.partnerOrganizationId,
      table.sourceSystem,
      table.sourceAccountId,
      table.sourceDocumentId,
      table.sourceDocumentVersion
    ),
  ]
);
export type PartnerSourceDocument = typeof partnerSourceDocuments.$inferSelect;

export const partnerObjectReferences = mysqlTable(
  "partnerObjectReferences",
  {
    id: int("id").autoincrement().primaryKey(),
    submissionId: int("submissionId")
      .notNull()
      .references(() => partnerSubmissions.id),
    tenantKey: varchar("tenantKey", { length: 120 }).notNull(),
    partnerOrganizationId: int("partnerOrganizationId")
      .notNull()
      .references(() => partnerOrganizations.id),
    referenceScheme: varchar("referenceScheme", { length: 80 }).notNull(),
    referenceValue: varchar("referenceValue", { length: 200 }).notNull(),
    street: varchar("street", { length: 200 }),
    houseNumber: varchar("houseNumber", { length: 20 }),
    addition: varchar("addition", { length: 20 }),
    postalCode: varchar("postalCode", { length: 10 }),
    city: varchar("city", { length: 100 }),
    countryCode: varchar("countryCode", { length: 2 }).default("NL").notNull(),
    addressCompleteness: mysqlEnum("addressCompleteness", [
      "complete",
      "missing",
      "incomplete",
    ]).notNull(),
    matchStatus: mysqlEnum("matchStatus", ["unmatched", "conflict"])
      .default("unmatched")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("partnerObjectReferences_tenant_reference_idx").on(
      table.tenantKey,
      table.referenceScheme,
      table.referenceValue
    ),
  ]
);
export type PartnerObjectReference =
  typeof partnerObjectReferences.$inferSelect;

export const partnerAssertions = mysqlTable(
  "partnerAssertions",
  {
    id: int("id").autoincrement().primaryKey(),
    submissionId: int("submissionId")
      .notNull()
      .references(() => partnerSubmissions.id),
    sourceDocumentId: int("sourceDocumentId")
      .notNull()
      .references(() => partnerSourceDocuments.id),
    objectReferenceId: int("objectReferenceId")
      .notNull()
      .references(() => partnerObjectReferences.id),
    passportDraftId: int("passportDraftId").references(() => passportDrafts.id),
    sourceImportId: int("sourceImportId").references(() => sourceImports.id),
    sourceLineId: varchar("sourceLineId", { length: 120 }).notNull(),
    componentCode: varchar("componentCode", { length: 120 }).notNull(),
    componentLabel: varchar("componentLabel", { length: 200 }).notNull(),
    scope: text("scope").notNull(),
    offerState: mysqlEnum("offerState", ["offered", "not_offered", "unknown"])
      .default("unknown")
      .notNull(),
    acceptanceState: mysqlEnum("acceptanceState", [
      "accepted",
      "not_accepted",
      "unknown",
    ])
      .default("unknown")
      .notNull(),
    completionState: mysqlEnum("completionState", [
      "not_completed",
      "completed_claimed",
      "completed_verified",
      "unknown",
      "disputed",
    ])
      .default("unknown")
      .notNull(),
    reliabilityScore: int("reliabilityScore").default(0).notNull(),
    reliabilityBasis: varchar("reliabilityBasis", { length: 200 }).notNull(),
    verificationState: mysqlEnum("verificationState", [
      "reported",
      "source_verified",
      "evidence_integrity_verified",
      "review_verified",
      "disputed",
      "rejected",
    ])
      .default("reported")
      .notNull(),
    reviewStatus: mysqlEnum("reviewStatus", [
      "proposed",
      "accepted",
      "rejected",
      "needs_more_evidence",
      "conflict",
    ])
      .default("proposed")
      .notNull(),
    retentionUntil: timestamp("retentionUntil").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("partnerAssertions_document_line_unique").on(
      table.sourceDocumentId,
      table.sourceLineId
    ),
  ]
);
export type PartnerAssertion = typeof partnerAssertions.$inferSelect;

export const partnerEvidenceLinks = mysqlTable(
  "partnerEvidenceLinks",
  {
    id: int("id").autoincrement().primaryKey(),
    partnerAssertionId: int("partnerAssertionId")
      .notNull()
      .references(() => partnerAssertions.id),
    evidenceId: int("evidenceId")
      .notNull()
      .references(() => evidenceRecords.id),
    evidenceRole: mysqlEnum("evidenceRole", [
      "offer",
      "invoice",
      "acceptance",
      "completion",
      "supporting",
    ]).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("partnerEvidenceLinks_assertion_evidence_role_unique").on(
      table.partnerAssertionId,
      table.evidenceId,
      table.evidenceRole
    ),
  ]
);
export type PartnerEvidenceLink = typeof partnerEvidenceLinks.$inferSelect;

// ─── Mini Pilot 5 import readiness — staging-only shadow plans ─────────────
// A plan proves a future mapping decision without resolving, reading or writing
// any active user, customer, property or membership identity. The aliases are
// deterministic synthetic tokens only, never production IDs or contact data.
export const syntheticImportPlans = mysqlTable(
  "syntheticImportPlans",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    passportDraftId: int("passportDraftId").references(() => passportDrafts.id),
    sourceImportId: int("sourceImportId").references(() => sourceImports.id),
    caseKey: varchar("caseKey", { length: 20 }).notNull(),
    planHash: varchar("planHash", { length: 128 }).notNull(),
    customerAlias: varchar("customerAlias", { length: 128 }).notNull(),
    userAlias: varchar("userAlias", { length: 128 }).notNull(),
    propertyAlias: varchar("propertyAlias", { length: 128 }).notNull(),
    membershipAlias: varchar("membershipAlias", { length: 128 }).notNull(),
    disposition: mysqlEnum("disposition", [
      "ready_for_human_review",
      "review_required",
      "duplicate",
      "rejected",
    ]).notNull(),
    sourceKind: mysqlEnum("sourceKind", [
      "offer",
      "invoice",
      "completion_report",
    ]).notNull(),
    workStatus: mysqlEnum("workStatus", [
      "offered",
      "invoiced",
      "completed_claimed",
      "completed_verified",
      "unknown",
    ]).notNull(),
    reliabilityScore: int("reliabilityScore").notNull(),
    reliabilityBasis: varchar("reliabilityBasis", { length: 200 }).notNull(),
    activeWriteAttempts: int("activeWriteAttempts").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("syntheticImportPlans_batch_case_unique").on(
      table.testBatchKey,
      table.caseKey
    ),
    uniqueIndex("syntheticImportPlans_batch_hash_unique").on(
      table.testBatchKey,
      table.planHash
    ),
  ]
);
export type SyntheticImportPlan = typeof syntheticImportPlans.$inferSelect;

// ─── Historical customer import ledger (VV-2026-007) ─────────────────────────
// Persistent, idempotent lineage from one CSV source line to the active
// customer/user/property/propertyMembers/maintenance rows. Real-data imports are
// blocked by the closed `historical_import` capability gate.
export const historicalImportRuns = mysqlTable(
  "historicalImportRuns",
  {
    id: int("id").autoincrement().primaryKey(),
    mode: mysqlEnum("mode", ["synthetic_test", "real"]).notNull(),
    csvSha256: varchar("csvSha256", { length: 64 }).notNull(),
    sourceSystem: varchar("sourceSystem", { length: 120 }).notNull(),
    status: mysqlEnum("status", [
      "running",
      "completed",
      "completed_with_rejections",
      "failed",
      "reverted",
    ])
      .default("running")
      .notNull(),
    actorUserId: int("actorUserId"),
    customerCount: int("customerCount").default(0).notNull(),
    rejectedCustomerCount: int("rejectedCustomerCount").default(0).notNull(),
    newLineCount: int("newLineCount").default(0).notNull(),
    replayedLineCount: int("replayedLineCount").default(0).notNull(),
    maintenanceCreatedCount: int("maintenanceCreatedCount")
      .default(0)
      .notNull(),
    resultJson: text("resultJson"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    completedAt: timestamp("completedAt"),
    revertedAt: timestamp("revertedAt"),
  },
  table => [
    index("historicalImportRuns_csv_idx").on(table.csvSha256),
    foreignKey({
      name: "hir_actor_user_fk",
      columns: [table.actorUserId],
      foreignColumns: [users.id],
    }),
  ]
);
export type HistoricalImportRun = typeof historicalImportRuns.$inferSelect;

export const historicalImportCustomerBindings = mysqlTable(
  "historicalImportCustomerBindings",
  {
    id: int("id").autoincrement().primaryKey(),
    sourceSystem: varchar("sourceSystem", { length: 120 }).notNull(),
    sourceAccountId: varchar("sourceAccountId", { length: 160 }).notNull(),
    userId: int("userId").notNull(),
    customerId: int("customerId").notNull(),
    firstRunId: int("firstRunId").notNull(),
    identitySha256: varchar("identitySha256", { length: 64 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("hicb_source_account_unique").on(
      table.sourceSystem,
      table.sourceAccountId
    ),
    uniqueIndex("hicb_user_unique").on(table.userId),
    uniqueIndex("hicb_customer_unique").on(table.customerId),
    foreignKey({
      name: "hicb_user_fk",
      columns: [table.userId],
      foreignColumns: [users.id],
    }),
    foreignKey({
      name: "hicb_customer_fk",
      columns: [table.customerId],
      foreignColumns: [customers.id],
    }),
    foreignKey({
      name: "hicb_first_run_fk",
      columns: [table.firstRunId],
      foreignColumns: [historicalImportRuns.id],
    }),
  ]
);
export type HistoricalImportCustomerBinding =
  typeof historicalImportCustomerBindings.$inferSelect;

export const historicalImportLines = mysqlTable(
  "historicalImportLines",
  {
    id: int("id").autoincrement().primaryKey(),
    runId: int("runId").notNull(),
    bindingId: int("bindingId").notNull(),
    lineKey: varchar("lineKey", { length: 64 }).notNull(),
    payloadSha256: varchar("payloadSha256", { length: 64 }).notNull(),
    sourceSystem: varchar("sourceSystem", { length: 120 }).notNull(),
    sourceAccountId: varchar("sourceAccountId", { length: 160 }).notNull(),
    documentId: varchar("documentId", { length: 160 }).notNull(),
    documentVersion: varchar("documentVersion", { length: 80 }).notNull(),
    documentType: mysqlEnum("documentType", [
      "offer",
      "invoice",
      "acceptance",
      "completion_report",
      "inspection_report",
      "other",
    ]).notNull(),
    sourceLineId: varchar("sourceLineId", { length: 120 }).notNull(),
    componentCode: varchar("componentCode", { length: 120 }).notNull(),
    completionState: varchar("completionState", { length: 40 }).notNull(),
    evidenceId: varchar("evidenceId", { length: 160 }).notNull(),
    evidenceVersion: varchar("evidenceVersion", { length: 80 }).notNull(),
    evidenceRole: varchar("evidenceRole", { length: 40 }).notNull(),
    evidenceSha256: varchar("evidenceSha256", { length: 64 }).notNull(),
    workDate: timestamp("workDate"),
    workDateCertainty: mysqlEnum("workDateCertainty", [
      "exact",
      "approximate",
      "unknown",
    ]).notNull(),
    propertyId: int("propertyId").notNull(),
    propertyMemberId: int("propertyMemberId").notNull(),
    maintenanceIssueId: int("maintenanceIssueId"),
    disposition: mysqlEnum("disposition", [
      "work_projected",
      "source_recorded",
      "needs_review",
    ]).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("hil_line_key_unique").on(table.lineKey),
    uniqueIndex("hil_maintenance_issue_unique").on(table.maintenanceIssueId),
    index("hil_source_line_idx").on(
      table.sourceSystem,
      table.sourceAccountId,
      table.documentId,
      table.sourceLineId
    ),
    foreignKey({
      name: "hil_run_fk",
      columns: [table.runId],
      foreignColumns: [historicalImportRuns.id],
    }),
    foreignKey({
      name: "hil_binding_fk",
      columns: [table.bindingId],
      foreignColumns: [historicalImportCustomerBindings.id],
    }),
    foreignKey({
      name: "hil_property_fk",
      columns: [table.propertyId],
      foreignColumns: [properties.id],
    }),
    foreignKey({
      name: "hil_member_fk",
      columns: [table.propertyMemberId],
      foreignColumns: [propertyMembers.id],
    }),
    foreignKey({
      name: "hil_maintenance_fk",
      columns: [table.maintenanceIssueId],
      foreignColumns: [maintenanceIssues.id],
    }),
  ]
);
export type HistoricalImportLine = typeof historicalImportLines.$inferSelect;

export const partnerIntakeExceptions = mysqlTable(
  "partnerIntakeExceptions",
  {
    id: int("id").autoincrement().primaryKey(),
    submissionId: int("submissionId")
      .notNull()
      .references(() => partnerSubmissions.id),
    partnerAssertionId: int("partnerAssertionId").references(
      () => partnerAssertions.id
    ),
    code: varchar("code", { length: 120 }).notNull(),
    severity: mysqlEnum("severity", [
      "info",
      "review",
      "rejected",
      "security",
    ]).notNull(),
    status: mysqlEnum("status", ["open", "resolved", "rejected"])
      .default("open")
      .notNull(),
    redactedDetail: varchar("redactedDetail", { length: 500 }).notNull(),
    reviewerId: int("reviewerId").references(() => users.id),
    reviewedAt: timestamp("reviewedAt"),
    reviewerNote: text("reviewerNote"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("partnerIntakeExceptions_submission_status_idx").on(
      table.submissionId,
      table.status
    ),
  ]
);
export type PartnerIntakeException =
  typeof partnerIntakeExceptions.$inferSelect;

export const partnerIntakeJobs = mysqlTable(
  "partnerIntakeJobs",
  {
    id: int("id").autoincrement().primaryKey(),
    submissionId: int("submissionId")
      .notNull()
      .unique()
      .references(() => partnerSubmissions.id),
    tenantKey: varchar("tenantKey", { length: 120 }).notNull(),
    partnerOrganizationId: int("partnerOrganizationId")
      .notNull()
      .references(() => partnerOrganizations.id),
    status: mysqlEnum("status", [
      "ready",
      "leased",
      "retry_wait",
      "completed",
      "failed",
    ])
      .default("ready")
      .notNull(),
    attemptCount: int("attemptCount").default(0).notNull(),
    maxAttempts: int("maxAttempts").default(3).notNull(),
    leaseToken: varchar("leaseToken", { length: 128 }),
    leaseExpiresAt: timestamp("leaseExpiresAt"),
    nextAttemptAt: timestamp("nextAttemptAt"),
    lastErrorCode: varchar("lastErrorCode", { length: 120 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
    finishedAt: timestamp("finishedAt"),
  },
  table => [
    index("partnerIntakeJobs_due_claim_idx").on(
      table.tenantKey,
      table.status,
      table.nextAttemptAt,
      table.id
    ),
    index("partnerIntakeJobs_lease_idx").on(
      table.tenantKey,
      table.leaseExpiresAt
    ),
  ]
);
export type PartnerIntakeJob = typeof partnerIntakeJobs.$inferSelect;

export const partnerAuditEvents = mysqlTable(
  "partnerAuditEvents",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    tenantKey: varchar("tenantKey", { length: 120 }).notNull(),
    partnerOrganizationId: int("partnerOrganizationId").references(
      () => partnerOrganizations.id,
      { onDelete: "set null" }
    ),
    credentialId: int("credentialId").references(
      () => partnerApiCredentials.id,
      { onDelete: "set null" }
    ),
    submissionId: int("submissionId").references(() => partnerSubmissions.id, {
      onDelete: "set null",
    }),
    action: varchar("action", { length: 120 }).notNull(),
    correlationId: varchar("correlationId", { length: 120 }),
    payloadHash: varchar("payloadHash", { length: 128 }),
    redactedMetadata: text("redactedMetadata").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("partnerAuditEvents_tenant_created_idx").on(
      table.tenantKey,
      table.createdAt
    ),
  ]
);
export type PartnerAuditEvent = typeof partnerAuditEvents.$inferSelect;

// ─── Sprint 7A — controlled, synthetic practice onboarding ──────────────────
// These five records are an isolated rehearsal for historical onboarding. They
// are not customers, users, active properties, invitations or active passports.
// An authorization may only make a case ready for a future, separately governed
// release: no Sprint 7A code path can publish it into the active product model.
export const syntheticOnboardingCases = mysqlTable(
  "syntheticOnboardingCases",
  {
    id: int("id").autoincrement().primaryKey(),
    testBatchKey: varchar("testBatchKey", { length: 120 }).notNull(),
    caseKey: varchar("caseKey", { length: 20 }).notNull(),
    label: varchar("label", { length: 160 }).notNull(),
    sourceReference: varchar("sourceReference", { length: 160 }).notNull(),
    sourceManifestHash: varchar("sourceManifestHash", {
      length: 128,
    }).notNull(),
    evidenceManifestHash: varchar("evidenceManifestHash", {
      length: 128,
    }).notNull(),
    conceptManifestHash: varchar("conceptManifestHash", {
      length: 128,
    }).notNull(),
    sourceStatus: mysqlEnum("sourceStatus", [
      "registered",
      "rejected",
    ]).notNull(),
    objectVerificationStatus: mysqlEnum("objectVerificationStatus", [
      "verified",
      "missing",
      "conflict",
    ]).notNull(),
    evidenceStatus: mysqlEnum("evidenceStatus", [
      "complete",
      "missing",
    ]).notNull(),
    conceptStatus: mysqlEnum("conceptStatus", [
      "not_created",
      "inactive_concept",
    ])
      .default("not_created")
      .notNull(),
    reviewStatus: mysqlEnum("reviewStatus", [
      "pending",
      "approved",
      "rejected",
      "needs_more_evidence",
    ])
      .default("pending")
      .notNull(),
    authorizationStatus: mysqlEnum("authorizationStatus", [
      "not_granted",
      "granted",
      "revoked",
    ])
      .default("not_granted")
      .notNull(),
    releaseStatus: mysqlEnum("releaseStatus", [
      "blocked_source",
      "blocked_object",
      "blocked_evidence",
      "blocked_review",
      "blocked_authorization",
      "ready_for_separate_release",
      "production_gate_disabled",
    ]).notNull(),
    redactedReason: varchar("redactedReason", { length: 500 }),
    reviewerActorLabel: varchar("reviewerActorLabel", { length: 120 }),
    reviewedAt: timestamp("reviewedAt"),
    reviewerNote: text("reviewerNote"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("s7_onboarding_case_unique").on(
      table.testBatchKey,
      table.caseKey
    ),
    index("s7_onboarding_release_idx").on(
      table.testBatchKey,
      table.releaseStatus
    ),
  ]
);
export type SyntheticOnboardingCase =
  typeof syntheticOnboardingCases.$inferSelect;

// Separate authorization record: this is intentionally not a publication or
// activation token and has no foreign key to customer/property tables.
export const syntheticOnboardingAuthorizations = mysqlTable(
  "syntheticOnboardingAuthorizations",
  {
    id: int("id").autoincrement().primaryKey(),
    caseId: int("caseId").notNull(),
    status: mysqlEnum("status", ["granted", "revoked"]).notNull(),
    authorizedActorLabel: varchar("authorizedActorLabel", {
      length: 120,
    }).notNull(),
    authorizedAt: timestamp("authorizedAt").defaultNow().notNull(),
    reason: varchar("reason", { length: 500 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("s7_onboarding_authorization_case_unique").on(table.caseId),
    foreignKey({
      name: "s7_auth_case_fk",
      columns: [table.caseId],
      foreignColumns: [syntheticOnboardingCases.id],
    }),
  ]
);
export type SyntheticOnboardingAuthorization =
  typeof syntheticOnboardingAuthorizations.$inferSelect;

// ─── Legal entity & brand registry ───────────────────────────────────────────
// These tables are append-only through application policy. They deliberately do
// not refer to customers, properties, documents or historical contracts.
// A legal correction is represented by a new release/version, never by rewriting
// an earlier legal document or an already issued artifact.
export const legalEntities = mysqlTable(
  "legalEntities",
  {
    id: varchar("id", { length: 120 }).primaryKey(),
    legalName: varchar("legalName", { length: 240 }).notNull(),
    chamberOfCommerceNumber: varchar("chamberOfCommerceNumber", {
      length: 32,
    }).notNull(),
    verificationState: mysqlEnum("verificationState", [
      "unverified",
      "confirmed_by_human_ceo",
      "verified_by_registry",
    ]).notNull(),
    validFrom: timestamp("validFrom").notNull(),
    validTo: timestamp("validTo"),
    // Do not infer contact or establishment data merely from the legal name.
    registeredAddress: text("registeredAddress"),
    legalContactEmail: varchar("legalContactEmail", { length: 320 }),
    immutableVersion: varchar("immutableVersion", { length: 80 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("legalEntities_name_kvk_version_unique").on(
      table.legalName,
      table.chamberOfCommerceNumber,
      table.immutableVersion
    ),
  ]
);
export type LegalEntity = typeof legalEntities.$inferSelect;

export const brandLegalReleases = mysqlTable(
  "brandLegalReleases",
  {
    id: int("id").autoincrement().primaryKey(),
    brandId: varchar("brandId", { length: 120 }).notNull(),
    displayName: varchar("displayName", { length: 160 }).notNull(),
    productName: varchar("productName", { length: 160 }).notNull(),
    tenantScope: varchar("tenantScope", { length: 160 }).notNull(),
    legalEntityId: varchar("legalEntityId", { length: 120 }).notNull(),
    version: varchar("version", { length: 100 }).notNull(),
    releaseHash: varchar("releaseHash", { length: 128 }).notNull(),
    status: mysqlEnum("status", [
      "draft",
      "pending_approval",
      "published",
      "superseded",
    ]).notNull(),
    effectiveFrom: timestamp("effectiveFrom").notNull(),
    publishedAt: timestamp("publishedAt"),
    createdActorLabel: varchar("createdActorLabel", { length: 160 }).notNull(),
    approvedByUserId: int("approvedByUserId").references(() => users.id),
    approvalState: mysqlEnum("approvalState", [
      "not_requested",
      "pending_manon_clo",
      "approved",
      "rejected",
    ]).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("brandLegalReleases_brand_version_unique").on(
      table.brandId,
      table.version
    ),
    index("brandLegalReleases_status_effective_idx").on(
      table.brandId,
      table.status,
      table.effectiveFrom
    ),
    foreignKey({
      name: "legal_release_entity_fk",
      columns: [table.legalEntityId],
      foreignColumns: [legalEntities.id],
    }),
  ]
);
export type BrandLegalRelease = typeof brandLegalReleases.$inferSelect;

export const legalControllerAssignments = mysqlTable(
  "legalControllerAssignments",
  {
    id: int("id").autoincrement().primaryKey(),
    brandReleaseId: int("brandReleaseId").notNull(),
    processingPurpose: varchar("processingPurpose", { length: 160 }).notNull(),
    controllerEntityId: varchar("controllerEntityId", {
      length: 120,
    }).notNull(),
    legalBasisStatus: mysqlEnum("legalBasisStatus", [
      "unreviewed",
      "reviewed",
      "approved",
    ]).notNull(),
    policyVersion: varchar("policyVersion", { length: 100 }).notNull(),
    approvalState: mysqlEnum("approvalState", [
      "draft",
      "pending_manon_clo",
      "approved",
      "rejected",
    ]).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("legalControllerAssignments_release_purpose_unique").on(
      table.brandReleaseId,
      table.processingPurpose
    ),
    foreignKey({
      name: "legal_controller_release_fk",
      columns: [table.brandReleaseId],
      foreignColumns: [brandLegalReleases.id],
    }),
    foreignKey({
      name: "legal_controller_entity_fk",
      columns: [table.controllerEntityId],
      foreignColumns: [legalEntities.id],
    }),
  ]
);
export type LegalControllerAssignment =
  typeof legalControllerAssignments.$inferSelect;

export const legalDocuments = mysqlTable(
  "legalDocuments",
  {
    id: int("id").autoincrement().primaryKey(),
    brandReleaseId: int("brandReleaseId").notNull(),
    documentKey: mysqlEnum("documentKey", [
      "privacy",
      "platform_terms",
    ]).notNull(),
    locale: varchar("locale", { length: 16 }).default("nl-NL").notNull(),
    version: varchar("version", { length: 100 }).notNull(),
    title: varchar("title", { length: 240 }).notNull(),
    contentHash: varchar("contentHash", { length: 128 }).notNull(),
    conceptContent: text("conceptContent").notNull(),
    approvalState: mysqlEnum("approvalState", [
      "concept_pending_clo_manon",
      "approved",
      "rejected",
    ]).notNull(),
    publicationState: mysqlEnum("publicationState", [
      "not_published",
      "published",
      "superseded",
    ]).notNull(),
    effectiveFrom: timestamp("effectiveFrom"),
    publishedAt: timestamp("publishedAt"),
    approvedByUserId: int("approvedByUserId").references(() => users.id),
    createdActorLabel: varchar("createdActorLabel", { length: 160 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("legalDocuments_release_key_version_unique").on(
      table.brandReleaseId,
      table.documentKey,
      table.version
    ),
    index("legalDocuments_public_resolver_idx").on(
      table.documentKey,
      table.publicationState,
      table.effectiveFrom
    ),
    foreignKey({
      name: "legal_document_release_fk",
      columns: [table.brandReleaseId],
      foreignColumns: [brandLegalReleases.id],
    }),
  ]
);
export type LegalDocument = typeof legalDocuments.$inferSelect;

export const legalDocumentAcceptances = mysqlTable(
  "legalDocumentAcceptances",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id),
    legalDocumentId: int("legalDocumentId").notNull(),
    brandReleaseId: int("brandReleaseId").notNull(),
    documentContentHash: varchar("documentContentHash", {
      length: 128,
    }).notNull(),
    acceptedAt: timestamp("acceptedAt").defaultNow().notNull(),
    channel: mysqlEnum("channel", [
      "registration",
      "reauthorisation",
    ]).notNull(),
    ipAddress: varchar("ipAddress", { length: 64 }),
    userAgentHash: varchar("userAgentHash", { length: 128 }),
  },
  table => [
    uniqueIndex("legalAcceptances_user_doc_hash_unique").on(
      table.userId,
      table.legalDocumentId,
      table.documentContentHash
    ),
    foreignKey({
      name: "legal_acceptance_document_fk",
      columns: [table.legalDocumentId],
      foreignColumns: [legalDocuments.id],
    }),
    foreignKey({
      name: "legal_acceptance_release_fk",
      columns: [table.brandReleaseId],
      foreignColumns: [brandLegalReleases.id],
    }),
  ]
);
export type LegalDocumentAcceptance =
  typeof legalDocumentAcceptances.$inferSelect;

export const legalArtifactSnapshots = mysqlTable(
  "legalArtifactSnapshots",
  {
    id: int("id").autoincrement().primaryKey(),
    artifactType: mysqlEnum("artifactType", [
      "email",
      "pdf",
      "report",
      "integration_export",
    ]).notNull(),
    artifactReference: varchar("artifactReference", { length: 200 }).notNull(),
    brandReleaseId: int("brandReleaseId").notNull(),
    releaseHash: varchar("releaseHash", { length: 128 }).notNull(),
    documentHashes: text("documentHashes").notNull(),
    renderedAt: timestamp("renderedAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("legalArtifactSnapshots_artifact_unique").on(
      table.artifactType,
      table.artifactReference
    ),
    foreignKey({
      name: "legal_artifact_release_fk",
      columns: [table.brandReleaseId],
      foreignColumns: [brandLegalReleases.id],
    }),
  ]
);
export type LegalArtifactSnapshot = typeof legalArtifactSnapshots.$inferSelect;

// This stores only the disabled future-transition intent. It cannot change the
// active legal entity, contracts, invoices, controller assignment or tenant data.
export const futureLegalEntityMigrations = mysqlTable(
  "futureLegalEntityMigrations",
  {
    id: int("id").autoincrement().primaryKey(),
    brandId: varchar("brandId", { length: 120 }).notNull(),
    sourceLegalEntityId: varchar("sourceLegalEntityId", {
      length: 120,
    }).notNull(),
    proposedLegalName: varchar("proposedLegalName", { length: 240 }).notNull(),
    status: mysqlEnum("status", [
      "disabled",
      "evidence_pending",
      "approved_for_separate_release",
    ])
      .default("disabled")
      .notNull(),
    requiredEvidence: text("requiredEvidence").notNull(),
    effectiveFrom: timestamp("effectiveFrom"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("futureLegalEntityMigrations_brand_proposed_unique").on(
      table.brandId,
      table.proposedLegalName
    ),
    foreignKey({
      name: "future_legal_source_fk",
      columns: [table.sourceLegalEntityId],
      foreignColumns: [legalEntities.id],
    }),
  ]
);
export type FutureLegalEntityMigration =
  typeof futureLegalEntityMigrations.$inferSelect;

// ─── Canonical inspection workflow (local synthetic release only) ────────────
// Existing properties/inspections/items/issues remain authoritative; no second passport.
export const inspectionImportRuns = mysqlTable(
  "inspectionImportRuns",
  {
    id: int("id").autoincrement().primaryKey(),
    propertyId: int("propertyId")
      .notNull()
      .references(() => properties.id),
    inspectionId: int("inspectionId")
      .notNull()
      .references(() => inspections.id),
    importId: varchar("importId", { length: 100 }).notNull(),
    payloadHash: varchar("payloadHash", { length: 64 }).notNull(),
    sourceLabel: varchar("sourceLabel", { length: 200 }).notNull(),
    sourceVersion: varchar("sourceVersion", { length: 80 }).notNull(),
    inspectorName: varchar("inspectorName", { length: 200 }).notNull(),
    permissionReference: varchar("permissionReference", {
      length: 200,
    }).notNull(),
    context: text("context"),
    synthetic: boolean("synthetic").default(true).notNull(),
    status: mysqlEnum("status", ["concept", "published"])
      .default("concept")
      .notNull(),
    latestRevision: int("latestRevision").default(0).notNull(),
    createdBy: int("createdBy")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  t => [
    uniqueIndex("inspectionImport_idempotency").on(t.propertyId, t.importId),
    index("inspectionImport_property").on(t.propertyId, t.createdAt),
  ]
);

export const inspectionFindingDetails = mysqlTable(
  "inspectionFindingDetails",
  {
    id: int("id").autoincrement().primaryKey(),
    runId: int("runId")
      .notNull()
      .references(() => inspectionImportRuns.id),
    itemId: int("itemId")
      .notNull()
      .references(() => inspectionItems.id),
    issueId: int("issueId")
      .notNull()
      .references(() => maintenanceIssues.id),
    code: varchar("code", { length: 30 }).notNull(),
    parentCode: varchar("parentCode", { length: 30 }),
    suspectedCause: text("suspectedCause").notNull(),
    risk: text("risk").notNull(),
    advice: text("advice").notNull(),
    responsibility: mysqlEnum("responsibility", [
      "eigenaar",
      "vve",
      "specialist",
      "te_verifieren",
    ])
      .default("te_verifieren")
      .notNull(),
    budgetMin: float("budgetMin"),
    budgetMax: float("budgetMax"),
    priceStatus: mysqlEnum("priceStatus", ["indicatief", "te_verifieren"]),
    inclVat: boolean("inclVat"),
    safetyCritical: boolean("safetyCritical").default(false).notNull(),
    sourceStatus: mysqlEnum("sourceStatus", [
      "inspectiewaarneming",
      "volgens_aanvullend_advies",
      "te_verifieren",
    ]).notNull(),
    internalNote: text("internalNote"),
    reviewStatus: mysqlEnum("reviewStatus", [
      "te_verifieren",
      "goedgekeurd",
      "meer_bewijs",
      "afgewezen",
    ])
      .default("te_verifieren")
      .notNull(),
    reviewedBy: int("reviewedBy").references(() => users.id),
    reviewedAt: timestamp("reviewedAt"),
    releaseReference: varchar("releaseReference", { length: 255 }),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  t => [
    uniqueIndex("inspectionFinding_code").on(t.runId, t.code),
    uniqueIndex("inspectionFinding_item").on(t.itemId),
  ]
);

export const inspectionEvidenceLinks = mysqlTable(
  "inspectionEvidenceLinks",
  {
    id: int("id").autoincrement().primaryKey(),
    findingId: int("findingId")
      .notNull()
      .references(() => inspectionFindingDetails.id),
    sourceId: varchar("sourceId", { length: 160 }).notNull(),
    originalName: varchar("originalName", { length: 255 }).notNull(),
    mediaType: mysqlEnum("mediaType", ["photo", "video", "document"]).notNull(),
    checksum: varchar("checksum", { length: 64 }),
    capturedAt: timestamp("capturedAt"),
    timecodeSeconds: float("timecodeSeconds"),
    note: text("note"),
    verification: mysqlEnum("verification", [
      "te_verifieren",
      "gecontroleerd",
      "afgewezen",
    ])
      .default("te_verifieren")
      .notNull(),
    visibility: mysqlEnum("visibility", ["owner", "internal"])
      .default("owner")
      .notNull(),
    privateLocalKey: varchar("privateLocalKey", { length: 80 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [index("inspectionEvidence_finding").on(t.findingId)]
);

export const inspectionReportVersions = mysqlTable(
  "inspectionReportVersions",
  {
    id: int("id").autoincrement().primaryKey(),
    runId: int("runId")
      .notNull()
      .references(() => inspectionImportRuns.id),
    revision: int("revision").notNull(),
    snapshotJson: text("snapshotJson").notNull(),
    snapshotHash: varchar("snapshotHash", { length: 64 }).notNull(),
    approvedBy: int("approvedBy")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [uniqueIndex("inspectionReport_revision").on(t.runId, t.revision)]
);

export const inspectionMonitoringRounds = mysqlTable(
  "inspectionMonitoringRounds",
  {
    id: int("id").autoincrement().primaryKey(),
    runId: int("runId")
      .notNull()
      .references(() => inspectionImportRuns.id),
    roundNumber: int("roundNumber").notNull(),
    dueDate: timestamp("dueDate").notNull(),
    status: mysqlEnum("status", ["voorstel", "uitgevoerd"])
      .default("voorstel")
      .notNull(),
  },
  t => [uniqueIndex("inspectionRound_number").on(t.runId, t.roundNumber)]
);
export const inspectionMonitoringResults = mysqlTable(
  "inspectionMonitoringResults",
  {
    id: int("id").autoincrement().primaryKey(),
    roundId: int("roundId").notNull(),
    findingId: int("findingId").notNull(),
    result: mysqlEnum("result", [
      "ongewijzigd",
      "verbeterd",
      "verslechterd",
      "niet_gecontroleerd",
    ]).notNull(),
    note: text("note"),
    evidenceReference: varchar("evidenceReference", { length: 255 }).notNull(),
    recordedBy: int("recordedBy")
      .notNull()
      .references(() => users.id),
    recordedAt: timestamp("recordedAt").defaultNow().notNull(),
  },
  t => [
    uniqueIndex("inspectionRound_finding").on(t.roundId, t.findingId),
    foreignKey({
      name: "inspectionResult_round_fk",
      columns: [t.roundId],
      foreignColumns: [inspectionMonitoringRounds.id],
    }),
    foreignKey({
      name: "inspectionResult_finding_fk",
      columns: [t.findingId],
      foreignColumns: [inspectionFindingDetails.id],
    }),
  ]
);
