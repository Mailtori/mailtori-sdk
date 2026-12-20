export { TestInboxClient } from "./client.js";
export {
  AuthError,
  ConcurrencyLimitError,
  MessageLimitError,
  NotFoundError,
  TestInboxError,
  WaitTimeoutError,
  DailyInboxLimitError,
} from "./errors.js";
export type {
  Address,
  ApiErrorEnvelope,
  ApiKeySummary,
  EmailAttachmentMeta,
  EmailDelivery,
  ExtractEmailOptions,
  ExtractedAction,
  ExtractedOtp,
  ExtractedSemantics,
  Inbox,
  InboxQuotaWarningMeta,
  IssuedApiKey,
  ParsedEmailPayload,
  TestInboxClientOptions,
  WaitForEmailOptions,
  TenantUsageSummary,
} from "./types.js";
