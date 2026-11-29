// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useListTrash } from "@/features/inbox/use-list-trash";
import type { ConversationSummary } from "@/features/messages/types";
import type { MailFolderId } from "@/lib/routes";
import { flushHookEffects, renderHook } from "../render-hook";

const mocks = vi.hoisted(() => ({
  runConversationAction: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn()
}));

vi.mock("@/features/messages/api", () => ({
  runConversationAction: mocks.runConversationAction
}));
vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess }
}));

function conversation(index: number, mailboxId = "mailbox-1"): ConversationSummary {
  return {
    createdAt: "2026-07-30T12:00:00.000Z",
    direction: "inbound",
    folder: "inbox",
    fromAddress: `customer-${index}@example.com`,
    hasAttachments: false,
    id: `message-${index}`,
    isStarred: false,
    mailboxId,
    messageCount: 1,
    readAt: null,
    receivedAt: "2026-07-30T12:00:00.000Z",
    sentAt: null,
    snippet: "Please help",
    starredAt: null,
    subject: `Subject ${index}`,
    threadId: `thread-${index}`,
    to: ["support@example.com"],
    unreadCount: 1
  };
}

const conversations = [conversation(1), conversation(2), conversation(3, "mailbox-read-only")];

async function renderListTrash(
  activeFolder: MailFolderId = "inbox",
  listConversations: ConversationSummary[] = conversations
) {
  const onConversationAction = vi.fn();
  const onRefresh = vi.fn();
  const hook = await renderHook(
    (folder: MailFolderId) =>
      useListTrash({
        activeFolder: folder,
        canOrganizeConversation: (mailboxId) => mailboxId === "mailbox-1",
        conversations: listConversations,
        onConversationAction,
        onRefresh
      }),
    activeFolder
  );
  return { hook, onConversationAction, onRefresh };
}

