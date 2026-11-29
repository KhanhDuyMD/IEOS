import argparse
import os
import sqlite3
import sys
from contextlib import closing
from pathlib import Path


def backup_database(source_path: str, destination_path: str) -> None:
    source = Path(source_path)
    destination = Path(destination_path)
    if not source.is_file():
        raise FileNotFoundError(f"SQLite source does not exist: {source}")
    source = source.resolve()
    if source == destination.resolve():
        raise ValueError("SQLite source and destination must differ")

    created_identity = None
    try:
        descriptor = os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o666)
        try:
            created_identity = os.fstat(descriptor)
        finally:
            os.close(descriptor)

        with closing(sqlite3.connect(f"{source.as_uri()}?mode=ro", uri=True)) as source_db:
            with closing(sqlite3.connect(destination)) as destination_db:
                source_db.backup(destination_db)
                integrity = destination_db.execute("PRAGMA integrity_check").fetchone()
                if integrity != ("ok",):
                    raise sqlite3.DatabaseError(f"integrity_check failed: {integrity}")
                foreign_key_errors = destination_db.execute("PRAGMA foreign_key_check").fetchall()
                if foreign_key_errors:
                    raise sqlite3.DatabaseError(f"foreign key check failed: {len(foreign_key_errors)} violation(s)")
    except Exception:
        if created_identity is not None:
            try:
                current = destination.stat()
                if (current.st_dev, current.st_ino) == (created_identity.st_dev, created_identity.st_ino):
                    destination.unlink()
            except FileNotFoundError:
                pass
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description="Create and verify a SQLite online backup.")
    parser.add_argument("source", help="existing source database")
    parser.add_argument("destination", help="new destination database")
    arguments = parser.parse_args()
    try:
        backup_database(arguments.source, arguments.destination)
    except Exception as error:
        print(f"backup_sqlite: {error}", file=sys.stderr)
        return 1
    print(f"SQLite backup verified: {arguments.destination}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
