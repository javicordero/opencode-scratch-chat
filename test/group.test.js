"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { GROUP_NAME, createGroup, createNamer } = require("../src/group.js");

// ---- doubles ---------------------------------------------------------------------------------

const ROOT = "C:\\Users\\someone\\AppData\\Local\\Scratch-Chats";
const OTHER = "C:\\Users\\someone\\work\\demo";

function makeWorkspaces(ensured) {
    const calls = [];
    return {
        calls,
        ensureRoot: async () => {
            calls.push("ensureRoot");
            return typeof ensured === "function" ? ensured() : ensured;
        },
    };
}

function makeSdk(init) {
    const state = Object.assign(
        { projects: [], patches: [], listThrows: false, listError: undefined, patchError: undefined },
        init
    );
    const sdk = {
        listProjects: async () => {
            if (state.listThrows) throw new Error("list exploded");
            if (state.listError) return state.listError;
            return { ok: true, value: state.projects };
        },
        patchProject: async (id, patch) => {
            state.patches.push({ id: id, name: patch && patch.name });
            if (state.patchError) return state.patchError;
            return { ok: true, value: { id: id, name: patch && patch.name } };
        },
    };
    return { sdk, state };
}

function makeState(init) {
    const state = Object.assign({ renamed: [], marks: [], throwsList: false }, init);
    const port = {
        renamedProjectIds: () => {
            if (state.throwsList) throw new Error("store down");
            return state.renamed;
        },
        markRenamed: (id) => {
            state.marks.push(id);
            state.renamed.push(id);
        },
    };
    return { state: port, book: state };
}

function make(overrides) {
    const opts = overrides || {};
    const workspaces = makeWorkspaces(
        opts.ensured !== undefined ? opts.ensured : { ok: true, value: { root: ROOT, created: false, git: true } }
    );
    const sdk = makeSdk({
        projects: opts.projects || [],
        listThrows: opts.listThrows,
        listError: opts.listError,
        patchError: opts.patchError,
    });
    const state = makeState({ renamed: opts.renamed || [], throwsList: opts.bookThrows });
    const group = createGroup({ sdk: sdk.sdk, state: state.state, workspaces });
    return { group, clients: sdk.state, book: state.book, workspaces };
}

function project(overrides) {
    return Object.assign({ id: "prj-1", canonical: ROOT, name: "AppData" }, overrides);
}

function expectFail(result, code, detail) {
    assert.ok(result, "no Result returned");
    assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result));
    assert.strictEqual(result.code, code);
    if (detail !== undefined) {
        assert.strictEqual(result.detail, detail);
    }
}

// ---- ensureNamed -----------------------------------------------------------------------------

test("ensureNamed: a project already carrying the group name is left alone", async () => {
    const { group, clients, book } = make({ projects: [project({ name: GROUP_NAME })] });
    const result = await group.ensureNamed();
    assert.ok(result.ok, "expected ok, got " + JSON.stringify(result));
    assert.deepStrictEqual(result.value, { projectId: "prj-1", canonical: ROOT, renamed: false });
    assert.deepStrictEqual(clients.patches, []);
    assert.deepStrictEqual(book.marks, []);
});

test("ensureNamed: renames the root project once and records the id", async () => {
    const { group, clients, book, workspaces } = make({ projects: [project({ name: "AppData" })] });
    const result = await group.ensureNamed();
    assert.ok(result.ok, "expected ok, got " + JSON.stringify(result));
    assert.deepStrictEqual(result.value, { projectId: "prj-1", canonical: ROOT, renamed: true });
    assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }]);
    assert.deepStrictEqual(book.marks, ["prj-1"]);
    assert.deepStrictEqual(workspaces.calls, ["ensureRoot"], "the root is ensured before listing");
});

