import * as React from "react";
import { toast } from "sonner";

import { runConversationAction } from "@/features/messages/api";
import type { ConversationAction, ConversationSummary } from "@/features/messages/types";
import type { MailFolderId } from "@/lib/routes";

/** The number of Trash requests that one selection move sends at the same time. */
const trashConcurrency = 4;
/** The media query of the desktop list layout, which shows the selection lane. */
const desktopListQuery = "(min-width: 640px)";

type ListTrashOptions = {
  activeFolder: MailFolderId;
  canOrganizeConversation: (mailboxId: string | null) => boolean;
  conversations: ConversationSummary[];
  onConversationAction: (threadId: string, action: ConversationAction, affected: number) => void;
  onRefresh: () => Promise<void> | void;
};

export type TrashProgress = { done: number; total: number };

export type ListTrash = {
  /** False in Trash: a conversation there cannot move to Trash again. */
  enabled: boolean;
  isTrashingSelection: boolean;
  /** The progress of the selection move in the active folder, or null when none runs. */
  trashProgress: TrashProgress | null;
  selectableCount: number;
  selectedCount: number;
  selectedThreadIds: ReadonlySet<string>;
  clearSelection: () => void;
  selectAll: (selected: boolean) => void;
  setSelected: (conversation: ConversationSummary, selected: boolean) => void;
  trashConversation: (conversation: ConversationSummary) => Promise<void>;
  trashSelection: () => Promise<void>;
};

type Selection = { folder: MailFolderId; threadIds: ReadonlySet<string> };

/** Moves conversations to Trash from the conversation list, one row or a selection of rows. */
export function useListTrash({
  activeFolder,
  canOrganizeConversation,
  conversations,
  onConversationAction,
  onRefresh
}: ListTrashOptions): ListTrash {
  // The selection belongs to one folder.
  const [selection, setSelection] = React.useState<Selection>({
    folder: activeFolder,
    threadIds: new Set()
  });
  // Selection moves by folder. A move continues when the person opens another folder.
  const [moves, setMoves] = React.useState<Partial<Record<MailFolderId, TrashProgress>>>({});
  const runningMoves = React.useRef(new Set<MailFolderId>());
  // Drop the selection when the folder changes, so that it does not return with the folder.
  if (selection.folder !== activeFolder) {
    setSelection({ folder: activeFolder, threadIds: new Set() });
  }

  // Compact layouts do not show the selection lane, so they keep no selection.
  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const desktop = window.matchMedia(desktopListQuery);
    const clearOnCompact = () => {
      if (desktop.matches) return;
      setSelection((current) =>
        current.threadIds.size === 0 ? current : { folder: current.folder, threadIds: new Set() }
      );
    };
    desktop.addEventListener("change", clearOnCompact);
    return () => desktop.removeEventListener("change", clearOnCompact);
  }, []);

  const enabled = activeFolder !== "trash";
  const trashProgress = moves[activeFolder] ?? null;
  const selectedThreadIds: ReadonlySet<string> =
    selection.folder === activeFolder ? selection.threadIds : new Set();
  const selectable = enabled
    ? conversations.filter((conversation) => canOrganizeConversation(conversation.mailboxId))
    : [];
  const selected = selectable.filter((conversation) =>
    selectedThreadIds.has(conversation.threadId)
  );

  function setSelectedThreadIds(threadIds: ReadonlySet<string>): void {
    setSelection({ folder: activeFolder, threadIds });
  }

  function setMoveProgress(folder: MailFolderId, progress: TrashProgress | null): void {
    setMoves((current) => {
      const next = { ...current };
      if (progress) next[folder] = progress;
      else delete next[folder];
      return next;
    });
  }

  async function moveToTrash(
    conversation: ConversationSummary,
    folder: MailFolderId
  ): Promise<void> {
    const updated = await runConversationAction(conversation.id, "trash", folder);
    onConversationAction(updated.threadId, "trash", updated.affected);
  }

  function refresh(): void {
    void Promise.resolve(onRefresh()).catch(() => undefined);
  }

  return {
    enabled,
    isTrashingSelection: trashProgress !== null,
    trashProgress,
    selectableCount: selectable.length,
    selectedCount: selected.length,
    selectedThreadIds,
    clearSelection: () => setSelectedThreadIds(new Set()),
    selectAll: (all) =>
      setSelectedThreadIds(
        all ? new Set(selectable.map((conversation) => conversation.threadId)) : new Set()
      ),
    setSelected: (conversation, isSelected) => {
      const next = new Set(selectedThreadIds);
      if (isSelected) next.add(conversation.threadId);
      else next.delete(conversation.threadId);
      setSelectedThreadIds(next);
    },
    trashConversation: async (conversation) => {
      try {
        await moveToTrash(conversation, activeFolder);
        toast.success("Conversation moved to Trash.");
      } catch {
        toast.error("The conversation could not be moved to Trash. Try again.");
      }
      refresh();
    },
    trashSelection: async () => {
      const folder = activeFolder;
      const batch = selected;
      if (runningMoves.current.has(folder) || batch.length === 0) return;
      runningMoves.current.add(folder);
      const batchThreadIds = new Set(batch.map((conversation) => conversation.threadId));
      setMoveProgress(folder, { done: 0, total: batch.length });
      let moved = 0;
      let failed = 0;
      let nextIndex = 0;
      const moveNext = async (): Promise<void> => {
        while (nextIndex < batch.length) {
          const item = batch[nextIndex];
          nextIndex += 1;
          if (!item) continue;
          try {
            await moveToTrash(item, folder);
            moved += 1;
          } catch {
            failed += 1;
          }
          setMoveProgress(folder, { done: moved + failed, total: batch.length });
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(trashConcurrency, batch.length) }, () => moveNext())
      );
      runningMoves.current.delete(folder);
      setMoveProgress(folder, null);
      // Clear only the conversations of this move, and only while their folder is still open.
      setSelection((current) =>
        current.folder === folder
          ? {
              folder,
              threadIds: new Set(
                [...current.threadIds].filter((threadId) => !batchThreadIds.has(threadId))
              )
            }
          : current
      );
      if (moved > 0) {
        toast.success(
          moved === 1 ? "Conversation moved to Trash." : `${moved} conversations moved to Trash.`
        );
      }
      if (failed > 0) {
        toast.error(
          failed === 1
            ? "One conversation could not be moved to Trash. Try again."
            : `${failed} conversations could not be moved to Trash. Try again.`
        );
      }
      refresh();
    }
  };
}
