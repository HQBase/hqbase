// @vitest-environment happy-dom
import type { FormEvent } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Draft } from "@/features/drafts/types";
import type { MessageDetail } from "@/features/messages/types";
import { flushHookEffects, renderComponent } from "../render-hook";

type CapturedComposeProps = {
  html: string;
  isPending: boolean;
  sendDisabled: boolean;
  sendError?: { kind: string; reason: string } | null;
  to: string;
  onEditorChange: (html: string, text: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};
type CapturedSurfaceProps = { hidden?: boolean };
type ToastAction = { label: string; onClick: () => void };

const mocks = vi.hoisted(() => ({
  form: null as CapturedComposeProps | null,
  surface: null as CapturedSurfaceProps | null,
  createDraft: vi.fn(),
  listDrafts: vi.fn(),
  replyToMessage: vi.fn(),
  resetAutosave: vi.fn(),
  sendMessage: vi.fn(),
  playNotificationSound: vi.fn(),
  toast: { error: vi.fn(), loading: vi.fn(), success: vi.fn(), warning: vi.fn() }
}));

vi.mock("@/features/drafts/api", () => ({
  createDraft: mocks.createDraft,
  deleteDraft: vi.fn(),
  deleteDraftAttachment: vi.fn(),
  listDrafts: mocks.listDrafts,
  uploadDraftAttachment: vi.fn()
}));
vi.mock("@/features/compose/api", () => ({
  replyToMessage: mocks.replyToMessage,
  sendMessage: mocks.sendMessage
}));
vi.mock("@/features/compose/compose-form", () => ({
  ComposeForm: (props: CapturedComposeProps) => {
    mocks.form = props;
    return <div data-compose-form />;
  }
}));
vi.mock("@/features/compose/compose-surface", () => ({
  ComposeSurface: ({ children, ...props }: CapturedSurfaceProps & { children: unknown }) => {
    mocks.surface = props;
    return children;
  }
}));
vi.mock("@/features/compose/use-draft-autosave", () => ({
  useDraftAutosave: () => ({
    initializeAutosave: vi.fn(),
    resetAutosave: mocks.resetAutosave,
    saveFrom: vi.fn(),
    saveSignature: vi.fn()
  })
}));
vi.mock("@/lib/notification-sounds", () => ({
  playNotificationSound: mocks.playNotificationSound
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));

import { ComposeDialog } from "@/features/compose/compose-dialog";
import { draftRecoveryKey } from "@/features/compose/compose-state";
import { ApiRequestError } from "@/lib/api-client";

const draft: Draft = {
  id: "draft-optimistic",
  mailboxId: "mailbox-1",
  replyToMessageId: null,
  forwardOfMessageId: null,
  from: "support@example.com",
  to: ["reader@example.net"],
  cc: [],
  bcc: [],
  subject: "Optimistic send",
  text: "Ready to send",
  html: "<p>Ready to send</p>",
  signature: { mode: "automatic", id: null, name: "", html: "", text: "" },
  version: 1,
  updatedAt: "2026-11-29T12:00:00.000Z",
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
  createdAt: draft.updatedAt,
  updatedAt: draft.updatedAt
};
const replyMessage = {
  id: "message-1",
  mailboxId: "mailbox-1",
  direction: "inbound",
  fromAddress: "reader@example.net",
  fromName: null,
  replyTo: [],
  to: ["support@example.com"],
  cc: [],
  subject: "Question",
  attachments: [],
  receivedAt: draft.updatedAt,
  sentAt: null,
  createdAt: draft.updatedAt
} as unknown as MessageDetail;
const toastId = `outgoing-email:${draft.id}`;
const submitEvent = () => ({ preventDefault: vi.fn() }) as unknown as FormEvent<HTMLFormElement>;

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, reject, resolve };
}

async function openComposer(props: Partial<Parameters<typeof ComposeDialog>[0]> = {}) {
  const onOpenChange = vi.fn();
  const onSent = vi.fn();
  const view = await renderComponent(
    <ComposeDialog
      draftId={draft.id}
      mailboxes={[mailbox]}
      open
      onOpenChange={onOpenChange}
      onSent={onSent}
      {...props}
    />
  );
  await flushHookEffects();
  await flushHookEffects();
  expect(mocks.form?.sendDisabled).toBe(false);
  return { onOpenChange, onSent, view };
}

