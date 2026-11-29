import type * as React from "react";
import { z } from "zod";
import type { Draft, DraftInput } from "@/features/drafts/types";
import type { Mailbox } from "@/features/mailboxes/types";
import { replyAllRecipients, replyRecipients } from "@/features/messages/recipients";
import type { MessageDetail } from "@/features/messages/types";
import type { SignatureSnapshot } from "@/features/signatures/types";
import { formatDateTime } from "@/lib/format";
import type { SendingIdentity } from "./compose-fields";

export type ComposeMode = "new" | "reply" | "forward";
export type DraftSaveState = "saved" | "saving" | "local" | "error";

export const emptyAutomaticSignature: SignatureSnapshot = {
  mode: "automatic",
  id: null,
  name: "",
  html: "",
  text: ""
};

export type ComposeDialogProps = {
  defaultFromMailboxId?: string | null;
  dockIndex?: number;
  dockTarget?: HTMLElement | null;
  draftId?: Draft["id"] | null;
  initialTo?: string;
  inlineTarget?: HTMLElement | null;
  mailboxes: Mailbox[];
  message?: MessageDetail | null;
  minimized?: boolean;
  mode?: ComposeMode;
  open: boolean;
  presentation?: "window" | "thread";
  replyAllRequest?: number;
  threadContext?: React.ReactNode;
  threadMessages?: MessageDetail[];
  windowSlot?: number;
  onDetach?: (() => void) | undefined;
  onDraftReady?: ((draftId: string) => void) | undefined;
  onDraftsChange?: () => void;
  onManageSignatures?: (() => void) | undefined;
  onMinimizedChange?: ((minimized: boolean) => void) | undefined;
  onOpenChange: (open: boolean) => void;
  onReturnToThread?: (() => void) | undefined;
  onSent: () => void;
};

export function composeInitializationKey(
  mode: ComposeMode,
  ...target: Array<string | null>
): string {
  return JSON.stringify([mode, ...target]);
}

export function beginComposeInitialization(
  open: boolean,
  key: string,
  state: { current: string | null },
  startSession: () => number
): number | null {
  if (!open) {
    if (state.current !== null) startSession();
    state.current = null;
    return null;
  }
  if (state.current === key) return null;
  state.current = key;
  return startSession();
}

export function findDraftForComposer(
  drafts: Draft[],
  draftId: string | null,
  replyToMessageId: string | null,
  forwardOfMessageId: string | null
): Draft | null {
  if (draftId) return drafts.find((draft) => draft.id === draftId) ?? null;
  if (!replyToMessageId && !forwardOfMessageId) return null;
  return (
    drafts.find(
      (draft) =>
        draft.replyToMessageId === replyToMessageId &&
        draft.forwardOfMessageId === forwardOfMessageId
    ) ?? null
  );
}

export function draftRecoveryKey(draftId: string): string {
  return `hqbase:compose:draft:${draftId}`;
}

export function legacyDraftRecoveryKey(
  mode: ComposeMode,
  draftId: string | null,
  messageId: string | null
): string {
  return `hqbase:compose:${mode}:${draftId ?? messageId ?? "new"}`;
}

export const splitRecipients = (value: string) =>
  value
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);

const recipientSchema = z.string().trim().email().max(254);

export function invalidRecipients(value: string): string[] {
  return splitRecipients(value).filter(
    (recipient) => !recipientSchema.safeParse(recipient).success
  );
}

export function hasInvalidRecipients(...values: string[]): boolean {
  return values.some((value) => invalidRecipients(value).length > 0);
}

// Adds only the addresses that To, Cc, and Bcc do not contain yet. It never removes one.
export function addMissingRecipients(
  fields: { to: string; cc: string; bcc: string },
  add: { to: readonly string[]; cc: readonly string[] }
): { to: string; cc: string } {
  const present = new Set(
    [fields.to, fields.cc, fields.bcc]
      .flatMap((value) => splitRecipients(value))
      .map((address) => address.toLowerCase())
  );
  const append = (value: string, addresses: readonly string[]) => {
    const missing = addresses.filter((address) => {
      const key = address.toLowerCase();
      if (present.has(key)) return false;
      present.add(key);
      return true;
    });
    return missing.length === 0 ? value : [...splitRecipients(value), ...missing].join(", ");
  };
  return { to: append(fields.to, add.to), cc: append(fields.cc, add.cc) };
}

// A new draft starts with the recipients, subject, and forwarded copy of its target message.
export function newDraftInput(
  mode: ComposeMode,
  message: MessageDetail | null,
  identity: SendingIdentity | null,
  initialTo: string,
  replyAllMailboxes: readonly Mailbox[] | null
): DraftInput {
  const reply = mode === "reply" ? message : null;
  const forward = mode === "forward" ? message : null;
  const forwarded = forward ? forwardedMessage(forward) : null;
  const recipients = reply
    ? replyAllMailboxes
      ? replyAllRecipients(
          reply,
          replyAllMailboxes.map((mailbox) => mailbox.address)
        )
      : { to: replyRecipients(reply), cc: [] }
    : { to: mode === "new" && initialTo ? [initialTo] : [], cc: [] };
  return {
    mailboxId: identity?.mailboxId ?? null,
    replyToMessageId: reply?.id ?? null,
    forwardOfMessageId: forward?.id ?? null,
    from: identity?.address ?? "",
    ...recipients,
    bcc: [],
    subject: reply
      ? `Re: ${reply.subject.replace(/^re:\s*/i, "")}`
      : forward
        ? `Fwd: ${forward.subject.replace(/^(fw|fwd):\s*/i, "")}`
        : "",
    text: forwarded?.text ?? "",
    html: forwarded?.html ?? "<p></p>",
    signature: { mode: "automatic" }
  };
}

