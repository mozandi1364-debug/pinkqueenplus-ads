#!/usr/bin/env python3
"""Measure SQLite queue ingestion with synthetic keys; this does not crawl or create publisher records."""
import argparse
import json
import tempfile
import time
from pathlib import Path

from ai_publisher_discovery import queue_add, queue_init


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--records", type=int, default=100_000)
    parser.add_argument("--partition-count", type=int, default=16)
    args = parser.parse_args()
    if args.records < 1 or args.partition_count < 1:
        parser.error("records and partition-count must be positive")

    with tempfile.TemporaryDirectory(prefix="publisher-queue-benchmark-") as directory:
        database_path = Path(directory) / "benchmark.sqlite3"
        database = queue_init(str(database_path))
        started = time.perf_counter()
        queue_add(
            database,
            (f"synthetic-{number:010d}.invalid" for number in range(args.records)),
            args.partition_count,
        )
        insert_seconds = time.perf_counter() - started
        row_count = database.execute("SELECT COUNT(*) FROM discovery_queue").fetchone()[0]
        partition_counts = database.execute(
            "SELECT COUNT(DISTINCT partition_id) FROM discovery_queue"
        ).fetchone()[0]
        database.close()
        storage_bytes = database_path.stat().st_size

    print(
        json.dumps(
            {
                "benchmark_kind": "synthetic_sqlite_queue_only",
                "publisher_records_discovered": 0,
                "synthetic_queue_rows": row_count,
                "partition_count_configured": args.partition_count,
                "partitions_populated": partition_counts,
                "insert_seconds": round(insert_seconds, 3),
                "rows_per_second": round(row_count / max(insert_seconds, 0.001), 1),
                "sqlite_bytes": storage_bytes,
                "bytes_per_queue_row": round(storage_bytes / max(row_count, 1), 2),
                "linear_sqlite_bytes_at_10m": int(storage_bytes / max(row_count, 1) * 10_000_000),
                "scale_caveat": "Synthetic queue rows only; excludes crawl, evidence, exports, replicas, and indexing overhead.",
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
