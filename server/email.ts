import { Resend } from "resend";
import { CURRENT_LEGAL_FOOTER } from "../shared/legalConfig";
import { assertCapabilityOpen, type EmailPurpose } from "./featureGates";
import { consumeWoningPaspoortAcceptanceReservation, type AcceptanceAction } from "./woningPaspoortAcceptance";

const resend = new Resend(process.env.RESEND_API_KEY);
// Sender address — uses env var RESEND_FROM if set, otherwise falls back to Resend's test sender
const configuredFrom = process.env.RESEND_FROM?.replaceAll("\\u003c", "<").replaceAll("\\u003e", ">").trim();
const FROM = configuredFrom || "MijnComfortabel <onboarding@resend.dev>";
const REPLY_TO = process.env.RESEND_REPLY_TO || undefined;

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, character => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "'": "&#39;",
      '"': "&quot;",
    };
    return entities[character] ?? character;
  });
}

// ── Generic send helper ────────────────────────────────────────────────────────
export async function sendEmail({
  to,
  subject,
  html,
  text,
  replyTo,
  releasePurpose,
  acceptanceAction,
  acceptanceReservationId,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  /** Only the two application templates declare a purpose; a limited release can match nothing else. */
  releasePurpose?: EmailPurpose;
  /** A one-time reservation from the isolated WoningPaspoort acceptance release. */
  acceptanceAction?: AcceptanceAction;
  acceptanceReservationId?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    if (acceptanceAction) {
      if (!acceptanceReservationId || !consumeWoningPaspoortAcceptanceReservation(acceptanceReservationId, to, acceptanceAction)) {
        console.warn("[email] EMAIL_ACCEPTANCE_NOT_AUTHORISED");
        return { success: false, error: "E-mailverzending is niet geautoriseerd voor deze tijdelijke acceptatieproef." };
      }
    } else {
      assertCapabilityOpen(
        "email",
        releasePurpose ? { capability: "email", purpose: releasePurpose, recipient: to } : undefined,
      );
    }
  } catch {
    console.warn("[email] EMAIL_RELEASE_BLOCKED");
    return { success: false, error: "E-mailverzending is tijdelijk niet beschikbaar tijdens de beveiligingscontrole." };
  }
  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to,
      subject,
      html,
      text,
      ...(replyTo ? { replyTo } : {}),
    });
    if (error) {
      console.error("[email] EMAIL_PROVIDER_REJECTED");
      return { success: false, error: "E-mailverzending is tijdelijk niet beschikbaar. Probeer het later opnieuw." };
    }
    return { success: true };
  } catch {
    console.error("[email] EMAIL_PROVIDER_UNAVAILABLE");
    return { success: false, error: "E-mailverzending is tijdelijk niet beschikbaar. Probeer het later opnieuw." };
  }
}

