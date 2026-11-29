// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

import { addMissingRecipients, newDraftInput } from "@/features/compose/compose-state";
import { useReplyAllRequest } from "@/features/compose/use-reply-all";
import type { Mailbox } from "@/features/mailboxes/types";
import type { MessageDetail } from "@/features/messages/types";
import { renderHook } from "../render-hook";

const message: MessageDetail = {
  id: "msg_1",
  threadId: "thr_1",
  mailboxId: "mbx_support",
  direction: "inbound",
  folder: "inbox",
  fromAddress: "alice@example.net",
  to: ["support@example.com", "bob@example.net"],
  cc: ["carol@example.net"],
  bcc: [],
  deliveredToAddress: "support@example.com",
  subject: "Re: Plan",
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

const mailboxes: Mailbox[] = [
  {
    id: "mbx_support",
    address: "support@example.com",
    mailDomainId: "dom_1",
    displayName: "Support",
    kind: "human",
    isActive: true,
    deletedAt: null,
    accessLevel: "agent",
    createdAt: "now",
    updatedAt: "now"
  }
];

const identity = {
  mailboxId: "mbx_support",
  address: "support@example.com",
  displayName: "Support"
};

describe("adding Reply all recipients", () => {
  it("adds only the missing addresses and keeps what is there", () => {
    expect(
      addMissingRecipients(
        { to: "alice@example.net, dave@example.net", cc: "", bcc: "bob@example.net" },
        { to: ["ALICE@example.net", "bob@example.net"], cc: ["carol@example.net"] }
      )
    ).toEqual({ to: "alice@example.net, dave@example.net", cc: "carol@example.net" });
  });

  it("returns the same text when nothing is missing", () => {
    const fields = { to: "alice@example.net ,bob@example.net", cc: "", bcc: "" };
    expect(addMissingRecipients(fields, { to: ["bob@example.net"], cc: [] })).toEqual({
      to: fields.to,
      cc: ""
    });
  });
});

describe("new draft input", () => {
  it("starts a Reply all draft with every other recipient", () => {
    expect(newDraftInput("reply", message, identity, "", mailboxes)).toMatchObject({
      mailboxId: "mbx_support",
      replyToMessageId: "msg_1",
      forwardOfMessageId: null,
      from: "support@example.com",
      to: ["alice@example.net", "bob@example.net"],
      cc: ["carol@example.net"],
      bcc: [],
      subject: "Re: Plan"
    });
  });

  it("keeps Reply, Forward, and new messages as before", () => {
    expect(newDraftInput("reply", message, identity, "", null)).toMatchObject({
      to: ["alice@example.net"],
      cc: []
    });
    const forward = newDraftInput(
      "forward",
      { ...message, subject: "Fwd: Plan" },
      identity,
      "",
      null
    );
    expect(forward).toMatchObject({
      replyToMessageId: null,
      forwardOfMessageId: "msg_1",
      to: [],
      cc: [],
      subject: "Fwd: Plan"
    });
    expect(forward.text).toContain("---------- Forwarded message ---------");
    expect(newDraftInput("new", null, identity, "dave@example.net", null)).toMatchObject({
      replyToMessageId: null,
      forwardOfMessageId: null,
      to: ["dave@example.net"],
      subject: "",
      html: "<p></p>"
    });
  });
});

describe("Reply all requests", () => {
  type Props = { draftId: string | null; request: number; to: string; cc: string };

  async function render(initial: Props) {
    const setTo = vi.fn();
    const setCc = vi.fn();
    const hook = await renderHook(
      (props: Props) => useReplyAllRequest({ ...props, bcc: "", mailboxes, message, setCc, setTo }),
      initial
    );
    return { hook, setCc, setTo };
  }

  it("adds the recipients once for each request after the draft is ready", async () => {
    const props = { draftId: null, request: 1, to: "alice@example.net", cc: "" };
    const { hook, setCc, setTo } = await render(props);
    expect(setTo).not.toHaveBeenCalled();

    await hook.rerender({ ...props, draftId: "drf_1" });
    expect(setTo).toHaveBeenCalledWith("alice@example.net, bob@example.net");
    expect(setCc).toHaveBeenCalledWith("carol@example.net");

    await hook.rerender({ ...props, draftId: "drf_1", to: "alice@example.net" });
    expect(setTo).toHaveBeenCalledTimes(1);

    await hook.rerender({ ...props, draftId: "drf_1", request: 2 });
    expect(setTo).toHaveBeenCalledTimes(2);
    await hook.unmount();
  });

  it("does nothing for a plain Reply", async () => {
    const { hook, setCc, setTo } = await render({
      draftId: "drf_1",
      request: 0,
      to: "alice@example.net",
      cc: ""
    });
    expect(setTo).not.toHaveBeenCalled();
    expect(setCc).not.toHaveBeenCalled();
    await hook.unmount();
  });
});
