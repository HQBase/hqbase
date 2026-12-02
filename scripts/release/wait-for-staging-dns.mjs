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
  // Ask only for the parent. It is the zone apex, so it exists. A query through the cache for a
  // name below the zone that does not exist yet could make the cache refuse the hostname too
  // (RFC 8020), so do not search other names.
  const zone = hostname.split(".").slice(1).join(".");
  const names = zone.includes(".") ? await answers(() => system.resolveNs(zone)) : [];
  if (names.length === 0)
    throw new Error("The staging hostname must be directly below its DNS zone.");
  const addresses = await Promise.all(names.map((name) => answers(() => system.resolve4(name))));
  // A nameserver that the wait cannot ask could still answer the runner's resolver.
  if (addresses.some((list) => list.length === 0))
    throw new Error("A staging DNS nameserver has no IPv4 address, so the wait cannot check it.");
  return addresses.flat();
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
  while (now() < deadline) {
    const published = await Promise.all(
      resolvers.map((resolver) =>
        resolver.resolve4(hostname).then(
          (records) => records.length > 0,
          () => false
        )
      )
    );
    // Accept only a round that ends inside the time limit.
    if (now() > deadline) break;
    rounds = published.every(Boolean) ? rounds + 1 : 0;
    if (rounds >= STAGING_DNS_ROUNDS) return resolvers.length;
    await sleep(Math.min(STAGING_DNS_INTERVAL_MS, Math.max(0, deadline - now())));
  }
  throw new Error("The zone nameservers did not publish the staging hostname in 300 seconds.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { hostname } = new URL(process.argv[2]);
  const nameservers = await waitForStagingDns(hostname);
  console.log(`All ${nameservers} zone nameservers publish the staging hostname.`);
}
