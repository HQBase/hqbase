import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { createWranglerConfig } from "../../../scripts/hqbase/config.mjs";
import { createManifest } from "../../../scripts/hqbase/install.mjs";
import { configPath, deploymentDir, writeManifest } from "../../../scripts/hqbase/manifest.mjs";
import { configureOAuth } from "../../../scripts/hqbase/oauth.mjs";
import { redeployDeployment, updateDeployment } from "../../../scripts/hqbase/redeploy.mjs";

const accountId = "a".repeat(32);
const names = [];

function deployedManifest(overrides = {}) {
  const name = `redeploy-${process.pid}-${names.length}`;
  names.push(name);
  const manifest = createManifest(name, {});
  return {
    ...manifest,
    accountId,
    worker: { ...manifest.worker, deployed: true },
    d1: { ...manifest.d1, id: "11111111-2222-3333-4444-555555555555", ownership: "created" },
    r2: { ...manifest.r2, ownership: "created" },
    queue: {
      primary: { ...manifest.queue.primary, id: "b".repeat(32), ownership: "created" },
      deadLetter: { ...manifest.queue.deadLetter, id: "c".repeat(32), ownership: "created" }
    },
    ...overrides
  };
}

function recorder() {
  const commands = [];
  const runCommand = (command, args, options = {}) => {
    commands.push({ args, command, dryRun: options.dryRun, env: options.env });
    return "";
  };
  return { commands, runCommand };
}

afterEach(() => {
  for (const name of names.splice(0)) {
    rmSync(deploymentDir(name), { force: true, recursive: true });
  }
});

describe("HQBase update and redeploy operators", () => {
  it("writes stale configuration again and deploys only the configuration", () => {
    const manifest = deployedManifest();
    writeManifest(manifest);
    writeFileSync(configPath(manifest.name), '{ "stale": true }\n');
    const { commands, runCommand } = recorder();

    expect(redeployDeployment({ name: manifest.name }, { runCommand })).toEqual({ changed: true });

    expect(JSON.parse(readFileSync(configPath(manifest.name), "utf8"))).toEqual(
      createWranglerConfig(manifest)
    );
    expect(commands).toEqual([
      {
        args: [
          "scripts/release/deploy.mjs",
          "--config",
          configPath(manifest.name),
          "--configuration-only"
        ],
        command: "node",
        dryRun: false,
        env: { CLOUDFLARE_ACCOUNT_ID: accountId }
      }
    ]);
  });

  it("reports current configuration and still deploys it so the Worker matches", () => {
    const manifest = deployedManifest();
    writeManifest(manifest);
    writeFileSync(
      configPath(manifest.name),
      `${JSON.stringify(createWranglerConfig(manifest), null, 2)}\n`
    );
    const { commands, runCommand } = recorder();

    expect(redeployDeployment({ name: manifest.name }, { runCommand })).toEqual({
      changed: false
    });
    expect(commands).toHaveLength(1);
    expect(commands[0].args).toContain("--configuration-only");
  });

  it("writes nothing during a redeploy dry run", () => {
    const manifest = deployedManifest();
    writeManifest(manifest);
    writeFileSync(configPath(manifest.name), '{ "stale": true }\n');
    const { commands, runCommand } = recorder();

    redeployDeployment({ "dry-run": true, name: manifest.name }, { runCommand });

    expect(readFileSync(configPath(manifest.name), "utf8")).toBe('{ "stale": true }\n');
    expect(commands[0].dryRun).toBe(true);
  });

  it("refuses a deployment without a deployed Worker", () => {
    const manifest = deployedManifest({ worker: { name: "hqbase-qa", deployed: false } });
    writeManifest(manifest);
    const { commands, runCommand } = recorder();

    expect(() => redeployDeployment({ name: manifest.name }, { runCommand })).toThrowError(
      /no deployed Worker/
    );
    expect(() => updateDeployment({ name: manifest.name }, { runCommand })).toThrowError(
      /no deployed Worker/
    );
    expect(commands).toEqual([]);
    expect(existsSync(configPath(manifest.name))).toBe(false);
  });

  it("refuses a deployment with an ambiguous resource", () => {
    const base = deployedManifest();
    const manifest = { ...base, r2: { ...base.r2, ownership: "creating" } };
    writeManifest(manifest);
    const { commands, runCommand } = recorder();

    expect(() => redeployDeployment({ name: manifest.name }, { runCommand })).toThrowError(
      /ambiguous/
    );
    expect(commands).toEqual([]);
  });

  it("updates a terminal installation through the signed release deploy", () => {
    const manifest = deployedManifest();
    writeManifest(manifest);
    const { commands, runCommand } = recorder();

    updateDeployment({ name: manifest.name }, { runCommand });

    expect(existsSync(configPath(manifest.name))).toBe(true);
    expect(commands).toEqual([
      {
        args: ["scripts/release/deploy.mjs", "--config", configPath(manifest.name)],
        command: "node",
        dryRun: false,
        env: { CLOUDFLARE_ACCOUNT_ID: accountId }
      }
    ]);
  });

  it("deploys an OAuth mode change as configuration for the active release", () => {
    const manifest = deployedManifest();
    writeManifest(manifest);
    const { commands, runCommand } = recorder();

    configureOAuth(
      {
        "auth-url": "https://mail.example.com",
        "client-id": "customer-client",
        mode: "customer",
        name: manifest.name
      },
      { runCommand }
    );

    const config = JSON.parse(readFileSync(configPath(manifest.name), "utf8"));
    expect(config.vars.CLOUDFLARE_OAUTH_MODE).toBe("customer");
    expect(commands).toHaveLength(1);
    expect(commands[0].args).toEqual([
      "scripts/release/deploy.mjs",
      "--config",
      configPath(manifest.name),
      "--configuration-only"
    ]);
    expect(commands[0].env).toEqual({ CLOUDFLARE_ACCOUNT_ID: accountId });
  });

  it("keeps the saved OAuth change and names the update command when the deploy refuses", () => {
    const manifest = deployedManifest();
    writeManifest(manifest);
    const runCommand = failingDeploy(
      "Error: Refusing to deploy configuration: the Worker runs HQBase 1.4.0, not the signed stable release 1.4.5. Update the deployment first."
    );

    expect(() =>
      configureOAuth({ mode: "official", name: manifest.name }, { runCommand })
    ).toThrowError(`pnpm hqbase update --name ${manifest.name}`);
    expect(existsSync(configPath(manifest.name))).toBe(true);
  });

  it.each([
    [
      "the checkout is newer than the signed stable release",
      "Error: HQBase 1.4.5 has not been published as a signed stable release yet. The newest signed stable release is 1.4.0. Run this command from a checkout of that release: git fetch --tags && git checkout v1.4.0"
    ],
    [
      "the Worker runs a newer release than the signed stable release",
      "Error: Refusing to deploy configuration: the Worker runs HQBase 1.4.5, not the signed stable release 1.4.0. Update the deployment first."
    ]
  ])("does not suggest an update when %s", (_case, output) => {
    const manifest = deployedManifest();
    writeManifest(manifest);
    let message = "";
    try {
      redeployDeployment({ name: manifest.name }, { runCommand: failingDeploy(output) });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain("The deployment record and generated configuration are saved.");
    expect(message).not.toContain("pnpm hqbase update");
  });
});

function failingDeploy(output) {
  return () => {
    const error = new Error("Command failed (1): node scripts/release/deploy.mjs");
    error.output = `${output}\n`;
    throw error;
  };
}
