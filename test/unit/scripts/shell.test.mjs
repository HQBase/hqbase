import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { releaseInspectionSql } from "../../../scripts/hqbase/recovery-verification.mjs";
import { afterDeploySchemaSql } from "../../../scripts/release/after-deploy-state.mjs";
import { oneLineSql, spawnProcess } from "../../../scripts/shell.mjs";

// The child prints back exactly what it received, so the assertions compare real argv rather
// than an intermediate quoting representation.
// `--` stops Node from claiming arguments such as `--config` as its own options.
const echoArgv = ["-e", "console.log(JSON.stringify(process.argv.slice(1)))", "--"];

function childArgv(args) {
  const result = spawnProcess(process.execPath, [...echoArgv, ...args], { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`child exited with ${result.status}: ${result.stderr.trim()}`);
  }
  return JSON.parse(result.stdout);
}

describe("child process arguments", () => {
  it("delivers ordinary arguments unchanged", () => {
    const args = ["exec", "wrangler", "d1", "create", "hqbase-qa"];

    expect(childArgv(args)).toEqual(args);
  });

  it("delivers arguments containing whitespace unchanged", () => {
    const args = ["--config", "C:\\Program Files\\repo\\wrangler.jsonc"];

    expect(childArgv(args)).toEqual(args);
  });

  it("delivers arguments containing shell metacharacters unchanged", () => {
    const args = ["a&b", "c|d", "e>f", "g^h", "(i)"];

    expect(childArgv(args)).toEqual(args);
  });

  it("does not expand environment variable syntax inside arguments", () => {
    const args = ["literal %USERNAME% here", "$HOME stays literal"];

    expect(childArgv(args)).toEqual(args);
  });

  it("delivers SQL containing quotes and wildcards unchanged", () => {
    const args = [
      "--command",
      "UPDATE release_state SET installed_version = '1.0.1' WHERE singleton = 1",
      "--command",
      "SELECT * FROM mailboxes WHERE address LIKE '%@example.com'"
    ];

    expect(childArgv(args)).toEqual(args);
  });
});

describe("one-line SQL", () => {
  it("joins the lines of D1 command text with single spaces", () => {
    expect(oneLineSql("SELECT a,\n    b\r\n  FROM t\n  WHERE c = 'x  y'")).toBe(
      "SELECT a, b FROM t WHERE c = 'x  y'"
    );
    expect(oneLineSql("SELECT 1")).toBe("SELECT 1");
  });

  it("keeps the multi-line updater SQL valid on one line", () => {
    for (const sql of [afterDeploySchemaSql, releaseInspectionSql]) {
      expect(sql).toMatch(/\n/);
      // A `--` comment would hide the rest of the statement after the lines are joined.
      expect(sql).not.toMatch(/--/);
      expect(oneLineSql(sql)).not.toMatch(/[\r\n]/);
    }
  });
});

// On Windows, `pnpm` is often a global batch file outside `node_modules/.bin`. cmd.exe reads the
// arguments of such a file a second time when the file forwards them with `%*`.
describe.runIf(process.platform === "win32")("batch file arguments", () => {
  function withBatchFile(use) {
    const directory = mkdtempSync(join(tmpdir(), "hqbase-batch-"));
    try {
      const batch = join(directory, "echo-args.cmd");
      writeFileSync(
        batch,
        `@"${process.execPath}" -e "console.log(JSON.stringify(process.argv.slice(1)))" -- %*\r\n`
      );
      return use(batch);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  function batchArgv(args) {
    return withBatchFile((batch) => {
      const result = spawnProcess(batch, args, { encoding: "utf8" });
      if (result.error) throw result.error;
      if (result.status !== 0) {
        throw new Error(`batch file exited with ${result.status}: ${result.stderr.trim()}`);
      }
      return JSON.parse(result.stdout);
    });
  }

  it("delivers updater arguments to the batch file unchanged", () => {
    const args = [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "DB",
      "--command",
      "UPDATE release_state SET installed_version = '1.4.7', updated_at = datetime('now') WHERE singleton = 1",
      "--command",
      `SELECT 'foreign-key:drafts.' || "from" || '->' || "table" AS item FROM pragma_foreign_key_list('drafts') WHERE "from" IN ('user_id', 'principal_id')`,
      "--command",
      "SELECT hostname FROM workspace_hosts WHERE hostname LIKE '%.example.com'",
      "--config",
      "C:\\Program Files\\repo\\wrangler.jsonc",
      "--var",
      "HQBASE_WORKER_NAME:hqbase-qa",
      "literal %USERNAME% here",
      "a&b",
      "c|d",
      "e>f",
      "g^h",
      "(i)",
      // An unpaired quote ends cmd.exe quoting on its second read (GHSA-ghv9-86vm-4v8m).
      '" & echo injected & "'
    ];

    expect(batchArgv(args)).toEqual(args);
  });

  it("delivers the multi-line updater SQL on one line unchanged", () => {
    const args = [
      "--command",
      oneLineSql(afterDeploySchemaSql),
      "--command",
      oneLineSql(releaseInspectionSql)
    ];

    expect(batchArgv(args)).toEqual(args);
  });

  it("refuses a line break, which cmd.exe cannot carry", () => {
    withBatchFile((batch) => {
      expect(() => spawnProcess(batch, ["SELECT 1\nFROM t"], { encoding: "utf8" })).toThrow(
        TypeError
      );
    });
  });
});
