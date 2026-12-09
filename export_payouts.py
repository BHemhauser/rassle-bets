"""Refresh the site's payout snapshot from an unformatted WrestleGame_db CSV."""


from __future__ import annotations
import argparse
import csv
import json
import math
from pathlib import Path

PLAYERS = ("Mert", "Fert", "Gert")
COLUMNS = (
    "WrestleYear", "EventID", "Night", "Match Code", "Match", "Result",
    *(player + "Wager" for player in PLAYERS),
    *(player + "Payout" for player in PLAYERS),
)


def number(value: str) -> float | None:
    if not value.strip():
        return None
    amount = float(value)
    if not math.isfinite(amount):
        raise ValueError(f"Invalid point value {value!r}")
    return amount


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sheet_csv", type=Path)
    args = parser.parse_args()
    with args.sheet_csv.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        missing = set(COLUMNS).difference(reader.fieldnames or [])
        if missing:
            parser.error("Missing sheet headers: " + ", ".join(sorted(missing)))
        rows = [COLUMNS]
        for row in reader:
            if not row["EventID"].strip():
                continue
            rows.append([
                number(row[column] or "") if column.endswith(("Wager", "Payout"))
                else (row[column] or "").strip()
                for column in COLUMNS
            ])

    if len(rows) == 1:
        parser.error("The sheet export has no event rows.")
    output = Path(__file__).resolve().parent / "data" / "payouts.js"
    records = ",\n".join("  " + json.dumps(row, ensure_ascii=False) for row in rows)
    output.write_text(
        "// WrestleGame_db, Sheet1. Unformatted values.\n"
        f"window.wrestleGamePayoutRows = [\n{records}\n];\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
