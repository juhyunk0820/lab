#!/usr/bin/env python3
"""Synthetic, local-only storage transfer rehearsal. Python 3.10+, stdlib only.

There is deliberately no real source/destination, database URL, or credential input.
This is a SQLite logical round-trip demonstration, not a production backup tool.
"""

import argparse
import hashlib
import json
import platform
import shutil
import sqlite3
import tempfile
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath


SCOPES = ("portfolio/dev", "portfolio/prod", "toolbox/dev", "toolbox/prod")
MARKER = "synthetic-transfer-rehearsal-v1"


class TransferError(Exception):
    """The transfer failed a boundary or content check."""


def require(condition, message):
    if not condition:
        raise TransferError(message)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    path.write_text(canonical(value) + "\n", encoding="utf-8", newline="\n")


def regular_files(root):
    """Reject links/reparse points; never traverse a user-supplied tree."""
    result = {}
    for path in sorted(root.rglob("*")):
        attributes = getattr(path.lstat(), "st_file_attributes", 0)
        require(not path.is_symlink() and not attributes & 0x400, "linked path rejected")
        require(path.is_file() or path.is_dir(), "non-regular path rejected")
        if path.is_file():
            result[path.relative_to(root).as_posix()] = path
    return result


def safe_member(name):
    require(isinstance(name, str) and bool(name), "invalid member name")
    path = PurePosixPath(name)
    require(
        not path.is_absolute()
        and "\\" not in name
        and ":" not in name
        and path.as_posix() == name
        and all(part not in (".", "..") for part in path.parts),
        "unsafe member path",
    )
    require(
        name in ("database.sql", "release.json")
        or (name.startswith("uploads/") and len(path.parts) > 1),
        "member is outside export allowlist",
    )
    return path


def summary(store, scope):
    database = store / "state.sqlite3"
    require(database.is_file(), "database is missing")
    with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as db:
        require(db.execute("PRAGMA integrity_check").fetchone() == ("ok",), "SQLite integrity failed")
        rows = db.execute("SELECT id, scope, title, units, upload FROM entries ORDER BY id").fetchall()
    require(bool(rows) and all(row[1] == scope for row in rows), "database scope mismatch")
    uploads = regular_files(store / "uploads")
    require({row[4] for row in rows} == set(uploads), "database/upload references differ")
    upload_records = [
        {"path": name, "bytes": path.stat().st_size, "sha256": digest(path.read_bytes())}
        for name, path in sorted(uploads.items())
    ]
    return {
        "rows": len(rows),
        "units_total": sum(row[3] for row in rows),
        "rows_sha256": digest(canonical(rows).encode("utf-8")),
        "upload_files": len(upload_records),
        "upload_bytes": sum(record["bytes"] for record in upload_records),
        "uploads_sha256": digest(canonical(upload_records).encode("utf-8")),
    }


def seed(store, scope, index):
    (store / "uploads").mkdir(parents=True)
    (store / "secrets").mkdir()
    (store / "secrets" / "placeholder.txt").write_text("PLACEHOLDER_ONLY\n", encoding="utf-8")
    (store / "host-path.txt").write_text("PLACEHOLDER_HOST_PATH\n", encoding="utf-8")
    fixtures = (
        ("intro.txt", (scope + " demo\n").encode("utf-8")),
        ("한글.txt", (scope + " · 이관 리허설\n").encode("utf-8")),
        ("binary.bin", bytes(range(256))),
        ("empty.txt", b""),
    )
    with closing(sqlite3.connect(store / "state.sqlite3")) as db:
        db.execute(
            "CREATE TABLE entries (id INTEGER PRIMARY KEY, scope TEXT NOT NULL, "
            "title TEXT NOT NULL, units INTEGER NOT NULL CHECK(units >= 0), upload TEXT NOT NULL)"
        )
        for number, (name, data) in enumerate(fixtures, start=1):
            (store / "uploads" / name).write_bytes(data)
            db.execute("INSERT INTO entries VALUES (?, ?, ?, ?, ?)",
                       (number, scope, "예시 " + str(number), index * 10 + number, name))
        db.commit()
    write_json(store / "release.json", {"scope": scope, "schema": "demo-v1", "app": "fixture-only"})


