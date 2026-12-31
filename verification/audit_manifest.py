#!/usr/bin/env python3
"""
StarHarbor Online (星港调度战) — Zero-Dependency Python 3 Independent Cross-Audit Script
Verifies verification/sha256_manifest.json, design_docs/06_protocol_schema.json,
design_docs/07_version_scene_map.json, Git tags, and zero external CDN compliance.
"""

from __future__ import annotations

import hashlib
import json
import pathlib
import re
import subprocess
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST_PATH = REPO_ROOT / "verification" / "sha256_manifest.json"
SCHEMA_PATH = REPO_ROOT / "design_docs" / "06_protocol_schema.json"
MAP_PATH = REPO_ROOT / "design_docs" / "07_version_scene_map.json"
EXCLUDED = {
    "verification/sha256_manifest.json",
    "verification/verification_report.md",
}


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def walk_repo_files() -> list[str]:
    out = []
    for p in REPO_ROOT.rglob("*"):
        if ".git" in p.parts or "node_modules" in p.parts:
            continue
        if p.is_file():
            rel = p.relative_to(REPO_ROOT).as_posix()
            if rel not in EXCLUDED:
                out.append(rel)
    return sorted(out)


def audit_manifest() -> dict:
    stored = json.loads(MANIFEST_PATH.read_text("utf-8"))
    actual_files = walk_repo_files()
    stored_files = stored.get("files", {})

    missing = [f for f in stored_files if f not in actual_files]
    extra = [f for f in actual_files if f not in stored_files]
    mismatched = []
    tree_hash = hashlib.sha256()

    for rel in actual_files:
        digest = sha256_file(REPO_ROOT / rel)
        tree_hash.update(f"{rel}:{digest}\n".encode("utf-8"))
        if rel in stored_files and stored_files[rel].get("sha256") != digest:
            mismatched.append(rel)

    actual_tree = tree_hash.hexdigest()
    if missing or extra or mismatched or stored.get("tree_sha256") != actual_tree:
        raise RuntimeError(
            f"Manifest mismatch: missing={missing} extra={extra} mismatched={mismatched}"
        )
    return {"file_count": len(actual_files), "tree_sha256": actual_tree}


def audit_schema_and_map() -> dict:
    schema = json.loads(SCHEMA_PATH.read_text("utf-8"))
    one_of = schema.get("oneOf", [])
    defs = schema.get("$defs", {})
    if len(one_of) < 24:
        raise RuntimeError(f"Expected >= 24 protocol frames in schema, got {len(one_of)}")
    for item in one_of:
        ref = item.get("$ref", "")
        if not ref.startswith("#/$defs/") or ref.split("/")[-1] not in defs:
            raise RuntimeError(f"Broken $ref in protocol schema: {ref}")

    vmap = json.loads(MAP_PATH.read_text("utf-8"))
    milestones = vmap.get("milestones", [])
    if len(milestones) != 5:
        raise RuntimeError(f"Expected 5 milestones in version_scene_map, got {len(milestones)}")

    tags = subprocess.check_output(["git", "tag", "-l"], cwd=REPO_ROOT, text=True).splitlines()
    for m in milestones:
        if m["tag"] not in tags:
            raise RuntimeError(f"Missing Git tag in repo: {m['tag']}")
    return {"schema_frames": len(one_of), "milestones_verified": len(milestones)}


def audit_privacy_and_cdn() -> dict:
    allowed_url = re.compile(r"^https?://(127\.0\.0\.1|localhost|\$\{host\}|www\.w3\.org/2000/svg)", re.I)
    url_re = re.compile(r"https?://[^\s\"'<>`)]+", re.I)
    runtime_prefixes = ("client/", "server/", "shared/", "assets/")
    hits = []
    for rel in walk_repo_files():
        if rel.startswith(runtime_prefixes):
            text = (REPO_ROOT / rel).read_text("utf-8")
            for u in url_re.findall(text):
                if not allowed_url.match(u):
                    hits.append(f"{rel}: {u}")
    if hits:
        raise RuntimeError(f"Disallowed external URLs: {hits}")
    return {"external_url_hits": 0}


def main() -> None:
    res = {
        "manifest": audit_manifest(),
        "schema_and_map": audit_schema_and_map(),
        "privacy_and_cdn": audit_privacy_and_cdn(),
        "status": "PASS",
    }
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[FAIL] audit_manifest.py: {exc}", file=sys.stderr)
        sys.exit(1)
