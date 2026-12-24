---
title: Creating inboxes
category: Guides
---

An inbox is an isolated email destination created for a test or workflow. Use {@link TestInboxClient.createInbox} to provision it.

```ts
const inbox = await client.createInbox();

const inboxId = inbox.id;
const recipient = inbox.email;
```

Use the ID with SDK methods and the email address as the recipient in your application.

## Isolate concurrent tests

Create a separate inbox for each independent test flow so messages are not unintentionally shared.

```ts
const signupInbox = await client.createInbox();
const resetInbox = await client.createInbox();

// Submit signupInbox.email to the sign-up flow.
// Submit resetInbox.email to the password reset flow.
```

Reuse the same client instead of creating a client per inbox. Bound parallel test execution according to the tenant's concurrency and daily creation quotas.

## Choose the right retrieval method

| Method | Use when |
| --- | --- |
| `waitForEmail(inboxId, options)` | You need to wait for a matching delivery with an optional `since` filter. |
| `extract(inboxId, { wait })` | You want the latest parsed email, optionally waiting for one. |
| `extract(inboxId)` | You expect an email already to be available. |

Both return an {@link EmailDelivery}. Use the `since` option on `waitForEmail` when reusing an inbox and needing to exclude older deliveries.

## Inbox lifetime

Mailtori inboxes are ephemeral. Do not depend on persistence between test runs. The current SDK exposes no delete method; consult your account for retention and quota policies.

See [Usage and limits](usage-limits.md) for capacity planning.
