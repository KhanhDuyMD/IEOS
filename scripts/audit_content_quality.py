"""Deterministic read-only SQLite content quality audit for IEOS."""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path


def audit_database(db_path: Path) -> dict[str, object]:
    """Read Lesson and Exercise tables in read-only mode and summarize quality metrics."""
    if not db_path.exists():
        raise FileNotFoundError(f"Database not found: {db_path}")

    uri = f"file:{db_path.resolve().as_posix()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    try:
        lesson_rows = conn.execute(
            "SELECT id, title, skill FROM Lesson ORDER BY id ASC"
        ).fetchall()
        exercise_rows = conn.execute(
            "SELECT exerciseType, promptMarkdown FROM Exercise"
        ).fetchall()
    finally:
        conn.close()

    title_to_ids: dict[str, list[str]] = defaultdict(list)
    skill_counter: Counter[str] = Counter()
    for lesson_id, title, skill in lesson_rows:
        title_to_ids[str(title)].append(str(lesson_id))
        skill_counter[str(skill) if skill else "UNKNOWN"] += 1

    duplicate_lesson_titles = [
        {"title": title, "count": len(ids), "ids": sorted(ids)}
        for title, ids in title_to_ids.items()
        if len(ids) > 1
    ]
    duplicate_lesson_titles.sort(key=lambda item: (-int(item["count"]), str(item["title"])))

    exercise_type_counter: Counter[str] = Counter()
    distinct_prompts: set[str] = set()
    for exercise_type, prompt_markdown in exercise_rows:
        exercise_type_counter[str(exercise_type) if exercise_type else "UNKNOWN"] += 1
        distinct_prompts.add(str(prompt_markdown))

    return {
        "totalLessons": len(lesson_rows),
        "distinctLessonTitles": len(title_to_ids),
        "duplicateLessonTitles": duplicate_lesson_titles,
        "totalExercises": len(exercise_rows),
        "distinctPrompts": len(distinct_prompts),
        "exerciseTypeCounts": dict(sorted(exercise_type_counter.items())),
        "skillCounts": dict(sorted(skill_counter.items())),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read-only content quality audit for IEOS SQLite database."
    )
    parser.add_argument(
        "--db",
        default="data/ielts.db",
        help="Path to SQLite database (default: data/ielts.db)",
    )
    parser.add_argument(
        "--fail-on-duplicate-titles",
        action="store_true",
        help="Exit non-zero if duplicate lesson titles are found.",
    )
    args = parser.parse_args(argv)

    try:
        summary = audit_database(Path(args.db))
    except (FileNotFoundError, sqlite3.Error) as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        return 1

    print(json.dumps(summary, ensure_ascii=False, indent=2))
    duplicates = summary["duplicateLessonTitles"]
    if args.fail_on_duplicate_titles and isinstance(duplicates, list) and len(duplicates) > 0:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
