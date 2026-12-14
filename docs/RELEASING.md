# Releasing Scratch Chat

How a version reaches `main` and the GitHub release the plugin checks and installs. The update
check reads `package.json` from `main`; the row downloads the fixed zip and its `SHA256SUMS`
from the newest non-prerelease release. Version, tag and manifest come from one commit; the
archives are built from that clean tree, since `dist/` is ignored by git.

## Before tagging

1. Set the same version in `plugin.toml`, `package.json`, `src/updates.js`
   (`LOCAL_VERSION`) and `package-lock.json` (its root `version` and
   `packages[""].version`). `test/updates.test.js` fails while the first three differ;
   `npm ci` does not compare these versions, so it cannot detect an outdated lock.
2. Add the `[<version>]` entry to `CHANGELOG.md`.
3. Run `npm ci && npm run check`, plus the headless validation in
   [COMPATIBILITY.md](COMPATIBILITY.md) when the host contract changed.
4. Commit and push to `main` (no tag yet).

## Build the three release files

```sh
python3 scripts/pack.py --fixed-name
```

This writes, from the same file tree and with the same deterministic zip:

| File | Name | Purpose |
|---|---|---|
| Versioned | `dist/scratch-chat-<version>.zip` | The release page's normal download and archive |
| Fixed | `dist/scratch-chat.zip` | Exactly the URL the plugin opens: `releases/latest/download/scratch-chat.zip` |
| Checksums | `dist/SHA256SUMS` | `hash  name` for both zips, checked by the plugin before installing |

The fixed file is a byte copy of the versioned archive, never a second build. `SHA256SUMS` is
written in the format `sha256sum -c` reads, with the name of each file only (no path), so the
plugin can find the `scratch-chat.zip` line. `pack.py` already verifies the archive by default
(listing, `plugin.toml` version/contract, exact install set) and refuses a fixed copy whose hash
differs.

The install payload includes `scripts/install.sh` and `scripts/install.ps1`; the in-app updater
extracts the zip and runs the Linux script from that extraction, so both must stay in the install
set.

`scripts/pack.ps1` builds and validates the Windows archive; copy its output to
`scratch-chat.zip` and produce `SHA256SUMS` with `sha256sum` when packing from PowerShell. Do not
rename or omit the fixed asset or the checksums file.

## Publish

1. Create tag `v<version>` on the commit that carries that version.
2. Create the GitHub release for that tag and upload **all three** files with their exact names:
   `scratch-chat-<version>.zip`, `scratch-chat.zip` and `SHA256SUMS`.
3. Leave the release as the latest (not a pre-release) so `releases/latest` resolves to it.

Upload the three files by exact path. Never pass a glob over `dist/`: it can hold archives from
earlier versions and would upload the wrong asset.

The order matters while upgrading: `package.json` on `main` makes the plugin say a version is
available, and the latest release provides the zip, checksums and notes. Publish the release in the
same pass as the push.

The plugin cannot restart or close OpenCode; the host exposes no public API for that and the plugin
does not simulate it. After installing, the user restarts OpenCode (Restart menu, or close and
reopen it) and approves the trust prompt / selects Enable.

## Verify

```sh
# The version the plugin compares against.
curl -sS https://raw.githubusercontent.com/javicordero/opencode-scratch-chat/main/package.json

# The fixed assets: 302 to releases/download/v<version>/..., then 200.
curl -sSI https://github.com/javicordero/opencode-scratch-chat/releases/latest/download/scratch-chat.zip
curl -sSI https://github.com/javicordero/opencode-scratch-chat/releases/latest/download/SHA256SUMS

# The local files match their published hashes.
cd dist && sha256sum -c SHA256SUMS
```

A 404 after the 302 means the latest release is missing the fixed asset or the checksums file:
upload both before announcing the version.
