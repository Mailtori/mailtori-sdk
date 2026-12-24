---
title: Error handling
category: Guides
---

The SDK maps API response failures to dedicated error classes. Catch {@link TestInboxError} for SDK-mapped failures and inspect its status, code, details, or cause.

## Error classes

| Error | HTTP status | Meaning |
| --- | --- | --- |
| {@link AuthError} | 401 | Authentication rejected. |
| {@link NotFoundError} | 404 | A requested resource was not found. |
| {@link WaitTimeoutError} | 408 | The API wait timed out. |
| {@link ConcurrencyLimitError} | 429 | Concurrency limit or another unrecognized 429 code. |
| {@link MessageLimitError} | 429 | Inbox message quota exhausted. |
| {@link DailyInboxLimitError} | 429 | Daily inbox creation quota exhausted. |
| {@link TestInboxError} | 0 or other status | Rejected fetch or another API error. |

The two specific quota errors are selected by `INBOX_MESSAGE_LIMIT_EXCEEDED` and `DAILY_INBOX_LIMIT_EXCEEDED`. Other HTTP 429 responses map to `ConcurrencyLimitError`.

## Handle a wait failure

```ts
import {
  AuthError,
  WaitTimeoutError,
  TestInboxError,
} from "@mailtori/sdk";

try {
  const delivery = await client.waitForEmail(inbox.id, {
    timeout: 30_000,
  });
  // Assert the received content.
} catch (error) {
  if (error instanceof AuthError) {
    console.error("Check Mailtori credentials");
  } else if (error instanceof WaitTimeoutError) {
    console.error("The expected email did not arrive in time");
  } else if (error instanceof TestInboxError) {
    console.error("Mailtori failure:", error.status, error.code);
  }
  throw error;
}
```

Avoid retrying missing credentials or exhausted quotas blindly. An authentication failure needs a credential fix, while an email wait timeout needs investigation into whether the message was sent.

The SDK does not automatically retry requests. A transport failure may occur after a server has accepted a state-changing request; do not retry inbox or API key creation without considering duplicates.

## Other failures

Constructor validation, response JSON decoding, and custom transport setup can fail outside the SDK's mapped error classes. Preserve the original error when it is unfamiliar.
