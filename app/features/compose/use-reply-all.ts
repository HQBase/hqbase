import * as React from "react";
import type { Mailbox } from "@/features/mailboxes/types";
import { replyAllRecipients } from "@/features/messages/recipients";
import type { MessageDetail } from "@/features/messages/types";
import { addMissingRecipients } from "./compose-state";

type ReplyAllOptions = {
  bcc: string;
  cc: string;
  draftId: string | null;
  mailboxes: readonly Mailbox[];
  message: MessageDetail | null;
  request: number;
  setCc: (value: string) => void;
  setTo: (value: string) => void;
  to: string;
};

// A selected message has one reply draft. Each Reply all request adds its missing recipients to
// that draft once, so a reply that existed before also gets them. A new draft already has them.
export function useReplyAllRequest(options: ReplyAllOptions): void {
  const { bcc, cc, draftId, mailboxes, message, request, setCc, setTo, to } = options;
  const handledRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (request === 0 || !message || !draftId) return;
    const key = `${draftId}:${request}`;
    if (handledRef.current === key) return;
    handledRef.current = key;
    const ownAddresses = mailboxes.map((mailbox) => mailbox.address);
    const next = addMissingRecipients({ to, cc, bcc }, replyAllRecipients(message, ownAddresses));
    if (next.to !== to) setTo(next.to);
    if (next.cc !== cc) setCc(next.cc);
  }, [bcc, cc, draftId, mailboxes, message, request, setCc, setTo, to]);
}
