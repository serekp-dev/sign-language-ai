"""Check draft bilingual vocabulary metadata without loading it into the app."""
import argparse
from datetime import date
import json
from pathlib import Path
import re
import sys
import unicodedata


def validate(path):
    data = json.loads(path.read_bytes().decode("utf-8", errors="strict"))
    if data.get("schema_version") != 1:
        raise ValueError("schema_version must be 1")
    if data.get("locales") != ["en-IN", "hi-IN"]:
        raise ValueError("locales must contain en-IN and hi-IN in that order")
    entries = data.get("entries")
    if not isinstance(entries, list) or not entries:
        raise ValueError("entries must be a non-empty list")
    meaning_ids = set()
    sign_ids = set()
    counts = {"draft": 0, "validated": 0}
    for number, entry in enumerate(entries, start=1):
        if not isinstance(entry, dict):
            raise ValueError(f"Entry {number} must be an object")
        for field, seen in (("meaning_id", meaning_ids), ("sign_id", sign_ids)):
            value = entry.get(field)
            if not isinstance(value, str) or not re.fullmatch(r"[a-z][a-z0-9_.-]*", value):
                raise ValueError(f"Entry {number} has an invalid {field}")
            if value in seen:
                raise ValueError(f"Duplicate {field} at entry {number}")
            seen.add(value)
        for field in ("english_label", "hindi_label"):
            label = entry.get(field)
            if not isinstance(label, str) or not label.strip() or "\ufffd" in label:
                raise ValueError(f"Entry {number} needs a non-empty, correctly encoded {field}")
            label.encode("utf-8", errors="strict")
        if not any(unicodedata.name(char, "").startswith("DEVANAGARI LETTER") for char in entry["hindi_label"]):
            raise ValueError(f"Entry {number} needs a Hindi label in Devanagari")
        for field in ("review_status", "reviewed_by", "reviewed_on", "notes", "sign_reference"):
            if field not in entry:
                raise ValueError(f"Entry {number} is missing {field}")
        status = entry["review_status"]
        if status not in counts:
            raise ValueError(f"Entry {number} review_status must be draft or validated")
        counts[status] += 1
        if not isinstance(entry["notes"], str):
            raise ValueError(f"Entry {number} notes must be text")
        for field in ("reviewed_by", "reviewed_on", "sign_reference"):
            value = entry[field]
            if value is not None and (not isinstance(value, str) or not value.strip()):
                raise ValueError(f"Entry {number} {field} must be null or non-empty text")
        if entry["reviewed_on"]:
            date.fromisoformat(entry["reviewed_on"])
        if status == "validated" and not all(entry[field] for field in ("reviewed_by", "reviewed_on", "sign_reference")):
            raise ValueError(f"Entry {number} needs reviewer, review date, and sign reference before validated status")
    return len(entries), counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", nargs="?", type=Path,
                        default=Path(__file__).resolve().parents[1] / "content" / "vocabulary.json")
    args = parser.parse_args()
    try:
        total, counts = validate(args.path)
    except (OSError, UnicodeError, ValueError, TypeError, AttributeError) as error:
        print(f"Vocabulary file check failed. {error}", file=sys.stderr)
        return 1
    print(f"Vocabulary file checks passed for {total} entries. {counts['draft']} draft, {counts['validated']} validated.")
    print("ISL correctness requires review by a Deaf ISL signer or qualified interpreter.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
