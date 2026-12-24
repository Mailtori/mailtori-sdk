import {
  AuthError,
  ConcurrencyLimitError,
  DailyInboxLimitError,
  MessageLimitError,
  NotFoundError,
  TestInboxError,
  WaitTimeoutError,
} from "./errors.js";
import type {
  ApiErrorEnvelope,
  ApiKeySummary,
  EmailDelivery,
  ExtractEmailOptions,
  Inbox,
  IssuedApiKey,
  TenantUsageSummary,
  TestInboxClientOptions,
  WaitForEmailOptions,
} from "./types.js";

function parseWaitDurationMs(
  wait: number | string | undefined,
): number | undefined {
  if (wait === undefined) return undefined;

  if (typeof wait === "number") {
    return Number.isFinite(wait) && wait > 0 ? Math.round(wait) : undefined;
  }

  const trimmed = wait.trim();
  const secondsMatch = /^(\d+(?:\.\d+)?)s$/i.exec(trimmed);
  if (secondsMatch?.[1]) {
    const ms = Math.round(Number(secondsMatch[1]) * 1000);
    return Number.isFinite(ms) && ms > 0 ? ms : undefined;
  }

  const msMatch = /^(\d+)ms$/i.exec(trimmed);
  if (msMatch?.[1]) {
    const ms = Number(msMatch[1]);
    return Number.isFinite(ms) && ms > 0 ? ms : undefined;
  }

  const rawNum = Number(trimmed);
  return Number.isFinite(rawNum) && rawNum > 0 ? Math.round(rawNum) : undefined;
}

function combineSignals(
  ...signals: Array<AbortSignal | undefined>
): AbortSignal | undefined {
  const active = signals.filter((s): s is AbortSignal => s !== undefined);
  if (active.length === 0) return undefined;
  if (active.length === 1) return active[0];
  return AbortSignal.any(active);
}

/**
 * Client for creating disposable Mailtori inboxes, waiting for emails, and
 * retrieving parsed messages, verification codes, and action links.
 *
 * @category Client
 *
 * @remarks
 * All requests use Bearer API key authentication. Reuse the client for multiple
 * operations; inbox isolation is handled by the API.
 *
 * Fetch failures, request timeouts, and cancellation that reject the fetch
 * are wrapped in {@link TestInboxError} with status `0` and code
 * `NETWORK_ERROR`. HTTP 408 responses instead produce {@link WaitTimeoutError}.
 * Unrecognized HTTP 429 codes are mapped to {@link ConcurrencyLimitError}.
 * Failures while decoding a successful response body may propagate directly.
 *
 * @example
 * ```ts
 * const client = new TestInboxClient({
 *   baseUrl: "https://api.mailtori.dev",
 *   apiKey: process.env.MAILTORI_API_KEY!,
 * });
 *
 * const inbox = await client.createInbox();
 * // Trigger your application's verification email to inbox.email.
 * const delivery = await client.waitForEmail(inbox.id, { timeout: 30_000 });
 * console.log(delivery.email.extracted.otp?.code);
 * ```
 */
