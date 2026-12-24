/**
 * Base error class for SDK-mapped API and transport failures.
 *
 * @category Errors
 *
 * @remarks
 * Inspect `status` and `code` to handle errors programmatically.
 * A status of `0` and code `NETWORK_ERROR` indicate a rejected fetch,
 * including cancellation or a client-side timeout. The original fetch error
 * is accessible through the inherited `cause` property when available.
 *
 * @example
 * ```ts
 * try {
 *   await client.waitForEmail(inbox.id);
 * } catch (error) {
 *   if (error instanceof TestInboxError) {
 *     console.error(error.status, error.code);
 *   }
 *   throw error;
 * }
 * ```
 */
export class TestInboxError extends Error {
  /** HTTP status code returned by the API, or `0` for network/transport failures. */
  readonly status: number;
  /** Machine-readable error code (e.g., `"UNAUTHORIZED"`, `"EMAIL_TIMEOUT"`, `"NETWORK_ERROR"`). */
  readonly code: string;
  /** Optional structured error metadata returned by the API. */
  readonly details?: Record<string, unknown>;

  /**
   * Creates a new {@link TestInboxError} instance.
   *
   * @param message - Human-readable error description.
   * @param options - HTTP status, error code, optional details, and underlying cause.
   */
  constructor(
    message: string,
    options: {
      status: number;
      code: string;
      details?: Record<string, unknown>;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = "TestInboxError";
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
  }
}

/**
 * The API rejected authentication (HTTP 401).
 *
 * @category Errors
 *
 * @remarks
 * Check that the configured API key is valid, has not expired, and has not
 * been revoked. Retrying with the same invalid credentials will not resolve
 * the problem.
 */
export class AuthError extends TestInboxError {
  /**
   * Creates a new {@link AuthError}.
   *
   * @param message - Error message (defaults to `"Invalid or missing API key"`).
   * @param cause - Optional underlying error cause.
   */
  constructor(message = "Invalid or missing API key", cause?: unknown) {
    super(message, { status: 401, code: "UNAUTHORIZED", cause });
    this.name = "AuthError";
  }
}

/**
 * The requested resource could not be found (HTTP 404).
 *
 * @category Errors
 *
 * @remarks
 * Check the inbox or key identifier and the authenticated tenant.
 * An immediate email retrieval may also fail if no message is available.
 */
export class NotFoundError extends TestInboxError {
  /**
   * Creates a new {@link NotFoundError}.
   *
   * @param message - Error message (defaults to `"Resource not found"`).
   * @param code - Machine-readable error code (defaults to `"NOT_FOUND"`).
   * @param cause - Optional underlying error cause.
   */
  constructor(
    message = "Resource not found",
    code = "NOT_FOUND",
    cause?: unknown,
  ) {
    super(message, { status: 404, code, cause });
    this.name = "NotFoundError";
  }
}

/**
 * The API returned HTTP 408 while waiting for an email.
 *
 * @category Errors
 *
 * @remarks
 * This differs from a client-side fetch timeout, which is represented by
 * `TestInboxError` with code `NETWORK_ERROR`. Check whether the application
 * actually sent the email before increasing the wait duration.
 */
export class WaitTimeoutError extends TestInboxError {
  /**
   * Creates a new {@link WaitTimeoutError}.
   *
   * @param message - Error message (defaults to `"No email received within the specified timeout"`).
   * @param code - Machine-readable error code (defaults to `"EMAIL_TIMEOUT"`).
   * @param cause - Optional underlying error cause.
   */
  constructor(
    message = "No email received within the specified timeout",
    code = "EMAIL_TIMEOUT",
    cause?: unknown,
  ) {
    super(message, { status: 408, code, cause });
    this.name = "WaitTimeoutError";
  }
}

/**
 * The API returned HTTP 429 with a concurrency or otherwise unrecognized quota code.
 *
 * @category Errors
 *
 * @remarks
 * The SDK maps HTTP 429 responses to this class except when the response code
 * identifies the inbox message limit or daily inbox creation limit.
 * When available, the error includes the current active count and limit.
 */
export class ConcurrencyLimitError extends TestInboxError {
  /** Current number of active concurrent inbox streams held by the tenant. */
  readonly activeCount?: number;
  /** Maximum concurrent inbox streams permitted by the tenant's plan. */
  readonly limit?: number;