// ── Shared HTML wrapper ────────────────────────────────────────────────────────
function emailWrapper(content: string): string {
  return `<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MijnComfortabel</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:#1E3A5F;padding:24px 36px;">
              <img src="https://mijncomfort-a8mtknzo.manus.space/manus-storage/comfortabel-logo_8c90d4c3.png" alt="Comfortabel" style="height:36px;width:auto;display:block;filter:brightness(0) invert(1);" />
              <p style="margin:6px 0 0;color:rgba(255,255,255,0.6);font-size:12px;">Grip op uw woning. Rust in uw hoofd.</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:36px;">
              ${content}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 36px;text-align:center;">
              <p style="margin:0;color:#94a3b8;font-size:11px;">
                ${CURRENT_LEGAL_FOOTER}<br/>
                De privacyverklaring en algemene voorwaarden zijn gepubliceerd.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ── Template: e-mailverificatie ───────────────────────────────────────────────
export function sendEmailVerificationEmail({ to, name, verifyUrl }: { to: string; name: string; verifyUrl: string }) {
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Bevestig je e-mailadres</h2>
    <p style="margin:0 0 20px;color:#475569;font-size:15px;line-height:1.6;">Hallo ${escapeHtml(name)},<br/><br/>Klik op de knop om je gratis MijnComfortabel-account te activeren.</p>
    <div style="text-align:center;margin:28px 0;"><a href="${escapeHtml(verifyUrl)}" style="display:inline-block;background:#C9A84C;color:#fff;font-weight:700;font-size:15px;padding:14px 32px;border-radius:8px;text-decoration:none;">E-mailadres bevestigen</a></div>
    <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">Deze link is 24 uur geldig. Heb je dit niet aangevraagd, negeer deze e-mail dan.</p>
  `);
  return sendEmail({ to, subject: "Bevestig je e-mailadres — MijnComfortabel", html, text: `Hallo ${name},\n\nBevestig je e-mailadres via: ${verifyUrl}\n\nDeze link is 24 uur geldig.`, replyTo: REPLY_TO, releasePurpose: "email_verification" });
}
// ── Template: wachtwoord reset ─────────────────────────────────────────────────
export function sendPasswordResetEmail({
  to,
  name,
  resetUrl,
  acceptanceReservationId,
}: {
  to: string;
  name: string;
  resetUrl: string;
  acceptanceReservationId?: string;
}) {
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Wachtwoord opnieuw instellen</h2>
    <p style="margin:0 0 20px;color:#475569;font-size:15px;line-height:1.6;">
      Hallo ${name},<br/><br/>
      U heeft een verzoek ingediend om uw wachtwoord opnieuw in te stellen.
      Klik op de knop hieronder om een nieuw wachtwoord te kiezen.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${resetUrl}" style="display:inline-block;background:#C9A84C;color:#fff;font-weight:700;font-size:15px;padding:14px 32px;border-radius:8px;text-decoration:none;">
        Wachtwoord opnieuw instellen
      </a>
    </div>
    <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      Deze link is 1 uur geldig. Als u geen verzoek heeft ingediend, kunt u deze e-mail negeren.
      Uw wachtwoord blijft dan ongewijzigd.
    </p>
  `);

  return sendEmail({
    to,
    subject: "Wachtwoord opnieuw instellen — MijnComfortabel",
    html,
    text: `Hallo ${name},\n\nKlik op de volgende link om een nieuw wachtwoord in te stellen:\n${resetUrl}\n\nDeze link is 1 uur geldig.\n\nMijnComfortabel`,
    replyTo: REPLY_TO,
    acceptanceAction: acceptanceReservationId ? "password_reset" : undefined,
    acceptanceReservationId,
    releasePurpose: "password_reset",
  });
}

// ── Template: klant portaal uitnodiging ────────────────────────────────────────
export function sendInvitationEmail({
  to,
  name,
  inviteUrl,
  propertyAddress,
  invitedBy,
  acceptanceReservationId,
}: {
  to: string;
  name: string;
  inviteUrl: string;
  propertyAddress?: string;
  invitedBy?: string;
  acceptanceReservationId?: string;
}) {
  const propertyLine = propertyAddress
    ? `<p style="margin:0 0 16px;color:#475569;font-size:14px;">Uw woning: <strong>${propertyAddress}</strong></p>`
    : "";

  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Welkom bij MijnComfortabel</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">
      Hallo ${name},<br/><br/>
      ${invitedBy ? `${invitedBy} heeft` : "U bent"} uitgenodigd voor het MijnComfortabel portaal — uw persoonlijk woningdossier.
    </p>
    ${propertyLine}
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.6;">
      Via het portaal heeft u toegang tot uw Woningpaspoort™, onderhoudspunten, documenten en de AI Huismeester.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${inviteUrl}" style="display:inline-block;background:#1E3A5F;color:#fff;font-weight:700;font-size:15px;padding:14px 32px;border-radius:8px;text-decoration:none;">
        Toegang tot mijn portaal
      </a>
    </div>
    <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      Als u geen account heeft, volgt u de door uw beheerder verstrekte toegangsroute.
      Gebruik bij vragen het bestaande contactkanaal met uw beheerder.
    </p>
  `);

  return sendEmail({
    to,
    subject: "Uw uitnodiging voor MijnComfortabel",
    html,
    text: `Hallo ${name},\n\nU bent uitgenodigd voor het MijnComfortabel portaal.\n\nKlik op de volgende link om toegang te krijgen:\n${inviteUrl}\n\nMijnComfortabel`,
    replyTo: REPLY_TO,
    acceptanceAction: acceptanceReservationId ? "invitation" : undefined,
    acceptanceReservationId,
    releasePurpose: "invitation",
  });
}

