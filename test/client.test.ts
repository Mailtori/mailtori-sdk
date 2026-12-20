import { describe, expect, test } from "bun:test";
import {
  AuthError,
  ConcurrencyLimitError,
  DailyInboxLimitError,
  MessageLimitError,
  NotFoundError,
  TestInboxClient,
  TestInboxError,
  WaitTimeoutError,
} from "../src/index.js";

function mockFetch(
  handler: (
    url: string,
    init?: Parameters<typeof globalThis.fetch>[1],
  ) => Response | Promise<Response>,
): typeof globalThis.fetch {
  return (async (
    input: Parameters<typeof globalThis.fetch>[0],
    init?: Parameters<typeof globalThis.fetch>[1],
  ) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    return handler(url, init);
  }) as typeof globalThis.fetch;
}

describe("TestInboxClient", () => {
  test("creates an inbox with Bearer authorization", async () => {
    let capturedAuth: string | undefined;
    const client = new TestInboxClient({
      baseUrl: "http://localhost:3000/",
      apiKey: "ti_live_secret",
      fetch: mockFetch((url, init) => {
        expect(url).toBe("http://localhost:3000/v1/inboxes");
        expect(init?.method).toBe("POST");
        capturedAuth = (init?.headers as Record<string, string>)?.Authorization;
        return Response.json(
          {
            data: {
              inbox: {
                id: "inb_1234",
                email: "inb_1234@ten-1.in.mailtori.dev",
              },
            },
          },
          { status: 201 },
        );
      }),
    });

    const inbox = await client.createInbox();
    expect(capturedAuth).toBe("Bearer ti_live_secret");
    expect(inbox.id).toBe("inb_1234");
    expect(inbox.email).toContain("@");
  });

  test("extracts email payload with OTP and links", async () => {
    const client = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "ti_live_secret",
      fetch: mockFetch((url) => {
        expect(url).toBe(
          "http://localhost:3000/v1/inboxes/inb_abc/extract?wait=5000",
        );
        return Response.json({
          data: {
            message_id: "msg_1",
            received_at: "2026-11-24T08:00:00.000Z",
            email: {
              subject: "Verify OTP",
              text: "Code: 654321",
              html: null,
              from: "auth@example.com",
              to: ["inb_abc@ten-1.in.mailtori.dev"],
              headers: {},
              attachments: [],
              extracted: {
                otp: { code: "654321", length: 6, type: "numeric" },
                primary_action: null,
                all_links: ["https://example.com/verify"],
              },
            },
          },
        });
      }),
    });

    const delivery = await client.extract("inb_abc", { wait: 5000 });
    expect(delivery.email.extracted.otp?.code).toBe("654321");
    expect(delivery.email.extracted.all_links).toEqual([
      "https://example.com/verify",
    ]);
  });

  test("maps 401, 404, 408, and 429 responses to typed errors", async () => {
    const client401 = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "bad",
      fetch: mockFetch(() =>
        Response.json(
          { error: { code: "UNAUTHORIZED", message: "Bad key" } },
          { status: 401 },
        ),
      ),
    });
    await expect(client401.createInbox()).rejects.toBeInstanceOf(AuthError);

    const client404 = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "good",
      fetch: mockFetch(() =>
        Response.json(
          { error: { code: "EMAIL_NOT_FOUND", message: "No email" } },
          { status: 404 },
        ),
      ),
    });
    await expect(client404.extract("inb_missing")).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const client408 = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "good",
      fetch: mockFetch(() =>
        Response.json(
          { error: { code: "EMAIL_TIMEOUT", message: "Timed out" } },
          { status: 408 },
        ),
      ),
    });
    await expect(client408.waitForEmail("inb_slow")).rejects.toBeInstanceOf(
      WaitTimeoutError,
    );

    const client429 = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "good",
      fetch: mockFetch(() =>
        Response.json(
          {
            error: {
              code: "CONCURRENCY_LIMIT_EXCEEDED",
              message: "Upgrade plan",
              details: { active_count: 3, limit: 3 },
            },
          },
          { status: 429 },
        ),
      ),
    });
    try {
      await client429.createInbox();
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConcurrencyLimitError);
      expect((err as ConcurrencyLimitError).activeCount).toBe(3);
      expect((err as ConcurrencyLimitError).limit).toBe(3);
    }
  });

  test("maps 429 INBOX_MESSAGE_LIMIT_EXCEEDED to MessageLimitError with upgrade metadata", async () => {
    const client = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "good",
      fetch: mockFetch(() =>
        Response.json(
          {
            error: {
              code: "INBOX_MESSAGE_LIMIT_EXCEEDED",
              message:
                "Inbox message hard limit (20) reached. Add +50 message slots for $2 or upgrade your plan for $5 to continue.",
              details: {
                received_count: 21,
                limit: 15,
                grace_limit: 20,
                upgrade_url: "https://mailtori.dev",
              },
            },
          },
          { status: 429 },
        ),
      ),
    });

    try {
      await client.extract("inb_full");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(TestInboxError);
      const msgErr = err as MessageLimitError;
      expect(msgErr.name).toBe("MessageLimitError");
      expect(msgErr.status).toBe(429);
      expect(msgErr.code).toBe("INBOX_MESSAGE_LIMIT_EXCEEDED");
      expect(msgErr.receivedCount).toBe(21);
      expect(msgErr.limit).toBe(15);
      expect(msgErr.graceLimit).toBe(20);
      expect(msgErr.upgradeUrl).toBe("https://mailtori.dev");
    }
  });

  test("maps 429 DAILY_INBOX_LIMIT_EXCEEDED to DailyInboxLimitError with quota metadata", async () => {
    const resetsAt = "2026-12-13T00:00:00.000Z";
    const client = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "good",
      fetch: mockFetch(() =>
        Response.json(
          {
            error: {
              code: "DAILY_INBOX_LIMIT_EXCEEDED",
              message:
                "Daily inbox creation limit (50/day) reached. Resets at 2026-12-13T00:00:00.000Z or upgrade your plan for 10,000 inboxes/day.",
              details: {
                used: 50,
                limit: 50,
                resets_at: resetsAt,
                upgrade_url: "https://mailtori.dev",
              },
            },
          },
          { status: 429 },
        ),
      ),
    });

    try {
      await client.createInbox();
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(TestInboxError);
      const dailyErr = err as DailyInboxLimitError;
      expect(dailyErr.name).toBe("DailyInboxLimitError");
      expect(dailyErr.status).toBe(429);
      expect(dailyErr.code).toBe("DAILY_INBOX_LIMIT_EXCEEDED");
      expect(dailyErr.used).toBe(50);
      expect(dailyErr.limit).toBe(50);
      expect(dailyErr.resetsAt).toBe(resetsAt);
    }
  });

  test("preserves meta quota warning on 200 OK extract and waitForEmail responses", async () => {
    const client = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "good",
      fetch: mockFetch(() =>
        Response.json({
          data: {
            message_id: "msg_18",
            received_at: "2026-11-28T08:00:00.000Z",
            email: {
              message_id: "msg_18",
              tenant_id: "ten_1",
              inbox_id: "inb_grace",
              attachments: [],
              extracted: { otp: null, primary_action: null, all_links: [] },
            },
          },
          meta: {
            warning: "INBOX_MESSAGE_LIMIT_WARNING",
            message:
              "Inbox limit (15 messages) exceeded; oldest emails were evicted (grace buffer: 18/20).",
            received_count: 18,
            limit: 15,
            grace_limit: 20,
            upgrade_url: "https://mailtori.dev",
          },
        }),
      ),
    });

    const extracted = await client.extract("inb_grace");
    expect(extracted.meta?.warning).toBe("INBOX_MESSAGE_LIMIT_WARNING");
    expect(extracted.meta?.received_count).toBe(18);
    expect(extracted.meta?.grace_limit).toBe(20);

    const waited = await client.waitForEmail("inb_grace");
    expect(waited.meta?.warning).toBe("INBOX_MESSAGE_LIMIT_WARNING");
    expect(waited.meta?.limit).toBe(15);
  });

  test("fetches tenant usage and optional inbox quota via getUsage()", async () => {
    const requestedUrls: string[] = [];

    const client = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "ti_live_secret",
      fetch: mockFetch((url, init) => {
        requestedUrls.push(url);
        expect(init?.method).toBe("GET");
        const hasInbox = url.includes("inboxId=inb_usage_1");

        return Response.json({
          data: {
            tenant: {
              id: "ten_1",
              name: "Acme",
              status: "active",
              billing_status: "active",
              created_at: "2026-11-30T08:00:00.000Z",
            },
            concurrency: { active: 1, limit: 3, remaining: 2 },
            daily_inboxes: {
              used: 4,
              limit: 50,
              remaining: 46,
              resets_at: "2026-12-13T00:00:00.000Z",
            },
            api_keys: { active: 1, limit: 3, remaining: 2 },
            messages_per_inbox: {
              limit: 65,
              addon_slots: 50,
              grace_buffer: 5,
              hard_limit: 70,
            },
            ...(hasInbox
              ? {
                  inbox: {
                    inbox_id: "inb_usage_1",
                    received_count: 66,
                    limit: 65,
                    grace_limit: 70,
                    in_grace_buffer: true,
                    hard_stopped: false,
                  },
                }
              : {}),
          },
        });
      }),
    });

    const summary = await client.getUsage();
    expect(summary.tenant.billing_status).toBe("active");
    expect(summary.concurrency.remaining).toBe(2);
    expect(summary.api_keys.remaining).toBe(2);
    expect(summary.messages_per_inbox.addon_slots).toBe(50);
    expect(summary.inbox).toBeUndefined();

    const withInbox = await client.getUsage("inb_usage_1");
    expect(withInbox.inbox?.in_grace_buffer).toBe(true);
    expect(withInbox.inbox?.received_count).toBe(66);

    expect(requestedUrls).toEqual([
      "http://localhost:3000/v1/usage",
      "http://localhost:3000/v1/usage?inboxId=inb_usage_1",
    ]);
  });

  test("creates, lists, and revokes API keys via SDK methods", async () => {
    const calls: Array<{ method: string; url: string; body?: string }> = [];

    const client = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "ti_live_secret",
      fetch: mockFetch((url, init) => {
        const method = init?.method ?? "GET";
        calls.push({
          method,
          url,
          body: typeof init?.body === "string" ? init.body : undefined,
        });

        if (method === "POST" && url.endsWith("/v1/auth/keys")) {
          return Response.json(
            {
              data: {
                apiKey: {
                  id: "key_1234567890abcdef",
                  name: "Deploy Key",
                  key: "ti_live_new_key_value",
                  prefix: "ti_live_new_key_valu",
                  expires_at: null,
                  created_at: "2026-11-30T08:00:00.000Z",
                },
              },
            },
            { status: 201 },
          );
        }

        if (method === "GET" && url.endsWith("/v1/auth/keys")) {
          return Response.json({
            data: {
              keys: [
                {
                  id: "key_1234567890abcdef",
                  name: "Deploy Key",
                  prefix: "ti_live_new_key_valu",
                  expires_at: null,
                  last_used_at: null,
                  revoked_at: null,
                  created_at: "2026-11-30T08:00:00.000Z",
                  is_current: false,
                },
              ],
            },
          });
        }

        if (
          method === "DELETE" &&
          url.endsWith("/v1/auth/keys/key_1234567890abcdef")
        ) {
          return Response.json({
            data: {
              id: "key_1234567890abcdef",
              revoked_at: "2026-11-30T08:05:00.000Z",
            },
          });
        }

        return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
      }),
    });

    const created = await client.createApiKey("Deploy Key");
    expect(created.id).toBe("key_1234567890abcdef");
    expect(created.key).toBe("ti_live_new_key_value");

    const keys = await client.listApiKeys();
    expect(keys).toHaveLength(1);
    expect(keys[0]?.name).toBe("Deploy Key");

    const revoked = await client.revokeApiKey("key_1234567890abcdef");
    expect(revoked.id).toBe("key_1234567890abcdef");
    expect(revoked.revoked_at).toBe("2026-11-30T08:05:00.000Z");

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST http://localhost:3000/v1/auth/keys",
      "GET http://localhost:3000/v1/auth/keys",
      "DELETE http://localhost:3000/v1/auth/keys/key_1234567890abcdef",
    ]);
  });

  test("extends client request timeout automatically when extract() uses a long wait parameter", async () => {
    const client = new TestInboxClient({
      baseUrl: "http://localhost:3000",
      apiKey: "ti_live_secret",
      timeoutMs: 40,
      fetch: mockFetch(async (_url, init) => {
        // Simulate server holding connection for 100ms (> default 40ms timeoutMs)
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 100);
          init?.signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
          });
        });

        return Response.json({
          data: {
            message_id: "msg_long_wait",
            received_at: "2026-12-07T12:00:00.000Z",
            email: {
              message_id: "msg_long_wait",
              tenant_id: "ten_1",
              inbox_id: "inb_long",
              attachments: [],
              extracted: {
                otp: { code: "998877", length: 6, type: "numeric" },
                primary_action: null,
                all_links: [],
              },
            },
          },
        });
      }),
    });

    const delivery = await client.extract("inb_long", { wait: "0.2s" });
    expect(delivery.message_id).toBe("msg_long_wait");
    expect(delivery.email.extracted.otp?.code).toBe("998877");
  });
});
