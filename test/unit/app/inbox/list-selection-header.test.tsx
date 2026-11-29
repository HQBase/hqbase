// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationSummary } from "@/features/messages/types";

const mocks = vi.hoisted(() => ({
  runConversationAction: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn()
}));

vi.mock("@/features/messages/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/messages/api")>()),
  runConversationAction: mocks.runConversationAction
}));
vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess }
}));

import { InboxPage } from "@/features/inbox/inbox-page";
import { flushHookEffects, renderComponent } from "../render-hook";

function conversation(index: number): ConversationSummary {
  return {
    createdAt: "2026-07-30T12:00:00.000Z",
    direction: "inbound",
    folder: "inbox",
    fromAddress: `customer-${index}@example.com`,
    hasAttachments: false,
    id: `message-${index}`,
    isStarred: false,
    mailboxId: "mailbox-1",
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

const label = {
  color: "blue" as const,
  createdAt: "2026-07-27T14:00:00.000Z",
  id: "label-customer",
  name: "Customer",
  updatedAt: "2026-07-27T14:00:00.000Z"
};

beforeEach(() => {
  mocks.runConversationAction.mockReset();
  mocks.toastError.mockReset();
  mocks.toastSuccess.mockReset();
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("conversation list header selection", () => {
  it("swaps the folder name and label filter for the selection count and actions", async () => {
    const view = await renderInbox();
    const header = () =>
      view.container.querySelector<HTMLElement>("[data-mail-list-header-layout]");
    const selectAll = () =>
      header()?.querySelector<HTMLButtonElement>('[aria-label="Select all conversations"]');
    const button = (name: string) =>
      Array.from(header()?.querySelectorAll("button") ?? []).find(
        (candidate) =>
          candidate.textContent?.trim() === name || candidate.getAttribute("aria-label") === name
      );

    expect(header()?.textContent).toContain("Inbox");
    expect(selectAll()?.getAttribute("aria-checked")).toBe("false");
    expect(button("Filter by labels")).toBeDefined();
    expect(button("Move to Trash")).toBeUndefined();

    await flushHookEffects(() =>
      view.container
        .querySelector<HTMLButtonElement>('[aria-label="Select conversation: Subject 1"]')
        ?.click()
    );
    expect(header()?.textContent).toContain("1 selected");
    expect(header()?.textContent).not.toContain("Inbox");
    expect(selectAll()?.getAttribute("aria-checked")).toBe("mixed");
    expect(button("Filter by labels")).toBeUndefined();
    expect(button("Move to Trash")).toBeDefined();
    expect(button("Clear selection")).toBeDefined();

    await flushHookEffects(() => selectAll()?.click());
    expect(header()?.textContent).toContain("2 selected");
    expect(selectAll()?.getAttribute("aria-checked")).toBe("true");

    await flushHookEffects(() => button("Clear selection")?.click());
    expect(header()?.textContent).toContain("Inbox");
    expect(button("Filter by labels")).toBeDefined();
    await view.unmount();
  });

  it("shows the progress of a selection move on its button", async () => {
    const resolvers: Array<() => void> = [];
    mocks.runConversationAction.mockImplementation(
      (id: string) =>
        new Promise((resolve) => {
          resolvers.push(() => resolve({ affected: 1, threadId: id.replace("message", "thread") }));
        })
    );
    const view = await renderInbox();
    const header = () =>
      view.container.querySelector<HTMLElement>("[data-mail-list-header-layout]");
    await flushHookEffects(() =>
      header()?.querySelector<HTMLButtonElement>('[aria-label="Select all conversations"]')?.click()
    );
    const moveButton = () =>
      Array.from(header()?.querySelectorAll("button") ?? []).find((candidate) =>
        /Move to Trash|Moving/u.test(candidate.textContent ?? "")
      );

    await flushHookEffects(() => moveButton()?.click());
    expect(moveButton()?.textContent?.trim()).toBe("Moving 0 of 2");
    expect(moveButton()?.disabled).toBe(true);

    await flushHookEffects(() => resolvers.shift()?.());
    expect(moveButton()?.textContent?.trim()).toBe("Moving 1 of 2");

    await flushHookEffects(() => resolvers.shift()?.());
    expect(mocks.toastSuccess).toHaveBeenCalledWith("2 conversations moved to Trash.");
    expect(header()?.textContent).toContain("Inbox");
    await view.unmount();
  });
});

async function renderInbox() {
  const view = await renderComponent(
    <InboxPage
      activeFolder="inbox"
      canOrganizeConversation={() => true}
      conversations={[conversation(1), conversation(2)]}
      defaultFromMailboxId="mailbox-1"
      hasMore={false}
      isLoadingMore={false}
      labels={[label]}
      loadMoreError={null}
      mailboxes={[]}
      selectedId={null}
      totalCount={2}
      onConversationAction={() => undefined}
      onLoadMore={() => undefined}
      onMessageRouteChange={() => undefined}
      onRefresh={() => undefined}
      onSelect={() => undefined}
    />
  );
  await flushHookEffects();
  return view;
}