  /**
   * Creates a new {@link ConcurrencyLimitError}.
   *
   * @param message - Error message describing the concurrency limit breach.
   * @param options - Optional error code override, quota details (`active_count`, `limit`), and cause.
   */
  constructor(
    message: string,
    options?: {
      code?: string;
      details?: Record<string, unknown>;
      cause?: unknown;
    },
  ) {
    super(message, {
      status: 429,
      code: options?.code ?? "CONCURRENCY_LIMIT_EXCEEDED",
      details: options?.details,
      cause: options?.cause,
    });
    this.name = "ConcurrencyLimitError";
    if (typeof options?.details?.active_count === "number") {
      this.activeCount = options.details.active_count;
    }
    if (typeof options?.details?.limit === "number") {
      this.limit = options.details.limit;
    }
  }
}

/**
 * The inbox reached its hard message quota (HTTP 429, `INBOX_MESSAGE_LIMIT_EXCEEDED`).
 *
 * @category Errors
 *
 * @remarks
 * Quota information is available when supplied by the API. A grace limit
 * represents the hard ceiling, not an additional amount to add to the base limit.
 */
export class MessageLimitError extends TestInboxError {
  /** Total number of messages received by the inbox. */
  readonly receivedCount?: number;
  /** Base per-inbox message retention limit for the tenant's plan. */
  readonly limit?: number;
  /** Hard-stop message ceiling (`limit` + grace buffer) before rejections occur. */
  readonly graceLimit?: number;
  /** URL to purchase additional message capacity or upgrade the plan. */
  readonly upgradeUrl?: string;

  /**
   * Creates a new {@link MessageLimitError}.
   *
   * @param message - Error message describing the message quota breach.
   * @param options - Optional error code override, quota details (`received_count`, `limit`, `grace_limit`, `upgrade_url`), and cause.
   */
  constructor(
    message: string,
    options?: {
      code?: string;
      details?: Record<string, unknown>;
      cause?: unknown;
    },
  ) {
    super(message, {
      status: 429,
      code: options?.code ?? "INBOX_MESSAGE_LIMIT_EXCEEDED",
      details: options?.details,
      cause: options?.cause,
    });
    this.name = "MessageLimitError";
    if (typeof options?.details?.received_count === "number") {
      this.receivedCount = options.details.received_count;
    }
    if (typeof options?.details?.limit === "number") {
      this.limit = options.details.limit;
    }
    if (typeof options?.details?.grace_limit === "number") {
      this.graceLimit = options.details.grace_limit;
    }
    if (typeof options?.details?.upgrade_url === "string") {
      this.upgradeUrl = options.details.upgrade_url;
    }
  }
}

/**
 * The tenant reached its daily inbox creation quota (HTTP 429, `DAILY_INBOX_LIMIT_EXCEEDED`).
 *
 * @category Errors
 *
 * @remarks
 * Inspect the quota details and reset timestamp when available before deciding
 * whether to retry or adjust the test's inbox usage.
 */
export class DailyInboxLimitError extends TestInboxError {
  /** Number of inboxes created by the tenant in the current UTC day. */
  readonly used?: number;
  /** Maximum inboxes allowed per UTC day on the tenant's plan. */
  readonly limit?: number;
  /** ISO-8601 timestamp supplied by the API for the next daily quota reset. */
  readonly resetsAt?: string;

  /**
   * Creates a new daily inbox limit error.
   *
   * @param message - Description of the quota failure.
   * @param options - Optional error code, quota details (`used`, `limit`, `resets_at`), and cause.
   */
  constructor(
    message: string,
    options?: {
      code?: string;
      details?: Record<string, unknown>;
      cause?: unknown;
    },
  ) {
    super(message, {
      status: 429,
      code: options?.code ?? "DAILY_INBOX_LIMIT_EXCEEDED",
      details: options?.details,
      cause: options?.cause,
    });
    this.name = "DailyInboxLimitError";
    if (typeof options?.details?.used === "number") {
      this.used = options.details.used;
    }
    if (typeof options?.details?.limit === "number") {
      this.limit = options.details.limit;
    }
    if (typeof options?.details?.resets_at === "string") {
      this.resetsAt = options.details.resets_at;
    }
  }
}