def export_bundle(store, bundle, scope):
    bundle.mkdir(parents=True)
    before = summary(store, scope)
    with closing(sqlite3.connect((store / "state.sqlite3").as_uri() + "?mode=ro", uri=True)) as db:
        (bundle / "database.sql").write_text("\n".join(db.iterdump()) + "\n", encoding="utf-8", newline="\n")
    shutil.copyfile(store / "release.json", bundle / "release.json")
    shutil.copytree(store / "uploads", bundle / "uploads")
    files = {}
    for name, path in regular_files(bundle).items():
        safe_member(name)
        files[name] = {"bytes": path.stat().st_size, "sha256": digest(path.read_bytes())}
    require("state.sqlite3" not in files and not any("secret" in name for name in files),
            "raw database or secret leaked")
    manifest = {"format": "lab-synthetic-transfer-v1", "scope": scope, "summary": before, "files": files}
    write_json(bundle / "manifest.json", manifest)
    return before


def validate_bundle(bundle, scope):
    files = regular_files(bundle)
    require("manifest.json" in files, "manifest is missing")
    manifest = json.loads(files["manifest.json"].read_text(encoding="utf-8"))
    require(manifest.get("format") == "lab-synthetic-transfer-v1", "unknown bundle format")
    require(manifest.get("scope") == scope, "manifest scope mismatch")
    expected = manifest["files"]
    for name in expected:
        safe_member(name)
    require("database.sql" in expected and "release.json" in expected, "required payload missing")
    require(set(files) == set(expected) | {"manifest.json"}, "bundle file set differs")
    for name, metadata in expected.items():
        data = files[name].read_bytes()
        require(len(data) == metadata["bytes"] and digest(data) == metadata["sha256"],
                "file checksum mismatch: " + name)
    release = json.loads((bundle / "release.json").read_text(encoding="utf-8"))
    require(release.get("scope") == scope, "release scope mismatch")
    return manifest


def restore_bundle(bundle, destination, scope):
    # Validate the complete payload before creating the destination. Never overwrite.
    require(not destination.exists(), "destination already exists")
    manifest = validate_bundle(bundle, scope)
    destination.mkdir(parents=True)
    shutil.copytree(bundle / "uploads", destination / "uploads")
    shutil.copyfile(bundle / "release.json", destination / "release.json")
    with closing(sqlite3.connect(destination / "state.sqlite3")) as db:
        # Only self-generated fixture SQL is accepted by this standalone program.
        db.executescript((bundle / "database.sql").read_text(encoding="utf-8"))
    actual = summary(destination, scope)
    require(actual == manifest["summary"], "restored content summary differs")
    return actual


def negative_checks(root, bundles):
    cases = root / "negative"
    cases.mkdir()
    original = bundles / "portfolio" / "prod"
    results = []

    def expect_rejection(name, bundle, target, scope="portfolio/prod"):
        try:
            restore_bundle(bundle, target, scope)
        except TransferError:
            results.append(name)
        else:
            raise TransferError("negative case was accepted: " + name)

    def clone(name):
        path = cases / name
        shutil.copytree(original, path)
        return path

    corrupt = clone("corrupt")
    with (corrupt / "uploads" / "binary.bin").open("ab") as stream:
        stream.write(b"corruption")
    expect_rejection("corrupt_file", corrupt, cases / "restore-corrupt")

    missing = clone("missing")
    (missing / "uploads" / "intro.txt").unlink()
    expect_rejection("missing_file", missing, cases / "restore-missing")

    extra = clone("extra")
    (extra / "unexpected-secret.txt").write_text("PLACEHOLDER_ONLY", encoding="utf-8")
    expect_rejection("unexpected_file", extra, cases / "restore-extra")
    expect_rejection("wrong_project_environment", original, cases / "restore-wrong", "toolbox/dev")

    occupied = cases / "occupied"
    occupied.mkdir()
    (occupied / "sentinel").write_bytes(b"must-survive")
    expect_rejection("existing_destination", original, occupied)
    require((occupied / "sentinel").read_bytes() == b"must-survive", "existing data changed")

    traversal = clone("traversal")
    manifest = json.loads((traversal / "manifest.json").read_text(encoding="utf-8"))
    manifest["files"]["../escape"] = {"bytes": 0, "sha256": digest(b"")}
    write_json(traversal / "manifest.json", manifest)
    expect_rejection("parent_path_member", traversal, cases / "restore-traversal")
    require(not (cases / "escape").exists(), "path escaped bundle")

    swapped = clone("swapped")
    shutil.copyfile(bundles / "toolbox" / "dev" / "database.sql", swapped / "database.sql")
    manifest = json.loads((swapped / "manifest.json").read_text(encoding="utf-8"))
    data = (swapped / "database.sql").read_bytes()
    manifest["files"]["database.sql"] = {"bytes": len(data), "sha256": digest(data)}
    write_json(swapped / "manifest.json", manifest)
    expect_rejection("other_scope_database_even_with_updated_checksum", swapped, cases / "restore-swapped")
    return results


