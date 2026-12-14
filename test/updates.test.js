"use strict";

// The update check: the version constant must match the manifest and the package, the GET is
// exactly one bounded request, and every failure stays a neutral code. No host: a fake Http.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const {
    DOWNLOAD_URL,
    LOCAL_VERSION,
    MAX_BODY_BYTES,
    PACKAGE_URL,
    RELEASES_URL,
    RELEASE_TAG_BASE,
    SUMS_URL,
    TIMEOUT_SECONDS,
    availableLinks,
    checkLatest,
    compareVersions,
    isNewer,
    parseVersion,
    releaseNotesUrl,
    utf8Length,
} = require("../src/updates.js");

const root = path.join(__dirname, "..");

function httpWith(answer, calls) {
    return {
        FetchAsync: async function (request) {
            if (calls) {
                calls.push(request);
            }
            if (answer instanceof Error) {
                throw answer;
            }
            return answer;
        },
    };
}

function body(version) {
    return JSON.stringify({ name: "opencode-scratch-chat", version: version, private: true });
}

// --- the version constant --------------------------------------------------

test("the local version matches plugin.toml and package.json", function () {
    const manifest = fs.readFileSync(path.join(root, "plugin.toml"), "utf8");
    const declared = /^\s*version\s*=\s*"([^"]+)"/m.exec(manifest);
    assert.ok(declared, "plugin.toml declares a version");
    assert.strictEqual(LOCAL_VERSION, declared[1]);

    const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    assert.strictEqual(LOCAL_VERSION, packageJson.version);
});

test("plugin.toml declares the network capability Http requires", function () {
    const manifest = fs.readFileSync(path.join(root, "plugin.toml"), "utf8");
    const declared = /^\s*capabilities\s*=\s*\[([^\]]*)\]/m.exec(manifest);
    assert.ok(declared, "plugin.toml declares capabilities");
    assert.ok(/"network"/.test(declared[1]), "network is declared: " + declared[1]);
    assert.ok(/"process"/.test(declared[1]), "process is still declared");
    assert.ok(/"server-write"/.test(declared[1]), "server-write is still declared");
});

// --- semver ----------------------------------------------------------------

test("parseVersion reads the three numeric parts", function () {
    assert.deepStrictEqual(parseVersion("2.1.0"), { major: 2, minor: 1, patch: 0, prerelease: false });
    assert.deepStrictEqual(parseVersion(" 10.20.30 "), { major: 10, minor: 20, patch: 30, prerelease: false });
    assert.strictEqual(parseVersion("2.1.0-beta.1").prerelease, true);
    assert.strictEqual(parseVersion("2.1.0+build.7").prerelease, false);
});

test("parseVersion rejects anything that is not three numeric parts", function () {
    for (const text of ["", "2", "2.1", "2.1.0.4", "two.one.zero", "v2.1.0", "2.1.x", null, undefined, 210]) {
        assert.strictEqual(parseVersion(text), null, String(text));
    }
});

test("compareVersions orders major, then minor, then patch", function () {
    assert.strictEqual(compareVersions("2.1.0", "2.1.0"), 0);
    assert.strictEqual(compareVersions("2.1.1", "2.1.0"), 1);
    assert.strictEqual(compareVersions("2.0.9", "2.1.0"), -1);
    assert.strictEqual(compareVersions("3.0.0", "2.9.9"), 1);
    assert.strictEqual(compareVersions("2.10.0", "2.9.0"), 1);
    assert.strictEqual(compareVersions("nope", "2.1.0"), null);
});

test("isNewer ignores a remote pre-release and any unreadable version", function () {
    assert.strictEqual(isNewer("2.1.1", "2.1.0"), true);
    assert.strictEqual(isNewer("2.1.0", "2.1.0"), false);
    assert.strictEqual(isNewer("2.0.0", "2.1.0"), false);
    assert.strictEqual(isNewer("2.2.0-beta.1", "2.1.0"), false);
    assert.strictEqual(isNewer("2.2.0-rc.1+build", "2.1.0"), false);
    assert.strictEqual(isNewer("", "2.1.0"), false);
    assert.strictEqual(isNewer("2.1.0", "not-a-version"), false);
});

test("utf8Length counts bytes, not UTF-16 code units", function () {
    assert.strictEqual(utf8Length("abc"), 3);
    assert.strictEqual(utf8Length("é"), 2);
    assert.strictEqual(utf8Length("€"), 3);
    assert.strictEqual(utf8Length("😀"), 4);
    assert.strictEqual(utf8Length(""), 0);
});

// --- the request -----------------------------------------------------------

test("checkLatest sends exactly one bounded text GET", async function () {
    const calls = [];
    const res = await checkLatest(httpWith({ ok: true, status: 200, text: body("2.2.0") }, calls));
    assert.deepStrictEqual(calls, [
        {
            url: PACKAGE_URL,
            method: "GET",
            timeout: TIMEOUT_SECONDS,
            responseType: "text",
        },
    ]);
    assert.strictEqual(TIMEOUT_SECONDS, 5);
    assert.strictEqual(PACKAGE_URL, "https://raw.githubusercontent.com/javicordero/opencode-scratch-chat/main/package.json");
    assert.strictEqual(RELEASES_URL, "https://github.com/javicordero/opencode-scratch-chat/releases/latest");
    assert.deepStrictEqual(res, { ok: true, value: { version: "2.2.0", available: true } });
});