export class TestInboxClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;

  /**
   * Creates a client with the supplied connection and authentication settings.
   *
   * @category Configuration
   * @param options - API base URL, secret key, optional HTTP timeout, and optional custom fetch implementation.
   * @throws {Error} If the base URL or API key is empty or whitespace-only.
   */
  constructor(options: TestInboxClientOptions) {
    if (!options.baseUrl.trim()) {
      throw new Error("baseUrl is required");
    }
    if (!options.apiKey.trim()) {
      throw new Error("apiKey is required");
    }
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
  }

  /**
   * Provisions a new disposable inbox and acquires a concurrent stream slot
   * for the authenticated tenant.
   *
   * @category Inboxes
   * @returns The new {@link Inbox}, including its ID and routable email address.
   * @throws {@link AuthError} When authentication fails (HTTP 401).
   * @throws {@link ConcurrencyLimitError} When the concurrency limit is reached.
   * @throws {@link DailyInboxLimitError} When the daily inbox creation limit is reached.
   * @throws {@link TestInboxError} For other API or transport failures.
   *
   * @example
   * ```ts
   * const inbox = await client.createInbox();
   * // Use inbox.email as the recipient in your sign-up test.
   * ```
   */
  async createInbox(): Promise<Inbox> {
    const res = await this.request("/v1/inboxes", { method: "POST" });
    const json = (await res.json()) as { data: { inbox: Inbox } };
    return json.data.inbox;
  }

  /**
   * Waits for an email matching the supplied inbox and optional time filter.
   *
   * @category Emails & Extraction
   *
   * @remarks
   * The timeout in `options.timeout` is the server-side wait duration in
   * milliseconds. If provided, the SDK uses that duration plus 5,000 ms
   * as its HTTP fetch timeout; otherwise it uses the client's configured timeout.
   * A caller-provided signal can cancel the pending fetch.
   *
   * @param inboxId - ID of the inbox to monitor.
   * @param options - Optional server-side timeout, `since` filter, and cancellation signal.
   * @returns A matching {@link EmailDelivery}, including parsed content and any quota warning.
   * @throws {@link NotFoundError} If the API cannot find the requested resource (HTTP 404).
   * @throws {@link WaitTimeoutError} If the API returns HTTP 408.
   * @throws {@link MessageLimitError} When the inbox reaches its hard message limit.
   * @throws {@link AuthError} When authentication fails.
   * @throws {@link TestInboxError} For fetch cancellation, client-side timeout, or other API or transport failures.
   *
   * @example Ignore emails from earlier test runs
   * ```ts
   * const since = new Date().toISOString();
   * // Trigger a verification email to the inbox after capturing since.
   * const delivery = await client.waitForEmail(inbox.id, {
   *   since,
   *   timeout: 20_000,
   * });
   * const otp = delivery.email.extracted.otp?.code;
   * ```
   */
  async waitForEmail(
    inboxId: string,
    options: WaitForEmailOptions = {},
  ): Promise<EmailDelivery> {
    const body: Record<string, unknown> = {};
    if (options.timeout !== undefined) body.timeout = options.timeout;
    if (options.since !== undefined) body.since = options.since;

    const perRequestTimeout =
      typeof options.timeout === "number"
        ? options.timeout + 5_000
        : this.timeoutMs;

    const res = await this.request(
      `/v1/inboxes/${encodeURIComponent(inboxId)}/wait`,
      {
        method: "POST",
        body: JSON.stringify(body),
        signal: options.signal,
        timeoutMs: perRequestTimeout,
      },
    );

    const json = (await res.json()) as {
      data: Omit<EmailDelivery, "meta">;
      meta?: EmailDelivery["meta"];
    };
    return json.meta ? { ...json.data, meta: json.meta } : json.data;
  }

  /**
   * Retrieves the latest parsed email and its extracted verification codes and action links.
   *
   * @category Emails & Extraction
   *
   * @remarks
   * Omit `wait` for an immediate retrieval or provide a wait duration.
   * Numeric durations are in milliseconds; strings such as `"10s"` and `"500ms"`
   * are also supported. When the duration can be parsed, the HTTP fetch timeout
   * is the greater of the configured client timeout and the wait duration plus
   * 5,000 ms. The API determines whether a given wait value is valid.
   *
   * @param inboxId - ID of the target inbox.
   * @param options - Optional wait duration and cancellation signal.
   * @returns An {@link EmailDelivery} containing parsed email content and optional quota metadata.
   * @throws {@link NotFoundError} If the API returns HTTP 404, including when no email is available for an immediate retrieval.
   * @throws {@link WaitTimeoutError} If the API returns HTTP 408.
   * @throws {@link MessageLimitError} When the inbox reaches its hard message limit.
   * @throws {@link AuthError} When authentication fails.
   * @throws {@link TestInboxError} For fetch cancellation, client-side timeout, or other API or transport failures.
   *
   * @example Extract a verification link
   * ```ts
   * const delivery = await client.extract(inbox.id, { wait: "15s" });
   * const link = delivery.email.extracted.primary_action?.url;
   * ```
   */
  async extract(
    inboxId: string,
    options: ExtractEmailOptions = {},
  ): Promise<EmailDelivery> {
    const searchParams = new URLSearchParams();
    if (options.wait !== undefined) {
      searchParams.set("wait", String(options.wait));
    }
    const query = searchParams.toString();
    const path = `/v1/inboxes/${encodeURIComponent(inboxId)}/extract${query ? `?${query}` : ""}`;

    const parsedWaitMs = parseWaitDurationMs(options.wait);
    const perRequestTimeout =
      parsedWaitMs !== undefined
        ? Math.max(this.timeoutMs, parsedWaitMs + 5_000)
        : this.timeoutMs;

    const res = await this.request(path, {
      method: "GET",
      signal: options.signal,
      timeoutMs: perRequestTimeout,
    });

    const json = (await res.json()) as {
      data: Omit<EmailDelivery, "meta">;
      meta?: EmailDelivery["meta"];
    };
    return json.meta ? { ...json.data, meta: json.meta } : json.data;
  }

  /**
   * Retrieves the authenticated tenant's usage, quota limits, and account status.
   *
   * @category Usage & Quotas
   * @param inboxId - Optional inbox ID to include its message quota and consumption.
   * @returns A {@link TenantUsageSummary}, with inbox-specific details when available.
   * @throws {@link NotFoundError} If the API cannot find the requested inbox.
   * @throws {@link AuthError} When authentication fails.
   * @throws {@link TestInboxError} For other API or transport failures.
   *
   * @example
   * ```ts
   * const usage = await client.getUsage(inbox.id);
   * console.log(usage.daily_inboxes.remaining);
   * console.log(usage.inbox?.received_count);
   * ```
   */
  async getUsage(inboxId?: string): Promise<TenantUsageSummary> {
    const query = inboxId ? `?inboxId=${encodeURIComponent(inboxId)}` : "";
    const res = await this.request(`/v1/usage${query}`, { method: "GET" });
    const json = (await res.json()) as { data: TenantUsageSummary };
    return json.data;
  }

  /**
   * Lists active and revoked API key metadata for the authenticated tenant.
   *
   * @category API Keys
   *
   * @remarks
   * The response contains key identifiers, prefixes, and lifecycle metadata,
   * not plaintext API key secrets.
   *
   * @returns An array of {@link ApiKeySummary} records.
   * @throws {@link AuthError} When authentication fails.
   * @throws {@link TestInboxError} For other API or transport failures.
   *
   * @example
   * ```ts
   * const keys = await client.listApiKeys();
   * const currentKey = keys.find((key) => key.is_current);
   * ```
   */
  async listApiKeys(): Promise<ApiKeySummary[]> {
    const res = await this.request("/v1/auth/keys", { method: "GET" });
    const json = (await res.json()) as { data: { keys: ApiKeySummary[] } };
    return json.data.keys;
  }

  /**
   * Issues a new API key for the authenticated tenant.
   *
   * @category API Keys
   *
   * @remarks
   * The response contains the plaintext secret. Store it securely when received;
   * it cannot be recovered through the key listing endpoint.
   *
   * @param name - Human-readable key name.
   * @param options - Optional expiration timestamp, expressed as an ISO-8601 string.
   * @returns An {@link IssuedApiKey} record containing the secret and metadata.
   * @throws {@link AuthError} When authentication fails.
   * @throws {@link TestInboxError} For validation, quota, or other API or transport failures.
   *
   * @example
   * ```ts
   * const issued = await client.createApiKey("CI integration");
   * // Store issued.key in your CI secret manager; do not log it.
   * ```
   */
  async createApiKey(
    name: string,
    options: { expiresAt?: string } = {},
  ): Promise<IssuedApiKey> {
    const res = await this.request("/v1/auth/keys", {
      method: "POST",
      body: JSON.stringify({
        name,
        ...(options.expiresAt ? { expires_at: options.expiresAt } : {}),
      }),
    });
    const json = (await res.json()) as { data: { apiKey: IssuedApiKey } };
    return json.data.apiKey;
  }

  /**
   * Revokes an API key by its identifier.
   *
   * @category API Keys
   *
   * @remarks
   * Subsequent requests using the revoked key can no longer authenticate.
   * Ensure other integrations have migrated to a replacement key before revocation.
   *
   * @param keyId - ID of the key to revoke, not its plaintext secret.
   * @returns The revoked key ID and the revocation timestamp.
   * @throws {@link NotFoundError} If the API cannot find the requested key.
   * @throws {@link AuthError} When authentication fails.
   * @throws {@link TestInboxError} For other API or transport failures.
   *
   * @example
   * ```ts
   * await client.revokeApiKey(keyId);
   * ```
   */
  async revokeApiKey(keyId: string): Promise<{
    /** Unique identifier of the revoked API key. */
    id: string;
    /** ISO-8601 timestamp when the API key was revoked. */
    revoked_at: string;
  }> {
    const res = await this.request(
      `/v1/auth/keys/${encodeURIComponent(keyId)}`,
      { method: "DELETE" },
    );
    const json = (await res.json()) as {
      data: { id: string; revoked_at: string };
    };
    return json.data;
  }

  private async request(
    path: string,
    init: {
      method: "GET" | "POST" | "DELETE";
      body?: string;
      signal?: AbortSignal;
      timeoutMs?: number;
    },
  ): Promise<Response> {
    const timeoutController = new AbortController();
    const effectiveTimeout = init.timeoutMs ?? this.timeoutMs;
    const timer = setTimeout(() => timeoutController.abort(), effectiveTimeout);

    const signal = combineSignals(init.signal, timeoutController.signal);

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };
    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: init.method,
        headers,
        body: init.body,
        signal,
      });
    } catch (error) {
      clearTimeout(timer);
      throw new TestInboxError("Network request failed", {
        status: 0,
        code: "NETWORK_ERROR",
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.ok) {
      return response;
    }

    let payload: ApiErrorEnvelope | undefined;
    try {
      payload = (await response.json()) as ApiErrorEnvelope;
    } catch {
      payload = undefined;
    }

    const code = payload?.error?.code ?? `HTTP_${response.status}`;
    const message =
      payload?.error?.message ??
      `Request failed with status ${response.status} (${path})`;
    const details = payload?.error?.details;

    if (response.status === 401) {
      throw new AuthError(message);
    }
    if (response.status === 404) {
      throw new NotFoundError(message, code);
    }
    if (response.status === 408) {
      throw new WaitTimeoutError(message, code);
    }
    if (response.status === 429) {
      if (code === "INBOX_MESSAGE_LIMIT_EXCEEDED") {
        throw new MessageLimitError(message, { code, details });
      }
      if (code === "DAILY_INBOX_LIMIT_EXCEEDED") {
        throw new DailyInboxLimitError(message, { code, details });
      }
      throw new ConcurrencyLimitError(message, { code, details });
    }

    throw new TestInboxError(message, {
      status: response.status,
      code,
      details,
    });
  }
}
