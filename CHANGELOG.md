# Changelog

## 1.4.8

### Fixed

- Wait until the nameservers of the staging DNS zone publish the staging hostname before a release
  check sends its first request to it. Before, a check could ask too early, and the test runner
  could keep a "no record" answer for 30 minutes. Release checks then failed for that time. This
  version does not change the app.

## 1.4.7

### Fixed

- Refuse a message that is too large to send before HQBase starts to send it. Cloudflare accepts at
  most 25 MiB for the whole message, and attachments grow by about one third when they are sent.
  The composer now shows **Message not sent.** with the reason, and the draft stays editable. Keep
  attachments under about 18 MiB in total. Before, Cloudflare refused the message, the composer
  showed **Message may have been sent.**, and the draft could not be changed. The Mail API and MCP
  return `413 ATTACHMENTS_TOO_LARGE` for such a message.

## 1.4.6

### New

- Add **Reply all**. When it adds a recipient that **Reply** does not, a message shows **Reply all**
  between **Reply** and **Forward**. **To** gets the **Reply** recipients and the other **To**
  recipients, and **Cc** gets the **Cc** recipients. HQBase removes duplicates and your own mailbox
  addresses, and never copies **Bcc** recipients. On a reply that you already started, **Reply all**
  adds the missing recipients and keeps your text.
- Move conversations to Trash from the list on desktop. A **Move conversation to Trash** button
  shows on a row when you point at it. A checkbox on each row and a select-all checkbox in the
  header let you move many conversations at one time. HQBase shows the progress and reports how
  many conversations moved.
- Close the composer as soon as you select **Send**. A **Sending message…** notice shows while
  HQBase delivers the message, then changes to **Message sent.** If sending fails, the composer
  opens again with the reason and a **Retry** action. If delivery may already have started, HQBase
  says **Message may have been sent.** and **Retry** never delivers a second copy.
- Update a deployment that you installed from a terminal with `pnpm hqbase update --name <name>`.
  Apply its saved configuration again with `pnpm hqbase redeploy --name <name>`. Run both commands
  from a checkout of the newest stable release. A newer checkout stops with the tag to check out.

### Fixed

- Keep ChatGPT and other MCP clients connected after the one-hour access token expires. When a
  client registered the `refresh_token` grant, HQBase adds `offline_access` to its `/mcp` and
  `/mcp/full` authorization requests, so the client gets a refresh token. The consent page shows
  **Stay connected until you revoke access**. Reconnect such a client once after the update.
- Stop content inside `<noscript>` in a received message from showing as normal message content.
- Update `sanitize-html`, Zod, Hono, and other dependencies to versions with security fixes.

## 1.4.5

### Fixed

- Return `404` for a missing file under `/assets/`, `/fonts/`, `/icons/`, or `/sounds/`, not the
  app page. HQBase 1.4.4 included this change, but Cloudflare served the app page before the Worker
  could run. A browser or an installed app could keep that page in place of a script, and a page
  such as Settings then failed to open. These directories now run the Worker first. Each request to
  them counts as a Worker request; the installed app cache serves most of them.

## 1.4.4

### Fixed

- Keep the app visible when a page or the message editor cannot open. HQBase reloads once after a
  load failure. If the failure continues, HQBase says that it could not open the page and offers
  **Reload**. Before, the window could stay blank until a hard reload.
- Keep wrong files out of the installed app cache. The service worker reads each file from the
  network and installs only when every file is correct. A missing script or style now returns
  `404`, not the app page.
- Let the offline page open from the installed app cache when the server redirects
  `/offline.html`.

## 1.4.3

### Fixed

- Let MCP clients such as ChatGPT discover the HQBase tools. The attachment file name rule in the
  tool list now works without Unicode regular expression support. Unicode file names stay valid,
  and unsafe characters are still rejected.
- Declare any media type for attachment downloads in the Mail API OpenAPI documents. Generated
  clients now accept typed files, for example PNG or PDF.
- Update ProseMirror, the MCP SDK, Hono, and other dependencies to versions with security fixes.
  This includes a fix for unsafe content pasted into the message editor.

### New

- Show `domainEnabled` on each v1 mailbox address. v1 clients can now see when an owner turns off
  or disconnects an email domain. HQBase already stops mail for that domain. Earlier versions do
  not send this field, so clients that support them must treat a missing value as `true`.

## 1.4.2

### Fixed

- Keep approved offline OAuth clients connected after browser sign-out or session expiry. Token
  expiry, revoked access, account restrictions, and password reset still end their access.
- Correct the draft response schema so clients can read saved signatures after the original
  signature is deleted.
- Update Tiptap, Hono, and Vitest dependencies to versions with security fixes.

### New

- Let human OAuth clients create, edit, and delete signatures with the separate
  `signatures:manage` permission. Mailbox and domain access rules still apply.
- Let v1 clients request label membership with `includeLabels=true` in messages, conversations,
  and changes. Existing v1 responses stay unchanged unless the client opts in.