def run():
    started = time.perf_counter()
    # Use only this tool's directory: some managed Windows environments deny
    # writes in the OS temporary directory even after mkdtemp succeeds.
    temp_parent = Path(__file__).resolve().parent
    root = Path(tempfile.mkdtemp(prefix="lab-transfer-rehearsal-", dir=temp_parent)).resolve()
    require(root.parent == temp_parent and root.name.startswith("lab-transfer-rehearsal-"),
            "unexpected temporary root")
    marker = root / "rehearsal-marker.txt"
    timings = {}
    report = {}
    try:
        marker.write_text(MARKER, encoding="utf-8")
        phase = time.perf_counter()
        for index, scope in enumerate(SCOPES, start=1):
            seed(root / "source" / scope, scope, index)
        timings["seed_ms"] = round((time.perf_counter() - phase) * 1000, 3)

        phase = time.perf_counter()
        expected = {}
        for scope in SCOPES:
            expected[scope] = export_bundle(root / "source" / scope, root / "bundles" / scope, scope)
        timings["export_ms"] = round((time.perf_counter() - phase) * 1000, 3)

        phase = time.perf_counter()
        restored = {}
        for scope in SCOPES:
            restored[scope] = restore_bundle(root / "bundles" / scope, root / "target" / scope, scope)
            require(restored[scope] == expected[scope], "source/target differ: " + scope)
        timings["restore_ms"] = round((time.perf_counter() - phase) * 1000, 3)

        phase = time.perf_counter()
        rejected = negative_checks(root, root / "bundles")
        timings["negative_checks_ms"] = round((time.perf_counter() - phase) * 1000, 3)
        # These totals are independent expected values for the generated fixture.
        require(sum(value["rows"] for value in restored.values()) == 16, "unexpected row total")
        require(sum(value["units_total"] for value in restored.values()) == 440, "unexpected numeric total")
        require(len(rejected) == 7, "negative cases were not all checked")
        report = {
            "format": "lab-transfer-rehearsal-result-v1",
            "passed": True,
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "runtime": {"os": platform.system(), "python": platform.python_version(), "sqlite": sqlite3.sqlite_version},
            "scope": "synthetic-local-sqlite-only",
            "stores": restored,
            "totals": {"stores": len(restored), "rows": 16, "units_total": 440,
                       "upload_files": sum(value["upload_files"] for value in restored.values()),
                       "upload_bytes": sum(value["upload_bytes"] for value in restored.values())},
            "rejected_cases": rejected,
            "raw_db_and_placeholder_secrets_excluded": True,
            "timings": timings,
            "not_tested": ["Synology", "DSM", "Docker", "PostgreSQL", "cross-OS restore",
                           "off-host backup", "backup encryption", "permissions and ACL", "traffic cutover"],
        }
    finally:
        # The sole recursive deletion is the temp directory created above. Check
        # its resolved boundary, marker, and absence of reparse points first.
        require(root.resolve().parent == temp_parent and root.name.startswith("lab-transfer-rehearsal-"),
                "refusing cleanup outside the temporary root")
        if marker.is_file():
            require(marker.read_text(encoding="utf-8") == MARKER, "cleanup marker differs")
            regular_files(root)
            shutil.rmtree(root)
        else:
            # Marker creation failed; rmdir can only remove an empty directory.
            root.rmdir()
    report["temporary_directory_removed"] = not root.exists()
    report["timings"]["total_ms"] = round((time.perf_counter() - started) * 1000, 3)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, help="write a sanitized report to a NEW file; never overwrite")
    arguments = parser.parse_args()
    if arguments.report and arguments.report.exists():
        parser.error("report already exists; choose a new file or omit --report")
    report = run()
    output = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if arguments.report:
        with arguments.report.open("x", encoding="utf-8", newline="\n") as stream:
            stream.write(output)
    print(output, end="")


if __name__ == "__main__":
    main()
