import type { Address } from "postal-mime";

export type { Address };

/**
 * Represents a provisioned ephemeral email inbox.
 *
 * @category Inboxes
 */
export interface Inbox {
  /** Unique inbox identifier. */
  id: string;
  /** Routable email address assigned to this inbox. */
  email: string;
}

/**
 * One-time password or verification code extracted from an email body.
 *
 * @category Email Models
 */
export interface ExtractedOtp {
  /** Extracted verification code string. */
  code: string;
  /** Character length of the extracted code. */
  length: number;
  /** Character classification of the code (e.g., `"numeric"` or `"alphanumeric"`). */
  type: "numeric" | "alphanumeric" | string;
}

/**
 * Primary call-to-action link or button detected within an email.
 *
 * @category Email Models
 */
export interface ExtractedAction {
  /** Visible anchor text or button label. */
  label: string;
  /** Target URL of the action. */
  url: string;
}

/**
 * Structured semantic entities automatically parsed from an email's content.
 *
 * @category Email Models
 */
export interface ExtractedSemantics {
  /** Detected OTP or verification code, or `null` if none was found. */
  otp: ExtractedOtp | null;
  /** Most prominent action link (e.g., magic login or verification link), or `null` if none was found. */
  primary_action: ExtractedAction | null;
  /** Deduplicated list of all HTTP/HTTPS URLs extracted from the email. */
  all_links: string[];
}

/**
 * Metadata describing a MIME attachment included in a parsed email.
 *
 * @category Email Models
 */
export interface EmailAttachmentMeta {
  /** Original filename of the attachment, or `null` if unnamed. */
  filename: string | null;
  /** MIME content type (e.g., `"application/pdf"`). */
  mime_type: string;
  /** Attachment payload size in bytes. */
  size: number;
  /** Optional MIME `Content-ID` header for inline assets. */
  content_id?: string | null;
}

/**
 * Normalized email message content, headers, attachments, and extracted semantics.
 *
 * @category Emails & Extraction
 */
export interface ParsedEmailPayload {
  /** Unique message identifier. */
  message_id: string;
  /** Owning tenant identifier. */
  tenant_id: string;
  /** Target inbox identifier that received the message. */
  inbox_id: string;
  /** Parsed `From` sender address. */
  from?: Address;
  /** Parsed `To` recipient addresses. */
  to?: Address[];
  /** Email `Subject` header value. */
  subject?: string;
  /** Raw `Date` header string from the email. */
  date?: string;
  /** Plaintext body content (`text/plain`). */
  text?: string;
  /** HTML body content (`text/html`). */
  html?: string;
  /** Metadata for all attachments present on the message. */
  attachments: EmailAttachmentMeta[];
  /** Automatically extracted OTPs, primary actions, and links. */
  extracted: ExtractedSemantics;
}

/**
 * Soft-limit warning attached when an inbox enters its message quota grace buffer.
 *
 * @category Usage & Quotas
 */
export interface InboxQuotaWarningMeta {
  /** Machine-readable warning identifier. */
  warning: "INBOX_MESSAGE_LIMIT_WARNING";
  /** Human-readable description of the quota warning. */
  message: string;
  /** Total messages received by the inbox so far. */
  received_count: number;
  /** Base message limit before entering the grace buffer. */
  limit: number;
  /** Absolute hard limit including the grace buffer. */
  grace_limit: number;
  /** Dashboard URL to upgrade the tenant's plan or add message capacity. */
  upgrade_url: string;
}

/**
 * Envelope returned when retrieving or awaiting an email delivery.
 *
 * @category Emails & Extraction
 */
export interface EmailDelivery {
  /** Unique message identifier. */
  message_id: string;
  /** ISO-8601 timestamp when Mailtori ingested the email. */
  received_at: string;
  /** Parsed email headers, body content, and extracted semantics. */
  email: ParsedEmailPayload;
  /** Present when the inbox has crossed its soft quota threshold and is operating in its grace buffer. */
  meta?: InboxQuotaWarningMeta;
}

/**
 * Configuration options for initializing `TestInboxClient`.
 *
 * @category Configuration
 */
export interface TestInboxClientOptions {
  /** Base URL of the Mailtori API (e.g., `"https://api.mailtori.dev"`). */
  baseUrl: string;
  /** Secret API key used for Bearer token authentication. */
  apiKey: string;
  /**
   * Default fetch timeout in milliseconds. Email-wait methods may override it.
   *
   * @defaultValue 30000
   */
  timeoutMs?: number;
  /** Optional Fetch API implementation; defaults to `globalThis.fetch`. Useful for testing or custom transports. */
  fetch?: typeof globalThis.fetch;
}

/**
 * Options for long-polling an inbox with `TestInboxClient.waitForEmail`.
 *
 * @category Emails & Extraction
 */
export interface WaitForEmailOptions {
  /** Maximum server-side wait duration in milliseconds. Omit to use the API default. */
  timeout?: number;
  /** ISO-8601 timestamp; only emails received strictly after this time are matched. */
  since?: string;
  /** Optional signal to cancel the pending fetch. A rejected fetch is reported as `NETWORK_ERROR`. */
  signal?: AbortSignal;
}

