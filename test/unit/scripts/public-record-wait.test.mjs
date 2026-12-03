import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  PUBLIC_RECORD_INTERVAL_MS,
  PUBLIC_RECORD_READS,
  waitForNightlyPointer,
  waitForStablePublication
} from "../../../scripts/release/channels.mjs";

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

  it("waits five minutes inside the job time limit", () => {
    const waitMs = (PUBLIC_RECORD_READS - 1) * PUBLIC_RECORD_INTERVAL_MS;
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
});