// --- the links the settings row offers -------------------------------------

test("the download link is the fixed latest asset, never a versioned path", function () {
    assert.strictEqual(
        DOWNLOAD_URL,
        "https://github.com/javicordero/opencode-scratch-chat/releases/latest/download/scratch-chat.zip"
    );
    assert.ok(!/\/download\/v?\d/.test(DOWNLOAD_URL), "no version after /download/");
    assert.ok(!/scratch-chat-\d/.test(DOWNLOAD_URL), "no version in the file name");
    assert.strictEqual(
        SUMS_URL,
        "https://github.com/javicordero/opencode-scratch-chat/releases/latest/download/SHA256SUMS"
    );
    assert.ok(!/\/download\/v?\d/.test(SUMS_URL), "no version after /download/");
});

test("releaseNotesUrl points at the version tag when it is known", function () {
    assert.strictEqual(RELEASE_TAG_BASE, "https://github.com/javicordero/opencode-scratch-chat/releases/tag/v");
    assert.strictEqual(releaseNotesUrl("2.2.0"), RELEASE_TAG_BASE + "2.2.0");
    assert.strictEqual(releaseNotesUrl(" 2.2.0 "), RELEASE_TAG_BASE + "2.2.0");
    assert.strictEqual(releaseNotesUrl("2.2.0-beta.1"), RELEASE_TAG_BASE + "2.2.0-beta.1");
    assert.strictEqual(releaseNotesUrl(""), RELEASES_URL);
    assert.strictEqual(releaseNotesUrl("main"), RELEASES_URL);
    assert.strictEqual(releaseNotesUrl(null), RELEASES_URL);
});

test("availableLinks offers download and notes only for an available result", function () {
    assert.deepStrictEqual(availableLinks({ kind: "available", version: "2.2.0" }), {
        version: "2.2.0",
        download: DOWNLOAD_URL,
        notes: RELEASE_TAG_BASE + "2.2.0",
    });
    for (const result of [
        { kind: "latest", version: "2.1.0" },
        { kind: "failed" },
        { kind: "idle" },
        null,
        undefined,
        "available",
        { version: "2.2.0" },
    ]) {
        assert.strictEqual(availableLinks(result), null, String(result));
    }
});

test("availableLinks falls back to the latest release page without a readable version", function () {
    assert.deepStrictEqual(availableLinks({ kind: "available", version: "" }), {
        version: "",
        download: DOWNLOAD_URL,
        notes: RELEASES_URL,
    });
    assert.deepStrictEqual(availableLinks({ kind: "available", version: "main" }), {
        version: "main",
        download: DOWNLOAD_URL,
        notes: RELEASES_URL,
    });
});

test("checkLatest answers the same version as not available", async function () {
    const res = await checkLatest(httpWith({ ok: true, status: 200, text: body("2.1.0") }));
    assert.deepStrictEqual(res, { ok: true, value: { version: "2.1.0", available: false } });
});

test("checkLatest answers an older published version as not available", async function () {
    const res = await checkLatest(httpWith({ ok: true, status: 200, text: body("2.0.9") }));
    assert.deepStrictEqual(res, { ok: true, value: { version: "2.0.9", available: false } });
});

test("checkLatest never offers a pre-release", async function () {
    const res = await checkLatest(httpWith({ ok: true, status: 200, text: body("2.2.0-beta.1") }));
    assert.deepStrictEqual(res, { ok: true, value: { version: "2.2.0-beta.1", available: false } });
});

// --- every failure is the same neutral code --------------------------------

test("checkLatest fails on a non-2xx answer", async function () {
    const res = await checkLatest(httpWith({ ok: false, status: 404, text: body("2.2.0") }));
    assert.deepStrictEqual(res, { ok: false, code: "update.failed", detail: "" });
});

test("checkLatest fails when no response arrives", async function () {
    const res = await checkLatest(httpWith(undefined));
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.code, "update.failed");
});

test("checkLatest fails when the request throws (offline, timeout)", async function () {
    const res = await checkLatest(httpWith(new Error("network")));
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.code, "update.failed");
});

test("checkLatest fails on an empty or oversized body", async function () {
    let res = await checkLatest(httpWith({ ok: true, status: 200, text: "" }));
    assert.strictEqual(res.ok, false);

    res = await checkLatest(httpWith({ ok: true, status: 200, text: "x".repeat(MAX_BODY_BYTES + 1) }));
    assert.strictEqual(res.ok, false);

    // Fewer characters than the cap, more bytes: the cap is in bytes.
    const multibyte = "é".repeat(Math.ceil(MAX_BODY_BYTES / 2) + 1);
    assert.ok(multibyte.length <= MAX_BODY_BYTES);
    assert.ok(utf8Length(multibyte) > MAX_BODY_BYTES);
    res = await checkLatest(httpWith({ ok: true, status: 200, text: multibyte }));
    assert.strictEqual(res.ok, false);
});

test("checkLatest fails on a body that is not JSON", async function () {
    const res = await checkLatest(httpWith({ ok: true, status: 200, text: "not json" }));
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.code, "update.failed");
});

test("checkLatest fails when the JSON carries no usable version", async function () {
    for (const text of ["{}", '{"version":210}', '{"version":"main"}', "[]", "null"]) {
        const res = await checkLatest(httpWith({ ok: true, status: 200, text: text }));
        assert.strictEqual(res.ok, false, text);
    }
});