// ── Template: rapport gereed ───────────────────────────────────────────────────
export function sendReportReadyEmail({
  to,
  name,
  reportType,
  propertyAddress,
  downloadUrl,
}: {
  to: string;
  name: string;
  reportType: string;
  propertyAddress: string;
  downloadUrl: string;
}) {
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Uw rapport is klaar</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">
      Hallo ${name},<br/><br/>
      Uw <strong>${reportType}</strong> voor <strong>${propertyAddress}</strong> is gereed en klaar om te downloaden.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${downloadUrl}" style="display:inline-block;background:#C9A84C;color:#fff;font-weight:700;font-size:15px;padding:14px 32px;border-radius:8px;text-decoration:none;">
        Rapport downloaden
      </a>
    </div>
    <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      U kunt het rapport ook altijd terugvinden in uw portaal onder het tabblad Downloads.
    </p>
  `);

  return sendEmail({
    to,
    subject: `Uw ${reportType} is klaar — MijnComfortabel`,
    html,
    text: `Hallo ${name},\n\nUw ${reportType} voor ${propertyAddress} is klaar.\n\nDownload via: ${downloadUrl}\n\nMijnComfortabel`,
  });
}

// ── Template: welkomstmail nieuwe gebruiker ────────────────────────────────────
export function sendWelcomeEmail({
  to,
  name,
  loginUrl,
}: {
  to: string;
  name: string;
  loginUrl: string;
}) {
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Welkom bij MijnComfortabel!</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">
      Hallo ${name},<br/><br/>
      Uw account is succesvol aangemaakt. U kunt nu inloggen op uw persoonlijk woningportaal.
    </p>
    <p style="margin:0 0 20px;color:#475569;font-size:14px;line-height:1.6;">
      Via het portaal heeft u toegang tot uw Woningpaspoort™, onderhoudspunten, documenten en de AI Huismeester.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${loginUrl}" style="display:inline-block;background:#1E3A5F;color:#fff;font-weight:700;font-size:15px;padding:14px 32px;border-radius:8px;text-decoration:none;">
        Naar mijn portaal
      </a>
    </div>
    <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      Gebruik bij vragen het bestaande contactkanaal met uw beheerder.
    </p>
  `);

  return sendEmail({
    to,
    subject: "Welkom bij MijnComfortabel — uw portaal is klaar",
    html,
    text: `Hallo ${name},\n\nUw account is aangemaakt. Log in via:\n${loginUrl}\n\nMijnComfortabel`,
  });
}

// ── Template: bestaande klant toegang tot portaal ───────────────────────────────
export function sendPortalAccessEmail({
  to,
  name,
  loginUrl,
  propertyAddress,
}: {
  to: string;
  name: string;
  loginUrl: string;
  propertyAddress?: string;
}) {
  const propertyLine = propertyAddress
    ? `<p style="margin:0 0 16px;color:#475569;font-size:14px;">Uw woning: <strong>${propertyAddress}</strong></p>`
    : "";
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Uw MijnComfortabel-portaal</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">
      Hallo ${name},<br/><br/>
      Uw bestaande MijnComfortabel-account heeft toegang tot uw woningportaal.
    </p>
    ${propertyLine}
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.6;">
      Gebruik uw bestaande e-mailadres en wachtwoord om in te loggen. U hoeft geen nieuw account aan te maken.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${loginUrl}" style="display:inline-block;background:#1E3A5F;color:#fff;font-weight:700;font-size:15px;padding:14px 32px;border-radius:8px;text-decoration:none;">
        Naar mijn portaal
      </a>
    </div>
    <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      Werkt uw wachtwoord niet? Gebruik dan de wachtwoord-reset op de inlogpagina.
    </p>
  `);
  return sendEmail({
    to,
    subject: "Toegang tot uw MijnComfortabel-portaal",
    html,
    text: `Hallo ${name},\n\nUw bestaande MijnComfortabel-account heeft toegang tot uw woningportaal. Log in via:\n${loginUrl}\n\nGebruik uw bestaande e-mailadres en wachtwoord.\n\nMijnComfortabel`,
  });
}

// ── Template: admin notificatie nieuwe registratie ─────────────────────────────
export function sendAdminNewUserEmail({
  adminEmail,
  userName,
  userEmail,
  registeredAt,
}: {
  adminEmail: string;
  userName: string;
  userEmail: string;
  registeredAt: string;
}) {
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Nieuwe registratie</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">
      Er heeft zich een nieuwe gebruiker aangemeld op MijnComfortabel.
    </p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 20px;">
      <tr><td style="padding:8px 0;color:#94a3b8;font-size:13px;width:120px;">Naam</td><td style="padding:8px 0;color:#1E3A5F;font-size:14px;font-weight:600;">${userName}</td></tr>
      <tr><td style="padding:8px 0;color:#94a3b8;font-size:13px;">E-mail</td><td style="padding:8px 0;color:#1E3A5F;font-size:14px;">${userEmail}</td></tr>
      <tr><td style="padding:8px 0;color:#94a3b8;font-size:13px;">Tijdstip</td><td style="padding:8px 0;color:#475569;font-size:13px;">${registeredAt}</td></tr>
    </table>
    <p style="margin:0 0 0;color:#94a3b8;font-size:12px;">
      Beheer gebruikers via het admin dashboard.
    </p>
  `);

  return sendEmail({
    to: adminEmail,
    subject: `Nieuwe registratie: ${userName} — MijnComfortabel`,
    html,
    text: `Nieuwe registratie:\nNaam: ${userName}\nE-mail: ${userEmail}\nTijdstip: ${registeredAt}\n\nMijnComfortabel`,
  });
}

