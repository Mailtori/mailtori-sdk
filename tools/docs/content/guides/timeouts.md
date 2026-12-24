---
title: Timeouts and cancellation
category: Guides
---

Wait for the actual email rather than using a fixed delay.

The SDK distinguishes the API's wait duration from the timeout applied to the HTTP fetch.

## Wait duration versus fetch timeout

| Operation | Server wait | Fetch timeout |
| --- | --- | --- |
| `waitForEmail(id)` | API default | Configured client timeout |
| `waitForEmail(id, { timeout: n })` | `n` ms | `n + 5000` ms |
| `extract(id)` | Immediate retrieval | Configured client timeout |
| `extract(id, { wait: duration })` | Supplied duration | Greater of the configured timeout and parsed duration + 5,000 ms, when parseable |

The client fetch timeout defaults to 30,000 ms. The SDK forwards wait options to the API, which determines whether a value is valid.

For example, with the default timeout:

```ts
await client.waitForEmail(inbox.id, { timeout: 40_000 });
// The fetch timeout is 45,000 ms.

await client.extract(inbox.id, { wait: "10s" });
// The fetch timeout remains 30,000 ms.
```

The timeout timer is cleared when fetch completes or rejects; it does not guarantee an overall end-to-end test deadline or a timeout on decoding the response body.

## Cancel a pending request

```ts
const controller = new AbortController();

const pending = client.waitForEmail(inbox.id, {
  timeout: 30_000,
  signal: controller.signal,
});

// Call this if your test is cancelled or must stop.
controller.abort();

try {
  await pending;
} catch (error) {
  // A rejected fetch, including cancellation, is wrapped as NETWORK_ERROR.
  throw error;
}
```

A rejected fetch due to cancellation is not an HTTP 408 response.

## Identify the failure

- {@link WaitTimeoutError}: the API returned HTTP 408.
- {@link TestInboxError} with `code === "NETWORK_ERROR"`: fetch rejected; for example, local failure, local timeout, or cancellation.

When your test runner has its own timeout, leave sufficient time for the application action, SDK wait, response parsing, and assertions.
