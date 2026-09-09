"""Atomic artifacts and immutable, checksum-verified issue versions."""
from __future__ import annotations

import hashlib
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import sqlite3
import uuid


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    try:
        temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


class Store:
    def __init__(self, root: Path):
        self.root = root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self.database = self.root / "pipeline.sqlite3"
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS runs (
                    id TEXT PRIMARY KEY, started_at TEXT NOT NULL, payload TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS issue_versions (
                    version TEXT PRIMARY KEY, sha256 TEXT NOT NULL, payload TEXT NOT NULL
                );
            """)

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.database, timeout=30)
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def save_run(self, run: dict) -> None:
        encoded = json.dumps(run, ensure_ascii=False, allow_nan=False)
        with self.connect() as db:
            db.execute("INSERT INTO runs VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
                       (run["runId"], run["startedAt"], encoded))

    def latest(self) -> dict | None:
        with self.connect() as db:
            row = db.execute("SELECT payload FROM runs ORDER BY started_at DESC, id DESC LIMIT 1").fetchone()
        return json.loads(row[0]) if row else None

    def publish_issues(self, snapshot: dict) -> None:
        version = snapshot["issueDataVersion"]
        if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,159}", version):
            raise ValueError("Invalid issue version")
        encoded = json.dumps(snapshot, ensure_ascii=False, sort_keys=True, allow_nan=False)
        checksum = digest(encoded.encode())
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            existing = db.execute("SELECT sha256 FROM issue_versions WHERE version=?", (version,)).fetchone()
            if existing and existing[0] != checksum:
                raise ValueError("An immutable issue version cannot be overwritten")
            db.execute("INSERT OR IGNORE INTO issue_versions VALUES(?,?,?)", (version, checksum, encoded))

    def issues(self, version: str) -> dict:
        with self.connect() as db:
            row = db.execute("SELECT sha256,payload FROM issue_versions WHERE version=?", (version,)).fetchone()
        if row is None or digest(row[1].encode()) != row[0]:
            raise LookupError("ISSUE_DATA_UNAVAILABLE")
        return json.loads(row[1])
