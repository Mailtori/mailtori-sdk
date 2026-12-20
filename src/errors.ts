/**
 * Base error class thrown for all Mailtori API, HTTP, and network failures.
 *
 * Inspect `status` (`0` for network-level failures) and `code` to programmatically
 * handle error conditions.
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
 * Thrown when authentication fails due to a missing, invalid, expired, or revoked API key (HTTP 401).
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
 * Thrown when a requested inbox, email, or API key does not exist or belongs to another tenant (HTTP 404).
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
 * Thrown when `waitForEmail` or `extract` elapses without receiving a matching email (HTTP 408).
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
 * Thrown when the tenant exceeds its maximum allowed concurrent active inboxes or wait requests (HTTP 429).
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
 * Thrown when an inbox exceeds its hard message cap (`limit + grace_limit`) (`HTTP 429`).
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
 * Thrown when the tenant exceeds its daily inbox creation quota (`HTTP 429`).
 */
export class DailyInboxLimitError extends TestInboxError {
  /** Number of inboxes created by the tenant in the current UTC day. */
  readonly used?: number;
  /** Maximum inboxes allowed per UTC day on the tenant's plan. */
  readonly limit?: number;
  /** ISO-8601 UTC midnight timestamp when the daily quota resets. */
  readonly resetsAt?: string;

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
