import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertContactIdentity,
  ContactProvisioningError,
  createMoneybirdContact,
  findMoneybirdContact,
  MoneybirdContactApiError,
  type MoneybirdContact,
  type MoneybirdContactSettings,
} from "./moneybirdContactsApi";

// Synthetic fixtures only. Never import env/config, database, auth or providers.
const SETTINGS: MoneybirdContactSettings = {
  administrationId: "10001",
  token: "synthetic-unit-test-token",
};
const REF = "comf_123e4567-e89b-12d3-a456-426614174000";
const EMAIL = "synthetic.person@example.invalid";
const INPUT = { externalCustomerId: REF, name: "Ada van Dijk", email: EMAIL };
const IDENTITY = {
  administrationId: SETTINGS.administrationId,
  externalCustomerId: REF,
  email: EMAIL,
};
const API = `https://moneybird.com/api/v2/${SETTINGS.administrationId}`;
const GET_URL = `${API}/contacts/customer_id/${REF}.json`;
const POST_URL = `${API}/contacts.json`;
const SECRET_MARKER = "PRIVATE_PROVIDER_RESPONSE_MUST_NOT_ESCAPE";
const fetchMock = vi.fn<typeof fetch>();

function contact(overrides: Record<string, unknown> = {}): MoneybirdContact {
  return {
    id: "300000000000000001",
    administration_id: SETTINGS.administrationId,
    customer_id: REF,
    email: EMAIL,
    archived: false,
    ...overrides,
  } as MoneybirdContact;
}