test("ensureNamed: an id recorded earlier is not renamed again, whatever its name now is", async () => {
    const { group, clients, book } = make({
        projects: [project({ name: "My own name" })],
        renamed: ["prj-1"],
    });
    const result = await group.ensureNamed();
    assert.ok(result.ok, "expected ok, got " + JSON.stringify(result));
    assert.strictEqual(result.value.renamed, false);
    assert.deepStrictEqual(clients.patches, [], "a user name was overwritten");
    assert.deepStrictEqual(book.marks, []);
});

test("ensureNamed: no project for the root is root.unavailable with its detail", async () => {
    const { group, clients } = make({ projects: [project({ id: "prj-2", canonical: OTHER })] });
    const result = await group.ensureNamed();
    expectFail(result, "root.unavailable", "no project for root yet");
    assert.deepStrictEqual(clients.patches, []);
});

test("ensureNamed: a failing project list is carried back as an http error", async () => {
    const { group, clients } = make({ listError: { ok: false, code: "http.error", detail: "500" } });
    const result = await group.ensureNamed();
    expectFail(result, "http.error", "500");
    assert.deepStrictEqual(clients.patches, []);
});

test("ensureNamed: a list that throws never escapes ensureNamed", async () => {
    const { group } = make({ listThrows: true });
    const result = await group.ensureNamed();
    expectFail(result, "http.error");
    assert.ok(String(result.detail).includes("list exploded"), "detail lost the message: " + result.detail);
});

test("ensureNamed: a failed rename is carried back and leaves no mark, so a retry happens", async () => {
    const { group, clients, book } = make({
        projects: [project({ name: "AppData" })],
        patchError: { ok: false, code: "http.error", detail: "403" },
    });
    const result = await group.ensureNamed();
    expectFail(result, "http.error", "403");
    assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }]);
    assert.deepStrictEqual(book.marks, [], "a failed rename was recorded as done");
});

test(
    "ensureNamed: the canonical comparison ignores case on Windows",
    { skip: process.platform !== "win32" },
    async () => {
        const upper = ROOT.toUpperCase();
        const { group, clients } = make({ projects: [project({ canonical: upper, name: "AppData" })] });
        const result = await group.ensureNamed();
        assert.ok(result.ok, "expected ok, got " + JSON.stringify(result));
        assert.strictEqual(result.value.projectId, "prj-1");
        assert.strictEqual(result.value.canonical, upper, "the server's own canonical text is reported");
        assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }]);
    }
);

test("ensureNamed: a matching project row with no id is an http error, not a rename", async () => {
    const broken = { id: "", canonical: ROOT, name: "AppData" };
    const { group, clients, book } = make({ projects: [broken] });
    const result = await group.ensureNamed();
    expectFail(result, "http.error", "project row has no id");
    assert.deepStrictEqual(clients.patches, []);
    assert.deepStrictEqual(book.marks, []);
});

test("ensureNamed: a broken bookkeeping store reads as nothing renamed", async () => {
    const { group, clients } = make({ projects: [project({ name: "AppData" })], bookThrows: true });
    const result = await group.ensureNamed();
    assert.ok(result.ok, "expected ok, got " + JSON.stringify(result));
    assert.strictEqual(result.value.renamed, true);
    assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }]);
});

// ---- the init.js retry scheduler --------------------------------------------------------------

// A task double that queues callbacks, so a test can fire a burst before any of them runs.
function makeSpawn() {
    const queue = [];
    return {
        spawn(fn) {
            queue.push(fn);
        },
        pending() {
            return queue.length;
        },
        async drain() {
            while (queue.length > 0) {
                const fn = queue.shift();
                await fn();
            }
        },
    };
}

function makeNamingGroup() {
    const calls = [];
    const results = [];
    return {
        calls,
        next(result) {
            results.push(result);
        },
        ensureNamed() {
            calls.push("ensureNamed");
            const result = results.shift();
            if (result instanceof Error) return Promise.reject(result);
            if (typeof result === "function") return result();
            return Promise.resolve(result);
        },
    };
}