// ── Template: Founding 100 bevestigingsmail applicant ──────────────────────────
export function sendFounding100ConfirmationEmail({
  to,
  name,
}: {
  to: string;
  name: string;
}) {
  const safeName = escapeHtml(name);
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Aanvraag ontvangen</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">
      Hallo ${safeName},<br/><br/>
      Dank je wel. We hebben je aanvraag ontvangen en nemen persoonlijk contact met je op om je woonvragen en de volgende stap te bespreken.
    </p>
    <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">
      Deze ontvangstbevestiging geeft geen directe accounttoegang en maakt geen account aan.
    </p>
    <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      Gebruik bij vragen het kanaal waarmee u zich heeft aangemeld.
    </p>
  `);

  return sendEmail({
    to,
    subject: "Aanvraag ontvangen — Comfortabel",
    html,
    text: `Hallo ${name},\n\nBedankt voor je aanmelding bij Comfortabel. We nemen persoonlijk contact met je op om je woonvragen en de volgende stap te bespreken.\n\nDeze ontvangstbevestiging geeft geen directe accounttoegang en maakt geen account aan.\n\nComfortabel`,
    releasePurpose: "application_confirmation",
  });
}

// ── Template: Founding 100 interne notificatie admin ──────────────────────────
export function sendFounding100InternalNotificationEmail({
  to,
  lead,
}: {
  to: string;
  lead: {
    reference: string;
    name: string;
    email: string;
    phone?: string;
    postalCode?: string;
    message?: string;
    privacyAccepted: boolean;
    contactConsent: boolean;
    marketingOptIn: boolean;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmTerm?: string;
    utmContent?: string;
    referrer?: string;
    landingPath?: string;
    submittedAt: string;
  };
}) {
  const safe = {
    reference: escapeHtml(lead.reference),
    name: escapeHtml(lead.name),
    email: escapeHtml(lead.email),
    phone: lead.phone ? escapeHtml(lead.phone) : "",
    postalCode: lead.postalCode ? escapeHtml(lead.postalCode) : "",
    message: lead.message ? escapeHtml(lead.message).replace(/\n/g, "<br/>") : "",
    submittedAt: escapeHtml(lead.submittedAt),
    utmSource: lead.utmSource ? escapeHtml(lead.utmSource) : "",
    utmMedium: lead.utmMedium ? escapeHtml(lead.utmMedium) : "",
    utmCampaign: lead.utmCampaign ? escapeHtml(lead.utmCampaign) : "",
    utmTerm: lead.utmTerm ? escapeHtml(lead.utmTerm) : "",
    utmContent: lead.utmContent ? escapeHtml(lead.utmContent) : "",
    referrer: lead.referrer ? escapeHtml(lead.referrer) : "",
    landingPath: lead.landingPath ? escapeHtml(lead.landingPath) : "",
  };
  const attributionRows = [
    ["UTM source", safe.utmSource],
    ["UTM medium", safe.utmMedium],
    ["UTM campaign", safe.utmCampaign],
    ["UTM term", safe.utmTerm],
    ["UTM content", safe.utmContent],
    ["Referrer", safe.referrer],
    ["Landing path", safe.landingPath],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `<tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">${label}</td><td style="padding:12px 16px;color:#475569;font-size:13px;">${value}</td></tr>`)
    .join("");
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Nieuwe Comfortabel-aanvraag</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">
      Een nieuwe aanvraag is opgeslagen via de publieke aanmeldflow.
    </p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 20px;background:#f8fafc;border-radius:8px;overflow:hidden;">
      <tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">Aanvraagreferentie</td><td style="padding:12px 16px;color:#1E3A5F;font-size:14px;font-weight:600;">${safe.reference}</td></tr>
      <tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">Naam</td><td style="padding:12px 16px;color:#1E3A5F;font-size:14px;font-weight:600;">${safe.name}</td></tr>
      <tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">E-mail</td><td style="padding:12px 16px;color:#1E3A5F;font-size:14px;">${safe.email}</td></tr>
      ${safe.phone ? `<tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">Telefoon</td><td style="padding:12px 16px;color:#1E3A5F;font-size:14px;">${safe.phone}</td></tr>` : ""}
      ${safe.postalCode ? `<tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">Postcode</td><td style="padding:12px 16px;color:#1E3A5F;font-size:14px;">${safe.postalCode}</td></tr>` : ""}
      <tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">Ontvangen op</td><td style="padding:12px 16px;color:#475569;font-size:13px;">${safe.submittedAt}</td></tr>
      <tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">Contacttoestemming</td><td style="padding:12px 16px;color:#475569;font-size:13px;">${lead.contactConsent ? "Ja" : "Nee"}</td></tr>
      <tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">Marketingtoestemming</td><td style="padding:12px 16px;color:#475569;font-size:13px;">${lead.marketingOptIn ? "Ja" : "Nee"}</td></tr>
      <tr><td style="padding:12px 16px;color:#94a3b8;font-size:13px;font-weight:600;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">Privacy geaccepteerd</td><td style="padding:12px 16px;color:#475569;font-size:13px;">${lead.privacyAccepted ? "Ja" : "Nee"}</td></tr>
      ${attributionRows}
    </table>
    ${safe.message ? `<div style="margin:0 0 20px;padding:16px;background:#f8fafc;border-left:4px solid #1E3A5F;border-radius:4px;"><p style="margin:0;color:#475569;font-size:13px;line-height:1.6;"><strong>Bericht:</strong><br/>${safe.message}</p></div>` : ""}
    <p style="margin:0 0 0;color:#94a3b8;font-size:12px;">
      Beheer aanmeldingen in het admin dashboard.
    </p>
  `);

  return sendEmail({
    to,
    subject: `Nieuwe Comfortabel-aanvraag ${lead.reference}: ${lead.name}`,
    html,
    text: `Nieuwe Comfortabel-aanvraag\n\nReferentie: ${lead.reference}\nNaam: ${lead.name}\nE-mail: ${lead.email}\n${lead.phone ? `Telefoon: ${lead.phone}\n` : ""}${lead.postalCode ? `Postcode: ${lead.postalCode}\n` : ""}Ontvangen op: ${lead.submittedAt}\nContacttoestemming: ${lead.contactConsent ? "Ja" : "Nee"}\nMarketingtoestemming: ${lead.marketingOptIn ? "Ja" : "Nee"}\nPrivacy geaccepteerd: ${lead.privacyAccepted ? "Ja" : "Nee"}\n${lead.message ? `Bericht:\n${lead.message}\n\n` : ""}Comfortabel`,
    releasePurpose: "application_internal",
  });
}

// ── Template: wettelijke herroepingsontvangstbevestiging ───────────────────────
export function renderRevocationConfirmationEmail({
  name,
  reference,
  receivedAt,
}: {
  name: string;
  reference: string;
  receivedAt: string;
}) {
  const safeName = escapeHtml(name);
  const safeReference = escapeHtml(reference);
  const safeReceivedAt = escapeHtml(receivedAt);
  return {
    subject: `Ontvangstbevestiging herroeping — ${safeReference}`,
    html: emailWrapper(`
      <h2 style="margin:0 0 8px;color:#1E3A5F;font-size:22px;font-weight:700;">Herroepingsverzoek ontvangen</h2>
      <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.6;">Hallo ${safeName},<br/><br/>We hebben je herroepingsverzoek ontvangen.</p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 20px;"><tr><td style="padding:8px 0;color:#94a3b8;font-size:13px;">Referentie</td><td style="padding:8px 0;color:#1E3A5F;font-size:14px;font-weight:700;">${safeReference}</td></tr><tr><td style="padding:8px 0;color:#94a3b8;font-size:13px;">Ontvangen</td><td style="padding:8px 0;color:#475569;font-size:13px;">${safeReceivedAt}</td></tr></table>
      <p style="margin:0;color:#94a3b8;font-size:12px;line-height:1.6;">Bewaar deze e-mail als ontvangstbewijs. Deze bevestiging maakt geen account aan en verwerkt geen betaling.</p>
    `),
    text: `Hallo ${name},\n\nWe hebben je herroepingsverzoek ontvangen.\n\nReferentie: ${reference}\nOntvangen: ${receivedAt}\n\nBewaar deze e-mail als ontvangstbewijs.\n\nComfortabel`,
  };
}

export function sendRevocationConfirmationEmail(input: {
  to: string;
  name: string;
  reference: string;
  receivedAt: string;
}) {
  const message = renderRevocationConfirmationEmail(input);
  return sendEmail({
    to: input.to,
    subject: message.subject,
    html: message.html,
    text: message.text,
    releasePurpose: "revocation_confirmation",
  });
}
