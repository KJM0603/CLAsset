"""Export existing Spark population aggregation for a bounded ZIP comparison.

This diagnostic deliberately uses the current score-based dedup rule; it does
not change the production policy or certify the SQL representative rule.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path

from pyspark.sql import SparkSession

from classet_spark.jobs.parse_filter import (
    build_daily_tables, deduplicate_articles, normalize_gkg, read_archive_lines,
)


def fingerprint(rows):
    """Match SQL STRING_AGG order and ROUND(tone * 1e6), not a total-only check."""
    ordered = sorted(rows, key=lambda row: tuple(str(row[name]) for name in ('eventDate', 'stream', 'theme', 'koreaScope')))
    seen, counts, tones = set(), [], []
    for row in ordered:
        key = tuple(str(row[name]) for name in ('eventDate', 'stream', 'theme', 'koreaScope'))
        if key in seen or any('|' in part or '~' in part or not part for part in key):
            raise ValueError('Invalid or duplicate fingerprint key')
        seen.add(key)
        measures = [row['uniqueUrlCount'], row['publisherCount']]
        if any(type(value) is not int or value < 0 for value in measures):
            raise ValueError('Invalid count')
        line = '|'.join((*key, *(str(value) for value in measures)))
        counts.append(line)
        value = row.get('avgTone')
        if value is None:
            quantized = 'NULL'
        else:
            if isinstance(value, bool) or not math.isfinite(value):
                raise ValueError('Invalid tone')
            scaled = value * 1000000
            quantized = str(math.floor(abs(scaled) + 0.5) * (-1 if scaled < 0 else 1))
        tones.append(line + '|' + quantized)
    digest = lambda lines: hashlib.sha256('~'.join(lines).encode('utf-8')).hexdigest()
    return {'keyRows': len(ordered), 'countsSha256': digest(counts), 'countsAndQuantizedToneSha256': digest(tones)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', action='append', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error('Refusing to overwrite existing output')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    spark = SparkSession.builder.master('local[2]').appName('population-sql-compare').config('spark.sql.shuffle.partitions', '8').getOrCreate()
    spark.sparkContext.setLogLevel('ERROR')
    try:
        index, quarantine = normalize_gkg(read_archive_lines(spark, args.input))
        index = index.cache()
        dedup = deduplicate_articles(index).cache()
        _, themes, _ = build_daily_tables(dedup)
        rows = list(themes.orderBy('eventDate', 'stream', 'theme', 'koreaScope').toJSON().toLocalIterator())
        with args.output.open('x', encoding='utf-8') as target:
            for row in rows:
                target.write(row + '\n')
        print(json.dumps({'rawRows': index.count(), 'quarantine': quarantine.count(), 'dedupRows': dedup.count(), 'themeRows': len(rows), 'output': str(args.output.resolve()), **fingerprint([json.loads(row) for row in rows])}))
    finally:
        spark.stop()


if __name__ == '__main__':
    main()
