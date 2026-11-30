import { expect, it, vi } from "vitest";
import {
  STAGING_DNS_INTERVAL_MS,
  STAGING_DNS_ROUNDS,
  STAGING_DNS_TIMEOUT_MS,
  waitForStagingDns
} from "../../../scripts/release/wait-for-staging-dns.mjs";

const hostname = "app.example.test";
const noData = () => Object.assign(new Error("no data"), { code: "ENODATA" });

function systemResolver() {
  return {
    resolveNs: vi.fn(async (name) => {
      if (name === "example.test") return ["ns1.example.net", "ns2.example.net"];
      throw new Error(`unexpected NS query for ${name}`);
    }),
    resolve4: vi.fn(async (name) => {
      if (name === "ns1.example.net") return ["192.0.2.1"];
      if (name === "ns2.example.net") return ["192.0.2.2"];
      throw new Error(`unexpected A query for ${name}`);
    })
  };
}

function nameservers(answers) {
  const servers = new Map();
  const createResolver = vi.fn((address) => {
    const queue = [...answers[address]];
    const resolver = {
      resolve4: vi.fn(async () => {
        const next = queue.length > 1 ? queue.shift() : queue[0];
        if (next instanceof Error) throw next;
        return next;
      })
    };
    servers.set(address, resolver);
    return resolver;
  });
  return { createResolver, servers };
}

it("waits until every zone nameserver publishes the record, without asking the cache for the hostname", async () => {
  const system = systemResolver();
  const { createResolver, servers } = nameservers({
    "192.0.2.1": [noData(), ["203.0.113.7"]],
    "192.0.2.2": [noData(), noData(), ["203.0.113.7"]]
  });
  const sleep = vi.fn();

  await expect(waitForStagingDns(hostname, { system, createResolver, sleep })).resolves.toBe(2);

  expect(createResolver.mock.calls.map(([address]) => address)).toEqual(["192.0.2.1", "192.0.2.2"]);
  expect(system.resolveNs.mock.calls.flat()).not.toContain(hostname);
  expect(system.resolve4.mock.calls.flat()).not.toContain(hostname);
  expect(servers.get("192.0.2.2").resolve4).toHaveBeenCalledTimes(2 + STAGING_DNS_ROUNDS);
  expect(sleep).toHaveBeenCalledTimes(2 + STAGING_DNS_ROUNDS - 1);
  expect(sleep).toHaveBeenCalledWith(STAGING_DNS_INTERVAL_MS);
});

it("counts only consecutive rounds in which every nameserver publishes the record", async () => {
  const record = ["203.0.113.7"];
  const { createResolver, servers } = nameservers({
    "192.0.2.1": [record],
    "192.0.2.2": [record, record, new Error("timeout"), record]
  });
  const sleep = vi.fn();

  await waitForStagingDns(hostname, { system: systemResolver(), createResolver, sleep });

  expect(servers.get("192.0.2.2").resolve4).toHaveBeenCalledTimes(3 + STAGING_DNS_ROUNDS);
});

it("fails with a clear reason when the record does not appear in time", async () => {
  let clock = 0;
  const { createResolver } = nameservers({ "192.0.2.1": [noData()], "192.0.2.2": [noData()] });
  const sleep = vi.fn(async (ms) => {
    clock += ms;
  });

  await expect(
    waitForStagingDns(hostname, {
      system: systemResolver(),
      createResolver,
      sleep,
      now: () => clock
    })
  ).rejects.toThrow("did not publish the staging hostname in 300 seconds");
  expect(sleep).toHaveBeenCalledTimes(STAGING_DNS_TIMEOUT_MS / STAGING_DNS_INTERVAL_MS);
});

it("refuses a hostname that is not directly below its zone, and asks only for the parent", async () => {
  const system = { resolveNs: vi.fn(async () => Promise.reject(noData())), resolve4: vi.fn() };
  await expect(
    waitForStagingDns("app.staging.example.test", {
      system,
      createResolver: vi.fn(),
      sleep: vi.fn()
    })
  ).rejects.toThrow("must be directly below its DNS zone");
  expect(system.resolveNs.mock.calls.flat()).toEqual(["staging.example.test"]);
});

it("refuses a hostname whose parent is a top-level domain without a DNS query", async () => {
  const system = { resolveNs: vi.fn(), resolve4: vi.fn() };
  await expect(
    waitForStagingDns("example.test", { system, createResolver: vi.fn(), sleep: vi.fn() })
  ).rejects.toThrow("must be directly below its DNS zone");
  expect(system.resolveNs).not.toHaveBeenCalled();
});

it("does not accept successful rounds that end after the time limit", async () => {
  let clock = 0;
  const slow = () => ({
    resolve4: vi.fn(async () => {
      // Each round takes 120 seconds, so the third successful round ends after the time limit.
      clock += STAGING_DNS_TIMEOUT_MS / 5;
      return ["203.0.113.7"];
    })
  });
  const sleep = vi.fn(async (ms) => {
    clock += ms;
  });

  await expect(
    waitForStagingDns(hostname, {
      system: systemResolver(),
      createResolver: vi.fn(slow),
      sleep,
      now: () => clock
    })
  ).rejects.toThrow("in 300 seconds");
  expect(sleep).toHaveBeenCalledTimes(STAGING_DNS_ROUNDS - 1);
});

it("refuses a zone when one of its nameservers has no IPv4 address", async () => {
  const system = systemResolver();
  system.resolve4.mockImplementation(async (name) => {
    if (name === "ns1.example.net") return ["192.0.2.1"];
    throw noData();
  });
  const createResolver = vi.fn();
  await expect(
    waitForStagingDns(hostname, { system, createResolver, sleep: vi.fn() })
  ).rejects.toThrow("has no IPv4 address");
  expect(createResolver).not.toHaveBeenCalled();
});

it("stops when the system resolver fails for a reason other than a missing record", async () => {
  const failure = Object.assign(new Error("server failure"), { code: "ESERVFAIL" });
  const system = { resolveNs: vi.fn(async () => Promise.reject(failure)), resolve4: vi.fn() };
  await expect(
    waitForStagingDns(hostname, { system, createResolver: vi.fn(), sleep: vi.fn() })
  ).rejects.toBe(failure);
});
