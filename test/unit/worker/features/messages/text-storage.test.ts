import { maxSearchTextBytes, storeMessageBody } from "@worker/features/messages/text-storage";
import { describe, expect, it, vi } from "vitest";

const longText = "a".repeat(maxSearchTextBytes + 1);

describe("storeMessageBody", () => {
  it("writes the text and HTML parts at the same time", async () => {
    const pending: Array<() => void> = [];
    const put = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        })
    );
    const stored = storeMessageBody(
      { put } as unknown as R2Bucket,
      longText,
      "<p>a</p>",
      "mail/m1"
    );
    await Promise.resolve();
    expect(put).toHaveBeenCalledTimes(2);
    for (const resolve of pending) resolve();
    await expect(stored).resolves.toMatchObject({
      htmlR2Key: "mail/m1/body.html",
      textR2Key: "mail/m1/body.txt"
    });
  });

  it("reports a failed write only after the other write settles", async () => {
    const events: string[] = [];
    let finishHtml = () => {};
    const put = vi.fn((key: string) => {
      if (key.endsWith("body.txt")) return Promise.reject(new Error("R2 unavailable"));
      return new Promise<void>((resolve) => {
        finishHtml = () => {
          events.push("html written");
          resolve();
        };
      });
    });
    const stored = storeMessageBody(
      { put } as unknown as R2Bucket,
      longText,
      "<p>a</p>",
      "mail/m2"
    ).catch((error: Error) => events.push(`failed: ${error.message}`));
    // Let every pending promise callback run. Only the HTML write is still open.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).toEqual([]);

    finishHtml();
    await stored;
    expect(events).toEqual(["html written", "failed: R2 unavailable"]);
  });
});