export function replySendingIdentity(
  message: MessageDetail,
  identities: SendingIdentity[],
  defaultIdentity: SendingIdentity | null = null
): SendingIdentity | null {
  return (
    identities.find((identity) => identity.mailboxId === message.mailboxId) ??
    defaultIdentity ??
    identities[0] ??
    null
  );
}

export function defaultSendingIdentity(
  defaultFromMailboxId: string | null,
  identities: SendingIdentity[]
): SendingIdentity | null {
  return (
    identities.find((identity) => identity.mailboxId === defaultFromMailboxId) ??
    identities[0] ??
    null
  );
}

export function sendingIdentities(mailboxes: Mailbox[]): SendingIdentity[] {
  return mailboxes
    .filter(
      (mailbox) =>
        mailbox.isActive && (mailbox.accessLevel === "agent" || mailbox.accessLevel === "manager")
    )
    .map((mailbox) => ({
      mailboxId: mailbox.id,
      address: mailbox.address,
      displayName: mailbox.displayName
    }));
}

export const serializeDraft = (
  from: string,
  to: string,
  cc: string,
  bcc: string,
  subject: string,
  text: string,
  html: string
) => JSON.stringify({ from, to, cc, bcc, subject, text, html: normalizeDraftHtml(text, html) });

export function normalizeDraftHtml(text: string, html: string): string {
  return text.trim() ? html : "";
}

const emptyEditorHtml =
  /^(?:(?:\s|&nbsp;|&#160;|<br\s*\/?>)|<p>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/p>)*$/i;

export function draftEditorHtml(text: string, html: string): string {
  if (!emptyEditorHtml.test(html)) return html;
  if (!text.trim()) return "<p></p>";
  return `<p>${escapeHtml(text).replace(/\r\n?|\n/g, "<br>")}</p>`;
}

export type DraftRecovery = {
  from: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  text: string;
  html: string;
  savedAt: number;
};

export function readStoredDraftRecovery(key: string): DraftRecovery | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<DraftRecovery> | null;
    if (!value || typeof value.savedAt !== "number") return null;
    const fields = [
      value.from,
      value.to,
      value.cc,
      value.bcc,
      value.subject,
      value.text,
      value.html
    ];
    return fields.every((field) => typeof field === "string") ? (value as DraftRecovery) : null;
  } catch {
    return null;
  }
}

export function readDraftRecovery(key: string, serverUpdatedAt: string): DraftRecovery | null {
  const recovery = readStoredDraftRecovery(key);
  return recovery && recovery.savedAt > Date.parse(serverUpdatedAt) ? recovery : null;
}

export function readNewestDraftRecovery(
  keys: readonly string[],
  serverUpdatedAt: string
): DraftRecovery | null {
  return keys.reduce<DraftRecovery | null>((newest, key) => {
    const recovery = readDraftRecovery(key, serverUpdatedAt);
    return recovery && (!newest || recovery.savedAt > newest.savedAt) ? recovery : newest;
  }, null);
}

export function migrateDraftRecovery(
  exactKey: string,
  legacyKey: string,
  recovery: DraftRecovery | null
): void {
  if (!recovery || exactKey === legacyKey) return;
  try {
    localStorage.setItem(exactKey, JSON.stringify(recovery));
    const migrated = readStoredDraftRecovery(exactKey);
    if (migrated?.savedAt === recovery.savedAt) localStorage.removeItem(legacyKey);
  } catch {
    // Keep the legacy payload when exact-key persistence is unavailable.
  }
}

export function composeTitle(mode: ComposeMode): string {
  return mode === "reply" ? "Reply" : mode === "forward" ? "Forward" : "New message";
}

export function composeContextLabel(
  mode: ComposeMode,
  message: MessageDetail | null
): string | null {
  if (mode === "new" || !message) return null;
  const timestamp = message.receivedAt ?? message.sentAt ?? message.createdAt;
  const action = mode === "reply" ? "Replying to" : "Forwarding message from";
  const sender =
    mode === "reply" && message.direction === "outbound"
      ? replyRecipients(message).join(", ") || message.fromAddress
      : message.fromName
        ? `${message.fromName} <${message.fromAddress}>`
        : message.fromAddress;
  return `${action} ${sender} · ${formatDateTime(timestamp)}`;
}

export function draftStatus(state: DraftSaveState): string {
  return state === "saving"
    ? "Saving draft…"
    : state === "local"
      ? "Saved on this device"
      : state === "error"
        ? "Draft not saved"
        : "Draft saved";
}

export function forwardedMessage(message: MessageDetail): { html: string; text: string } {
  const timestamp = message.receivedAt ?? message.sentAt ?? message.createdAt;
  const lines = [
    "---------- Forwarded message ---------",
    `From: ${message.fromName ? `${message.fromName} <${message.fromAddress}>` : message.fromAddress}`,
    `Date: ${formatDateTime(timestamp)}`,
    `Subject: ${message.subject}`,
    `To: ${message.to.join(", ")}`,
    ...(message.cc.length ? [`Cc: ${message.cc.join(", ")}`] : []),
    "",
    message.textBody || message.snippet
  ];
  const text = lines.join("\n");
  return {
    text,
    html: `<p></p><blockquote>${escapeHtml(text).replaceAll("\n", "<br>")}</blockquote>`
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
