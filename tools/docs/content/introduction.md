<div class="mt-home-hero">
  <h2 class="mt-hero-title">Test emails without guessing when they arrive.</h2>
  <p>Create disposable inboxes, wait for real email delivery, and extract verification codes and magic links directly from your automated tests.</p>
  <div class="mt-home-actions">
    <a class="mt-button mt-button-primary" href="quickstart.md">Quickstart</a>
    <a class="mt-button" href="installation.md">Install the SDK</a>
  </div>
</div>

## From inbox to verification code

```bash
bun add @mailtori/sdk
```

With a configured client, create an inbox, trigger your application's email flow, and wait for the actual delivery instead of adding a fixed sleep.

```ts
const inbox = await client.createInbox();

// Trigger your application's email flow using inbox.email.
const delivery = await client.waitForEmail(inbox.id, {
  timeout: 30_000,
});

const otp = delivery.email.extracted.otp?.code;
```

## Developer guides

<div class="mt-guide-grid">
  <a class="mt-guide-card" href="guides/creating-inboxes.md">
    <strong>Creating inboxes</strong>
    <span>Keep independent test flows isolated.</span>
  </a>
  <a class="mt-guide-card" href="guides/otp-verification.md">
    <strong>Testing OTP verification</strong>
    <span>Retrieve a code and assert the expected format.</span>
  </a>
  <a class="mt-guide-card" href="guides/magic-links.md">
    <strong>Testing magic links</strong>
    <span>Extract and validate login or verification URLs.</span>
  </a>
  <a class="mt-guide-card" href="guides/timeouts.md">
    <strong>Timeouts and cancellation</strong>
    <span>Understand server waits and fetch deadlines.</span>
  </a>
  <a class="mt-guide-card" href="guides/error-handling.md">
    <strong>Error handling</strong>
    <span>Diagnose API, authentication, and transport failures.</span>
  </a>
  <a class="mt-guide-card" href="guides/usage-limits.md">
    <strong>Usage and limits</strong>
    <span>Inspect quotas before running parallel tests.</span>
  </a>
  <a class="mt-guide-card" href="guides/api-keys.md">
    <strong>API keys</strong>
    <span>Issue, rotate, and revoke credentials securely.</span>
  </a>
  <a class="mt-guide-card" href="configuration.md">
    <strong>Configuration</strong>
    <span>Set default timeouts or use a custom fetch transport.</span>
  </a>
</div>

## API reference

Explore {@link TestInboxClient}, {@link EmailDelivery}, {@link TestInboxClientOptions}, and {@link TestInboxError} in the generated API reference.

For account setup, visit [Mailtori](https://mailtori.dev). For SDK issues and contributions, see [GitHub](https://github.com/Mailtori/mailtori-sdk).
