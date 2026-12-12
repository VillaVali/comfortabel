import { Router } from "express";
import bcrypt from "bcryptjs";
import { getDb } from "./db";
import { users, passwordResetTokens, emailVerificationTokens, customers, properties, consents, userProfile } from "../drizzle/schema";
import { eq, and, gt, isNull } from "drizzle-orm";
import { randomBytes } from "crypto";
import { createSessionToken, verifySessionToken, COOKIE_NAME } from "./context";
import {
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendAdminNewUserEmail,
  sendEmailVerificationEmail,
} from "./email";
import {
  validateInvitationActivation,
  activateInvitation,
  InvitationActivationError,
} from "./invitationActivation";
import {
  REGISTRATION_PRIVACY_VERSION,
  REGISTRATION_TERMS_VERSION,
  freeRegistrationReleaseActive,
} from "../shared/registrationContract";
import { writeAudit, clientIp } from "./lib/audit";
import { hasValidRegistrationConsent } from "../shared/registrationContract";
import { queueMoneybirdContact, tryProcessMoneybirdContact } from "./moneybirdContacts";
import {
  bindWoningPaspoortAcceptanceIdentity,
  isWoningPaspoortAcceptanceActive,
  reserveWoningPaspoortAcceptanceAction,
  releaseWoningPaspoortAcceptanceReservation,
  WONINGPASPOORT_ACCEPTANCE_TOKEN_MS,
} from "./woningPaspoortAcceptance";
import { authorizeQuickActivatePilotReset } from "./quickActivatePilot";

export const authRouter = Router();

// Token-bearing mail must never derive its destination from browser/proxy input.
// QUICK_ACTIVATE_APP_ORIGIN is the existing server app-origin configuration;
// LANDING_PUBLIC_ORIGIN is a marketing origin, not an authenticated app target.
// Require this for all reset/verification mail, also when Quick Activate is off.
function configuredAuthMailOrigin(): string | null {
  const value = process.env.QUICK_ACTIVATE_APP_ORIGIN;
  if (!value || /[\s\\]/.test(value) || !/^https:\/\/[^/?#]+\/?$/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password
      || url.pathname !== "/" || url.search || url.hash) return null;
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/.test(url.hostname)
      && !/^\[[0-9a-f:]+\]$/.test(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function mailOriginUnavailable(res: any) {
  console.warn("[Auth] AUTH_MAIL_ORIGIN_UNAVAILABLE");
  return res.status(503).json({ error: "E-mailverzending is tijdelijk niet beschikbaar.", code: "AUTH_MAIL_ORIGIN_UNAVAILABLE" });
}

function getCookieOptions(req: any) {
  const isSecure =
    req.headers["x-forwarded-proto"] === "https" || req.protocol === "https";
  return {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? ("none" as const) : ("lax" as const),
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  };
}

// POST /api/auth/login
authRouter.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body as {
      email?: string;
      password?: string;
    };
    if (!email || !password) {
      return res
        .status(400)
        .json({ error: "E-mail en wachtwoord zijn verplicht" });
    }

    const db = await getDb();
    if (!db)
      return res.status(500).json({ error: "Database niet beschikbaar" });

    const result = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase().trim()))
      .limit(1);

    const user = result[0];

    if (!user || !user.passwordHash) {
      return res
        .status(401)
        .json({ error: "Onjuist e-mailadres of wachtwoord" });
    }

    if (!user.isActive) {
      return res.status(403).json({ error: "Dit account is gedeactiveerd" });
    }
    if (user.loginMethod === "email" && !user.emailVerifiedAt) {
      return res.status(403).json({ error: "Bevestig eerst je e-mailadres via de ontvangen verificatielink.", code: "EMAIL_NOT_VERIFIED" });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res
        .status(401)
        .json({ error: "Onjuist e-mailadres of wachtwoord" });
    }

    // Update lastSignedIn
    await db
      .update(users)
      .set({ lastSignedIn: new Date() })
      .where(eq(users.id, user.id));

    const token = await createSessionToken(user.id);
    res.cookie(COOKIE_NAME, token, getCookieOptions(req));

    // Retry only a previously queued verified registration; never backfill or
    // create a contact merely because an existing user logs in.
    await tryProcessMoneybirdContact(user.id);
    return res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
  } catch {
    console.error("[Auth] AUTH_LOGIN_FAILED");
    return res.status(500).json({ error: "Inloggen mislukt" });
  }
});

