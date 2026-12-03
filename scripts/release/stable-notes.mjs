import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compareVersions } from "./manifest.mjs";
import { assertStableReleaseVersion } from "./version.mjs";

const repository = "HQBase/hqbase";
const versionTag = /^v(\d+\.\d+\.\d+)$/;

// Stable owners update from the previous Stable release. The announcement therefore joins the
// published notes of every version after that release, up to this one, newest first.
export function stableAnnouncementNotes({ version, releases }) {
  assertStableReleaseVersion(version);
  const published = releases
    .filter((release) => release.draft === false && versionTag.test(release.tag_name))
    .map((release) => ({ ...release, version: versionTag.exec(release.tag_name)[1] }));
  const target = published.find((release) => release.version === version);
  if (target?.prerelease !== false) {
    throw new Error(`HQBase ${version} is not a published Stable release.`);
  }
  const previous = published
    .filter((release) => !release.prerelease && compareVersions(release.version, version) < 0)
    .sort((left, right) => compareVersions(right.version, left.version))[0];
  const sections = published
    .filter(
      (release) =>
        compareVersions(release.version, version) <= 0 &&
        (!previous || compareVersions(release.version, previous.version) > 0)
    )
    .sort((left, right) => compareVersions(right.version, left.version))
    .map((release) => {
      const notes = (release.body ?? "").trim();
      if (!notes) throw new Error(`HQBase ${release.version} has no published release notes.`);
      return `## ${release.version}\n\n${notes}`;
    });
  const introduction = previous ? [`Changes since HQBase ${previous.version}:`] : [];
  return `${[...introduction, ...sections].join("\n\n")}\n`;
}

function main() {
  const version = assertStableReleaseVersion(process.env.HQBASE_RELEASE_VERSION);
  const output = process.argv[2];
  if (!output) throw new Error("An output file for the release notes is required.");
  const lines = execFileSync(
    "gh",
    [
      "api",
      "--paginate",
      `repos/${repository}/releases?per_page=100`,
      "--jq",
      ".[] | {tag_name, draft, prerelease, body} | @json"
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );
  const releases = lines
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  writeFileSync(resolve(output), stableAnnouncementNotes({ version, releases }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
