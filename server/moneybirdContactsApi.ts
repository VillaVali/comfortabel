import { z } from "zod";

/**
 * Contact-only adapter. No environment, database, billing, mandate or mail access.
 * Official contracts (checked 2026-12-01):
 * https://developer.moneybird.com/api/contacts
 * https://developer.moneybird.com/integration/creating-sales-invoices
 * Contacts accept existing scopes such as settings or sales_invoices; there is
 * no separate contacts scope or documented API idempotency header to invent.
 */
export type MoneybirdContactSettings = {
  administrationId: string;
  token: string;
};

export type MoneybirdContact = {
  id: string;
  administration_id: string;
  customer_id: string;
  email: string;
  archived: boolean;
};

export type MoneybirdContactIdentity = {
  administrationId: string;
  externalCustomerId: string;
  email: string;
};

export type CreateMoneybirdContactInput = {
  externalCustomerId: string;
  name: string;
  email: string;
};

const SAFE_CODES = [
  "CONTACT_API_ERROR",
  "CONTACT_SETTINGS_INVALID",
  "CONTACT_INPUT_INVALID",
  "CONTACT_NAME_INCOMPLETE",
  "CONTACT_UNAUTHORIZED",
  "CONTACT_FORBIDDEN",
  "CONTACT_NOT_FOUND",
  "CONTACT_REJECTED",
  "CONTACT_CONFLICT",
  "CONTACT_RATE_LIMITED",
  "CONTACT_REMOTE_UNAVAILABLE",
  "CONTACT_UNEXPECTED_STATUS",
  "CONTACT_NETWORK_ERROR",
  "CONTACT_TIMEOUT",
  "CONTACT_INVALID_RESPONSE",
  "CONTACT_IDENTITY_MISMATCH",
  "CONTACT_ARCHIVED",
  "CONTACT_IDENTITY_CHANGED",
  "CONTACT_ALREADY_LINKED",
  "CONTACT_CREATE_UNCONFIRMED",
] as const;
export type MoneybirdContactApiErrorCode = (typeof SAFE_CODES)[number];
const safeCodes: ReadonlySet<string> = new Set(SAFE_CODES);

/** Only allowlisted codes reach messages; never retain a body, token or cause. */
export class MoneybirdContactApiError extends Error {
  readonly code: MoneybirdContactApiErrorCode;
  readonly retryable: boolean;
  readonly mayHaveCreated: boolean;

  constructor(code: string, retryable: boolean, mayHaveCreated: boolean) {
    const safeCode = safeCodes.has(code)
      ? (code as MoneybirdContactApiErrorCode)
      : "CONTACT_API_ERROR";
    super(safeCode);
    this.name = "MoneybirdContactApiError";
    this.code = safeCode;
    this.retryable = retryable;
    this.mayHaveCreated = mayHaveCreated;
  }
}

export class ContactProvisioningError extends MoneybirdContactApiError {
  constructor(code: string, retryable: boolean, mayHaveCreated: boolean) {
    super(code, retryable, mayHaveCreated);
    this.name = "ContactProvisioningError";
  }
}

// Absolute end assertions deliberately reject even a final newline (unlike $).
const remoteId = /^[0-9]{1,30}(?![\s\S])/;
const externalReference = /^[a-zA-Z0-9_-]{1,80}(?![\s\S])/;
const controls = /[\u0000-\u001f\u007f]/;
const hasLetter = new RegExp("\\p{L}", "u");
const emailSchema = z.string().email();
const TIMEOUT_MS = 8_000;

function isRemoteId(value: unknown): value is string {
  return typeof value === "string" && remoteId.test(value);
}

function isExternalReference(value: unknown): value is string {
  return typeof value === "string" && externalReference.test(value);
}

function normalizedEmail(value: unknown): string | null {
  if (typeof value !== "string" || controls.test(value)) return null;
  const email = value.trim().toLowerCase();
  return emailSchema.safeParse(email).success ? email : null;
}

