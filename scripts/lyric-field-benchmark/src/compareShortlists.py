#!/usr/bin/env python3
"""Compare lyric candidate recall using draft arrangements and independent ASR output."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import re
import sqlite3
import time


def words(text):
    return re.findall(r'[^\W_]+', text.casefold())


def query_fts(connection, text, table):
    terms = words(text)
    if not terms:
        return []
    match = ' OR '.join(f'"{term}"' for term in dict.fromkeys(terms))
    return [row[0] for row in connection.execute(
        f'SELECT rowid FROM {table} WHERE {table} MATCH ? ORDER BY rank LIMIT 5', (match,)
    )]


def compare(corpus):
    data = json.loads((corpus / 'labels.draft.json').read_text())
    methods = ('exact', 'unicode61', 'porter')
    total = 0
    stats = {method: {'recallAt5': 0, 'top1': 0, 'queryMs': 0.0} for method in methods}
    for recording in data['recordings']:
        hypothesis = corpus / 'drafts' / f"{Path(recording['audio']).stem}.alignment.json"
        if recording['language'] != 'en' or not hypothesis.is_file():
            continue
        segments = json.loads(hypothesis.read_text())['segments']
        lines = [span for span in recording['spans'] if span['kind'] == 'lyric']
        postings = defaultdict(list)
        with sqlite3.connect(':memory:') as db:
            db.execute("CREATE VIRTUAL TABLE unicode61 USING fts5(lyric, tokenize='unicode61')")
            db.execute("CREATE VIRTUAL TABLE porter USING fts5(lyric, tokenize='porter unicode61')")
            for i, line in enumerate(lines, 1):
                lyric = line['referenceText']
                db.execute('INSERT INTO unicode61(rowid, lyric) VALUES (?, ?)', (i, lyric))
                db.execute('INSERT INTO porter(rowid, lyric) VALUES (?, ?)', (i, lyric))
                for token in set(words(lyric)):
                    postings[token].append(i)
            for index, line in enumerate(lines, 1):
                seen = [entry['text'] for entry in segments
                        if line['startMs'] < entry['end'] * 1000 and entry['start'] * 1000 < line['endMs']]
                query = ' '.join(seen)
                if not query.strip() or re.fullmatch(r'\s*\[[^]]+\]\s*', query):
                    continue
                total += 1
                started = time.perf_counter()
                votes = defaultdict(float)
                for token in set(words(query)[-12:]):
                    for row in postings[token]:
                        votes[row] += 1 / len(postings[token])
                exact = sorted(votes, key=lambda row: (-votes[row], row))[:5]
                stats['exact']['queryMs'] += (time.perf_counter() - started) * 1000
                rows = {'exact': exact}
                for table in methods[1:]:
                    started = time.perf_counter()
                    rows[table] = query_fts(db, query, table)
                    stats[table]['queryMs'] += (time.perf_counter() - started) * 1000
                for method, result in rows.items():
                    stats[method]['recallAt5'] += int(index in result)
                    stats[method]['top1'] += int(bool(result) and index == result[0])
    return {'eligibleDraftLines': total, 'methods': stats,
            'scope': 'Exploratory candidate retrieval on draft alignments. Overlapping ASR segments may contain adjacent lines.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.write_text(json.dumps(compare(args.corpus), indent=2) + '\n')


if __name__ == '__main__':
    main()