// GET /api/auth/invitation?invite=...
// This reveals only the minimum data needed to render the activation form.
authRouter.get("/invitation", async (req, res) => {
  try {
    const db = await getDb();
    const token =
      typeof req.query.invite === "string" ? req.query.invite : undefined;
    if (!db || !token)
      return res
        .status(403)
        .json({
          error: "Deze uitnodiging is niet geldig of niet meer beschikbaar.",
        });
    const result = await validateInvitationActivation(db, token);
    return res.json({
      valid: true,
      email: result.email,
      name: result.lead.name,
    });
  } catch {
    return res
      .status(403)
      .json({
        error: "Deze uitnodiging is niet geldig of niet meer beschikbaar.",
      });
  }
});

authRouter.get("/registration-mode", (_req, res) => {
  return res.json({ selfRegistrationEnabled: freeRegistrationReleaseActive() });
});

// POST /api/auth/register
// Public self-registration is deliberately closed. The only supported path is
// activation of an approved, unused, unexpired invitation.
authRouter.post("/register", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      inviteToken,
      token,
      termsAccepted,
      privacyVersion,
      termsVersion,
      marketingOptIn,
    } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      inviteToken?: string;
      token?: string;
      termsAccepted?: boolean;
      privacyVersion?: string;
      termsVersion?: string;
      marketingOptIn?: boolean;
    };
    const activationToken = inviteToken ?? token;
    const selfRegistration = !activationToken && freeRegistrationReleaseActive();
    if (!activationToken && !selfRegistration) {
      return res.status(403).json({ error: "Accountactivatie is alleen mogelijk via een geldige uitnodiging.", code: "INVITATION_REQUIRED" });
    }
    if (!name || !email || !password) {
      return res
        .status(400)
        .json({ error: "Naam, e-mail en wachtwoord zijn verplicht" });
    }
    if (password.length < 8) {
      return res
        .status(400)
        .json({ error: "Wachtwoord moet minimaal 8 tekens bevatten" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Ongeldig e-mailadres" });
    }
    const mailOrigin = configuredAuthMailOrigin();
    if (selfRegistration && !mailOrigin) return mailOriginUnavailable(res);
    const db = await getDb();
    if (!db)
      return res.status(503).json({ error: "Accountactivatie is tijdelijk niet beschikbaar." });
    if (selfRegistration) {
      if (!hasValidRegistrationConsent({ termsAccepted, privacyVersion, termsVersion })) {
        return res.status(400).json({ error: "De actuele privacyinformatie en platformvoorwaarden moeten worden vastgelegd", code: "LEGAL_CONSENT_REQUIRED" });
      }
      const normalizedEmail = email.toLowerCase().trim();
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1);
      // Do not reveal whether an address exists and never overwrite an existing account.
      if (existing) return res.status(202).json({ verificationRequired: true, message: "Als dit adres nog niet bevestigd is, ontvangt het een verificatielink." });
      const passwordHash = await bcrypt.hash(password, 12);
      const now = new Date();
      const tokenValue = randomBytes(48).toString("hex");
      const result = await db.transaction(async tx => {
        const inserted = await tx.insert(users).values({ name: name.trim(), email: normalizedEmail, passwordHash, loginMethod: "email", isActive: false, emailVerifiedAt: null });
        const userId = Number(inserted[0].insertId);
        await tx.insert(consents).values([
          { userId, consentType: "privacy_notice", granted: true, grantedAt: now },
          { userId, consentType: "terms_acceptance", granted: true, grantedAt: now },
          { userId, consentType: "marketing", granted: marketingOptIn === true, grantedAt: marketingOptIn === true ? now : null },
        ]);
        await tx.insert(userProfile).values({ userId, preferredContact: "email", marketingOptIn: marketingOptIn === true });
        await tx.insert(emailVerificationTokens).values({ userId, token: tokenValue, expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000) });
        return { userId };
      });
      const sent = await sendEmailVerificationEmail({ to: normalizedEmail, name: name.trim(), verifyUrl: `${mailOrigin}/api/auth/verify-email?token=${encodeURIComponent(tokenValue)}` });
      if (!sent.success) return res.status(503).json({ error: "Verificatiemail kon niet worden verzonden. Probeer het later opnieuw." });
      return res.status(202).json({ verificationRequired: true, message: "Controleer je inbox om je e-mailadres te bevestigen." });
    }
    await validateInvitationActivation(db, activationToken, email);
    if (
      termsAccepted !== true ||
      privacyVersion !== REGISTRATION_PRIVACY_VERSION ||
      termsVersion !== REGISTRATION_TERMS_VERSION
    ) {
      return res
        .status(400)
        .json({
          error:
            "De actuele privacyinformatie en platformvoorwaarden moeten worden vastgelegd",
          code: "LEGAL_CONSENT_REQUIRED",
        });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const activated = await activateInvitation(db, {
      token: activationToken!,
      email,
      name,
      passwordHash,
      ipAddress: clientIp(req),
      termsAccepted,
      privacyVersion,
      termsVersion,
      marketingOptIn,
    });
    // Welcome mail carries no token and is optional: missing mail configuration
    // must not undo the existing approved invitation activation/session flow.
    if (mailOrigin) {
      try {
        await sendWelcomeEmail({
          to: activated.email,
          name: activated.name,
          loginUrl: `${mailOrigin}/login`,
        });
      } catch {
        console.error("[Auth] AUTH_WELCOME_EMAIL_UNAVAILABLE");
      }
    } else {
      console.warn("[Auth] AUTH_WELCOME_EMAIL_SKIPPED");
    }
    const session = await createSessionToken(activated.id);
    res.cookie(COOKIE_NAME, session, getCookieOptions(req));
    await tryProcessMoneybirdContact(activated.id);
    return res.status(201).json(activated);
  } catch (error) {
    if (error instanceof InvitationActivationError) {
      return res
        .status(403)
        .json({ error: error.message, code: "INVITATION_INVALID" });
    }
    console.error("[Auth] AUTH_ACTIVATION_FAILED");
    return res
      .status(500)
      .json({ error: "Accountactivatie is niet gelukt. Probeer het opnieuw." });
  }
});

