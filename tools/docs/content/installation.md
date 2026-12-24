---
title: Installation
category: Getting Started
---

## Install the SDK

Use your project's package manager.

```bash
bun add @mailtori/sdk
```

```bash
npm install @mailtori/sdk
```

```bash
pnpm add @mailtori/sdk
```

The SDK uses the platform Fetch API, AbortController, and AbortSignal. Use a supported modern Node.js or Bun runtime; Node.js 24 is a suitable example. Custom fetch implementations can be supplied for testing.

## Configure credentials

Create an API key in your [Mailtori account](https://mailtori.dev). Store your API URL and key in your test environment or CI secret manager.

```dotenv
MAILTORI_API_URL=https://api.mailtori.dev
MAILTORI_API_KEY=your_api_key
```

Use the API URL shown in your account if it differs from this example. Do not commit the real key, expose it in browser code, or log it.

If you use a local `.env` file, ensure it is ignored by version control. Bun loads it automatically. With Node.js, you can use `node --env-file=.env quickstart.mjs` (see the next guide).

## Next step

[Run the quickstart](quickstart.md).
