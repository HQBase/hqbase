import { stageOutgoingAttachments } from "@worker/features/send/attachment-storage";
import type { StoredOutgoingAttachment } from "@worker/features/send/content-attachments";
import { describe, expect, it, vi } from "vitest";

function attachment(index: number): StoredOutgoingAttachment {
  return {
    id: `att-${index}`,
    filename: `file-${index}.txt`,
    contentType: "text/plain",
    contentId: null,
    disposition: "attachment",
    sizeBytes: 1,
    r2Key: `sent/2026-11-29/file-${index}`,
    content: new TextEncoder().encode("x").buffer
  } as StoredOutgoingAttachment;
}

describe("stageOutgoingAttachments", () => {
  it("starts every independent write before any write finishes", async () => {
    const pending: Array<() => void> = [];
    const put = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        })
    );
    const bucket = { put, delete: vi.fn() } as unknown as R2Bucket;
    const staged = stageOutgoingAttachments(bucket, [attachment(1), attachment(2), attachment(3)]);
    await Promise.resolve();
    expect(put).toHaveBeenCalledTimes(3);
    for (const resolve of pending) resolve();
    await staged;
    expect(bucket.delete).not.toHaveBeenCalled();
  });

  it("removes staged objects only after every write settles when one write fails", async () => {
    const events: string[] = [];
    let finishSlowWrite = () => {};
    const put = vi.fn((key: string) => {
      if (key.endsWith("file-1")) return Promise.reject(new Error("R2 unavailable"));
      return new Promise<void>((resolve) => {
        finishSlowWrite = () => {
          events.push("slow write finished");
          resolve();
        };
      });
    });
    const remove = vi.fn(async () => {
      events.push("cleanup");
    });
    const bucket = { put, delete: remove } as unknown as R2Bucket;
    const staged = stageOutgoingAttachments(bucket, [attachment(1), attachment(2)]);
    await Promise.resolve();
    expect(remove).not.toHaveBeenCalled();
    finishSlowWrite();
    await expect(staged).rejects.toThrow("R2 unavailable");
    expect(events).toEqual(["slow write finished", "cleanup"]);
    expect(remove).toHaveBeenCalledWith(["sent/2026-11-29/file-1", "sent/2026-11-29/file-2"]);
  });
});
