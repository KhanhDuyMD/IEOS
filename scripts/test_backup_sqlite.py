import sqlite3
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HELPER = ROOT / "scripts" / "backup_sqlite.py"


class BackupSqliteTests(unittest.TestCase):
    def run_backup(self, source: Path, destination: Path) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(HELPER), str(source), str(destination)],
            capture_output=True,
            text=True,
            check=False,
        )

    def create_database(self, path: Path) -> None:
        db = sqlite3.connect(path)
        try:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript(
                "CREATE TABLE parent (id INTEGER PRIMARY KEY);"
                "CREATE TABLE child (parent_id INTEGER NOT NULL REFERENCES parent(id));"
                "INSERT INTO parent VALUES (1);"
                "INSERT INTO child VALUES (1);"
            )
        finally:
            db.close()

    def test_online_backup_excludes_uncommitted_writer_rows(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "source.sqlite"
            destination = Path(temp) / "snapshot.sqlite"
            self.create_database(source)

            writer = sqlite3.connect(source)
            writer.execute("BEGIN IMMEDIATE")
            writer.execute("INSERT INTO parent VALUES (2)")
            result = self.run_backup(source, destination)
            writer.rollback()
            writer.close()

            self.assertEqual(result.returncode, 0, result.stderr)
            with closing(sqlite3.connect(destination)) as snapshot:
                self.assertEqual(snapshot.execute("PRAGMA integrity_check").fetchone(), ("ok",))
                self.assertEqual(snapshot.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(snapshot.execute("SELECT id FROM parent ORDER BY id").fetchall(), [(1,)])
                self.assertEqual(snapshot.execute("SELECT parent_id FROM child").fetchall(), [(1,)])

    def test_existing_destination_is_rejected_without_modification(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "source.sqlite"
            destination = Path(temp) / "snapshot.sqlite"
            self.create_database(source)
            destination.write_bytes(b"keep this file")

            result = self.run_backup(source, destination)

            self.assertNotEqual(result.returncode, 0)
            self.assertIn("file exists", result.stderr.lower())
            self.assertEqual(destination.read_bytes(), b"keep this file")

    def test_failed_foreign_key_check_removes_partial_destination(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "source.sqlite"
            destination = Path(temp) / "snapshot.sqlite"
            db = sqlite3.connect(source)
            try:
                db.execute("PRAGMA foreign_keys = OFF")
                db.executescript(
                    "CREATE TABLE parent (id INTEGER PRIMARY KEY);"
                    "CREATE TABLE child (parent_id INTEGER NOT NULL REFERENCES parent(id));"
                    "INSERT INTO child VALUES (99);"
                )
            finally:
                db.close()

            result = self.run_backup(source, destination)

            self.assertNotEqual(result.returncode, 0)
            self.assertIn("foreign key", result.stderr.lower())
            self.assertFalse(destination.exists())


if __name__ == "__main__":
    unittest.main()
