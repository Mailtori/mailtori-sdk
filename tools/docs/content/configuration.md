---
title: Configuration
category: Getting Started
---

Configure {@link TestInboxClientOptions} once, then reuse the client for independent inboxes.

```ts
import { TestInboxClient } from "@mailtori/sdk";

const baseUrl = process.env.MAILTORI_API_URL;
const apiKey = process.env.MAILTORI_API_KEY;

if (!baseUrl || !apiKey) {
  throw new Error("Missing Mailtori configuration");
}

export const client = new TestInboxClient({
  baseUrl,
  apiKey,
  timeoutMs: 30_000,
});
```

| Option | Required | Meaning |
| --- | --- | --- |
| `baseUrl` | Yes | Base API URL; the SDK removes trailing slashes. |
| `apiKey` | Yes | Secret used for Bearer authentication. |
| `timeoutMs` | No | Default fetch timeout in milliseconds; defaults to 30,000. |
| `fetch` | No | HTTP transport; defaults to `globalThis.fetch`. |

Empty or whitespace-only base URLs and API keys cause a constructor error.

## Custom fetch

In a test harness, supply a custom fetch to inject deterministic responses or integrate a transport wrapper.

```ts
const client = new TestInboxClient({
  baseUrl,
  apiKey,
  fetch: (input, init) => globalThis.fetch(input, init),
});
```

Forward the request options, including its signal and headers. Never record authentication headers or secret email content in transport logs.

## Timeouts

The default timeout applies to fetch, not the entire end-to-end test. The email wait methods can use longer per-request timeouts. Learn how they interact in [Timeouts and cancellation](guides/timeouts.md).
