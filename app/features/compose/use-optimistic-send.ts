import * as React from "react";
import { toast } from "sonner";

import { playNotificationSound } from "@/lib/notification-sounds";

type OptimisticSendOptions = {
  /** True when the send rules block this composer, without the in-flight state. */
  blocked: () => boolean;
  /** Sends the current composer content to the server. */
  deliver: () => Promise<unknown>;
  draftId: string | null;
  isReply: boolean;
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
  sendError: string | null;
  send: () => Promise<void>;
} {
  const [isPending, setIsPending] = React.useState(false);
  const [sendError, setSendError] = React.useState<string | null>(null);
  const optionsRef = React.useRef(options);
  const sendingRef = React.useRef(false);
  optionsRef.current = options;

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
      const reason = error instanceof Error ? error.message : "Sending failed.";
      sendingRef.current = false;
      setSendError(reason);
      setIsPending(false);
      current.onFailed();
      toast.error(current.isReply ? "Reply not sent." : "Message not sent.", {
        id: toastId,
        description: reason,
        action: { label: "Retry", onClick: () => void send() }
      });
      return;
    }
    playNotificationSound("outgoing-email");
    toast.success(current.isReply ? "Reply sent." : "Message sent.", { id: toastId });
    sendingRef.current = false;
    setIsPending(false);
    current.onDelivered();
  }, []);

  return { isPending, sendError, send };
}