function json(value: unknown = contact(), status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function expectSafeError(
  promise: Promise<unknown>,
  code: string,
  retryable: boolean,
  mayHaveCreated: boolean
): Promise<MoneybirdContactApiError> {
  const error: unknown = await promise.then(
    () => null,
    failure => failure
  );
  expect(error).toBeInstanceOf(MoneybirdContactApiError);
  expect(error).toMatchObject({
    code,
    message: code,
    retryable,
    mayHaveCreated,
  });
  const safe = error as MoneybirdContactApiError;
  for (const representation of [
    String(safe),
    safe.stack ?? "",
    JSON.stringify(safe),
  ]) {
    expect(representation).not.toContain(SECRET_MARKER);
    expect(representation).not.toContain(SETTINGS.token);
    expect(representation).not.toContain(EMAIL);
  }
  expect(safe).not.toHaveProperty("cause");
  expect(safe).not.toHaveProperty("response");
  expect(safe).not.toHaveProperty("body");
  return safe;
}

beforeEach(() => {
  fetchMock.mockReset();
  // Missing injection must never permit a real request during this suite.
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("REAL_NETWORK_FORBIDDEN");
    })
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("contact lookup", () => {
  it("GETs exactly one contact by external reference, without query parameters", async () => {
    fetchMock.mockResolvedValue(json());
    await expect(
      findMoneybirdContact(SETTINGS, REF, fetchMock)
    ).resolves.toEqual(contact());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(GET_URL);
    expect(new URL(String(url)).origin).toBe("https://moneybird.com");
    expect(new URL(String(url)).search).toBe("");
    expect(options).toMatchObject({
      method: "GET",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${SETTINGS.token}`,
        Accept: "application/json",
      },
    });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options).not.toHaveProperty("body");
  });

  it("returns only identity fields, discarding provider PII", async () => {
    fetchMock.mockResolvedValue(
      json({ ...contact(), address1: SECRET_MARKER, sepa_iban: SECRET_MARKER })
    );
    const result = await findMoneybirdContact(SETTINGS, REF, fetchMock);
    expect(result).toEqual(contact());
    expect(JSON.stringify(result)).not.toContain(SECRET_MARKER);
  });

  it("returns null on 404 and never consumes an error body", async () => {
    const response = new Response(SECRET_MARKER, { status: 404 });
    const body = vi.spyOn(response, "json");
    const text = vi.spyOn(response, "text");
    fetchMock.mockResolvedValue(response);
    await expect(
      findMoneybirdContact(SETTINGS, REF, fetchMock)
    ).resolves.toBeNull();
    expect(body).not.toHaveBeenCalled();
    expect(text).not.toHaveBeenCalled();
  });

  it("normalizes the returned valid email", async () => {
    fetchMock.mockResolvedValue(
      json(contact({ email: " Synthetic.Person@Example.Invalid " }))
    );
    await expect(
      findMoneybirdContact(SETTINGS, REF, fetchMock)
    ).resolves.toEqual(contact());
  });

  it.each([
    ["administration_id", "99999"],
    ["customer_id", "comf_someone-else"],
  ])("refuses wrong %s on lookup", async (field, value) => {
    fetchMock.mockResolvedValue(json(contact({ [field]: value })));
    await expectSafeError(
      findMoneybirdContact(SETTINGS, REF, fetchMock),
      "CONTACT_IDENTITY_MISMATCH",
      false,
      false
    );
  });

  it("allows a syntactically valid found email only until parent identity validation", async () => {
    fetchMock.mockResolvedValue(
      json(contact({ email: "someone.else@example.invalid" }))
    );
    const found = await findMoneybirdContact(SETTINGS, REF, fetchMock);
    expect(() => assertContactIdentity(found!, IDENTITY)).toThrow(
      "CONTACT_IDENTITY_MISMATCH"
    );
  });

  it.each([201, 202, 204, 301, 302])(
    "accepts no GET success status other than 200 (%s)",
    async status => {
      fetchMock.mockResolvedValue(new Response(null, { status }));
      await expectSafeError(
        findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_UNEXPECTED_STATUS",
        false,
        false
      );
    }
  );
});

describe("minimal contact creation", () => {
  it("POSTs precisely the minimal personal contact payload and no idempotency header", async () => {
    fetchMock.mockResolvedValue(json(contact(), 201));
    await expect(
      createMoneybirdContact(
        SETTINGS,
        {
          ...INPUT,
          name: "  Ada   van Dijk  ",
          email: " Synthetic.Person@Example.Invalid ",
          address1: SECRET_MARKER,
          bank_account: SECRET_MARKER,
        } as typeof INPUT,
        fetchMock
      )
    ).resolves.toEqual(contact());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(POST_URL);
    expect(options).toMatchObject({ method: "POST", redirect: "error" });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.headers).toEqual({
      Authorization: `Bearer ${SETTINGS.token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      contact: {
        firstname: "Ada van",
        lastname: "Dijk",
        email: EMAIL,
        customer_id: REF,
        country: "NL",
        direct_debit: false,
      },
    });
    expect(String(options?.body)).not.toContain(SECRET_MARKER);
    expect(String(options?.body)).not.toMatch(
      /company_name|address|iban|mandate|invoice|send/i
    );
  });

  it("keeps genuine Unicode names and splits only at the last word", async () => {
    fetchMock.mockResolvedValue(json(contact(), 201));
    await createMoneybirdContact(
      SETTINGS,
      { ...INPUT, name: "Zoë María de León" },
      fetchMock
    );
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.contact.firstname).toBe("Zoë María de");
    expect(body.contact.lastname).toBe("León");
  });

  it.each([
    "Prince",
    "",
    "   ",
    "John\nDoe",
    "John 123",
    "John -",
    "John\tDoe",
  ])("refuses incomplete/fabricated names without POST (%j)", async name => {
    const error = await expectSafeError(
      createMoneybirdContact(SETTINGS, { ...INPUT, name }, fetchMock),
      "CONTACT_NAME_INCOMPLETE",
      false,
      false
    );
    expect(error).toBeInstanceOf(ContactProvisioningError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "not-email",
    "a@example.invalid\n",
    "a@example.invalid\r\nBcc: bad@example.invalid",
    "",
  ])(
    "rejects invalid/control-character email without POST (%j)",
    async email => {
      await expectSafeError(
        createMoneybirdContact(SETTINGS, { ...INPUT, email }, fetchMock),
        "CONTACT_INPUT_INVALID",
        false,
        false
      );
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["administration_id", "99999"],
    ["customer_id", "comf_wrong"],
    ["email", "wrong@example.invalid"],
  ])("requires exact POST response identity for %s", async (field, value) => {
    fetchMock.mockResolvedValue(json(contact({ [field]: value }), 201));
    await expectSafeError(
      createMoneybirdContact(SETTINGS, INPUT, fetchMock),
      "CONTACT_IDENTITY_MISMATCH",
      false,
      true
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([200, 202, 204, 302])(
    "never treats unexpected POST status %s as successful or safe to retry",
    async status => {
      fetchMock.mockResolvedValue(new Response(null, { status }));
      await expectSafeError(
        createMoneybirdContact(SETTINGS, INPUT, fetchMock),
        "CONTACT_UNEXPECTED_STATUS",
        false,
        true
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  );
});

describe("strict response identity schema", () => {
  const invalid: Array<[string, unknown]> = [
    ["id", 30003],
    ["id", ""],
    ["id", "1".repeat(31)],
    ["id", "30003\n"],
    ["id", "https://evil.invalid/123"],
    ["id", "3e12"],
    ["id", " 30003"],
    ["administration_id", 10001],
    ["administration_id", "10001\n"],
    ["customer_id", 123],
    ["customer_id", `${REF}\n`],
    ["customer_id", "wrong/origin"],
    ["email", null],
    ["email", "invalid"],
    ["email", `${EMAIL}\n`],
    ["archived", undefined],
    ["archived", "false"],
    ["archived", 0],
  ];
  it.each(invalid)(
    "rejects malformed GET field %s=%j",
    async (field, value) => {
      fetchMock.mockResolvedValue(json(contact({ [field]: value })));
      await expectSafeError(
        findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_INVALID_RESPONSE",
        false,
        false
      );
    }
  );

  it.each(invalid)(
    "marks malformed POST field %s=%j as possibly created",
    async (field, value) => {
      fetchMock.mockResolvedValue(json(contact({ [field]: value }), 201));
      await expectSafeError(
        createMoneybirdContact(SETTINGS, INPUT, fetchMock),
        "CONTACT_INVALID_RESPONSE",
        false,
        true
      );
    }
  );

  it.each([null, [], [contact()], { contacts: [contact()] }, "30003"])(
    "rejects non-single-contact GET body (%j)",
    async value => {
      fetchMock.mockResolvedValue(json(value));
      await expectSafeError(
        findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_INVALID_RESPONSE",
        false,
        false
      );
    }
  );

  it.each([false, true])("rejects archived contacts (POST=%s)", async post => {
    fetchMock.mockResolvedValue(
      json(contact({ archived: true }), post ? 201 : 200)
    );
    await expectSafeError(
      post
        ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
        : findMoneybirdContact(SETTINGS, REF, fetchMock),
      "CONTACT_ARCHIVED",
      false,
      post
    );
  });

  it("accepts up to 30 decimal ID digits without numeric coercion or precision loss", async () => {
    const longId = "9".repeat(30);
    fetchMock.mockResolvedValue(json(contact({ id: longId })));
    const result = await findMoneybirdContact(SETTINGS, REF, fetchMock);
    expect(result?.id).toBe(longId);
  });

  it.each([false, true])(
    "rejects malformed JSON safely (POST=%s)",
    async post => {
      fetchMock.mockResolvedValue(
        new Response(`{${SECRET_MARKER}`, { status: post ? 201 : 200 })
      );
      await expectSafeError(
        post
          ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
          : findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_INVALID_RESPONSE",
        false,
        post
      );
    }
  );
});

describe("parent identity assertion", () => {
  it("accepts exact identity with trim/lowercase email normalization", () => {
    expect(
      assertContactIdentity(contact(), {
        ...IDENTITY,
        email: " Synthetic.Person@Example.Invalid ",
      })
    ).toBeUndefined();
  });

  it.each([
    { administration_id: "99999" },
    { customer_id: "COMF_other" },
    { email: "different@example.invalid" },
    { customer_id: REF.toUpperCase() },
  ])(
    "requires exact administration/reference/normalized email (%j)",
    overrides => {
      expect(() => assertContactIdentity(contact(overrides), IDENTITY)).toThrow(
        "CONTACT_IDENTITY_MISMATCH"
      );
    }
  );

  it("refuses archived contacts on assertion as well", () => {
    expect(() =>
      assertContactIdentity(contact({ archived: true }), IDENTITY)
    ).toThrow("CONTACT_ARCHIVED");
  });

  it.each([
    { administrationId: "10001\n" },
    { externalCustomerId: `${REF}\n` },
    { email: "invalid" },
  ])("refuses invalid expected identity (%j)", overrides => {
    expect(() =>
      assertContactIdentity(contact(), { ...IDENTITY, ...overrides })
    ).toThrow("CONTACT_INPUT_INVALID");
  });
});

describe("input and origin boundary", () => {
  it.each([
    "",
    "a".repeat(81),
    `${REF}\n`,
    "../contacts",
    "a/b",
    "a?email=private",
    "https://evil.invalid",
    "a%2fb",
    "a b",
  ])(
    "rejects invalid external reference before GET/POST (%j)",
    async externalCustomerId => {
      await expectSafeError(
        findMoneybirdContact(SETTINGS, externalCustomerId, fetchMock),
        "CONTACT_INPUT_INVALID",
        false,
        false
      );
      await expectSafeError(
        createMoneybirdContact(
          SETTINGS,
          { ...INPUT, externalCustomerId },
          fetchMock
        ),
        "CONTACT_INPUT_INVALID",
        false,
        false
      );
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each(["a", "a".repeat(80), "Comf_AbC-123"])(
    "accepts the specified reference alphabet and length (%s)",
    async ref => {
      fetchMock.mockResolvedValue(json(contact({ customer_id: ref })));
      await findMoneybirdContact(SETTINGS, ref, fetchMock);
      expect(fetchMock.mock.calls[0][0]).toBe(
        `${API}/contacts/customer_id/${encodeURIComponent(ref)}.json`
      );
    }
  );

  it.each([
    { administrationId: "https://evil.invalid" },
    { administrationId: "10001\n" },
    { administrationId: "1".repeat(31) },
    { administrationId: 10001 },
    { token: "" },
    { token: "bad\r\nInjected: true" },
    { token: " spaced " },
  ])(
    "rejects settings before transmitting credentials (%j)",
    async overrides => {
      const settings = {
        ...SETTINGS,
        ...overrides,
      } as MoneybirdContactSettings;
      await expectSafeError(
        findMoneybirdContact(settings, REF, fetchMock),
        "CONTACT_SETTINGS_INVALID",
        false,
        false
      );
      await expectSafeError(
        createMoneybirdContact(settings, INPUT, fetchMock),
        "CONTACT_SETTINGS_INVALID",
        false,
        false
      );
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each([false, true])(
    "rejects wrong-origin success responses (POST=%s)",
    async post => {
      const response = json(contact(), post ? 201 : 200);
      Object.defineProperty(response, "url", {
        value: "https://evil.invalid/stolen",
      });
      fetchMock.mockResolvedValue(response);
      await expectSafeError(
        post
          ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
          : findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_INVALID_RESPONSE",
        false,
        post
      );
    }
  );

  it.each([false, true])(
    "rejects redirected success responses (POST=%s)",
    async post => {
      const response = json(contact(), post ? 201 : 200);
      Object.defineProperty(response, "redirected", { value: true });
      fetchMock.mockResolvedValue(response);
      await expectSafeError(
        post
          ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
          : findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_INVALID_RESPONSE",
        false,
        post
      );
    }
  );

  it("accepts native response URL only if it is the exact requested endpoint", async () => {
    const response = json();
    Object.defineProperty(response, "url", { value: GET_URL });
    fetchMock.mockResolvedValue(response);
    await expect(
      findMoneybirdContact(SETTINGS, REF, fetchMock)
    ).resolves.toEqual(contact());
  });
});

describe("HTTP classification and privacy", () => {
  const httpCases: Array<[number, string, boolean]> = [
    [400, "CONTACT_REJECTED", false],
    [401, "CONTACT_UNAUTHORIZED", false],
    [403, "CONTACT_FORBIDDEN", false],
    [404, "CONTACT_NOT_FOUND", false],
    [422, "CONTACT_REJECTED", false],
    [409, "CONTACT_CONFLICT", true],
    [429, "CONTACT_RATE_LIMITED", true],
    [500, "CONTACT_REMOTE_UNAVAILABLE", true],
    [502, "CONTACT_REMOTE_UNAVAILABLE", true],
    [503, "CONTACT_REMOTE_UNAVAILABLE", true],
  ];
  it.each(httpCases)(
    "POST %s uses safe code %s and never retries blindly",
    async (status, code, ambiguous) => {
      const response = new Response(
        `${SECRET_MARKER} ${EMAIL} ${SETTINGS.token}`,
        { status }
      );
      const jsonSpy = vi.spyOn(response, "json");
      const textSpy = vi.spyOn(response, "text");
      fetchMock.mockResolvedValue(response);
      await expectSafeError(
        createMoneybirdContact(SETTINGS, INPUT, fetchMock),
        code,
        false,
        ambiguous
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(jsonSpy).not.toHaveBeenCalled();
      expect(textSpy).not.toHaveBeenCalled();
    }
  );

  it.each(httpCases.filter(([status]) => status !== 404))(
    "GET %s classifies without response body leakage",
    async (status, code) => {
      const response = new Response(SECRET_MARKER, { status });
      const jsonSpy = vi.spyOn(response, "json");
      const textSpy = vi.spyOn(response, "text");
      fetchMock.mockResolvedValue(response);
      await expectSafeError(
        findMoneybirdContact(SETTINGS, REF, fetchMock),
        code,
        status === 429 || status >= 500,
        false
      );
      expect(jsonSpy).not.toHaveBeenCalled();
      expect(textSpy).not.toHaveBeenCalled();
    }
  );

  it.each([false, true])(
    "sanitizes transport exceptions and preserves creation ambiguity (POST=%s)",
    async post => {
      fetchMock.mockRejectedValue(
        new Error(`${SECRET_MARKER} ${SETTINGS.token} ${EMAIL}`)
      );
      await expectSafeError(
        post
          ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
          : findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_NETWORK_ERROR",
        !post,
        post
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  );

  it("never logs raw HTTP bodies or transport failures", async () => {
    const spies = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "error"),
      vi.spyOn(console, "info"),
    ];
    fetchMock.mockResolvedValueOnce(
      new Response(SECRET_MARKER, { status: 422 })
    );
    await expectSafeError(
      createMoneybirdContact(SETTINGS, INPUT, fetchMock),
      "CONTACT_REJECTED",
      false,
      false
    );
    fetchMock.mockRejectedValueOnce(new Error(SECRET_MARKER));
    await expectSafeError(
      findMoneybirdContact(SETTINGS, REF, fetchMock),
      "CONTACT_NETWORK_ERROR",
      true,
      false
    );
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("allowlists codes even when a caller passes a raw provider string", () => {
    const error = new MoneybirdContactApiError(SECRET_MARKER, false, true);
    expect(error.code).toBe("CONTACT_API_ERROR");
    expect(error.message).toBe("CONTACT_API_ERROR");
    expect(JSON.stringify(error)).not.toContain(SECRET_MARKER);
  });
});

describe("8-second complete HTTP deadline", () => {
  it.each([false, true])(
    "bounds a non-cooperative transport to exactly 8000ms (POST=%s)",
    async post => {
      vi.useFakeTimers();
      fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
      const result = post
        ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
        : findMoneybirdContact(SETTINGS, REF, fetchMock);
      const checked = expectSafeError(result, "CONTACT_TIMEOUT", !post, post);
      const signal = fetchMock.mock.calls[0][1]?.signal;
      await vi.advanceTimersByTimeAsync(7999);
      expect(signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await checked;
      expect(signal?.aborted).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it.each([false, true])(
    "also bounds a stalled JSON response body (POST=%s)",
    async post => {
      vi.useFakeTimers();
      const response = json(contact(), post ? 201 : 200);
      vi.spyOn(response, "json").mockImplementation(
        () => new Promise(() => {})
      );
      fetchMock.mockResolvedValue(response);
      const checked = expectSafeError(
        post
          ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
          : findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_TIMEOUT",
        !post,
        post
      );
      await vi.advanceTimersByTimeAsync(8000);
      await checked;
      expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it("clears its deadline after success", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(json());
    await findMoneybirdContact(SETTINGS, REF, fetchMock);
    expect(vi.getTimerCount()).toBe(0);
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(false);
  });

  it("clears its deadline after definitive rejection", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    await expectSafeError(
      createMoneybirdContact(SETTINGS, INPUT, fetchMock),
      "CONTACT_UNAUTHORIZED",
      false,
      false
    );
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("response transport and exact endpoint regressions", () => {
  it.each([false, true])(
    "classifies interrupted JSON body transport safely (POST=%s)",
    async post => {
      const response = json(contact(), post ? 201 : 200);
      vi.spyOn(response, "json").mockRejectedValue(
        new TypeError(`${SECRET_MARKER} ${SETTINGS.token}`)
      );
      fetchMock.mockResolvedValue(response);
      await expectSafeError(
        post
          ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
          : findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_NETWORK_ERROR",
        !post,
        post
      );
    }
  );

  it.each([false, true])(
    "rejects a same-origin response from another contact endpoint (POST=%s)",
    async post => {
      const response = json(contact(), post ? 201 : 200);
      Object.defineProperty(response, "url", {
        value: `${API}/contacts/99999.json`,
      });
      fetchMock.mockResolvedValue(response);
      await expectSafeError(
        post
          ? createMoneybirdContact(SETTINGS, INPUT, fetchMock)
          : findMoneybirdContact(SETTINGS, REF, fetchMock),
        "CONTACT_INVALID_RESPONSE",
        false,
        post
      );
    }
  );

  it("uses the global fetch when no implementation is passed without contacting a provider", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(json());
    await expect(findMoneybirdContact(SETTINGS, REF)).resolves.toEqual(
      contact()
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
