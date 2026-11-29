import type { MessageDetail } from "./types";

export type ReplyAllRecipients = { to: string[]; cc: string[] };

// Reply goes to Reply-To or the sender of inbound mail, and to the other recipients of sent mail.
export function replyRecipients(message: MessageDetail): string[] {
  if (message.direction === "inbound")
    return message.replyTo?.length ? message.replyTo : [message.fromAddress];

  const sender = message.fromAddress.toLowerCase();
  return message.to.filter((address) => address.toLowerCase() !== sender);
}

// Reply all keeps the Reply recipients, then adds the other To and Cc recipients. It removes
// duplicates and the addresses that belong to you, and it never copies Bcc recipients.
export function replyAllRecipients(
  message: MessageDetail,
  ownAddresses: readonly string[]
): ReplyAllRecipients {
  const own = new Set(
    [...ownAddresses, message.deliveredToAddress ?? ""].map((address) => address.toLowerCase())
  );
  const seen = new Set<string>();
  const keep = (address: string, removeOwn: boolean) => {
    const key = address.toLowerCase();
    if (seen.has(key) || (removeOwn && own.has(key))) return false;
    seen.add(key);
    return true;
  };
  const to = replyRecipients(message).filter((address) => keep(address, false));
  to.push(...message.to.filter((address) => keep(address, true)));
  return { to, cc: message.cc.filter((address) => keep(address, true)) };
}

export function hasReplyAllRecipients(
  message: MessageDetail,
  ownAddresses: readonly string[]
): boolean {
  const reply = new Set(replyRecipients(message).map((address) => address.toLowerCase()));
  const all = replyAllRecipients(message, ownAddresses);
  return all.to.length + all.cc.length > reply.size;
}
