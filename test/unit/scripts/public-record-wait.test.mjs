import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  PUBLIC_RECORD_INTERVAL_MS,
  PUBLIC_RECORD_READS,
  PUBLIC_RECORD_WAIT_MS,
  waitForNightlyPointer,
  waitForStablePublication
} from "../../../scripts/release/channels.mjs";
import { verifyReleaseArtifact } from "../../../scripts/release/manifest.mjs";

const expected = { version: "1.4.1", artifact: { sha256: "a".repeat(64) } };

describe.each([
  { name: "Nightly pointer", wait: waitForNightlyPointer, workflow: "release.yml", job: "publish" },
  {
    name: "Stable publication",
    wait: waitForStablePublication,
    workflow: "promote-stable.yml",
    job: "promote"
  }
])("$name wait", ({ name, wait, workflow, job }) => {
  it("waits for an older valid record to advance to the exact candidate", async () => {
    const readManifest = vi
      .fn()
      .mockResolvedValueOnce({ ...expected, version: "1.4.0" })
      .mockResolvedValueOnce(expected);
    const sleep = vi.fn();
    await expect(wait(expected, { readManifest, sleep })).resolves.toBe(2);
    expect(readManifest).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledExactlyOnceWith(5_000);
  });

  it.each([
    { ...expected, version: "1.4.2" },
    { ...expected, artifact: { sha256: "b".repeat(64) } }
  ])("rejects a newer or changed record without retrying", async (published) => {
    const readManifest = vi.fn().mockResolvedValue(published);
    const sleep = vi.fn();
    await expect(wait(expected, { readManifest, sleep })).rejects.toThrow(
      `${name} verification failed.`
    );
    expect(readManifest).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("does not retry signature or download verification failures", async () => {
    const readManifest = vi.fn().mockRejectedValue(new Error("Invalid signature"));
    const sleep = vi.fn();
    await expect(wait(expected, { readManifest, sleep })).rejects.toThrow("Invalid signature");
    expect(readManifest).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("fails after bounded retries when the old record persists", async () => {
    const readManifest = vi.fn().mockResolvedValue({ ...expected, version: "1.4.0" });
    const sleep = vi.fn();
    await expect(wait(expected, { readManifest, sleep })).rejects.toThrow(
      `${name} did not advance to the verified candidate.`
    );
    expect(readManifest).toHaveBeenCalledTimes(61);
    expect(sleep).toHaveBeenCalledTimes(60);
  });

  it("starts no new read after five minutes when reads are slow", async () => {
    // A read that retries a 404 for 58 seconds, then gets an older record.
    let clock = 0;
    const now = () => clock;
    const readManifest = vi.fn(async () => {
      clock += 58_000;
      return { ...expected, version: "1.4.0" };
    });
    const sleep = vi.fn(async (ms) => {
      clock += ms;
    });
    await expect(wait(expected, { readManifest, sleep, now })).rejects.toThrow(
      `${name} did not advance to the verified candidate.`
    );
    expect(readManifest).toHaveBeenCalledTimes(5);
    expect(sleep).toHaveBeenCalledTimes(4);
    expect(clock).toBe(310_000);
    expect(clock).toBeLessThanOrEqual(PUBLIC_RECORD_WAIT_MS + PUBLIC_RECORD_INTERVAL_MS + 58_000);
  });

  it("waits five minutes inside the job time limit", () => {
    const waitMs = PUBLIC_RECORD_WAIT_MS;
    expect(waitMs).toBe((PUBLIC_RECORD_READS - 1) * PUBLIC_RECORD_INTERVAL_MS);
    expect(waitMs).toBe(5 * 60_000);
    const text = readFileSync(
      new URL(`../../../.github/workflows/${workflow}`, import.meta.url),
      "utf8"
    );
    const jobText = text.slice(text.indexOf(`\n  ${job}:`));
    const timeoutMinutes = Number(jobText.match(/timeout-minutes: (\d+)/)?.[1]);
    expect(timeoutMinutes * 60_000).toBeGreaterThanOrEqual(waitMs * 2);
  });
});

it("promotion waits for the public Stable record instead of one immediate read", () => {
  const source = readFileSync(
    new URL("../../../scripts/release/channels.mjs", import.meta.url),
    "utf8"
  );
  const promote = source.slice(source.indexOf("async function promote("));
  const publication = promote.slice(promote.indexOf('"--latest"'));
  expect(publication).toContain("await waitForStablePublication(manifest)");
  expect(publication).not.toContain("loadVerifiedRelease(");
  // The record names the archive. The public archive bytes must still match it.
  expect(publication.indexOf("await verifyReleaseArtifact(manifest")).toBeGreaterThan(
    publication.indexOf("await waitForStablePublication(manifest)")
  );
});

describe("public archive check", () => {
  const bytes = Buffer.from("signed archive");
  const record = {
    artifact: {
      url: "https://example.com/hqbase.tar.gz",
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex")
    }
  };

  it("accepts the archive bytes that the record names", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(bytes));
    await expect(verifyReleaseArtifact(record, { fetcher })).resolves.toEqual(bytes);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(record.artifact.url);
  });

  it.each([
    ["changed bytes", { ...record.artifact, sha256: "b".repeat(64) }],
    ["a changed size", { ...record.artifact, size: bytes.length + 1 }]
  ])("rejects %s", async (_case, artifact) => {
    const fetcher = vi.fn().mockResolvedValue(new Response(bytes));
    await expect(verifyReleaseArtifact({ artifact }, { fetcher })).rejects.toThrow(
      "Release artifact integrity check failed."
    );
  });

  it("rejects a failed download", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("", { status: 404 }));
    await expect(verifyReleaseArtifact(record, { fetcher })).rejects.toThrow(
      "Release download failed (404)."
    );
  });
});
