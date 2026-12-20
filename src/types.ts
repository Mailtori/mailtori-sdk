import type { Address } from "postal-mime";

export type { Address };

/**
 * Represents a provisioned ephemeral email inbox.
 */
export interface Inbox {
  /** Unique inbox identifier. */
  id: string;
  /** Routable email address assigned to this inbox. */
  email: string;
}

/**
 * One-time password or verification code extracted from an email body.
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
 */
export interface ExtractedAction {
  /** Visible anchor text or button label. */
  label: string;
  /** Target URL of the action. */
  url: string;
}

/**
 * Structured semantic entities automatically parsed from an email's content.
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
 */
export interface TestInboxClientOptions {
  /** Base URL of the Mailtori API (e.g., `"https://api.mailtori.dev"`). */
  baseUrl: string;
  /** Secret API key used for Bearer token authentication. */
  apiKey: string;
  /** Default HTTP request timeout in milliseconds. Defaults to `30000`. */
  timeoutMs?: number;
  /** Custom Fetch API implementation for runtimes or testing environments without global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/**
 * Options for long-polling an inbox with `TestInboxClient.waitForEmail`.
 */
export interface WaitForEmailOptions {
  /** Maximum server-side wait time in milliseconds before throwing `WaitTimeoutError`. */
  timeout?: number;
  /** ISO-8601 timestamp; only emails received strictly after this time are matched. */
  since?: string;
  /** Optional `AbortSignal` to cancel the pending HTTP request client-side. */
  signal?: AbortSignal;
}

/**
 * Options for {@link TestInboxClient.extract}.
 */
export interface ExtractEmailOptions {
  /** Optional long-poll wait duration (`"10s"`, `"500ms"`, or milliseconds `1`–`120000`). */
  wait?: number | string;
  /** Optional {@link AbortSignal} to cancel the request. */
  signal?: AbortSignal;
}

/**
 * Standard error response envelope returned by the API on non-2xx responses.
 */
export interface ApiErrorEnvelope {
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
 */
export interface TenantUsageSummary {
  /** Account metadata and billing state. */
  tenant: {
    id: string;
    name: string | null;
    status: "active" | "suspended" | string;
    billing_status: "active" | "past_due" | string;
    created_at: string | null;
  };
  /** Concurrent active inbox/wait usage and limits. */
  concurrency: {
    active: number;
    limit: number;
    remaining: number;
  };
  /** Daily inbox creation quota and UTC reset window. */
  daily_inboxes: {
    used: number;
    limit: number;
    remaining: number;
    resets_at: string;
  };
  /** Active API key quota and remaining slots. */
  api_keys: {
    active: number;
    limit: number;
    remaining: number;
  };

  /** Tenant-wide per-inbox message quota configuration. */
  messages_per_inbox: {
    limit: number;
    addon_slots: number;
    grace_buffer: number;
    hard_limit: number;
  };
  /** Present when `inboxId` is passed to `getUsage()`. */
  inbox?: {
    inbox_id: string;
    received_count: number;
    limit: number;
    grace_limit: number;
    in_grace_buffer: boolean;
    hard_stopped: boolean;
  };
}

/**
 * Metadata summary for an existing API key (excludes the secret key material).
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
