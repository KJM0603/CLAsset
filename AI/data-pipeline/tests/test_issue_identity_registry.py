"""Offline regression tests for the durable event ID allocator."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from hashlib import sha256
from pathlib import Path
import sqlite3
import tempfile
import unittest

from classet_data.issue_identity_registry import IssueIdentityRegistry


class IssueIdentityRegistryTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.database = self.root / "identity.sqlite3"
        self.registry = IssueIdentityRegistry(self.database)

    def test_retry_keeps_the_id_and_does_not_append_another_issue_event(self):
        first = self.registry.reserve("reviewed:event-1")
        self.assertEqual(first, self.registry.reserve("reviewed:event-1"))
        second = self.registry.reserve("reviewed:event-2")
        self.assertGreater(first, 0)
        self.assertGreater(second, first)
        self.assertEqual(first, IssueIdentityRegistry(self.database).lookup("reviewed:event-1"))
        with closing(sqlite3.connect(self.database)) as connection:
            events = connection.execute("SELECT kind, issue_id FROM identity_event ORDER BY event_id").fetchall()
        self.assertEqual(events, [("ISSUED", first), ("ISSUED", second)])

    def test_concurrent_instances_cannot_issue_two_ids_for_one_event(self):
        keys = ["reviewed:shared"] * 8 + [f"reviewed:other-{index}" for index in range(8)]
        with ThreadPoolExecutor(max_workers=8) as pool:
            ids = list(pool.map(lambda key: IssueIdentityRegistry(self.database).reserve(key), keys))
        self.assertEqual(len(set(ids[:8])), 1)
        self.assertEqual(len(set(ids)), 9)

    def test_snapshot_is_verified_and_cannot_be_replaced_by_a_new_registry_state(self):
        issued = self.registry.reserve("reviewed:original")
        target = self.root / "release" / "identity.sqlite3"
        checksum = self.registry.export_snapshot(target)
        self.assertEqual(checksum, sha256(target.read_bytes()).hexdigest())
        self.assertEqual(self.registry.export_snapshot(target), checksum)
        with closing(sqlite3.connect(target)) as snapshot:
            self.assertEqual(snapshot.execute("SELECT issue_id FROM issue_identity").fetchall(), [(issued,)])
        self.registry.reserve("reviewed:later")
        with self.assertRaisesRegex(ValueError, "IDENTITY_SNAPSHOT_IMMUTABLE"):
            self.registry.export_snapshot(target)
        self.assertEqual(checksum, sha256(target.read_bytes()).hexdigest())

    def test_unreviewed_empty_key_is_rejected(self):
        for key in ("", " reviewed:key ", "x" * 257, None):
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, "IDENTITY_KEY_INVALID"):
                self.registry.reserve(key)

    def test_issued_id_and_audit_history_cannot_be_rewritten(self):
        issued = self.registry.reserve("reviewed:immutable")
        with closing(sqlite3.connect(self.database)) as connection:
            with self.assertRaisesRegex(sqlite3.DatabaseError, "IDENTITY_IMMUTABLE"):
                connection.execute("UPDATE issue_identity SET identity_key = ? WHERE issue_id = ?",
                                   ("reviewed:other", issued))
            with self.assertRaisesRegex(sqlite3.DatabaseError, "IDENTITY_IMMUTABLE"):
                connection.execute("DELETE FROM identity_event WHERE issue_id = ?", (issued,))
        self.assertEqual(self.registry.lookup("reviewed:immutable"), issued)


if __name__ == "__main__":
    unittest.main()
