---
title: Quickstart
category: Getting Started
---

Create an inbox, send it a test email, then retrieve the delivery.

## 1. Create a client

Create a file named `quickstart.mjs`. Make sure the environment variables from [Installation](installation.md) are available.

```javascript
import { TestInboxClient } from "@mailtori/sdk";

const baseUrl = process.env.MAILTORI_API_URL;
const apiKey = process.env.MAILTORI_API_KEY;

if (!baseUrl || !apiKey) {
  throw new Error("Set MAILTORI_API_URL and MAILTORI_API_KEY");
}

const client = new TestInboxClient({ baseUrl, apiKey });
```

## 2. Create an inbox and wait for email

Append the following code:

```javascript
const inbox = await client.createInbox();
const since = new Date().toISOString();

console.log("Send a test email to:", inbox.email);

const delivery = await client.waitForEmail(inbox.id, {
  since,
  timeout: 60_000,
});

console.log("Received:", delivery.email.subject);
console.log("OTP found:", delivery.email.extracted.otp !== null);
console.log(
  "Action link found:",
  delivery.email.extracted.primary_action !== null,
);
```

Run the file in either runtime:

```bash
bun quickstart.mjs
```

```bash
node --env-file=.env quickstart.mjs
```

If the environment variables are already exported, the Node.js command can omit `--env-file`.

While it waits, trigger a test email from your application to the printed address. No email is sent by the SDK itself.

## 3. Read the delivered email

The returned {@link EmailDelivery} includes the server's receipt timestamp, the parsed email, and optional quota warnings.

```ts
const { email, received_at, meta } = delivery;

const otp = email.extracted.otp?.code;
const actionUrl = email.extracted.primary_action?.url;

if (meta) {
  console.warn(meta.warning, meta.message);
}
```

An OTP or action link is not guaranteed to be present. Assert the specific content expected by your test.

## Where to go next

Explore [OTP testing](guides/otp-verification.md) and [magic-link testing](guides/magic-links.md).
