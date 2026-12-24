---
title: Testing magic links
category: Guides
---

Mailtori extracts action links from email content, such as verification buttons, password reset URLs, and passwordless login links.

## Extract a link

Create a separate inbox for the test, trigger your application flow, then wait for the email.

```ts
async function getMagicLink(
  triggerLoginEmail: (address: string) => Promise<void>,
  expectedOrigin: string,
): Promise<URL> {
  const inbox = await client.createInbox();
  const since = new Date().toISOString();

  await triggerLoginEmail(inbox.email);

  const delivery = await client.waitForEmail(inbox.id, {
    since,
    timeout: 30_000,
  });

  const action = delivery.email.extracted.primary_action;
  if (!action) {
    throw new Error("Expected a login link");
  }

  const url = new URL(action.url);
  if (url.origin !== expectedOrigin) {
    throw new Error("Unexpected login link origin");
  }

  return url;
}
```

Pass the returned URL to your test runner's navigation step and assert that the expected authentication result occurs. Validate the path as well if your test expects a specific endpoint.

## Choose from multiple links

The {@link ExtractedSemantics} model exposes `primary_action` and `all_links`. The primary action can be null or may be a different link than your test expects.

If multiple links are present, inspect `all_links` and select one by an expected origin and path, rather than automatically following the first URL.

Magic links and reset URLs can carry credentials. Do not include them in public reports or permanent test artifacts.
