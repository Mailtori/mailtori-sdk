<!-- # @mailtori/sdk -->

TypeScript and JavaScript SDK for **Mailtori**, a programmable email sandbox service for automated tests and CI pipelines.

Provisions ephemeral inboxes, long-polls for incoming mail, and returns parsed MIME payloads with extracted verification codes, action links, and attachment metadata.

---

## Installation

Install `@mailtori/sdk` using your package manager:

```bash
# Bun
bun add @mailtori/sdk

# npm
npm install @mailtori/sdk

# pnpm
pnpm add @mailtori/sdk
```

---

## Configuration

Set `MAILTORI_API_URL` and `MAILTORI_API_KEY` in your test runner or server environment. Do not expose API keys in browser bundles or commit them to source control.

```dotenv
MAILTORI_API_URL=https://api.mailtori.dev
MAILTORI_API_KEY=ti_live_<your_api_key>
```

### Direct SMTP Ports

- **Port `25` (`mx.mailtori.dev:25`)**: Standard MX delivery port used by transactional email providers (Resend, SES, Postmark) and cloud CI runners.
- **Port `2525` (`mx.mailtori.dev:2525`)**: Secondary SMTP submission port for local workstations behind ISPs that block outbound TCP port `25`.

## Quickstart

Create an inbox, trigger your application's outbound email to `inbox.email`, and call `extract()` with a `wait` duration.

```ts
import { TestInboxClient } from "@mailtori/sdk";

const client = new TestInboxClient({
  baseUrl: process.env.MAILTORI_API_URL ?? "https://api.mailtori.dev",
  apiKey: process.env.MAILTORI_API_KEY!,
});

// Provision a unique inbox and acquire a concurrency slot
const inbox = await client.createInbox();

// Send an email to inbox.email from your application
await sendSignupVerificationEmail(inbox.email);

// Block until the email arrives and parse semantic fields
const delivery = await client.extract(inbox.id, { wait: "15s" });

console.log("OTP:", delivery.email.extracted.otp?.code);
console.log("Primary action:", delivery.email.extracted.primary_action);
console.log("All links:", delivery.email.extracted.all_links);
```

Expected output shape:

- `delivery.email.extracted.otp?.code`: Extracted numeric OTP string (e.g., `"482916"`) or `null`.
- `delivery.email.extracted.primary_action`: `{ label, url }` of the primary CTA link or `null`.
- `delivery.email.extracted.all_links`: Deduplicated array of HTTP/HTTPS URLs.

---

## Playwright Integration

Provision one inbox per test so parallel browser workers do not collide on shared mailboxes.

```ts
import { test, expect } from "@playwright/test";
import { TestInboxClient } from "@mailtori/sdk";

const mailtori = new TestInboxClient({
  baseUrl: process.env.MAILTORI_API_URL ?? "https://api.mailtori.dev",
  apiKey: process.env.MAILTORI_API_KEY!,
});

test("user signs up and verifies email", async ({ page }) => {
  const inbox = await mailtori.createInbox();

  await page.goto("https://your-app.example");
  await page.fill('input[name="email"]', inbox.email);
  await page.click('button[type="submit"]');

  const delivery = await mailtori.extract(inbox.id, {
    wait: "15s",
  });

  const otp = delivery.email.extracted.otp?.code;
  expect(otp).toMatch(/^\d{6}\$/);

  await page.fill('input[name="otp"]', otp!);
  await page.click('button[type="submit"]');

  await expect(page).toHaveURL(/\/dashboard/);
});
```

## Retrieving Emails

### `extract(inboxId, options?)`

Retrieves the latest parsed email from an inbox.

```ts
// Immediate lookup (throws NotFoundError if empty)
const latest = await client.extract(inbox.id);

// Long-poll up to 10 seconds for an email
const delivery = await client.extract(inbox.id, {
  wait: "10s",
});
```

- `wait` accepts milliseconds (`5000`) or duration strings (`"500ms"`, `"10s"`) in the `1ms`–`120s` range.
- When `wait` is set, the SDK extends the underlying HTTP request timeout to `Math.max(timeoutMs, waitMs + 5000)` so long polls do not abort early.
- Releases the inbox concurrency slot upon completion (`200`, `404`, `408`, or client abort).

### `waitForEmail(inboxId, options?)`

Long-polls for a message and filters by arrival timestamp.

```ts
const delivery = await client.waitForEmail(inbox.id, {
  timeout: 15_000,
});
```

- `timeout` accepts integer milliseconds from `1` to `120000` (defaults to `30000`).
- Releases the inbox concurrency slot upon completion (`200`, `408`, or client abort).

### Sequential Emails with `since`

Pass the previous delivery's `received_at` ISO-8601 timestamp to wait strictly for subsequent emails in the same inbox.