function validateSettings(settings: MoneybirdContactSettings): void {
  if (
    !settings ||
    !isRemoteId(settings.administrationId) ||
    typeof settings.token !== "string" ||
    !settings.token.trim() ||
    settings.token !== settings.token.trim() ||
    controls.test(settings.token)
  ) {
    throw new MoneybirdContactApiError(
      "CONTACT_SETTINGS_INVALID",
      false,
      false
    );
  }
}

function validateReference(value: unknown): asserts value is string {
  if (!isExternalReference(value)) {
    throw new MoneybirdContactApiError("CONTACT_INPUT_INVALID", false, false);
  }
}

function parseContact(
  value: unknown,
  mayHaveCreated: boolean
): MoneybirdContact {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new MoneybirdContactApiError(
      "CONTACT_INVALID_RESPONSE",
      false,
      mayHaveCreated
    );
  }
  const data = value as Record<string, unknown>;
  const email = normalizedEmail(data.email);
  if (
    !isRemoteId(data.id) ||
    !isRemoteId(data.administration_id) ||
    !isExternalReference(data.customer_id) ||
    email === null ||
    typeof data.archived !== "boolean"
  ) {
    throw new MoneybirdContactApiError(
      "CONTACT_INVALID_RESPONSE",
      false,
      mayHaveCreated
    );
  }
  if (data.archived) {
    throw new MoneybirdContactApiError(
      "CONTACT_ARCHIVED",
      false,
      mayHaveCreated
    );
  }
  // Return only the five link-identity fields, not the provider's complete PII.
  return {
    id: data.id,
    administration_id: data.administration_id,
    customer_id: data.customer_id,
    email,
    archived: false,
  };
}

/**
 * Required before linking a found contact: find cannot know the account email.
 * Any mismatch or archived/malformed record requires review, not another POST.
 */
export function assertContactIdentity(
  contact: MoneybirdContact,
  identity: MoneybirdContactIdentity
): void {
  const expectedEmail = normalizedEmail(identity?.email);
  if (
    !identity ||
    !isRemoteId(identity.administrationId) ||
    !isExternalReference(identity.externalCustomerId) ||
    expectedEmail === null
  ) {
    throw new MoneybirdContactApiError("CONTACT_INPUT_INVALID", false, false);
  }
  const parsed = parseContact(contact, false);
  if (
    parsed.administration_id !== identity.administrationId ||
    parsed.customer_id !== identity.externalCustomerId ||
    parsed.email !== expectedEmail
  ) {
    throw new MoneybirdContactApiError(
      "CONTACT_IDENTITY_MISMATCH",
      false,
      false
    );
  }
}

function httpError(status: number, isPost: boolean): MoneybirdContactApiError {
  if (status === 409)
    return new MoneybirdContactApiError("CONTACT_CONFLICT", false, isPost);
  if (status === 429)
    return new MoneybirdContactApiError(
      "CONTACT_RATE_LIMITED",
      !isPost,
      isPost
    );
  if (status >= 500 && status <= 599) {
    return new MoneybirdContactApiError(
      "CONTACT_REMOTE_UNAVAILABLE",
      !isPost,
      isPost
    );
  }
  const definitiveRejections: Partial<
    Record<number, MoneybirdContactApiErrorCode>
  > = {
    400: "CONTACT_REJECTED",
    401: "CONTACT_UNAUTHORIZED",
    403: "CONTACT_FORBIDDEN",
    404: "CONTACT_NOT_FOUND",
    422: "CONTACT_REJECTED",
  };
  const code = definitiveRejections[status];
  return new MoneybirdContactApiError(
    code ?? "CONTACT_UNEXPECTED_STATUS",
    false,
    isPost && !code
  );
}

