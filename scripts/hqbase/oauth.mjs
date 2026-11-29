import { optionalBoolean, optionalString, requireString } from "./args.mjs";
import { writeWranglerConfig } from "./config.mjs";
import { cloudflareOAuthConfig } from "./install.mjs";
import { loadManifest, writeManifest } from "./manifest.mjs";
import { deployConfiguration } from "./redeploy.mjs";

export function configureOAuth(flags, options = {}) {
  const name = requireString(flags, "name");
  const mode = requireString(flags, "mode");
  const dryRun = optionalBoolean(flags, "dry-run");
  const skipDeploy = optionalBoolean(flags, "skip-deploy");
  const manifest = updateOAuthManifest(loadManifest(name), {
    authUrl: optionalString(flags, "auth-url"),
    clientId: optionalString(flags, "client-id"),
    mode
  });

  writeManifest(manifest, { dryRun });
  writeWranglerConfig(manifest, { dryRun });
  if (!dryRun && !skipDeploy) {
    // Deploy only the configuration. A full release deploy finds the current release already
    // active and does not apply the new OAuth variables, or updates to a newer release unasked.
    deployConfiguration(manifest, { runCommand: options.runCommand });
  }
  console.log(
    dryRun
      ? `HQBase deployment "${name}" OAuth configuration is valid.`
      : `HQBase deployment "${name}" now uses ${manifest.cloudflareOAuth.mode} OAuth.`
  );
}

export function updateOAuthManifest(manifest, input) {
  const authUrl = input.authUrl ?? manifest.authUrl;
  return {
    ...manifest,
    version: Math.max(manifest.version ?? 0, 2),
    authUrl,
    cloudflareOAuth: cloudflareOAuthConfig({
      authUrl,
      clientId: input.clientId,
      mode: input.mode
    })
  };
}
