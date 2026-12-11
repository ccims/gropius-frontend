#!/usr/bin/env node
//
// Runs the unit tests of the sync utilities (src/util/sync/__tests__/*.test.ts).
//
// The repository has no test runner, so the test files are bundled with esbuild (a dev dependency of vite) and run with
// node:test. Afterwards the mapping presets the tests produced are checked with an independent JSON Schema validator
// (python3 with the jsonschema package) if one is installed, against src/util/sync/schema/sync-mapping.schema.json.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const testDir = join(root, "src/util/sync/__tests__");
const entryPoints = readdirSync(testDir)
    .filter((name) => name.endsWith(".test.ts"))
    .map((name) => join(testDir, name));
const out = mkdtempSync(join(tmpdir(), "gropius-sync-tests-"));

let status = 1;
try {
    await build({
        entryPoints,
        outdir: out,
        bundle: true,
        platform: "node",
        format: "esm",
        target: "node22",
        packages: "external",
        alias: { "@": join(root, "src") },
        logLevel: "warning"
    });
    const env = { ...process.env, SYNC_TEST_FIXTURES: join(testDir, "fixtures"), SYNC_TEST_OUT: join(out, "out") };
    const files = readdirSync(out)
        .filter((name) => name.endsWith(".js"))
        .map((name) => join(out, name));
    status = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit", env }).status ?? 1;

    const presets = join(out, "out", "presets.json");
    if (status == 0 && existsSync(presets)) {
        const check = [
            "import json, sys",
            "from jsonschema import Draft202012Validator",
            "schema = json.load(open(sys.argv[1]))",
            "presets = json.load(open(sys.argv[2]))",
            "validator = Draft202012Validator(schema)",
            "bad = [(k, e.message) for k, v in presets.items() for e in validator.iter_errors(v)]",
            "print('\\n'.join(f'{k}: {m}' for k, m in bad) or f'{len(presets)} preset profiles valid (python jsonschema)')",
            "sys.exit(1 if bad else 0)"
        ].join("\n");
        const available = spawnSync("python3", ["-I", "-c", "import jsonschema"], { stdio: "ignore" });
        if (available.error != undefined || available.status != 0) {
            console.log("Skipped the independent JSON Schema check of the presets (python3 jsonschema not available)");
        } else {
            const schema = join(root, "src/util/sync/schema/sync-mapping.schema.json");
            status = spawnSync("python3", ["-I", "-c", check, schema, presets], { stdio: "inherit" }).status ?? 1;
        }
    }
} finally {
    rmSync(out, { recursive: true, force: true });
}
process.exit(status);
