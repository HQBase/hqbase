import type * as React from "react";
import { PiChats, PiPaperclip, PiStar, PiTrash } from "react-icons/pi";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { LabelMenu, LabelStack } from "@/features/labels/label-controls";
import type { MailLabel } from "@/features/labels/types";
import { cn } from "@/lib/cn";
import { formatConversationTimestamp } from "@/lib/format";
import { conversationActivityTimestamp, correspondentLabel } from "./conversation-display";
import { mailListRowClassName } from "./mail-list-layout";
import type { ConversationSummary } from "./types";

type MessageListItemProps = {
  conversation: ConversationSummary;
  href: string;
  isActive: boolean;
  canCreateLabels?: boolean;
  canOrganizeLabels?: boolean;
  labels?: MailLabel[];
  onLabelsChanged?: (() => Promise<void>) | undefined;
  onSelect: (conversation: ConversationSummary) => void;
  onToggleLabel?: (label: MailLabel, assigned: boolean) => Promise<void> | void;
  onToggleStar: (conversation: ConversationSummary) => void;
  /** Moves the conversation to Trash with one click. The control shows when the pointer is on the row. */
  onTrash?: ((conversation: ConversationSummary) => void) | undefined;
  /** Adds a checkbox that selects the row for an action on several conversations. */
  selection?: { checked: boolean; onChange: (checked: boolean) => void } | undefined;
  /** Keeps the selection lane in a row without a checkbox, so that all rows of a list align. */
  reserveSelectionLane?: boolean;
};

