import { Resolver } from "node:dns/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

// A staging run attaches the stable staging hostname to a new Worker. If the runner asks its
// caching resolver for the hostname before Cloudflare publishes the record, the resolver can keep
// the "no record" answer for the negative TTL of the zone. Cloudflare uses 30 minutes, so every
// later request of the run fails, and so do runs that start in that period. Ask the nameservers of
// the zone directly until all of them publish the record. Never ask the caching resolver for the
// hostname first.
export const STAGING_DNS_TIMEOUT_MS = 300_000;
export const STAGING_DNS_INTERVAL_MS = 2_000;
export const STAGING_DNS_ROUNDS = 3;

const noAnswer = new Set(["ENODATA", "ENOTFOUND"]);

async function answers(lookup) {
  try {
    return await lookup();
  } catch (error) {
    if (noAnswer.has(error?.code)) return [];
    throw error;
  }
}

export async function zoneNameserverAddresses(hostname, system) {
  const labels = hostname.split(".");
  // Start one label above the hostname, so that no query for the hostname goes to the cache.
  for (let index = 1; index < labels.length - 1; index += 1) {
    const zone = labels.slice(index).join(".");
    const names = await answers(() => system.resolveNs(zone));
    if (names.length === 0) continue;
    const addresses = (
      await Promise.all(names.map((name) => answers(() => system.resolve4(name))))
    ).flat();
    if (addresses.length === 0) throw new Error("The staging DNS nameservers have no address.");
    return addresses;
  }
  throw new Error("The staging hostname has no DNS zone above it.");
}

function authoritativeResolver(address) {
  const resolver = new Resolver({ timeout: 3_000, tries: 2 });
  resolver.setServers([address]);
  return resolver;
}

export async function waitForStagingDns(hostname, dependencies = {}) {
  const {
    system = new Resolver(),
    createResolver = authoritativeResolver,
    sleep = delay,
    now = Date.now
  } = dependencies;
  const resolvers = (await zoneNameserverAddresses(hostname, system)).map(createResolver);
  const deadline = now() + STAGING_DNS_TIMEOUT_MS;
  let rounds = 0;
  for (;;) {
    const published = await Promise.all(
      resolvers.map((resolver) =>
        resolver.resolve4(hostname).then(
          (records) => records.length > 0,
          () => false
        )
      )
    );
    rounds = published.every(Boolean) ? rounds + 1 : 0;
    if (rounds >= STAGING_DNS_ROUNDS) return resolvers.length;
    if (now() >= deadline)
      throw new Error("The zone nameservers did not publish the staging hostname in 300 seconds.");
    await sleep(STAGING_DNS_INTERVAL_MS);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { hostname } = new URL(process.argv[2]);
  const nameservers = await waitForStagingDns(hostname);
  console.log(`All ${nameservers} zone nameservers publish the staging hostname.`);
}
