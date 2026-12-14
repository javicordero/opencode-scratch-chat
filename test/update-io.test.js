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
            if (spec.program === "chmod") {
                return {
                    ok: !settings.chmodFails,
                    code: settings.chmodFails ? 1 : 0,
                    stdout: "",
                    stderr: settings.chmodFails ? "denied" : "",
                };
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

test("restore aborts before rm -rf when the tree cannot be made writable", async function () {
    const target = "/data/plugin-data/scratch-chat/backups/2.2.0-1000";
    const { io, calls } = makeIo({ chmodFails: true });
    const result = await io.restore(PLUGIN_DIR, target);
    assert.strictEqual(result.ok, false);
    assert.ok(!calls.some((spec) => spec.program === "bash" && spec.args[1] === 'rm -rf "$1"'));
    assert.ok(!calls.some((spec) => spec.program === "cp"));
});

test("restore makes the tree writable before removing it", async function () {
    const target = "/data/plugin-data/scratch-chat/backups/2.2.0-1000";
    const { io, calls } = makeIo();
    const result = await io.restore(PLUGIN_DIR, target);
    assert.strictEqual(result.ok, true);
    const chmod = calls.findIndex((spec) => spec.program === "chmod");
    const remove = calls.findIndex((spec) => spec.program === "bash" && spec.args[1] === 'rm -rf "$1"');
    const copy = calls.findIndex((spec) => spec.program === "cp");
    assert.ok(chmod !== -1);
    assert.ok(chmod < remove);
    assert.ok(remove < copy);
    assert.deepStrictEqual(calls[chmod].args, ["-R", "u+rwX", PLUGIN_DIR]);
});

// A real 555 folder with a 444 plugin.toml: rm -rf deletes the writable subtrees and then fails,
// leaving the plugin unusable. restore must chmod first and still restore every file and mode.
test(
    "restore recovers a read-only plugin folder (real filesystem, linux)",
    { skip: process.platform !== "linux" },
    async function () {
        const fs = require("node:fs");
        const os = require("node:os");
        const path = require("node:path");
        const { execFile } = require("node:child_process");

        const root = fs.mkdtempSync(path.join(os.tmpdir(), "scratch-chat-update-io-"));
        const plugin = path.join(root, "plugins", "scratch-chat");
        const backup = path.join(root, "backups", "2.2.0-1000");
        const toml = 'id = "scratch-chat"\nversion = "2.1.0"\n';
        const source = "module.exports = 1;\n";
        const locale = '{"a":"b"}\n';

        function writeTree(target) {
            fs.mkdirSync(path.join(target, "src"), { recursive: true });
            fs.mkdirSync(path.join(target, "locales"), { recursive: true });
            fs.writeFileSync(path.join(target, "src", "a.js"), source);
            fs.writeFileSync(path.join(target, "locales", "en.json"), locale);
            fs.writeFileSync(path.join(target, "plugin.toml"), toml);
        }
        writeTree(plugin);
        fs.cpSync(plugin, backup, { recursive: true });
        fs.chmodSync(path.join(plugin, "plugin.toml"), 0o444);
        fs.chmodSync(plugin, 0o555);
        fs.chmodSync(path.join(backup, "plugin.toml"), 0o444);
        fs.chmodSync(backup, 0o555);

        const Process = {
            RunAsync: async function (spec) {
                const options = { encoding: "utf8", timeout: (spec.timeout || 30) * 1000 };
                if (spec.cwd) {
                    options.cwd = spec.cwd;
                }
                try {
                    const result = await new Promise(function (resolve, reject) {
                        const child = execFile(
                            spec.program,
                            spec.args || [],
                            options,
                            function (error, stdout, stderr) {
                                if (error) {
                                    reject(Object.assign(error, { stdout: stdout, stderr: stderr }));
                                } else {
                                    resolve({ stdout: stdout, stderr: stderr });
                                }
                            }
                        );
                        if (typeof spec.stdin === "string") {
                            child.stdin.end(spec.stdin);
                        }
                    });
                    return { ok: true, code: 0, stdout: result.stdout, stderr: result.stderr, timedOut: false };
                } catch (e) {
                    return {
                        ok: false,
                        code: typeof e.code === "number" ? e.code : 1,
                        stdout: e.stdout || "",
                        stderr: e.stderr || "",
                        timedOut: Boolean(e.killed),
                    };
                }
            },
        };
        const App = {
            PluginDataDir: function () {
                return root;
            },
            TempDir: function () {
                return root;
            },
        };
        const io = createUpdateIo({ Process: Process, App: App });
        try {
            const result = await io.restore(plugin, backup);
            assert.strictEqual(result.ok, true);
            assert.strictEqual(fs.readFileSync(path.join(plugin, "src", "a.js"), "utf8"), source);
            assert.strictEqual(fs.readFileSync(path.join(plugin, "locales", "en.json"), "utf8"), locale);
            assert.strictEqual(fs.readFileSync(path.join(plugin, "plugin.toml"), "utf8"), toml);
            assert.strictEqual(fs.statSync(path.join(plugin, "plugin.toml")).mode & 0o777, 0o444);
            assert.strictEqual(fs.statSync(plugin).mode & 0o777, 0o555);
        } finally {
            try {
                await Process.RunAsync({ program: "chmod", args: ["-R", "u+rwX", root], timeout: 30 });
            } catch (e) {
                // The cleanup still tries to remove the tree below.
            }
            fs.rmSync(root, { recursive: true, force: true });
        }
    }
);
