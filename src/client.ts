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
 * Client for provisioning ephemeral Mailtori inboxes and extracting
 * parsed email payloads, OTP codes, and verification links.
 *
 * @example
 * ```ts
 * const client = new TestInboxClient({
 *   baseUrl: "https://api.mailtori.dev",
 *   apiKey: "ti_live_...",
 * });
 *
 * const inbox = await client.createInbox();
 * const delivery = await client.extract(inbox.id, { wait: "15s" });
 * console.log(delivery.email.extracted.otp?.code);
 * ```
 */
export class TestInboxClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;

  /**
   * Initializes a new {@link TestInboxClient} instance.
   *
   * @param options - Connection settings including `baseUrl`, `apiKey`, and optional timeout or custom `fetch`.
   * @throws {Error} If `baseUrl` or `apiKey` is empty or whitespace.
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
   * Provisions a new ephemeral inbox and acquires a concurrent stream slot
   * for the authenticated tenant.
   *
   * @returns The newly provisioned {@link Inbox} containing its `id` and routable `email` address.
   * @throws {AuthError} If the API key is missing, invalid, expired, or revoked (`HTTP 401`).
   * @throws {ConcurrencyLimitError} If the tenant's parallel active inbox limit is reached (`HTTP 429`).
   * @throws {TestInboxError} For network failures or unexpected server errors.
   */
  async createInbox(): Promise<Inbox> {
    const res = await this.request("/v1/inboxes", { method: "POST" });
    const json = (await res.json()) as { data: { inbox: Inbox } };
    return json.data.inbox;
  }

  /**
   * Long-polls the specified inbox until a matching email arrives or the timeout elapses.
   *
   * Automatically extends the underlying HTTP request timeout by 5,000 ms beyond `options.timeout`
   * to prevent client-side aborts before the server responds.
   *
   * @param inboxId - Target inbox identifier.
   * @param options - Optional wait timeout (in milliseconds), ISO-8601 `since` filter, and `AbortSignal`.
   * @returns The matched email delivery payload, including parsed semantics and optional quota warnings.
   * @throws {NotFoundError} If `inboxId` does not exist or belongs to another tenant.
   * @throws {WaitTimeoutError} If no email arrives before the timeout expires.
   * @throws {MessageLimitError} If the inbox has exceeded its hard message limit.
   * @throws {AuthError} If the API key is invalid or revoked.
   * @throws {TestInboxError} If the request is aborted, fails over the network, or returns an unexpected status.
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
   * Retrieves the latest email from an inbox along with parsed OTP codes, action links, and metadata.
   *
   * When `options.wait` is specified, the HTTP request timeout automatically expands to at least
   * the parsed wait duration plus 5,000 ms to avoid premature client aborts.
   *
   * @param inboxId - Target inbox identifier.
   * @param options - Optional wait duration (e.g., `5000`, `"10s"`, `"500ms"`) and `AbortSignal`.
   * @returns The email delivery payload containing extracted semantics and optional quota warnings.
   * @throws {NotFoundError} If `inboxId` does not exist or no email is available when `wait` is omitted.
   * @throws {WaitTimeoutError} If `wait` elapses before an email arrives.
   * @throws {MessageLimitError} If the inbox has exceeded its hard message limit.
   * @throws {AuthError} If the API key is invalid or revoked.
   * @throws {TestInboxError} If the request is aborted, fails over the network, or returns an unexpected status.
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
   * Fetches current concurrency, message quota limits, and billing status for the authenticated tenant.
   *
   * @param inboxId - Optional inbox identifier to include per-inbox message consumption and grace buffer metrics.
   * @returns Tenant-wide usage summary and optional inbox-specific quota details.
   * @throws {NotFoundError} If `inboxId` is provided but does not exist or belongs to another tenant.
   * @throws {AuthError} If the API key is invalid or revoked.
   * @throws {TestInboxError} If the network request fails or the API returns an unexpected error.
   */
  async getUsage(inboxId?: string): Promise<TenantUsageSummary> {
    const query = inboxId ? `?inboxId=${encodeURIComponent(inboxId)}` : "";
    const res = await this.request(`/v1/usage${query}`, { method: "GET" });
    const json = (await res.json()) as { data: TenantUsageSummary };
    return json.data;
  }

  /**
   * Lists all active and revoked API keys associated with the authenticated tenant.
   *
   * Secret key material is masked; only key metadata and prefixes are returned.
   *
   * @returns Array of API key summaries, including expiration, revocation, and usage timestamps.
   * @throws {AuthError} If the API key is invalid or revoked.
   * @throws {TestInboxError} If the network request fails or the API returns an unexpected error.
   */
  async listApiKeys(): Promise<ApiKeySummary[]> {
    const res = await this.request("/v1/auth/keys", { method: "GET" });
    const json = (await res.json()) as { data: { keys: ApiKeySummary[] } };
    return json.data.keys;
  }

  /**
   * Issues a new API key for the authenticated tenant.
   *
   * The plaintext secret `key` is returned only in this response and cannot be retrieved again.
   *
   * @param name - Human-readable label for identifying the API key.
   * @param options - Optional configuration including an ISO-8601 `expiresAt` timestamp.
   * @returns The newly created API key record containing the full secret `key` value.
   * @throws {AuthError} If the authenticating API key is invalid or revoked.
   * @throws {TestInboxError} If validation fails, the network request errors, or the API returns an unexpected status.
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
   * Immediately revokes an existing API key by its identifier.
   *
   * Once revoked, any subsequent requests authenticated with this key fail with `AuthError`.
   *
   * @param keyId - Unique identifier of the API key to revoke.
   * @returns Object containing the revoked key `id` and ISO-8601 `revoked_at` timestamp.
   * @throws {NotFoundError} If `keyId` does not exist or belongs to another tenant.
   * @throws {AuthError} If the authenticating API key is invalid or already revoked.
   * @throws {TestInboxError} If the network request fails or the API returns an unexpected error.
   */
  async revokeApiKey(
    keyId: string,
  ): Promise<{ id: string; revoked_at: string }> {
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