```ts
const first = await client.waitForEmail(inbox.id, {
  timeout: 15_000,
});

await triggerPasswordReset(inbox.email);

const second = await client.waitForEmail(inbox.id, {
  timeout: 15_000,
  since: first.received_at,
});
```

- Messages received at or before `since` are ignored.

## Delivery Payload & Extractions

Both `extract()` and `waitForEmail()` resolve to an `EmailDelivery` object.

```ts
interface EmailDelivery {
  message_id: string;
  received_at: string;
  email: {
    message_id: string;
    tenant_id: string;
    inbox_id: string;
    from?: Address;
    to?: Address[];
    subject?: string;
    date?: string;
    text?: string;
    html?: string;
    attachments: EmailAttachmentMeta[];
    extracted: {
      otp: ExtractedOtp | null;
      primary_action: ExtractedAction | null;
      all_links: string[];
    };
  };
  meta?: InboxQuotaWarningMeta;
}
```

### Extracted Semantics (`delivery.email.extracted`)

| Field            | Type                      | Description                                                                       |
| :--------------- | :------------------------ | :-------------------------------------------------------------------------------- |
| `otp`            | `ExtractedOtp \| null`    | Detected verification code (`code`, `length`, `type`), or `null` if none matched. |
| `primary_action` | `ExtractedAction \| null` | Primary CTA link (`label`, `url`), or `null` if none matched.                     |
| `all_links`      | `string[]`                | Deduplicated list of valid HTTP/HTTPS URLs in the message body.                   |

### Attachments (`delivery.email.attachments`)

Binary attachment contents are stripped; normalized metadata is returned.

```ts
interface EmailAttachmentMeta {
  filename: string | null;
  mime_type: string;
  size: number;
  content_id?: string | null;
}
```

### FIFO Grace Buffer Warning (`delivery.meta`)

When an inbox exceeds its base message quota (`limit`) and enters its grace buffer (`limit + 5`), older messages are evicted FIFO and `delivery.meta` is attached:

```ts
if (delivery.meta?.warning === "INBOX_MESSAGE_LIMIT_WARNING") {
  console.warn(delivery.meta.message);
  console.log(
    `Usage: ${delivery.meta.received_count}/${delivery.meta.grace_limit}`,
  );
  console.log("Upgrade URL:", delivery.meta.upgrade_url);
}
```

Once `received_count` exceeds `grace_limit`, subsequent requests throw `MessageLimitError` (`HTTP 429`).

## API Reference

### `new TestInboxClient(options)`

| Option      | Type           | Required | Default            | Description                                                                               |
| :---------- | :------------- | :------- | :----------------- | :---------------------------------------------------------------------------------------- |
| `baseUrl`   | `string`       | Yes      | —                  | Mailtori API base URL (e.g., `"https://api.mailtori.dev"`). Trailing slashes are removed. |
| `apiKey`    | `string`       | Yes      | —                  | Tenant API key (`ti_live_...`).                                                           |
| `timeoutMs` | `number`       | No       | `30000`            | Default HTTP request timeout in milliseconds.                                             |
| `fetch`     | `typeof fetch` | No       | `globalThis.fetch` | Custom `fetch` implementation.                                                            |

Throws `Error` if `baseUrl` or `apiKey` is empty or whitespace.

### `client.createInbox()`

```ts
createInbox(): Promise<Inbox>
```

Provisions a new ephemeral inbox and acquires a concurrent stream slot for the tenant.

```ts
interface Inbox {
  id: string;
  email: string;
}
```

### `client.extract(inboxId, options?)`

```ts
extract(inboxId: string, options?: ExtractEmailOptions): Promise<EmailDelivery>
```

| Option   | Type               | Description                                                                        |
| :------- | :----------------- | :--------------------------------------------------------------------------------- |
| `wait`   | `number \| string` | Optional long-poll wait duration (`1ms`–`120s`, e.g., `"10s"`, `"500ms"`, `5000`). |
| `signal` | `AbortSignal`      | Optional signal to abort the in-flight request.                                    |

### `client.waitForEmail(inboxId, options?)`

```ts
waitForEmail(inboxId: string, options?: WaitForEmailOptions): Promise<EmailDelivery>
```

| Option    | Type          | Default | Description                                                                |
| :-------- | :------------ | :------ | :------------------------------------------------------------------------- |
| `timeout` | `number`      | `30000` | Wait duration in milliseconds (`1`–`120000`).                              |
| `since`   | `string`      | —       | ISO-8601 timestamp cursor; ignores emails received at or before this time. |
| `signal`  | `AbortSignal` | —       | Optional signal to abort the in-flight request.                            |

### `client.getUsage(inboxId?)`

```ts
getUsage(inboxId?: string): Promise<TenantUsageSummary>
```