authRouter.get("/verify-email", async (req, res) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!/^[a-f0-9]{96}$/.test(token)) return res.status(400).send("Deze verificatielink is ongeldig of verlopen.");
  const db = await getDb();
  if (!db) return res.status(503).send("Accountactivatie is tijdelijk niet beschikbaar.");
  const now = new Date();
  let result: number | null;
  try {
    result = await db.transaction(async tx => {
      const [row] = await tx.select().from(emailVerificationTokens).where(and(eq(emailVerificationTokens.token, token), isNull(emailVerificationTokens.usedAt), gt(emailVerificationTokens.expiresAt, now))).for("update").limit(1);
      if (!row) return null;
      await tx.update(emailVerificationTokens).set({ usedAt: now }).where(eq(emailVerificationTokens.id, row.id));
      await tx.update(users).set({ isActive: true, emailVerifiedAt: now }).where(and(eq(users.id, row.userId), eq(users.loginMethod, "email")));
      await queueMoneybirdContact(tx, row.userId);
      return row.userId;
    });
  } catch {
    console.warn("[Auth] Verification transaction deferred; no account or provider payload logged");
    return res.status(503).send("Accountactivatie is tijdelijk niet beschikbaar. Probeer deze link later opnieuw.");
  }
  if (!result) return res.status(400).send("Deze verificatielink is ongeldig of verlopen.");
  const session = await createSessionToken(result);
  res.cookie(COOKIE_NAME, session, getCookieOptions(req));
  await tryProcessMoneybirdContact(result);
  return res.redirect("/mijn/onboarding");
});

// POST /api/auth/logout
authRouter.post("/logout", (req, res) => {
  const isSecure =
    req.headers["x-forwarded-proto"] === "https" || req.protocol === "https";
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? "none" : "lax",
    path: "/",
  });
  return res.json({ success: true });
});

