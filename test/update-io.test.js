"use strict";

// The Process side of the updater: backup naming/collision and temp isolation. No real file work.

const assert = require("node:assert/strict");
const test = require("node:test");

const { createUpdateIo } = require("../src/update-io.js");

const PLUGIN = "/data/plugin-data/scratch-chat";
const PLUGIN_DIR = "/data/plugins/scratch-chat";
const TEMP = "/tmp/plugin-temp";

function makeIo(options) {
    const settings = Object.assign({ existing: [], missingTools: "", temp: TEMP }, options || {});
    const calls = [];
    const Process = {
        RunAsync: async function (spec) {
            calls.push(spec);
            const args = spec.args || [];
            if (spec.program === "bash" && args[1] === 'test -d "$1"') {
                return { ok: settings.existing.indexOf(args[3]) !== -1, code: 0, stdout: "", stderr: "" };
            }
            if (spec.program === "bash" && typeof args[1] === "string" && args[1].indexOf("command -v") !== -1) {
                return { ok: true, code: 0, stdout: settings.missingTools, stderr: "" };
            }
            if (spec.program === "mkdir") {
                return { ok: true, code: 0, stdout: "", stderr: "" };
            }
            if (spec.program === "cp") {
                settings.existing.push(args[2]);
                return { ok: true, code: 0, stdout: "", stderr: "" };
            }
            if (spec.program === "bash" && args[1] === 'rm -rf "$1"') {
                return { ok: true, code: 0, stdout: "", stderr: "" };
            }
            return { ok: false, code: 1, stdout: "", stderr: "unexpected" };
        },
    };
    const App = {
        PluginDataDir: function () {
            return PLUGIN;
        },
        TempDir: function () {
            return settings.temp;
        },
    };
    return { io: createUpdateIo({ Process: Process, App: App }), calls: calls };
}

test("uniqueBackupPath skips an existing destination with -2", async function () {
    const { io } = makeIo();
    const base = io.backupPath("2.2.0", 1000);
    const built = makeIo({ existing: [base] });
    const found = await built.io.uniqueBackupPath("2.2.0", 1000);
    assert.strictEqual(found.ok, true);
    assert.strictEqual(found.value, base + "-2");
});

test("backup refuses an existing destination and never runs cp", async function () {
    const base = "/data/plugin-data/scratch-chat/backups/2.2.0-1000";
    const { io, calls } = makeIo({ existing: [base] });
    const result = await io.backup(PLUGIN_DIR, base);
    assert.strictEqual(result.ok, false);
    assert.ok(!calls.some((spec) => spec.program === "cp"));
});

test("backup copies into a free destination without nesting", async function () {
    const target = "/data/plugin-data/scratch-chat/backups/2.2.0-1000";
    const { io, calls } = makeIo();
    const result = await io.backup(PLUGIN_DIR, target);
    assert.strictEqual(result.ok, true);
    const cp = calls.find((spec) => spec.program === "cp");
    assert.ok(cp);
    assert.deepStrictEqual(cp.args, ["-a", PLUGIN_DIR, target]);
});

test("prepareTemp uses one versioned subfolder per run", async function () {
    const { io } = makeIo();
    const first = await io.prepareTemp("2.2.0");
    const second = await io.prepareTemp("2.2.0");
    assert.strictEqual(first.ok, true);
    assert.strictEqual(second.ok, true);
    assert.ok(first.value.root.indexOf("/tmp/plugin-temp/update/2.2.0-") === 0);
    assert.ok(second.value.root.indexOf("/tmp/plugin-temp/update/2.2.0-") === 0);
    assert.notStrictEqual(first.value.root, second.value.root);
});

test("checkTools reports the missing tools", async function () {
    const { io } = makeIo({ missingTools: "unzip\nfind\n" });
    const result = await io.checkTools();
    assert.deepStrictEqual(result, { ok: true, value: ["unzip", "find"] });
});