## 1.4.1

### Fixed

- Find unpublished Nightly drafts before publication so the release workflow can publish the
  verified archive.

## 1.4.0

### New

- Add owner-controlled Nightly updates. Stable remains the default. Turning Nightly off keeps the
  installed version until Stable catches up.
- Publish signed Nightly candidates and promote the same tested archive to Stable only after
  public upgrade checks and a reviewed test report pass.

### Fixed

- Prevent duplicate delivery when a send is retried. Recover accepted mail after a storage failure
  and protect pending drafts when the delivery result is uncertain.
- Store inbound messages and attachment records together. Preserve large plain-text bodies and
  Reply-To addresses, and support attachment names with Unicode characters.
- Reject conflicting draft saves and concurrent changes that would remove the last active owner.
  Tighten session-write checks and disabled signup routes.
- Keep draft paging and live mail refresh consistent, and bound conversation queries and object
  scans for larger workspaces.
- Resume failed maintenance jobs and verify the database, Worker version, and referenced mail
  objects during recovery.
- Find the correct Cloudflare account when an update token can access many zones, and let owners
  change their update channel when release discovery is unavailable.
- Initialize public upgrade receipt paths after the runner starts so GitHub can validate the
  upgrade workflow.

### Changed

- Apply the default 30-day Trash retention period when a mailbox has no custom policy. Older Trash
  messages can be permanently removed by maintenance after this update.
- Update the database to schema version 4. Sending waits until the post-deploy draft protections
  are installed.

## 1.3.4

### Fixed

- Start managed updates with a short Workers Builds deploy command and a verified updater-loader
  variable. This prevents the **Invalid request body** failure after HQBase 1.3.4 is installed and
  does not change customer source repositories. An affected HQBase 1.3.3 installation that still
  uses `pnpm deploy` needs the documented one-time Cloudflare recovery to reach this release.
- Report the exact failed Cloudflare operation after authorization, restore verified trigger changes
  when setup is rejected, and reconcile an uncertain build response before reporting its result.
- Test the deployed update action with a real disposable Workers Builds trigger and build request
  before a signed release is published. The release gate now covers the Cloudflare configuration and
  build-dispatch boundary that was not tested in 1.3.3.

## 1.3.3

### Fixed

- Repair installations that reached HQBase 1.3 without completing the signed post-deploy database
  phase. This fixes connection loading errors while preserving mail, drafts, labels, grants, and
  other workspace data behind a new D1 recovery checkpoint.
- Replace the frozen customer-repository update command with a signed canonical updater after owner
  approval. Managed updates no longer depend on patching or synchronizing each customer source
  repository.
- Test releases through the oldest supported updater, then verify both migration ledgers, the final
  schema, preserved data, required Worker bindings, and an idempotent same-version retry before
  publication.

## 1.3.2

### Fixed

- Restore every release-managed Worker-first asset route when an older installation updates. The
  connections page now receives JSON from the Management API instead of the app HTML shell.
- Reject an invalid successful API response with a clear error, and verify the authenticated agent
  list route during signed-release staging.

## 1.3.1

### Fixed

- Restore and validate the live-event Durable Object binding when an older supported updater builds
  this release, and stop an update if Cloudflare does not report all required bindings on the active
  Worker.
- Keep an open composer and its unsaved input stable during event reconnection, mailbox refresh, and
  fallback synchronization. A new composer no longer creates duplicate empty drafts during these
  refreshes.
- Return a safe service-unavailable response when live events are not configured or cannot connect.
  The app continues through the HTTP synchronization journals, and Worker logs contain only a safe
  diagnostic code and request ID.
- Test signed release candidates with the previous stable updater and verify the active bindings and
  authenticated event WebSocket before publication.

## 1.3.0

### New

- Add contacts and shared labels. Save private notes, review all accessible mail with a contact,
  use recipient suggestions, create labels from Inbox, and label or filter conversations and
  drafts.
- Add managed signatures and rich images. Set personal, mailbox, or domain signature defaults,
  preview them while writing, insert and resize inline images, and forward images with original
  attachments.
- Add dedicated mailbox agents with revocable credentials. Provisioners can create and remove
  dedicated mailbox agents within an approved domain and quota.
- Add global search and live mail refresh. Find mail, contacts, drafts, and app pages as you type,
  and see new mail and label changes without reloading.
- Add message-level actions. Reply to, forward, archive, restore, or move one message to Trash
  without changing the rest of its conversation.
- Add safer administration. Delete and restore mailboxes without deleting mail, remove and restore
  people while revoking old access, choose how each domain handles unknown addresses, and move
  HQBase to a new app domain.

### Changed

- Give each mailbox one email address and make Mail API v2 the default for new clients. It supports
  draft sync, labels, signatures, and live events. Mail API v1 remains available for existing
  clients.
- Improve Inbox and composer layouts with compact responsive controls, composer windows that stay
  open while you navigate and can be moved or resized, full visible reply history, safer
  remote-image controls, and release notes before updates.