/**
 * Options for {@link TestInboxClient.extract}.
 *
 * @category Emails & Extraction
 */
export interface ExtractEmailOptions {
  /** Optional wait duration in milliseconds or a string such as `"10s"` or `"500ms"`. Omit for immediate retrieval. The documented wait range is 1–120,000 ms; the API validates the value. */
  wait?: number | string;
  /** Optional signal to cancel the pending fetch. A rejected fetch is reported as `NETWORK_ERROR`. */
  signal?: AbortSignal;
}

/**
 * Standard error response envelope returned by the API on non-2xx responses.
 *
 * @category Advanced
 */
export interface ApiErrorEnvelope {
  /** Error payload, when supplied by the API. */
  error?: {
    /** Machine-readable error code (e.g., `"EMAIL_TIMEOUT"`, `"CONCURRENCY_LIMIT_EXCEEDED"`). */
    code?: string;
    /** Human-readable error description. */
    message?: string;
    /** Optional structured context (such as `active_count`, `limit`, or `upgrade_url`). */
    details?: Record<string, unknown>;
  };
}

/**
 * Tenant account status, concurrency quotas, and optional per-inbox message usage metrics.
 *
 * @category Usage & Quotas
 */
export interface TenantUsageSummary {
  /** Account metadata and billing state. */
  tenant: {
    /** Tenant identifier. */
    id: string;
    /** Tenant display name, or null if not set. */
    name: string | null;
    /** Current account status returned by the API. */
    status: "active" | "suspended" | string;
    /** Current billing status returned by the API. */
    billing_status: "active" | "past_due" | string;
    /** Account creation timestamp, or null if unavailable. */
    created_at: string | null;
  };
  /** Concurrent active inbox/wait usage and limits. */
  concurrency: {
    /** Number of currently active concurrent slots. */
    active: number;
    /** Maximum allowed concurrent slots. */
    limit: number;
    /** Currently available concurrent slots. */
    remaining: number;
  };
  /** Daily inbox creation quota and UTC reset window. */
  daily_inboxes: {
    /** Number of inboxes created within the current quota period. */
    used: number;
    /** Maximum number of inboxes allowed in the period. */
    limit: number;
    /** Remaining inbox creation allowance. */
    remaining: number;
    /** Timestamp at which the daily quota resets. */
    resets_at: string;
  };
  /** Active API key quota and remaining slots. */
  api_keys: {
    /** Number of active API keys. */
    active: number;
    /** Maximum allowed active API keys. */
    limit: number;
    /** Remaining API key slots. */
    remaining: number;
  };

  /** Tenant-wide per-inbox message quota configuration. */
  messages_per_inbox: {
    /** Base per-inbox message allowance. */
    limit: number;
    /** Additional message allowance supplied by add-ons. */
    addon_slots: number;
    /** Additional grace buffer configured by the API. */
    grace_buffer: number;
    /** Absolute per-inbox message ceiling. */
    hard_limit: number;
  };
  /** Present when `inboxId` is passed to `getUsage()`. */
  inbox?: {
    /** Identifier of the requested inbox. */
    inbox_id: string;
    /** Number of messages received by this inbox. */
    received_count: number;
    /** Base message limit for this inbox. */
    limit: number;
    /** Absolute hard limit including the grace buffer. */
    grace_limit: number;
    /** Whether the inbox is operating above its base quota within the grace buffer. */
    in_grace_buffer: boolean;
    /** Whether the API reports that the inbox has reached its hard stop. */
    hard_stopped: boolean;
  };
}

/**
 * Metadata summary for an existing API key (excludes the secret key material).
 *
 * @category API Keys
 */
export interface ApiKeySummary {
  /** Unique API key identifier. */
  id: string;
  /** Human-readable label assigned at creation. */
  name: string;
  /** Visible non-secret key prefix for identification. */
  prefix: string;
  /** ISO-8601 expiration timestamp, or `null` if non-expiring. */
  expires_at: string | null;
  /** ISO-8601 timestamp of the last authenticated request, or `null` if never used. */
  last_used_at: string | null;
  /** ISO-8601 revocation timestamp, or `null` if active. */
  revoked_at: string | null;
  /** ISO-8601 creation timestamp. */
  created_at: string;
  /** `true` if this key was used to authenticate the current request. */
  is_current: boolean;
}

/**
 * Newly issued API key record including the one-time plaintext secret.
 *
 * @category API Keys
 */
export interface IssuedApiKey {
  /** Unique API key identifier. */
  id: string;
  /** Human-readable label assigned at creation. */
  name: string;
  /** Full secret API key string. Store securely; this value is never returned again. */
  key: string;
  /** Visible non-secret key prefix for identification. */
  prefix: string;
  /** ISO-8601 expiration timestamp, or `null` if non-expiring. */
  expires_at: string | null;
  /** ISO-8601 creation timestamp. */
  created_at: string;
}