/** Covers fetch AND reading/validating JSON, even if injected fetch ignores abort. */
async function boundedRequest<T>(
  isPost: boolean,
  operation: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // Reject before abort listeners can settle the transport promise.
      reject(new MoneybirdContactApiError("CONTACT_TIMEOUT", !isPost, isPost));
      controller.abort();
    }, TIMEOUT_MS);
  });
  try {
    return await Promise.race([operation(controller.signal), timeout]);
  } catch (error) {
    if (error instanceof MoneybirdContactApiError) throw error;
    // Do not attach the original error as a cause: it may contain credentials.
    throw new MoneybirdContactApiError(
      "CONTACT_NETWORK_ERROR",
      !isPost,
      isPost
    );
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function readContact(
  response: Response,
  url: string,
  isPost: boolean
): Promise<MoneybirdContact> {
  // Native fetch follows no redirects. Also reject unexpected injected responses.
  if (response.redirected || (response.url && response.url !== url)) {
    throw new MoneybirdContactApiError(
      "CONTACT_INVALID_RESPONSE",
      false,
      isPost
    );
  }
  let value: unknown;
  try {
    value = await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw new MoneybirdContactApiError(
        "CONTACT_NETWORK_ERROR",
        !isPost,
        isPost
      );
    }
    throw new MoneybirdContactApiError(
      "CONTACT_INVALID_RESPONSE",
      false,
      isPost
    );
  }
  return parseContact(value, isPost);
}

export async function findMoneybirdContact(
  settings: MoneybirdContactSettings,
  externalCustomerId: string,
  fetchImpl: typeof fetch = fetch
): Promise<MoneybirdContact | null> {
  validateSettings(settings);
  validateReference(externalCustomerId);
  const url = `https://moneybird.com/api/v2/${settings.administrationId}/contacts/customer_id/${encodeURIComponent(externalCustomerId)}.json`;
  return boundedRequest(false, async signal => {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${settings.token}`,
        Accept: "application/json",
      },
      redirect: "error",
      signal,
    });
    if (response.redirected || (response.url && response.url !== url)) {
      throw new MoneybirdContactApiError(
        "CONTACT_INVALID_RESPONSE",
        false,
        false
      );
    }
    if (response.status === 404) return null;
    if (response.status !== 200) throw httpError(response.status, false);
    const contact = await readContact(response, url, false);
    assertContactIdentity(contact, {
      administrationId: settings.administrationId,
      externalCustomerId,
      email: contact.email,
    });
    return contact;
  });
}

export async function createMoneybirdContact(
  settings: MoneybirdContactSettings,
  input: CreateMoneybirdContactInput,
  fetchImpl: typeof fetch = fetch
): Promise<MoneybirdContact> {
  validateSettings(settings);
  validateReference(input?.externalCustomerId);
  const email = normalizedEmail(input?.email);
  if (email === null)
    throw new MoneybirdContactApiError("CONTACT_INPUT_INVALID", false, false);
  if (typeof input.name !== "string" || controls.test(input.name)) {
    throw new ContactProvisioningError("CONTACT_NAME_INCOMPLETE", false, false);
  }
  const parts = input.name.trim().split(/\s+/);
  if (parts.length < 2 || parts.some(part => !hasLetter.test(part))) {
    throw new ContactProvisioningError("CONTACT_NAME_INCOMPLETE", false, false);
  }
  const lastname = parts.pop()!;
  const firstname = parts.join(" ");
  const url = `https://moneybird.com/api/v2/${settings.administrationId}/contacts.json`;
  const body = JSON.stringify({
    contact: {
      firstname,
      lastname,
      email,
      customer_id: input.externalCustomerId,
      country: "NL",
      direct_debit: false,
    },
  });
  return boundedRequest(true, async signal => {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      redirect: "error",
      signal,
      body,
    });
    if (response.status !== 201) throw httpError(response.status, true);
    const contact = await readContact(response, url, true);
    try {
      assertContactIdentity(contact, {
        administrationId: settings.administrationId,
        externalCustomerId: input.externalCustomerId,
        email,
      });
    } catch (error) {
      if (error instanceof MoneybirdContactApiError) {
        throw new MoneybirdContactApiError(error.code, false, true);
      }
      throw error;
    }
    return contact;
  });
}
