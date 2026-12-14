#!/usr/bin/env python3
"""Builds the redistributable archive for Scratch Chat.

Writes dist/scratch-chat-<version>.zip with the same install set as scripts/pack.ps1:
plugin.toml, init.js, app.js, src/, locales/, icons/ when present, LICENSE, README.md,
README.es.md, scripts/install.ps1 and scripts/install.sh. test/, docs/, types/, the other
scripts (pack, validate, uninstall), dist/, node_modules and screenshots are never
included.

Every entry lives at the archive root, in ASCII-ordinal order, with a fixed timestamp
and mode, so the same tree produces the same archive. The archive is verified by default:
the listing is printed, plugin.toml inside must match the source contract and version,
and the entry set must be exactly the install set. The PowerShell harness
(scripts/validate.ps1) is not run here; run it on Windows after packing.

A release publishes three files: the versioned archive, scratch-chat.zip (the fixed name
the plugin's update check downloads from releases/latest), and SHA256SUMS with both hashes.
Pass --fixed-name to write all three beside each other; the fixed file is a byte copy of the
versioned one, and SHA256SUMS is written in the format `sha256sum -c` reads.

Usage: scripts/pack.py [--source DIR] [--output ZIP] [--skip-verify] [--fixed-name]

  --source DIR   Repository root. Defaults to the parent folder of this script.
  --output ZIP   Archive path. Defaults to <source>/dist/scratch-chat-<version>.zip.
  --skip-verify  Only build: do not list or check the archive.
  --fixed-name   Also write scratch-chat.zip and SHA256SUMS beside the archive.
"""

import argparse
import hashlib
import os
import re
import shutil
import sys
import zipfile
from pathlib import Path

FIXED_TIME = (1980, 1, 1, 0, 0, 0)
FILE_MODE = 0o644 << 16
REQUIRED_DIRS = ("src", "locales")
OPTIONAL_DIRS = ("icons",)
FIXED_FILES = (
    "plugin.toml",
    "init.js",
    "app.js",
    "LICENSE",
    "README.md",
    "README.es.md",
    "scripts/install.ps1",
    "scripts/install.sh",
)


def say(message=""):
    print(message, flush=True)


def warn(message):
    print("  warning: " + message, file=sys.stderr, flush=True)


def die(message):
    print("error: " + message, file=sys.stderr, flush=True)
    sys.exit(1)


def manifest_value(text, key):
    match = re.search(r'(?m)^\s*' + re.escape(key) + r'\s*=\s*"([^"]+)"', text)
    return match.group(1) if match else None


def tree_files(root, directory):
    """Files under directory, recursively. Links are skipped, never followed."""
    found = []
    for current, dirnames, filenames in os.walk(root / directory, followlinks=False):
        dirnames.sort()
        for name in sorted(filenames):
            path = Path(current) / name
            if path.is_symlink():
                warn("skipping link " + str(path))
                continue
            if path.is_file():
                found.append(path.relative_to(root).as_posix())
        for name in dirnames:
            if (Path(current) / name).is_symlink():
                warn("skipping link " + str(Path(current) / name))
    return found


def install_set(source):
    for directory in REQUIRED_DIRS:
        if not (source / directory).is_dir():
            die("missing folder " + str(source / directory))

    names = list(FIXED_FILES)
    for directory in REQUIRED_DIRS + OPTIONAL_DIRS:
        if (source / directory).is_dir():
            names.extend(tree_files(source, directory))

    for name in names:
        path = source / name
        if not path.is_file():
            die("missing file " + str(path) + "; nothing was packed.")
    return sorted(names)