describe("conversation list Trash", () => {
  beforeEach(() => {
    mocks.runConversationAction.mockReset();
    mocks.toastError.mockReset();
    mocks.toastSuccess.mockReset();
    mocks.runConversationAction.mockImplementation(async (id: string) => ({
      affected: 1,
      threadId: id.replace("message", "thread")
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("selects only conversations the person can organize", async () => {
    const { hook } = await renderListTrash();
    expect(hook.result.enabled).toBe(true);
    expect(hook.result.selectableCount).toBe(2);

    await flushHookEffects(() => hook.result.selectAll(true));
    expect([...hook.result.selectedThreadIds]).toEqual(["thread-1", "thread-2"]);
    expect(hook.result.selectedCount).toBe(2);

    await flushHookEffects(() =>
      hook.result.setSelected(conversations[0] as ConversationSummary, false)
    );
    expect([...hook.result.selectedThreadIds]).toEqual(["thread-2"]);

    await flushHookEffects(() => hook.result.clearSelection());
    expect(hook.result.selectedCount).toBe(0);
    await hook.unmount();
  });

  it("moves one conversation to Trash and refreshes the list", async () => {
    const { hook, onConversationAction, onRefresh } = await renderListTrash();

    await flushHookEffects(() =>
      hook.result.trashConversation(conversations[1] as ConversationSummary)
    );

    expect(mocks.runConversationAction).toHaveBeenCalledWith("message-2", "trash", "inbox");
    expect(onConversationAction).toHaveBeenCalledWith("thread-2", "trash", 1);
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Conversation moved to Trash.");
    expect(onRefresh).toHaveBeenCalledOnce();
    await hook.unmount();
  });

  it("moves the selection to Trash, reports failures, and clears the selection", async () => {
    const { hook, onConversationAction, onRefresh } = await renderListTrash();
    mocks.runConversationAction.mockImplementation(async (id: string) => {
      if (id === "message-2") throw new Error("offline");
      return { affected: 1, threadId: id.replace("message", "thread") };
    });
    await flushHookEffects(() => hook.result.selectAll(true));

    await flushHookEffects(() => hook.result.trashSelection());

    expect(mocks.runConversationAction).toHaveBeenCalledTimes(2);
    expect(onConversationAction).toHaveBeenCalledOnce();
    expect(onConversationAction).toHaveBeenCalledWith("thread-1", "trash", 1);
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Conversation moved to Trash.");
    expect(mocks.toastError).toHaveBeenCalledWith(
      "One conversation could not be moved to Trash. Try again."
    );
    expect(hook.result.selectedCount).toBe(0);
    expect(hook.result.isTrashingSelection).toBe(false);
    expect(onRefresh).toHaveBeenCalledOnce();
    await hook.unmount();
  });

  it("reports a failed single move and does nothing with an empty selection", async () => {
    const { hook, onConversationAction } = await renderListTrash();
    mocks.runConversationAction.mockRejectedValue(new Error("offline"));

    await flushHookEffects(() => hook.result.trashSelection());
    expect(mocks.runConversationAction).not.toHaveBeenCalled();

    await flushHookEffects(() =>
      hook.result.trashConversation(conversations[0] as ConversationSummary)
    );
    expect(onConversationAction).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(
      "The conversation could not be moved to Trash. Try again."
    );
    await hook.unmount();
  });

  it("drops the selection when the folder changes and offers nothing in Trash", async () => {
    const { hook } = await renderListTrash();
    await flushHookEffects(() => hook.result.selectAll(true));
    expect(hook.result.selectedCount).toBe(2);

    await hook.rerender("sent");
    expect(hook.result.selectedCount).toBe(0);
    await hook.rerender("inbox");
    expect(hook.result.selectedCount).toBe(0);

    await hook.rerender("trash");
    expect(hook.result.enabled).toBe(false);
    expect(hook.result.selectableCount).toBe(0);
    await hook.unmount();
  });

  it("shows progress and keeps a selection made in another folder while a move runs", async () => {
    const pending = pendingTrashRequests();
    const { hook } = await renderListTrash();
    await flushHookEffects(() => hook.result.selectAll(true));

    let move: Promise<void> | undefined;
    await flushHookEffects(() => {
      move = hook.result.trashSelection();
    });
    expect(hook.result.trashProgress).toEqual({ done: 0, total: 2 });
    expect(hook.result.isTrashingSelection).toBe(true);
    await flushHookEffects(() => pending.resolveNext());
    expect(hook.result.trashProgress).toEqual({ done: 1, total: 2 });

    // The Inbox move continues in Sent, and Sent can start its own selection.
    await hook.rerender("sent");
    expect(hook.result.isTrashingSelection).toBe(false);
    expect(hook.result.trashProgress).toBeNull();
    await flushHookEffects(() =>
      hook.result.setSelected(conversations[0] as ConversationSummary, true)
    );

    await flushHookEffects(async () => {
      pending.resolveNext();
      await move;
    });
    expect(mocks.runConversationAction).toHaveBeenCalledWith("message-2", "trash", "inbox");
    expect(mocks.toastSuccess).toHaveBeenCalledWith("2 conversations moved to Trash.");
    expect([...hook.result.selectedThreadIds]).toEqual(["thread-1"]);
    await hook.unmount();
  });

  it("sends at most four Trash requests at the same time", async () => {
    const pending = pendingTrashRequests();
    const many = [1, 2, 3, 4, 5, 6].map((index) => conversation(index));
    const { hook } = await renderListTrash("inbox", many);
    await flushHookEffects(() => hook.result.selectAll(true));

    let move: Promise<void> | undefined;
    await flushHookEffects(() => {
      move = hook.result.trashSelection();
    });
    expect(mocks.runConversationAction).toHaveBeenCalledTimes(4);
    await flushHookEffects(() => hook.result.trashSelection());
    expect(mocks.runConversationAction).toHaveBeenCalledTimes(4);

    await flushHookEffects(() => pending.resolveNext());
    expect(mocks.runConversationAction).toHaveBeenCalledTimes(5);
    await flushHookEffects(async () => {
      while (pending.count() > 0) {
        pending.resolveNext();
        await Promise.resolve();
      }
      await move;
    });
    expect(mocks.runConversationAction).toHaveBeenCalledTimes(6);
    expect(hook.result.selectedCount).toBe(0);
    expect(hook.result.trashProgress).toBeNull();
    await hook.unmount();
  });

  it("clears the selection when the layout becomes compact", async () => {
    const desktop = { matches: true, listeners: [] as Array<() => void> };
    vi.spyOn(window, "matchMedia").mockReturnValue({
      get matches() {
        return desktop.matches;
      },
      addEventListener: (_type: string, listener: () => void) => desktop.listeners.push(listener),
      removeEventListener: vi.fn()
    } as unknown as MediaQueryList);
    const { hook } = await renderListTrash();
    await flushHookEffects(() => hook.result.selectAll(true));
    expect(hook.result.selectedCount).toBe(2);

    desktop.matches = false;
    await flushHookEffects(() => {
      for (const listener of desktop.listeners) listener();
    });
    expect(hook.result.selectedCount).toBe(0);
    await hook.unmount();
  });
});

/** Holds each Trash request until the test resolves it. */
function pendingTrashRequests() {
  const resolvers: Array<() => void> = [];
  mocks.runConversationAction.mockImplementation(
    (id: string) =>
      new Promise((resolve) => {
        resolvers.push(() => resolve({ affected: 1, threadId: id.replace("message", "thread") }));
      })
  );
  return {
    count: () => resolvers.length,
    resolveNext: () => resolvers.shift()?.()
  };
}
