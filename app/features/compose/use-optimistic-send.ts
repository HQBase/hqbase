import * as React from "react";
import { toast } from "sonner";

import { ApiRequestError } from "@/lib/api-client";
import { playNotificationSound } from "@/lib/notification-sounds";

/**
 * How a send ended without a confirmation. `uncertain`: the mail may already be on its way.
 * `accepted`: the mail was sent but not saved yet. In both cases a retry uses the same send
 * operation and never delivers a second copy.
 */
export type SendFailure = { kind: "failed" | "uncertain" | "accepted"; reason: string };

const uncertainCodes = new Set(["SEND_OUTCOME_UNKNOWN", "DRAFT_SEND_PENDING"]);
const acceptedCodes = new Set(["SEND_ACCEPTED_STORAGE_PENDING"]);

export function sendFailureTitle(kind: SendFailure["kind"], isReply: boolean): string {
  const noun = isReply ? "Reply" : "Message";
  if (kind === "uncertain") return `${noun} may have been sent.`;
  if (kind === "accepted") return `${noun} sent, but not saved yet.`;
  return `${noun} not sent.`;
}

/** A value that changes when the person edits the recipients, subject, text, or attachments. */
export function composerMessageKey(fields: {
  attachments: ReadonlyArray<{ id: string }>;
  bcc: string;
  cc: string;
  subject: string;
  text: string;
  to: string;
}): string {
  const { attachments, bcc, cc, subject, text, to } = fields;
  return JSON.stringify([to, cc, bcc, subject, text, attachments.map(({ id }) => id)]);
}

function sendFailure(error: unknown): SendFailure {
  const reason = error instanceof Error ? error.message : "Sending failed.";
  const code = error instanceof ApiRequestError ? error.code : null;
  if (code && uncertainCodes.has(code)) return { kind: "uncertain", reason };
  if (code && acceptedCodes.has(code)) return { kind: "accepted", reason };
  return { kind: "failed", reason };
}

type OptimisticSendOptions = {
  /** True when the send rules block this composer, without the in-flight state. */
  blocked: () => boolean;
  /** Sends the current composer content to the server. */
  deliver: () => Promise<unknown>;
  draftId: string | null;
  isReply: boolean;
  /** Changes when the person edits the message, so that a failure reason clears. */
  messageKey: string;
  /** Runs after the server confirms the send. */
  onDelivered: () => void;
  /** Runs after a failure, after the composer is visible again. */
  onFailed: () => void;
};

/**
 * Sends optimistically: the caller hides the composer while `isPending` is true and keeps it
 * mounted, so a failed send shows the same composer state again with a reason and a retry.
 */
export function useOptimisticSend(options: OptimisticSendOptions): {
  isPending: boolean;
  sendError: SendFailure | null;
  send: () => Promise<void>;
} {
  const [isPending, setIsPending] = React.useState(false);
  const [sendError, setSendError] = React.useState<SendFailure | null>(null);
  const [messageKey, setMessageKey] = React.useState(options.messageKey);
  const optionsRef = React.useRef(options);
  const sendingRef = React.useRef(false);
  optionsRef.current = options;
  // An edit answers a failure reason. The two warnings stay: a changed message is a new request.
  if (options.messageKey !== messageKey) {
    setMessageKey(options.messageKey);
    if (sendError?.kind === "failed") setSendError(null);
  }

  React.useEffect(() => {
    if (!isPending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isPending]);

  const send = React.useCallback(async () => {
    const current = optionsRef.current;
    if (!current.draftId || sendingRef.current || current.blocked()) return;
    sendingRef.current = true;
    const toastId = `outgoing-email:${current.draftId}`;
    setIsPending(true);
    setSendError(null);
    toast.loading(current.isReply ? "Sending reply…" : "Sending message…", { id: toastId });
    try {
      await current.deliver();
    } catch (error) {
      const failure = sendFailure(error);
      sendingRef.current = false;
      setSendError(failure);
      setIsPending(false);
      // Read the latest callback: the reply target can change while the send is in flight.
      optionsRef.current.onFailed();
      const notify = failure.kind === "failed" ? toast.error : toast.warning;
      notify(sendFailureTitle(failure.kind, current.isReply), {
        id: toastId,
        description: failure.reason,
        action: { label: "Retry", onClick: () => void send() }
      });
      return;
    }
    playNotificationSound("outgoing-email");
    toast.success(current.isReply ? "Reply sent." : "Message sent.", { id: toastId });
    sendingRef.current = false;
    setIsPending(false);
    optionsRef.current.onDelivered();
  }, []);

  return { isPending, sendError, send };
}
