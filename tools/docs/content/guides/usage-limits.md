---
title: Usage and limits
category: Guides
---

Use {@link TestInboxClient.getUsage} to inspect current tenant quotas and optional message usage for a particular inbox.

## Check tenant capacity

```ts
const usage = await client.getUsage();

console.log("Concurrency remaining:", usage.concurrency.remaining);
console.log("Daily inboxes remaining:", usage.daily_inboxes.remaining);
console.log("API key slots remaining:", usage.api_keys.remaining);
```

Usage is a snapshot, not a reservation. Other parallel requests can consume remaining capacity before your next operation.

## Check an inbox

```ts
const usage = await client.getUsage(inbox.id);

if (usage.inbox) {
  console.log(usage.inbox.received_count);
  console.log(usage.inbox.hard_stopped);
}
```

The returned {@link TenantUsageSummary} includes tenant status, billing status, concurrency, daily inbox quota, API key quota, and per-inbox message configuration.

## Handle soft and hard quotas

A successful delivery can contain `meta` with an {@link InboxQuotaWarningMeta}. Do not treat a warning as a failed delivery.

```ts
const delivery = await client.waitForEmail(inbox.id);

if (delivery.meta) {
  console.warn("Inbox quota warning:", delivery.meta.warning);
}
```

A hard message limit produces {@link MessageLimitError} when the API returns the corresponding quota error code.

The server's `grace_limit` in inbox warning and usage metadata represents the hard ceiling, not a second allowance to add to the base limit.

## Plan parallel tests

- Keep a separate inbox per independent flow when capacity permits.
- Limit test runner parallelism to account for available concurrency.
- Inspect `daily_inboxes.resets_at` when the daily quota is exhausted.
- Use the account's actual quota values rather than hard-coded plan assumptions.

See [Error handling](error-handling.md) for related error classes.
