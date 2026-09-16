"""Durable ID allocation for adjudicated economic events.

An identity key is supplied by a reviewed matching policy. This module never
infers that two stories describe the same event from a mutable title/storyKey.
It is intentionally not wired into publication until the v2.1 handoff and
cross-shard identity policy are approved.
"""

from __future__ import annotations

from contextlib import closing, contextmanager
from datetime import datetime, timezone
from hashlib import sha256
import os
from pathlib import Path
import sqlite3
import unicodedata
import uuid


@contextmanager
def _exclusive_file_lock(path: Path):
    """Serialize writers across processes in addition to SQLite's transaction."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+b") as lock_file:
        lock_file.seek(0, os.SEEK_END)
        if lock_file.tell() == 0:
            lock_file.write(b"\0")
            lock_file.flush()
        lock_file.seek(0)
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(lock_file.fileno(), msvcrt.LK_LOCK, 1)
            try:
                yield
            finally:
                lock_file.seek(0)
                msvcrt.locking(lock_file.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)


def _identity_key(value: str) -> str:
    if not isinstance(value, str):
        raise ValueError("IDENTITY_KEY_INVALID")
    normalized = unicodedata.normalize("NFC", value)
    if not normalized or normalized != normalized.strip() or len(normalized) > 256:
        raise ValueError("IDENTITY_KEY_INVALID")
    return normalized


class IssueIdentityRegistry:
    """Single-writer SQLite registry; issued positive IDs are never reassigned."""

    def __init__(self, database: Path):
        self.database = database.resolve()
        self.database.parent.mkdir(parents=True, exist_ok=True)
        self.lock_path = self.database.with_name(self.database.name + ".lock")
        with _exclusive_file_lock(self.lock_path), self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            connection.execute("""
                CREATE TABLE IF NOT EXISTS issue_identity (
                    issue_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    identity_key TEXT NOT NULL UNIQUE
                )
            """)
            connection.execute("""
                CREATE TABLE IF NOT EXISTS identity_event (
                    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    kind TEXT NOT NULL CHECK (kind = 'ISSUED'),
                    issue_id INTEGER NOT NULL REFERENCES issue_identity(issue_id),
                    identity_key TEXT NOT NULL,
                    recorded_at TEXT NOT NULL
                )
            """)
            for table in ("issue_identity", "identity_event"):
                for action in ("UPDATE", "DELETE"):
                    connection.execute(f"""
                        CREATE TRIGGER IF NOT EXISTS {table}_no_{action.lower()}
                        BEFORE {action} ON {table}
                        BEGIN SELECT RAISE(ABORT, 'IDENTITY_IMMUTABLE'); END
                    """)

    @contextmanager
    def _connect(self):
        connection = sqlite3.connect(self.database, timeout=30)
        connection.execute("PRAGMA foreign_keys = ON")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def reserve(self, identity_key: str) -> int:
        """Return the existing ID or atomically issue a new one for this key."""
        key = _identity_key(identity_key)
        with _exclusive_file_lock(self.lock_path), self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT issue_id FROM issue_identity WHERE identity_key = ?", (key,)
            ).fetchone()
            if row is not None:
                return int(row[0])
            cursor = connection.execute(
                "INSERT INTO issue_identity (identity_key) VALUES (?)", (key,)
            )
            issue_id = int(cursor.lastrowid)
            if issue_id <= 0 or issue_id > 9223372036854775807:
                raise OverflowError("ISSUE_ID_EXHAUSTED")
            recorded_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
            connection.execute(
                "INSERT INTO identity_event (kind, issue_id, identity_key, recorded_at) VALUES ('ISSUED', ?, ?, ?)",
                (issue_id, key, recorded_at),
            )
            return issue_id

    def lookup(self, identity_key: str) -> int | None:
        key = _identity_key(identity_key)
        with self._connect() as connection:
            row = connection.execute(
                "SELECT issue_id FROM issue_identity WHERE identity_key = ?", (key,)
            ).fetchone()
        return int(row[0]) if row is not None else None

    def export_snapshot(self, target: Path) -> str:
        """Create a checked, read-only copy without changing an existing release."""
        target = target.resolve()
        if target == self.database:
            raise ValueError("IDENTITY_SNAPSHOT_TARGET_INVALID")
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary = target.with_name(target.name + "." + uuid.uuid4().hex + ".tmp")
        try:
            with _exclusive_file_lock(self.lock_path), self._connect() as source:
                with closing(sqlite3.connect(temporary)) as destination:
                    source.backup(destination)
            checksum = sha256(temporary.read_bytes()).hexdigest()
            if target.exists():
                if sha256(target.read_bytes()).hexdigest() != checksum:
                    raise ValueError("IDENTITY_SNAPSHOT_IMMUTABLE")
                return checksum
            os.replace(temporary, target)
            return checksum
        finally:
            temporary.unlink(missing_ok=True)