## 1.2.0

### New

- Refresh the app with responsive rail and drawer navigation, canonical `/mail/*` routes, Inter
  typography, full-page conversation reading, and MCP and Agent Skill settings.
- Add opaque cursor pagination for message listings, with stable ordering and bounded pages.
- Add a durable `/api/v1/changes` feed with deletion tombstones and access-change records for
  reliable client synchronization.
- Make terminal installation and removal resumable with atomic resource checkpoints, live identity
  verification, preservation of reused resources, and fail-closed recovery for ambiguous state.
- Add forward, unarchive, and restore actions across the app, REST, and MCP, including optional
  forwarding of the original message's attachments.

### Fixed

- Fix catch-all messages being absent from conversations, REST, MCP, unread counts, push
  notifications, and the changes feed. Catch-all mail remains owner-only, and messages from a
  deleted mailbox do not become visible as catch-all mail.
- Return restored and unarchived messages to Inbox, Sent, or Catch-all according to their direction
  and assignment instead of moving every message to one folder.
- Reopen saved reply and forward drafts with their accessible conversation, preserve the exact
  target, keep the composer visible, and block sending when the target is missing or inaccessible.
- Correct send, reply, and forward authorization so valid mailbox sends work and source-message
  access is checked against the correct resource.
- Allow refresh-token retries during the configured rotation window without invalidating the token
  family.
- Preserve attachment media types through draft upload and forwarding, and document the attachment
  size limits in the public API contract.
- Block direct HTTP access to Better Auth admin endpoints so an admin cannot promote themselves to
  owner or replace an owner's password outside HQBase's owner-only controls.
- Show the requesting OAuth client's ID and homepage on the consent page, and clarify native PKCE
  registration so people can verify the client before approval.
- Prevent Reply from addressing the workspace sender, repair compact Settings navigation, and wait
  for mail actions to finish before showing success.
- Clarify that conversation action routes take the conversation's latest message ID, not its thread
  ID, in the Agent Skill, OpenAPI document, and Postman collection.

## 1.1.2

- Add secure self-service password recovery from the sign-in page. Recovery links expire after
  seven days, work once, invalidate older unused password links, and revoke existing sessions after
  a successful reset.
- Keep generated customer deployments on their configured hostname by disabling preview URLs.
- Post complete release notes to the configured Discord webhook only after the signed release and
  public archive pass verification. Discord delivery failures do not invalidate a release.
- Improve the repository README so installation, documentation, community, contribution, security,
  and local-development paths are easier to find.

## 1.1.1

- Publish the deployment-local Mail API instructions as a valid Agent Skill at
  `/skills/hqbase-mail/SKILL.md`, add Copy and Download Skill actions, and redirect the earlier
  `/AGENTS.md` and `/agents.md` paths.

## 1.1.0

- Add a stable, versioned Mail API for mailboxes, messages, conversations, attachments, drafts,
  sending, and replies. API clients can use audience-bound OAuth bearer tokens, while the web app
  uses the same `/api/v1` routes with its existing session cookie.
- Publish deployment-local `AGENTS.md`, OpenAPI 3.1, and Postman artifacts so people and AI agents
  can discover, inspect, and test each installation's API without an HQBase-specific SDK.
- Add OAuth Device Authorization for agents and command-line clients, including normal-browser
  approval, short-lived single-use codes, scoped access, and persistent D1-backed verification
  rate limits.
- Expand **Connect AI agent** to offer both the existing MCP connection and the deployment's
  `AGENTS.md` instructions, while keeping REST and MCP tokens isolated by audience.
- Add deterministic local D1 reset and seed commands for a ready-to-use development workspace.
- Improve Windows installation and release-script compatibility, protect temporary secret files,
  route Worker-owned paths ahead of the SPA fallback, and exercise the quality gate on Windows CI.

## 1.0.1

- Preserve invitation password setup links so `/set-password?token=...` reaches the password form
  instead of being normalized to the inbox.

## 1.0.0

- Publish HQBase as one free and open-source shared email workspace for customer-owned Cloudflare
  infrastructure, with one signed public release and update channel.
- Support multiple email domains, shared mailboxes, aliases, catch-all delivery, drafts,
  conversations, replies, forwarding, attachments, and Gmail-compatible quoted history.
- Enforce owner, admin, member, and mailbox-level read, agent, and manager access throughout the app
  and OAuth-protected MCP endpoints.
- Provide responsive desktop, mobile, and installable PWA experiences with mailbox filtering,
  notifications, offline handling, update readiness, and device-safe layouts.
- Keep setup, domain management, updates, backup, restore, diagnostics, and resource removal inside
  the customer Cloudflare account.
- Use the verified public Cloudflare OAuth client by default and support private customer-managed
  OAuth clients with Authorization Code and PKCE, without client secrets or pasted API tokens.
- Verify signed release manifests and artifact digests before deployment, with compatibility
  checks, D1 recovery bookmarks, Worker rollback details, and staging lifecycle coverage.