describe("optimistic send", () => {
  beforeEach(() => {
    mocks.form = null;
    mocks.surface = null;
    mocks.createDraft.mockReset().mockResolvedValue(draft);
    mocks.listDrafts.mockReset().mockResolvedValue([draft]);
    mocks.replyToMessage.mockReset();
    mocks.resetAutosave.mockReset();
    mocks.sendMessage.mockReset();
    mocks.playNotificationSound.mockReset();
    mocks.toast.error.mockReset();
    mocks.toast.loading.mockReset();
    mocks.toast.success.mockReset();
    mocks.toast.warning.mockReset();
    localStorage.clear();
  });

  it("hides the composer at once and confirms the send after the server accepts it", async () => {
    const request = deferred<{ id: string }>();
    mocks.sendMessage.mockReturnValue(request.promise);
    const { onOpenChange, onSent, view } = await openComposer();
    localStorage.setItem(draftRecoveryKey(draft.id), "{}");

    await flushHookEffects(() => {
      mocks.form?.onSubmit(submitEvent());
      mocks.form?.onSubmit(submitEvent());
    });

    expect(mocks.sendMessage).toHaveBeenCalledOnce();
    expect(mocks.surface?.hidden).toBe(true);
    expect(mocks.form?.isPending).toBe(true);
    expect(mocks.toast.loading).toHaveBeenCalledWith("Sending message…", { id: toastId });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(mocks.playNotificationSound).not.toHaveBeenCalled();
    expect(localStorage.getItem(draftRecoveryKey(draft.id))).toBe("{}");

    await flushHookEffects(() => request.resolve({ id: "sent-1" }));

    expect(mocks.toast.success).toHaveBeenCalledWith("Message sent.", { id: toastId });
    expect(mocks.playNotificationSound).toHaveBeenCalledWith("outgoing-email");
    expect(localStorage.getItem(draftRecoveryKey(draft.id))).toBeNull();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSent).toHaveBeenCalledOnce();
    await view.unmount();
  });

  it("restores the same composer content with the reason when sending fails", async () => {
    const request = deferred<{ id: string }>();
    mocks.sendMessage.mockReturnValue(request.promise);
    const { onOpenChange, onSent, view } = await openComposer();
    await flushHookEffects(() => mocks.form?.onEditorChange("<p>Edited words</p>", "Edited words"));

    await flushHookEffects(() => mocks.form?.onSubmit(submitEvent()));
    expect(mocks.surface?.hidden).toBe(true);
    await flushHookEffects(() => request.reject(new Error("Sending domain is not ready.")));

    expect(mocks.surface?.hidden).toBe(false);
    expect(mocks.form).toMatchObject({
      html: "<p>Edited words</p>",
      isPending: false,
      sendDisabled: false,
      sendError: { kind: "failed", reason: "Sending domain is not ready." },
      to: "reader@example.net"
    });
    expect(mocks.toast.error).toHaveBeenCalledWith("Message not sent.", {
      id: toastId,
      description: "Sending domain is not ready.",
      action: expect.objectContaining({ label: "Retry" })
    });
    expect(mocks.toast.success).not.toHaveBeenCalled();
    expect(mocks.playNotificationSound).not.toHaveBeenCalled();
    expect(mocks.resetAutosave).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onSent).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("retries from the failure notice with the current composer content", async () => {
    mocks.sendMessage
      .mockRejectedValueOnce(new Error("Network unavailable."))
      .mockResolvedValueOnce({ id: "sent-2" });
    const { onOpenChange, view } = await openComposer();

    await flushHookEffects(() => mocks.form?.onSubmit(submitEvent()));
    expect(mocks.form?.sendError).toEqual({ kind: "failed", reason: "Network unavailable." });
    await flushHookEffects(() => mocks.form?.onEditorChange("<p>Second try</p>", "Second try"));
    // An edit answers the failure reason.
    expect(mocks.form?.sendError).toBeNull();

    const action = mocks.toast.error.mock.calls[0]?.[1]?.action as ToastAction;
    await flushHookEffects(() => action.onClick());

    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);
    expect(mocks.sendMessage.mock.calls[0]?.[0]).toMatchObject({ draftId: draft.id });
    expect(mocks.sendMessage.mock.calls[1]?.[0]).toMatchObject({
      draftId: draft.id,
      html: "<p>Second try</p>",
      text: "Second try"
    });
    expect(mocks.toast.loading).toHaveBeenCalledTimes(2);
    expect(mocks.toast.success).toHaveBeenCalledWith("Message sent.", { id: toastId });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await view.unmount();
  });

  it("detaches a failed reply when its conversation is no longer visible", async () => {
    const message = replyMessage;
    const replyDraft = { ...draft, replyToMessageId: message.id };
    mocks.listDrafts.mockResolvedValue([replyDraft]);
    mocks.replyToMessage.mockRejectedValue(new Error("Mailbox access changed."));
    const parking = document.createElement("section");
    parking.dataset.composerParking = "";
    const onDetach = vi.fn();
    const { view } = await openComposer({
      draftId: null,
      inlineTarget: parking,
      message,
      mode: "reply",
      presentation: "thread",
      onDetach
    });

    await flushHookEffects(() => mocks.form?.onSubmit(submitEvent()));

    expect(mocks.toast.loading).toHaveBeenCalledWith("Sending reply…", { id: toastId });
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "Reply not sent.",
      expect.objectContaining({ description: "Mailbox access changed." })
    );
    expect(onDetach).toHaveBeenCalledOnce();
    expect(mocks.surface?.hidden).toBe(false);
    await view.unmount();
  });

  it("asks before the tab closes while a send is in flight", async () => {
    const request = deferred<{ id: string }>();
    mocks.sendMessage.mockReturnValue(request.promise);
    const { view } = await openComposer();

    await flushHookEffects(() => mocks.form?.onSubmit(submitEvent()));
    const pendingUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(pendingUnload);
    expect(pendingUnload.defaultPrevented).toBe(true);

    await flushHookEffects(() => request.resolve({ id: "sent-3" }));
    const idleUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(idleUnload);
    expect(idleUnload.defaultPrevented).toBe(false);
    await view.unmount();
  });

  it("detaches a failed reply when its conversation closes during the send", async () => {
    const request = deferred<{ id: string }>();
    mocks.listDrafts.mockResolvedValue([{ ...draft, replyToMessageId: replyMessage.id }]);
    mocks.replyToMessage.mockReturnValue(request.promise);
    const conversation = document.createElement("section");
    const parking = document.createElement("section");
    parking.dataset.composerParking = "";
    const onDetach = vi.fn();
    const props = {
      draftId: null,
      mailboxes: [mailbox],
      message: replyMessage,
      mode: "reply" as const,
      open: true,
      presentation: "thread" as const,
      onDetach,
      onOpenChange: vi.fn(),
      onSent: vi.fn()
    };
    const view = await renderComponent(<ComposeDialog {...props} inlineTarget={conversation} />);
    await flushHookEffects();
    await flushHookEffects();

    await flushHookEffects(() => mocks.form?.onSubmit(submitEvent()));
    // The person leaves the conversation, so the host moves the reply to its parking element.
    await view.rerender(<ComposeDialog {...props} inlineTarget={parking} />);
    await flushHookEffects(() => request.reject(new Error("Mailbox access changed.")));

    expect(onDetach).toHaveBeenCalledOnce();
    expect(mocks.surface?.hidden).toBe(false);
    await view.unmount();
  });

  it("labels a pending or uncertain result as possibly sent and keeps it after an edit", async () => {
    const reason =
      "Delivery is pending or uncertain. Do not send another copy. Reference: snd_uncertain";
    mocks.sendMessage.mockRejectedValue(new ApiRequestError(reason, 409, "SEND_OUTCOME_UNKNOWN"));
    const { view } = await openComposer();

    await flushHookEffects(() => mocks.form?.onSubmit(submitEvent()));

    expect(mocks.form?.sendError).toEqual({ kind: "uncertain", reason });
    expect(mocks.toast.warning).toHaveBeenCalledWith("Message may have been sent.", {
      id: toastId,
      description: reason,
      action: expect.objectContaining({ label: "Retry" })
    });
    expect(mocks.toast.error).not.toHaveBeenCalled();
    await flushHookEffects(() => mocks.form?.onEditorChange("<p>Changed</p>", "Changed"));
    expect(mocks.form?.sendError?.kind).toBe("uncertain");
    await view.unmount();
  });

  it("labels an accepted send that is not saved yet as sent", async () => {
    const reason =
      "Mail was accepted. Retry this same operation to finish storage; do not send a new copy.";
    mocks.sendMessage.mockRejectedValue(
      new ApiRequestError(reason, 503, "SEND_ACCEPTED_STORAGE_PENDING")
    );
    const { view } = await openComposer();

    await flushHookEffects(() => mocks.form?.onSubmit(submitEvent()));

    expect(mocks.form?.sendError).toEqual({ kind: "accepted", reason });
    expect(mocks.toast.warning).toHaveBeenCalledWith(
      "Message sent, but not saved yet.",
      expect.objectContaining({ description: reason })
    );
    expect(mocks.toast.error).not.toHaveBeenCalled();
    await view.unmount();
  });
});
