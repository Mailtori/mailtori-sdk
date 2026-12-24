---
title: Testing OTP verification
category: Guides
---

Email verification is a common cause of flaky tests. Instead of waiting a fixed number of seconds, wait for the message and assert the extracted code.

## Retrieve a verification code

The application-specific callback in this example should trigger your own sign-up or verification endpoint.

```ts
async function getSignupOtp(
  triggerVerificationEmail: (address: string) => Promise<void>,
): Promise<string> {
  const inbox = await client.createInbox();
  const since = new Date().toISOString();

  await triggerVerificationEmail(inbox.email);

  const delivery = await client.waitForEmail(inbox.id, {
    since,
    timeout: 30_000,
  });

  const otp = delivery.email.extracted.otp;

  if (!otp) {
    throw new Error("Expected a verification code in the email");
  }

  return otp.code;
}
```

Pass the returned code to the verification step in your test application. Do not print real codes in CI logs.

## Assert the expected format

The {@link ExtractedOtp} model contains `code`, `length`, and `type`.

For a test expecting exactly six numeric digits:

```ts
if (!/^\d{6}$/.test(code)) {
  throw new Error("Expected a six-digit verification code");
}
```

Treat codes as strings so leading zeros are preserved. Not every email contains an OTP, and not every OTP is numeric.

## Troubleshoot failures

- No message arrived: check that the application sends to the correct inbox.
- Message arrived with no OTP: inspect the test template and the parsed payload.
- An older message matched: capture the `since` timestamp before triggering the email, preferably using a new inbox.

See [Timeouts and cancellation](timeouts.md) for wait behavior.