test("createNamer: a burst of changes runs one attempt at a time", async () => {
    const spawn = makeSpawn();
    const group = makeNamingGroup();
    let release = null;
    group.next(() => new Promise((resolve) => { release = resolve; }));
    const namer = createNamer(group, spawn.spawn);

    namer.attempt();
    namer.attempt();
    assert.strictEqual(spawn.pending(), 1, "two tasks were scheduled");

    const draining = spawn.drain();
    assert.strictEqual(namer.running(), true);
    namer.attempt();
    assert.strictEqual(spawn.pending(), 0, "a task was scheduled while the first ran");

    release({ ok: true, value: { renamed: true } });
    await draining;
    assert.strictEqual(namer.running(), false);
    assert.strictEqual(group.calls.length, 1);
});

test("createNamer: a success stops later attempts", async () => {
    const spawn = makeSpawn();
    const group = makeNamingGroup();
    group.next({ ok: true, value: { renamed: true } });
    const namer = createNamer(group, spawn.spawn);

    namer.attempt();
    await spawn.drain();
    assert.strictEqual(namer.settled(), true);
    namer.attempt();
    assert.strictEqual(spawn.pending(), 0);
    assert.strictEqual(group.calls.length, 1);
});

test("createNamer: an id already marked in bookkeeping (ok, not renamed) also settles", async () => {
    const spawn = makeSpawn();
    const group = makeNamingGroup();
    group.next({ ok: true, value: { projectId: "prj-1", canonical: ROOT, renamed: false } });
    const namer = createNamer(group, spawn.spawn);

    namer.attempt();
    await spawn.drain();
    namer.attempt();
    assert.strictEqual(spawn.pending(), 0);
    assert.strictEqual(group.calls.length, 1);
});

test("createNamer: a failed attempt is retried by the next change", async () => {
    const spawn = makeSpawn();
    const group = makeNamingGroup();
    group.next({ ok: false, code: "root.unavailable", detail: "no project for root yet" });
    const namer = createNamer(group, spawn.spawn);

    namer.attempt();
    await spawn.drain();
    assert.strictEqual(namer.settled(), false);

    group.next({ ok: true, value: { renamed: true } });
    namer.attempt();
    await spawn.drain();
    assert.strictEqual(group.calls.length, 2);
    assert.strictEqual(namer.settled(), true);
});

test("createNamer: an attempt that throws is contained and stays retryable", async () => {
    const spawn = makeSpawn();
    const group = makeNamingGroup();
    group.next(new Error("boom"));
    const namer = createNamer(group, spawn.spawn);

    namer.attempt();
    await spawn.drain();
    assert.strictEqual(namer.running(), false);
    assert.strictEqual(namer.settled(), false);

    group.next({ ok: true, value: { renamed: true } });
    namer.attempt();
    await spawn.drain();
    assert.strictEqual(group.calls.length, 2);
});

test("createNamer: a host that refuses the task leaves the next change able to retry", async () => {
    const group = makeNamingGroup();
    const queued = [];
    let refuse = true;
    const spawn = (fn) => {
        if (refuse) {
            refuse = false;
            throw new Error("no task");
        }
        queued.push(fn);
    };
    const namer = createNamer(group, spawn);

    namer.attempt();
    assert.strictEqual(namer.running(), false);
    group.next({ ok: true, value: { renamed: true } });
    namer.attempt();
    assert.strictEqual(queued.length, 1);
});

test("session changes only read the list while waiting for a retry", async () => {
    const spawn = makeSpawn();
    const group = makeNamingGroup();
    group.next({ ok: false });
    group.next({ ok: true });
    const namer = createNamer(group, spawn.spawn);
    let reads = 0;
    const sessions = { List: () => (++reads === 1 ? [] : [{}]) };
    namer.attempt();
    namer.onSessionsChanged(sessions);
    await spawn.drain();
    assert.equal(reads, 0);
    namer.onSessionsChanged(sessions);
    assert.equal(spawn.pending(), 0);
    namer.onSessionsChanged(sessions);
    await spawn.drain();
    namer.onSessionsChanged(sessions);
    assert.equal(reads, 2);
    assert.equal(group.calls.length, 2);
});
