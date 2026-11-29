import fs from "node:fs";
import { compareVersions } from "../release/manifest.mjs";
import { optionalBoolean, requireString } from "./args.mjs";
import { run } from "./command.mjs";
import { createWranglerConfig, writeWranglerConfig } from "./config.mjs";
import { assertCurrentManifest, assertUnambiguousManifest } from "./lifecycle-manifest.mjs";
import { configPath, loadManifest } from "./manifest.mjs";

const deployScript = "scripts/release/deploy.mjs";

/**
 * Updates a terminal-installed deployment to the current signed stable release. In-app updates
 * need Workers Builds, so this is the update path for a deployment that `hqbase install` created.
 */
export function updateDeployment(flags, options = {}) {
  const runCommand = options.runCommand ?? run;
  const dryRun = optionalBoolean(flags, "dry-run");
  const manifest = loadDeployedManifest(requireString(flags, "name"));

  writeWranglerConfig(manifest, { dryRun });
  runCommand("node", [deployScript, "--config", configPath(manifest.name)], {
    dryRun,
    env: { CLOUDFLARE_ACCOUNT_ID: manifest.accountId }
  });
}

/**
 * Writes the generated Wrangler configuration again from the deployment record and deploys it for
 * the active signed release. The release version, database, secrets, and variables stay the same.
 */
export function redeployDeployment(flags, options = {}) {
  const dryRun = optionalBoolean(flags, "dry-run");
  const manifest = loadDeployedManifest(requireString(flags, "name"));
  const file = configPath(manifest.name);
  const next = `${JSON.stringify(createWranglerConfig(manifest), null, 2)}\n`;
  const changed = !fs.existsSync(file) || fs.readFileSync(file, "utf8") !== next;

  console.log(
    changed
      ? `The generated configuration for "${manifest.name}" is out of date. HQBase writes it again from the deployment record.`
      : `The generated configuration for "${manifest.name}" already matches the deployment record. HQBase deploys it again so the Worker matches it.`
  );
  writeWranglerConfig(manifest, { dryRun });
  deployConfiguration(manifest, { dryRun, runCommand: options.runCommand });
  return { changed };
}

/**
 * Deploys the generated configuration for the release that the Worker runs now. The release
 * deploy refuses, and changes nothing, when the active release is not the signed stable release.
 */
export function deployConfiguration(manifest, options = {}) {
  const runCommand = options.runCommand ?? run;
  try {
    runCommand(
      "node",
      [deployScript, "--config", configPath(manifest.name), "--configuration-only"],
      { dryRun: options.dryRun, env: { CLOUDFLARE_ACCOUNT_ID: manifest.accountId } }
    );
  } catch (error) {
    const lines = [
      error instanceof Error ? error.message : String(error),
      "The deployment record and generated configuration are saved."
    ];
    // Only an older active release has an update path. A newer checkout names its own fix.
    const older = olderActiveRelease(error);
    if (older) {
      lines.push(
        `The Worker runs HQBase ${older.active}, and the signed stable release is ${older.stable}. Run "pnpm hqbase update --name ${manifest.name}" to deploy them with that release.`
      );
    }
    throw new Error(lines.join("\n"));
  }
}

function olderActiveRelease(error) {
  const output = typeof error?.output === "string" ? error.output : "";
  const match = output.match(/the Worker runs HQBase (\S+), not the signed stable release (\S+)\./);
  if (!match || compareVersions(match[1], match[2]) >= 0) return null;
  return { active: match[1], stable: match[2] };
}

function loadDeployedManifest(name) {
  const manifest = loadManifest(name);
  assertCurrentManifest(manifest);
  assertUnambiguousManifest(manifest);
  if (!manifest.worker.deployed) {
    throw new Error(
      `Refusing to continue: deployment "${name}" has no deployed Worker. Run "pnpm hqbase install --name ${name}" to finish the installation.`
    );
  }
  return manifest;
}