// POST /api/auth/forgot-password
authRouter.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body as { email?: string };
    if (!email) return res.status(400).json({ error: "E-mail is verplicht" });

    const mailOrigin = configuredAuthMailOrigin();
    if (!mailOrigin) return mailOriginUnavailable(res);
    // Only configured pilot recipients consume this durable one-attempt budget.
    // Refuse before account/token/mail access; never refund an uncertain delivery.
    await authorizeQuickActivatePilotReset(req, email.toLowerCase().trim(), { db: getDb });
    const db = await getDb();
    if (!db)
      return res.status(500).json({ error: "Database niet beschikbaar" });

    const result = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(eq(users.email, email.toLowerCase().trim()))
      .limit(1);
    const user = result[0];

    // Always return success to prevent email enumeration
    if (!user)
      return res.json({
        success: true,
        message: "Als dit e-mailadres bekend is, ontvangt u een resetlink.",
      });

    let acceptanceReservationId: string | null = null;
    if (isWoningPaspoortAcceptanceActive()) {
      const [customer] = await db.select({ id: customers.id }).from(customers).where(eq(customers.userId, user.id)).limit(1);
      const [property] = customer
        ? await db.select({ id: properties.id }).from(properties).where(eq(properties.customerId, customer.id)).limit(1)
        : [];
      if (!customer || !property || !bindWoningPaspoortAcceptanceIdentity({ email: user.email, customerId: customer.id, propertyId: property.id })) {
        return res.json({ success: true, message: "Als dit e-mailadres bekend is, ontvangt u een resetlink." });
      }
      acceptanceReservationId = reserveWoningPaspoortAcceptanceAction({
        email: user.email,
        action: "password_reset",
        customerId: customer.id,
        propertyId: property.id,
      });
      if (!acceptanceReservationId) {
        return res.json({ success: true, message: "Als dit e-mailadres bekend is, ontvangt u een resetlink." });
      }
    }

    // Generate token (short-lived in the isolated acceptance release, 2 hours otherwise)
    const token = randomBytes(48).toString("hex");
    const expiresAt = new Date(Date.now() + (acceptanceReservationId ? WONINGPASPOORT_ACCEPTANCE_TOKEN_MS : 2 * 60 * 60 * 1000));

    // Keep exactly one active reset link per account. A newly requested link
    // invalidates all earlier unused, unexpired links for this user.
    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(passwordResetTokens.userId, user.id),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date())
        )
      );

    await db
      .insert(passwordResetTokens)
      .values({ userId: user.id, token, expiresAt });

    // Only a fixed local app path is appended to the validated server origin.
    const resetUrl = `${mailOrigin}/wachtwoord-reset?token=${token}`;

    // Send reset email via Resend
    const emailResult = await sendPasswordResetEmail({
      to: user.email,
      name: user.name || user.email,
      resetUrl,
      acceptanceReservationId: acceptanceReservationId ?? undefined,
    });

    if (!emailResult.success) {
      if (acceptanceReservationId) {
        await db.delete(passwordResetTokens).where(eq(passwordResetTokens.token, token));
        releaseWoningPaspoortAcceptanceReservation(acceptanceReservationId);
      }
      console.error("[Auth] AUTH_PASSWORD_RESET_EMAIL_UNAVAILABLE");
    } else {
      console.log("[Auth] AUTH_PASSWORD_RESET_EMAIL_ACCEPTED");
    }

    return res.json({
      success: true,
      message:
        "Als dit e-mailadres bekend is, ontvangt u een e-mail met een resetlink.",
    });
  } catch {
    console.error("[Auth] AUTH_PASSWORD_RESET_REQUEST_FAILED");
    return res.status(500).json({ error: "Verzoek mislukt" });
  }
});

// POST /api/auth/reset-password
authRouter.post("/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body as {
      token?: string;
      password?: string;
    };
    if (!token || !password)
      return res
        .status(400)
        .json({ error: "Token en wachtwoord zijn verplicht" });
    if (password.length < 8)
      return res
        .status(400)
        .json({ error: "Wachtwoord moet minimaal 8 tekens bevatten" });

    const db = await getDb();
    if (!db)
      return res.status(500).json({ error: "Database niet beschikbaar" });

    const now = new Date();
    const tokenRows = await db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.token, token),
          gt(passwordResetTokens.expiresAt, now)
        )
      )
      .limit(1);
    const resetToken = tokenRows[0];

    if (!resetToken || resetToken.usedAt) {
      return res.status(400).json({ error: "Ongeldige of verlopen resetlink" });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await db
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, resetToken.userId));
    await db
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(eq(passwordResetTokens.id, resetToken.id));

    return res.json({
      success: true,
      message: "Wachtwoord succesvol gewijzigd",
    });
  } catch {
    console.error("[Auth] AUTH_PASSWORD_RESET_FAILED");
    return res.status(500).json({ error: "Wachtwoord reset mislukt" });
  }
});

// GET /api/auth/me
authRouter.get("/me", async (req, res) => {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) return res.json(null);

    const payload = await verifySessionToken(token);
    if (!payload) return res.json(null);

    const db = await getDb();
    if (!db) return res.json(null);

    const result = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1);

    const user = result[0];
    if (!user || !user.isActive) return res.json(null);

    return res.json(user);
  } catch {
    return res.json(null);
  }
});