export function MessageListItem({
  conversation,
  href,
  isActive,
  canCreateLabels = false,
  canOrganizeLabels = false,
  labels = [],
  onLabelsChanged,
  onSelect,
  onToggleLabel,
  onToggleStar,
  onTrash,
  selection,
  reserveSelectionLane = false
}: MessageListItemProps): React.ReactElement {
  const hasSelectionLane = reserveSelectionLane || Boolean(selection);
  const isUnread = conversation.unreadCount > 0;
  const timestamp = formatConversationTimestamp(conversationActivityTimestamp(conversation));
  const correspondent = correspondentLabel(conversation);
  const assignedLabels = conversation.labels ?? [];
  const labelContainerClass =
    "rounded-full bg-[hsl(var(--message-row-surface))] p-0.5 shadow-[-5px_0_5px_1px_hsl(var(--message-row-surface))] sm:shadow-[-8px_0_8px_2px_hsl(var(--message-row-surface))]";
  const avatarInitial =
    correspondent
      .replace(/^To:\s*/u, "")
      .charAt(0)
      .toUpperCase() || "?";

  return (
    // The row is not a link. The subject is the link, and its ::after covers the row. The row
    // controls are siblings above it, so that no interactive control is inside the link.
    <div
      className={cn(
        mailListRowClassName(isActive || selection?.checked === true, hasSelectionLane),
        "relative"
      )}
      data-message-row
    >
      <Avatar
        aria-hidden="true"
        className="row-span-2 size-10 sm:hidden"
        data-message-avatar="mobile"
      >
        <AvatarFallback className="font-medium uppercase">{avatarInitial}</AvatarFallback>
      </Avatar>
      <span className="col-start-3 row-start-2 z-10 flex shrink-0 self-end justify-self-end sm:col-start-1 sm:row-start-1 sm:items-center sm:self-center sm:justify-self-auto">
        {hasSelectionLane ? (
          <span className="hidden size-6 shrink-0 items-center justify-center sm:flex">
            {selection ? (
              <Checkbox
                aria-label={`Select conversation: ${conversation.subject || "No subject"}`}
                checked={selection.checked}
                className="border-muted-foreground/60 shadow-none"
                onCheckedChange={(checked) => selection.onChange(checked === true)}
              />
            ) : null}
          </span>
        ) : null}
        <button
          aria-label={conversation.isStarred ? "Unstar conversation" : "Star conversation"}
          aria-pressed={conversation.isStarred}
          className={cn(
            "flex size-10 min-h-10 min-w-10 shrink-0 items-end justify-center rounded-md pb-px transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-8 sm:min-h-8 sm:min-w-8 sm:items-center sm:pb-0",
            conversation.isStarred
              ? "text-star"
              : "text-muted-foreground/45 [@media(hover:hover)]:hover:text-muted-foreground group-hover:text-muted-foreground"
          )}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onToggleStar(conversation);
          }}
          title={conversation.isStarred ? "Starred" : "Not starred"}
          type="button"
        >
          <PiStar
            aria-hidden="true"
            className={cn(
              "pointer-events-none size-[18px] -translate-y-px sm:size-4 sm:translate-y-0",
              conversation.isStarred && "fill-star"
            )}
          />
        </button>
      </span>
      <span
        className={cn(
          "col-start-2 row-start-1 flex min-w-0 items-center gap-1 sm:col-start-2 sm:row-start-1",
          isUnread
            ? "font-bold text-foreground dark:text-white"
            : "font-normal text-foreground/85 dark:text-white/65"
        )}
      >
        <span className="min-w-0 truncate">{correspondent}</span>
        {conversation.messageCount > 1 ? (
          <span
            className="shrink-0 tabular-nums sm:hidden"
            title={`${conversation.messageCount} messages`}
          >
            ({conversation.messageCount})
          </span>
        ) : null}
      </span>
      <span className="hidden items-center justify-center sm:col-start-3 sm:row-start-1 sm:flex">
        {conversation.hasAttachments ? (
          <PiPaperclip
            aria-label="Has attachments"
            className="pointer-events-none size-3.5 shrink-0 text-tertiary"
          />
        ) : null}
      </span>
      <span className="col-start-2 row-start-2 flex min-w-0 items-end gap-2 overflow-hidden sm:col-start-4 sm:row-start-1 sm:h-8 sm:items-center">
        {conversation.hasAttachments ? (
          <PiPaperclip
            aria-label="Has attachments"
            className="pointer-events-none size-3.5 shrink-0 self-center text-tertiary sm:hidden"
          />
        ) : null}
        <span className="min-w-0 flex-1 sm:mr-2 sm:overflow-hidden">
          <a
            className={cn(
              "block truncate after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring sm:inline",
              isUnread
                ? "font-semibold text-foreground dark:text-white"
                : "font-normal text-foreground/85 dark:text-white/65"
            )}
            data-message-row-link
            href={href}
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              event.preventDefault();
              onSelect(conversation);
            }}
          >
            {conversation.subject || "No subject"}
          </a>
          <span
            className={cn(
              "block truncate sm:inline",
              isUnread ? "text-foreground/75 dark:text-white/75" : "text-muted-foreground"
            )}
          >
            <span className="hidden sm:inline">{" — "}</span>
            {conversation.snippet || "No preview"}
          </span>
        </span>
      </span>
      {assignedLabels.length > 0 ? (
        <span
          className={cn(
            "col-start-2 row-start-2 pointer-events-none z-10 flex w-max items-center justify-end self-end justify-self-end overflow-visible sm:hidden",
            labelContainerClass
          )}
          data-message-labels="compact"
        >
          <LabelStack
            className="w-max shrink-0 leading-4"
            compact
            labels={assignedLabels}
            namedLimit={assignedLabels.length}
          />
        </span>
      ) : null}
      {(labels.length > 0 || canCreateLabels) && onToggleLabel && canOrganizeLabels ? (
        <LabelMenu
          assigned={assignedLabels}
          canCreateLabels={canCreateLabels}
          canOrganizeLabels={canOrganizeLabels}
          className={cn(
            "z-10 hidden max-w-[75%] justify-self-end overflow-hidden [@media(hover:hover)]:hover:bg-[hsl(var(--message-row-surface))] [@media(hover:hover)]:hover:text-foreground/80 sm:col-start-4 sm:row-start-1 sm:inline-flex",
            labelContainerClass
          )}
          labels={labels}
          onLabelsChanged={onLabelsChanged}
          onToggle={onToggleLabel}
          showAssignedLabels
          showTagIcon
        />
      ) : assignedLabels.length > 0 ? (
        <span
          className={cn(
            "z-10 hidden w-fit min-w-0 max-w-[75%] items-center justify-self-end overflow-hidden pointer-events-none sm:col-start-4 sm:row-start-1 sm:flex",
            labelContainerClass
          )}
          data-message-labels="desktop"
        >
          <LabelStack compact labels={assignedLabels} />
        </span>
      ) : null}
      <span className="hidden min-w-0 items-center justify-center sm:col-start-5 sm:row-start-1 sm:flex sm:w-7 sm:min-w-7">
        {conversation.messageCount > 1 ? (
          <span
            className="rounded-md bg-muted px-0.5 py-0.5 text-[11px] tabular-nums text-tertiary"
            title={`${conversation.messageCount} messages`}
          >
            {conversation.messageCount}
          </span>
        ) : null}
      </span>
      <time
        className={cn(
          "col-start-3 row-start-1 shrink-0 whitespace-nowrap text-right text-[11px] tabular-nums sm:col-start-6 sm:row-start-1 sm:text-[12px]",
          isUnread ? "font-medium text-foreground dark:text-white" : "text-muted-foreground"
        )}
      >
        {timestamp}
      </time>
      {onTrash ? (
        <button
          aria-label="Move conversation to Trash"
          className="pointer-events-none z-10 col-start-3 row-start-1 hidden h-8 min-h-8 w-full items-center justify-end justify-self-stretch rounded-md bg-[hsl(var(--message-row-surface))] pr-2 text-muted-foreground opacity-0 transition-colors focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-start-6 sm:flex [@media(hover:hover)]:hover:text-foreground [@media(hover:hover)]:group-hover:pointer-events-auto [@media(hover:hover)]:group-hover:opacity-100"
          onClick={() => onTrash(conversation)}
          title="Move to Trash"
          type="button"
        >
          <PiTrash aria-hidden="true" className="pointer-events-none size-4" />
        </button>
      ) : null}
    </div>
  );
}

export function EmptyMessageList(): React.ReactElement {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-muted-foreground">
      <div className="flex size-9 items-center justify-center rounded-md border border-divider bg-reader">
        <PiChats className="size-4" />
      </div>
      <div className="text-xs">No conversations in this view</div>
    </div>
  );
}
