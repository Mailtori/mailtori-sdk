---
title: Managing API keys
category: Guides
---

Manage tenant API keys programmatically when supported by your authenticated account.

Keep the client behind your application server or within your test environment. Never embed secret API keys in frontend code.

## List keys

```ts
const keys = await client.listApiKeys();

const current = keys.find((key) => key.is_current);
```

Each {@link ApiKeySummary} provides metadata, including the key ID, prefix, expiration, revocation, and last used timestamp. It does not include the plaintext secret.

## Create a key

```ts
const issued = await client.createApiKey("CI integration", {
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString(),
});

// Save issued.key directly to your CI secret manager.
// Do not log the secret.
```

The expiration is optional. The returned {@link IssuedApiKey} includes the full secret only at issuance. Store it securely.

## Revoke a key

```ts
const revoked = await client.revokeApiKey(keyId);
```

Use the key's ID from its metadata, not its plaintext secret.

## Rotate safely

1. Issue a new key.
2. Update the secret in the relevant test environment or CI pipeline.
3. Verify that the updated integration authenticates.
4. Revoke the old key after the migration.

Revoking the currently used key can invalidate subsequent requests from the same client. Use a newly configured client if necessary.