def write_zip(source, output, names):
    output.parent.mkdir(parents=True, exist_ok=True)
    if output.exists():
        output.unlink()

    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for name in names:
            info = zipfile.ZipInfo(name, date_time=FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = FILE_MODE
            archive.writestr(info, (source / name).read_bytes())


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify(source, output, expected, version, contract):
    say("Verify - listing")
    with zipfile.ZipFile(output) as archive:
        infos = archive.infolist()
        names = [info.filename for info in infos]
        for info in infos:
            say("  " + info.filename + "  (" + str(info.file_size) + " bytes)")

        for name in names:
            if name.endswith("/") or "\\" in name or name.startswith("./"):
                die("bad entry name: " + name)

        packed = archive.read("plugin.toml").decode("utf-8")
        packed_version = manifest_value(packed, "version")
        packed_contract = manifest_value(packed, "contract")
        say(
            '  plugin.toml declares contract="' + str(packed_contract)
            + '" version="' + str(packed_version) + '"'
        )
        if packed_version != version or packed_contract != contract:
            die("the packed plugin.toml does not match the source contract/version.")

        if names != expected:
            die("the archive contents differ from the install set.")

        trees = ("docs/", "test/", "types/", "node_modules/", "dist/", ".git/")
        install_scripts = ("scripts/install.ps1", "scripts/install.sh")
        forbidden = [
            name for name in names
            if name.startswith(trees)
            or name.endswith(".log")
            or (name.startswith("scripts/") and name not in install_scripts)
        ]
        if forbidden:
            die("forbidden entries: " + ", ".join(forbidden))
        say("  " + str(len(names)) + " entries, install set only")


def main():
    parser = argparse.ArgumentParser(
        description="Builds dist/scratch-chat-<version>.zip from the pack.ps1 install set."
    )
    parser.add_argument(
        "--source", default="", help="repository root; defaults to this script's parent"
    )
    parser.add_argument(
        "--output",
        default="",
        help="archive path; defaults to <source>/dist/scratch-chat-<version>.zip",
    )
    parser.add_argument(
        "--skip-verify", action="store_true", help="only build: no listing, no checks"
    )
    parser.add_argument(
        "--fixed-name",
        action="store_true",
        help="also write scratch-chat.zip beside the archive, for releases/latest",
    )
    args = parser.parse_args()

    here = Path(__file__).resolve().parent
    source = Path(os.path.abspath(args.source)) if args.source else here.parent
    if not source.is_dir():
        die("no folder " + str(source) + "; pass --source <repository root>.")
    manifest_path = source / "plugin.toml"
    if not manifest_path.is_file():
        die("no plugin.toml in " + str(source) + "; pass --source <repository root>.")

    manifest = manifest_path.read_text(encoding="utf-8")
    version = manifest_value(manifest, "version")
    contract = manifest_value(manifest, "contract")
    if not version or not contract:
        die("plugin.toml has no quoted version or contract.")

    if args.output:
        output = Path(os.path.abspath(args.output))
    else:
        output = source / "dist" / ("scratch-chat-" + version + ".zip")

    names = install_set(source)
    say("Scratch Chat - pack")
    say("  source  " + str(source))
    say("  output  " + str(output))
    say("  version " + version + "  contract " + contract)
    say("  files   " + str(len(names)))
    say("")

    write_zip(source, output, names)
    say("  written " + str(output.stat().st_size) + " bytes")

    if args.skip_verify:
        say("")
        say("  --skip-verify: no listing, no checks.")
    else:
        say("")
        verify(source, output, names, version, contract)

    fixed = None
    if args.fixed_name:
        candidate = output.with_name("scratch-chat.zip")
        if candidate.resolve() != output.resolve():
            shutil.copyfile(output, candidate)
            fixed = candidate
        else:
            fixed = output
        say("")
        assets = [output] if fixed == output else [output, fixed]
        sums = []
        for asset in assets:
            digest = sha256(asset)
            sums.append(digest + "  " + asset.name)
            say("  sha256 " + digest + "  " + str(asset))
        if fixed != output and sums[0].split("  ")[0] != sums[1].split("  ")[0]:
            die("the fixed-name archive differs from the versioned one.")
        sums_path = output.with_name("SHA256SUMS")
        sums_path.write_text("\n".join(sums) + "\n", encoding="utf-8")
        say("  sums   " + str(sums_path))

    say("")
    say("  done: " + str(output))
    if fixed is not None and fixed != output:
        say("  fixed: " + str(fixed))
    return 0


if __name__ == "__main__":
    sys.exit(main())
