// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Draft } from "@/features/drafts/types";
import type { MessageDetail } from "@/features/messages/types";
import { flushHookEffects, renderComponent } from "../render-hook";

const mocks = vi.hoisted(() => ({
  captured: null as { cc: string; to: string } | null,
  createDraft: vi.fn(),
  listDrafts: vi.fn()
}));

vi.mock("@/features/drafts/api", () => ({
  createDraft: mocks.createDraft,
  deleteDraft: vi.fn(),
  deleteDraftAttachment: vi.fn(),
  listDrafts: mocks.listDrafts,
  uploadDraftAttachment: vi.fn()
}));
vi.mock("@/features/compose/api", () => ({ replyToMessage: vi.fn(), sendMessage: vi.fn() }));
vi.mock("@/features/compose/compose-form", () => ({
  ComposeForm: (props: { cc: string; to: string }) => {
    mocks.captured = { cc: props.cc, to: props.to };
    return <div data-compose-form />;
  }
}));
vi.mock("@/features/compose/compose-surface", () => ({
  ComposeSurface: ({ children }: { children: unknown }) => children
}));
vi.mock("@/features/compose/use-draft-autosave", () => ({
  useDraftAutosave: () => ({
    initializeAutosave: vi.fn(),
    resetAutosave: vi.fn(),
    saveFrom: vi.fn(),
    saveSignature: vi.fn()
  })
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), loading: vi.fn(), success: vi.fn() } }));

import { ComposeDialog } from "@/features/compose/compose-dialog";

const message: MessageDetail = {
  id: "msg_1",
  threadId: "thr_1",
  mailboxId: "mailbox-1",
  direction: "inbound",
  folder: "inbox",
  fromAddress: "alice@example.net",
  to: ["support@example.com", "bob@example.net"],
  cc: ["carol@example.net"],
  bcc: [],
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

const replyDraft: Draft = {
  id: "draft-reply",
  mailboxId: "mailbox-1",
  replyToMessageId: "msg_1",
  forwardOfMessageId: null,
  from: "support@example.com",
  to: ["alice@example.net", "dave@example.net"],
  cc: [],
  bcc: [],
  subject: "Re: Plan",
  text: "Draft text",
  html: "<p>Draft text</p>",
  signature: { mode: "automatic", id: null, name: "", html: "", text: "" },
  version: 1,
  updatedAt: "2026-11-29T10:05:00.000Z",
  attachments: [],
  labels: []
};

const mailbox = {
  id: "mailbox-1",
  address: "support@example.com",
  mailDomainId: "domain-1",
  displayName: "Support",
  kind: "human" as const,
  isActive: true,
  deletedAt: null,
  accessLevel: "agent" as const,
  createdAt: "now",
  updatedAt: "now"
};

function dialog(replyAllRequest: number) {
  return (
    <ComposeDialog
      mailboxes={[mailbox]}
      message={message}
      mode="reply"
      open
      replyAllRequest={replyAllRequest}
      onOpenChange={() => undefined}
      onSent={() => undefined}
    />
  );
}

describe("compose dialog Reply all", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.captured = null;
    mocks.createDraft.mockReset().mockImplementation(async (input) => ({
      ...replyDraft,
      ...input,
      id: "draft-new",
      signature: replyDraft.signature
    }));
    mocks.listDrafts.mockReset().mockResolvedValue([]);
  });

  it("creates a new reply with every other recipient", async () => {
    const view = await renderComponent(dialog(1));
    await vi.waitFor(() => expect(mocks.captured?.to).toBe("alice@example.net, bob@example.net"));
    expect(mocks.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        replyToMessageId: "msg_1",
        to: ["alice@example.net", "bob@example.net"],
        cc: ["carol@example.net"]
      })
    );
    expect(mocks.captured?.cc).toBe("carol@example.net");
    await view.unmount();
  });

  it("adds the missing recipients to an existing reply and keeps the others", async () => {
    mocks.listDrafts.mockResolvedValue([replyDraft]);
    const view = await renderComponent(dialog(1));
    await vi.waitFor(() =>
      expect(mocks.captured?.to).toBe("alice@example.net, dave@example.net, bob@example.net")
    );
    expect(mocks.captured?.cc).toBe("carol@example.net");
    expect(mocks.createDraft).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("leaves an existing reply unchanged for Reply, then adds recipients for Reply all", async () => {
    mocks.listDrafts.mockResolvedValue([replyDraft]);
    const view = await renderComponent(dialog(0));
    await vi.waitFor(() => expect(mocks.captured?.to).toBe("alice@example.net, dave@example.net"));
    await flushHookEffects();
    expect(mocks.captured?.cc).toBe("");

    await view.rerender(dialog(1));
    await vi.waitFor(() =>
      expect(mocks.captured?.to).toBe("alice@example.net, dave@example.net, bob@example.net")
    );
    expect(mocks.captured?.cc).toBe("carol@example.net");
    expect(mocks.listDrafts).toHaveBeenCalledTimes(1);
    await view.unmount();
  });
});
