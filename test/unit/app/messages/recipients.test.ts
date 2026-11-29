import { describe, expect, it } from "vitest";

import {
  hasReplyAllRecipients,
  replyAllRecipients,
  replyRecipients
} from "@/features/messages/recipients";
import type { MessageDetail } from "@/features/messages/types";

const inbound: MessageDetail = {
  id: "msg_1",
  threadId: "thr_1",
  mailboxId: "mbx_support",
  direction: "inbound",
  folder: "inbox",
  fromAddress: "alice@example.net",
  to: ["support@example.com", "bob@example.net"],
  cc: ["carol@example.net", "SUPPORT@example.com"],
  bcc: ["hidden@example.net"],
  deliveredToAddress: "support@example.com",
  subject: "Plan",
  snippet: "Plan",
  textBody: "Plan",
  htmlAvailable: false,
  messageId: "<plan@example.net>",
  inReplyTo: null,
  references: [],
  attachments: [],
  receivedAt: "2026-11-29T10:00:00.000Z",
  sentAt: null,
  readAt: null,
  starredAt: null,
  hasAttachments: false,
  createdAt: "2026-11-29T10:00:00.000Z"
};

const own = ["support@example.com", "sales@example.com"];

describe("reply all recipients", () => {
  it("adds the other To and Cc recipients after the Reply recipients", () => {
    expect(replyAllRecipients(inbound, own)).toEqual({
      to: ["alice@example.net", "bob@example.net"],
      cc: ["carol@example.net"]
    });
    expect(hasReplyAllRecipients(inbound, own)).toBe(true);
  });

  it("never copies Bcc recipients", () => {
    const { to, cc } = replyAllRecipients(inbound, own);
    expect([...to, ...cc]).not.toContain("hidden@example.net");
  });

  it("removes duplicates without regard to letter case", () => {
    expect(
      replyAllRecipients(
        {
          ...inbound,
          to: ["support@example.com", "Bob@example.net"],
          cc: ["bob@example.net", "ALICE@example.net"]
        },
        own
      )
    ).toEqual({ to: ["alice@example.net", "Bob@example.net"], cc: [] });
  });

  it("removes every own mailbox and the address that received the message", () => {
    const catchAll = {
      ...inbound,
      mailboxId: null,
      folder: "catchall" as const,
      to: ["alias@example.com", "bob@example.net"],
      cc: ["sales@example.com"],
      deliveredToAddress: "alias@example.com"
    };
    expect(replyAllRecipients(catchAll, own)).toEqual({
      to: ["alice@example.net", "bob@example.net"],
      cc: []
    });
  });

  it("starts from Reply-To when the sender set one", () => {
    const list = {
      ...inbound,
      replyTo: ["list@example.org"],
      to: ["list@example.org", "support@example.com"],
      cc: []
    };
    expect(replyRecipients(list)).toEqual(["list@example.org"]);
    expect(replyAllRecipients(list, own)).toEqual({ to: ["list@example.org"], cc: [] });
    expect(hasReplyAllRecipients(list, own)).toBe(false);
  });

  it("uses the other recipients of a message you sent", () => {
    const sent = {
      ...inbound,
      direction: "outbound" as const,
      folder: "sent" as const,
      fromAddress: "support@example.com",
      to: ["alice@example.net", "bob@example.net"],
      cc: ["carol@example.net", "sales@example.com"],
      bcc: ["hidden@example.net"]
    };
    expect(replyAllRecipients(sent, own)).toEqual({
      to: ["alice@example.net", "bob@example.net"],
      cc: ["carol@example.net"]
    });
    expect(hasReplyAllRecipients(sent, own)).toBe(true);
    expect(hasReplyAllRecipients({ ...sent, cc: ["sales@example.com"] }, own)).toBe(false);
  });

  it("keeps a Reply recipient that is also an own mailbox", () => {
    const toTeam = {
      ...inbound,
      direction: "outbound" as const,
      folder: "sent" as const,
      fromAddress: "support@example.com",
      to: ["sales@example.com", "alice@example.net"],
      cc: []
    };
    expect(replyAllRecipients(toTeam, own)).toEqual({
      to: ["sales@example.com", "alice@example.net"],
      cc: []
    });
    expect(hasReplyAllRecipients(toTeam, own)).toBe(false);
  });

  it("does not offer Reply all for a one-to-one message", () => {
    expect(hasReplyAllRecipients({ ...inbound, to: ["support@example.com"], cc: [] }, own)).toBe(
      false
    );
  });
});