Returns tenant billing status, active concurrency quota, per-inbox message retention limits (including `addon_slots`), and optional per-inbox usage when `inboxId` is provided.

```ts
interface TenantUsageSummary {
  tenant: {
    id: string;
    name: string | null;
    status: "active" | "suspended" | string;
    billing_status: "active" | "past_due" | string;
    created_at: string | null;
  };
  concurrency: {
    active: number;
    limit: number;
    remaining: number;
  };
  messages_per_inbox: {
    limit: number;
    addon_slots: number;
    grace_buffer: number;
    hard_limit: number;
  };
  inbox?: {
    inbox_id: string;
    received_count: number;
    limit: number;
    grace_limit: number;
    in_grace_buffer: boolean;
    hard_stopped: boolean;
  };
}
```

### API Key Management

```ts
// List all API keys for the authenticated tenant
listApiKeys(): Promise<ApiKeySummary[]>

// Issue a new named API key (up to 10 active keys per tenant)
createApiKey(name: string, options?: { expiresAt?: string }): Promise<IssuedApiKey>

// Revoke an API key by ID (cannot revoke the key authenticating the request)
revokeApiKey(keyId: string): Promise<{ id: string; revoked_at: string }>
```

## Error Handling

All non-2xx API responses and network failures throw subclasses of `TestInboxError`.

| Error Class             | HTTP Status                     | Code                             | Cause                                                                              |
| :---------------------- | :------------------------------ | :------------------------------- | :--------------------------------------------------------------------------------- |
| `AuthError`             | `401`                           | `UNAUTHORIZED`                   | Missing, malformed, expired, or revoked API key.                                   |
| `NotFoundError`         | `404`                           | `EMAIL_NOT_FOUND` \| `NOT_FOUND` | Empty inbox on immediate `extract()` or unknown resource.                          |
| `WaitTimeoutError`      | `408`                           | `EMAIL_TIMEOUT`                  | No matching email arrived within the wait window.                                  |
| `ConcurrencyLimitError` | `429`                           | `CONCURRENCY_LIMIT_EXCEEDED`     | Tenant reached its parallel active inbox stream limit.                             |
| `MessageLimitError`     | `429`                           | `INBOX_MESSAGE_LIMIT_EXCEEDED`   | Inbox exceeded its hard message cap (`limit + grace_buffer`).                      |
| `TestInboxError`        | Varies (`0` on network failure) | Varies \| `NETWORK_ERROR`        | Validation errors, rate limits, server errors, or aborted/failed network requests. |

### Error Properties

- `TestInboxError`: `status`, `code`, `details`
- `ConcurrencyLimitError`: `activeCount`, `limit`
- `MessageLimitError`: `receivedCount`, `limit`, `graceLimit`, `upgradeUrl`

```ts
import {
  TestInboxClient,
  AuthError,
  ConcurrencyLimitError,
  MessageLimitError,
  NotFoundError,
  TestInboxError,
  WaitTimeoutError,
} from "@mailtori/sdk";

try {
  const delivery = await client.extract(inbox.id, { wait: "10s" });
  console.log(delivery.email.extracted.otp?.code);
} catch (error) {
  if (error instanceof WaitTimeoutError) {
    console.error("Timed out waiting for email.");
  } else if (error instanceof ConcurrencyLimitError) {
    console.error(
      `Concurrency limit reached: ${error.activeCount}/${error.limit}`,
    );
  } else if (error instanceof MessageLimitError) {
    console.error(
      `Inbox hard limit reached (${error.receivedCount}/${error.graceLimit}). Upgrade: ${error.upgradeUrl}`,
    );
  } else if (error instanceof AuthError) {
    console.error("Invalid or revoked API key.");
  } else if (error instanceof NotFoundError) {
    console.error("No email found.");
  } else if (error instanceof TestInboxError) {
    console.error(
      `API error [${error.status} ${error.code}]: ${error.message}`,
    );
  } else {
    throw error;
  }
}
```

---

## Request Cancellation

Pass an `AbortSignal` to cancel an in-flight `extract()` or `waitForEmail()` call. Aborted requests throw `TestInboxError` with `status: 0` and `code: "NETWORK_ERROR"`, and release the server-side concurrency slot.

```ts
const controller = new AbortController();

const pending = client.waitForEmail(inbox.id, {
  timeout: 30_000,
  signal: controller.signal,
});

controller.abort();

try {
  await pending;
} catch (error) {
  if (error instanceof TestInboxError && error.code === "NETWORK_ERROR") {
    console.error("Wait request aborted.");
  } else {
    throw error;
  }
}
```

---

## Runtime Requirements

- Node.js 20+ or Bun 1.1+ with native `fetch`, `AbortController`, `AbortSignal`, and `AbortSignal.any()`.

## License

MIT — see [LICENSE](./LICENSE). The Mailtori backend service and infrastructure remain proprietary.
