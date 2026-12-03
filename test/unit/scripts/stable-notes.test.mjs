import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { stableAnnouncementNotes } from "../../../scripts/release/stable-notes.mjs";

function release(version, { prerelease = true, draft = false, body } = {}) {
  return { tag_name: `v${version}`, draft, prerelease, body: body ?? `- Change in ${version}.` };
}

const releases = [
  release("1.4.8"),
  release("1.4.7", { prerelease: false }),
  release("1.4.6"),
  release("1.4.5", { draft: true }),
  release("1.4.2"),
  { tag_name: "nightly", draft: false, prerelease: true, body: "Signed discovery record." },
  release("1.4.1"),
  release("1.4.0", { prerelease: false }),
  release("1.3.4", { prerelease: false })
];

describe("Stable announcement notes", () => {
  it("joins every published version since the previous Stable release, newest first", () => {
    expect(stableAnnouncementNotes({ version: "1.4.7", releases })).toBe(
      `${[
        "Changes since HQBase 1.4.0:",
        "## 1.4.7\n\n- Change in 1.4.7.",
        "## 1.4.6\n\n- Change in 1.4.6.",
        "## 1.4.2\n\n- Change in 1.4.2.",
        "## 1.4.1\n\n- Change in 1.4.1."
      ].join("\n\n")}\n`
    );
  });

  it("compares versions by number, not by text", () => {
    const notes = stableAnnouncementNotes({
      version: "1.4.10",
      releases: [release("1.4.10", { prerelease: false }), release("1.4.9"), ...releases]
    });
    expect(notes.startsWith("Changes since HQBase 1.4.7:\n\n## 1.4.10")).toBe(true);
    expect(notes).toContain("## 1.4.9");
    expect(notes).toContain("## 1.4.8");
    expect(notes).not.toContain("## 1.4.7");
  });

  it("uses every earlier version for the first Stable release", () => {
    expect(
      stableAnnouncementNotes({
        version: "1.0.0",
        releases: [release("1.0.0", { prerelease: false }), release("0.9.0")]
      })
    ).toBe("## 1.0.0\n\n- Change in 1.0.0.\n\n## 0.9.0\n\n- Change in 0.9.0.\n");
  });

  it.each([
    ["is missing", "1.4.9"],
    ["is still a prerelease", "1.4.8"]
  ])("refuses a version that %s", (_case, version) => {
    expect(() => stableAnnouncementNotes({ version, releases })).toThrow(
      `HQBase ${version} is not a published Stable release.`
    );
  });

  it("refuses a version without published notes", () => {
    expect(() =>
      stableAnnouncementNotes({
        version: "1.4.7",
        releases: [
          ...releases.filter((item) => item.tag_name !== "v1.4.6"),
          release("1.4.6", { body: " " })
        ]
      })
    ).toThrow("HQBase 1.4.6 has no published release notes.");
  });

  it.each([
    "promote-stable.yml",
    "announce-stable.yml"
  ])("%s announces the notes since the previous Stable release", (workflow) => {
    const text = readFileSync(
      new URL(`../../../.github/workflows/${workflow}`, import.meta.url),
      "utf8"
    );
    const step = text.slice(text.indexOf("- name: Announce verified Stable release"));
    expect(step).toContain('node scripts/release/stable-notes.mjs "$RUNNER_TEMP/release-notes.md"');
    expect(step).not.toContain("--json body");
    expect(step.indexOf("stable-notes.mjs")).toBeLessThan(step.indexOf("notify-discord.mjs"));
  });
});
