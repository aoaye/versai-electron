#!/usr/bin/env python3
"""Offline rehearsal analysis. Estimates are for review, never live control."""
import argparse
import json
from pathlib import Path
import subprocess

import numpy as np

RATE = 22050
FRAME = 4096
HOP = 512
NAMES = 'C C# D D# E F F# G G# A A# B'.split()
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def measure(path):
    pcm = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-threads', '1', '-i', str(path), '-vn', '-t', '900',
        '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'
    ])
    samples = np.frombuffer(pcm, dtype='<f4')
    if len(samples) < FRAME:
        return {'seconds': len(samples) / RATE, 'tempoCandidates': [], 'keyCandidates': [], 'beatsSeconds': [], 'chroma': []}
    frames = np.lib.stride_tricks.sliding_window_view(samples, FRAME)[::HOP]
    window = np.hanning(FRAME)
    bins = np.fft.rfftfreq(FRAME, 1 / RATE)
    mask = (bins >= 65) & (bins <= 2500)
    pitch = np.round(69 + 12 * np.log2(bins[mask] / 440)).astype(int) % 12
    chroma = np.zeros((len(frames), 12))
    flux = np.zeros(len(frames))
    previous = np.zeros(len(bins))
    for first in range(0, len(frames), 128):
        spectrum = np.abs(np.fft.rfft(frames[first:first + 128] * window, axis=1))
        for note in range(12):
            chroma[first:first + len(spectrum), note] = spectrum[:, mask][:, pitch == note].sum(axis=1)
        compressed = np.log1p(spectrum)
        changes = np.diff(np.vstack([previous, compressed]), axis=0)
        flux[first:first + len(spectrum)] = np.maximum(0, changes).mean(axis=1)
        previous = compressed[-1]
    candidates = tempo(flux)
    return {
        'seconds': round(len(samples) / RATE, 3),
        'tempoCandidates': candidates,
        'keyCandidates': keys(chroma.sum(axis=0)),
        'beatsSeconds': beats(flux, candidates),
        'chroma': chroma
    }


def tempo(flux):
    centered = flux - np.mean(flux)
    energy = np.dot(centered, centered)
    if energy < 1e-8:
        return []
    minimum = round(60 * RATE / HOP / 205)
    maximum = min(len(flux) // 3, round(60 * RATE / HOP / 50))
    scores = {lag: float(np.dot(centered[lag:], centered[:-lag]) / energy)
              for lag in range(minimum - 1, maximum + 2)}
    peaks = sorted((lag for lag in range(minimum, maximum + 1)
                    if scores[lag] > max(0.08, scores[lag - 1], scores[lag + 1])),
                   key=scores.get, reverse=True)
    return [{'bpm': round(60 * RATE / HOP / lag, 1), 'score': round(scores[lag], 3)}
            for lag in peaks[:3]]


def beats(flux, candidates):
    if not candidates:
        return []
    period = round(60 * RATE / HOP / candidates[0]['bpm'])
    phase = max(range(period), key=lambda offset: flux[offset::period].sum())
    radius = max(1, period // 5)
    grid = range(phase, len(flux), period)
    result = []
    for frame in grid:
        first = max(0, frame - radius)
        end = min(len(flux), frame + radius + 1)
        beat = first + int(np.argmax(flux[first:end]))
        result.append(round((beat * HOP + FRAME / 2) / RATE, 3))
    return result


def keys(profile):
    if np.std(profile) < 1e-8:
        return []
    ranked = []
    for root, name in enumerate(NAMES):
        for mode, template in [('major', MAJOR), ('minor', MINOR)]:
            score = np.corrcoef(profile, np.roll(template, root))[0, 1]
            ranked.append({'key': f'{name} {mode}', 'score': round(float(score), 3)})
    return sorted(ranked, key=lambda row: row['score'], reverse=True)[:3]


def compare_chart(chroma, sections):
    """Score explicit timed chart regions against pitch-class energy, for offline ablations."""
    rows = []
    for section in sections:
        start = float(section['startSeconds'])
        end = float(section['endSeconds'])
        if not 0 <= start < end or not section['chords']:
            raise ValueError('Each section needs an increasing time range and a non-empty chord chart')
        first = max(0, round(start * RATE / HOP))
        limit = min(len(chroma), round(end * RATE / HOP))
        if first >= limit:
            continue
        for candidate in sections:
            weights = []
            for chord in candidate['chords']:
                root = NAMES.index(chord['root'])
                third = 3 if chord.get('minor', False) else 4
                weights.append([(root + step) % 12 for step in (0, third, 7)])
            pieces = np.array_split(chroma[first:limit], len(weights))
            total = sum(piece.sum() for piece in pieces)
            matched = sum(piece[:, chord].sum() for piece, chord in zip(pieces, weights))
            rows.append({'observed': section['label'], 'candidate': candidate['label'],
                         'agreement': round(float(matched / total), 3) if total else None})
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('audio', type=Path, nargs='+')
    parser.add_argument('--chart', type=Path, help='JSON array of timed sections with label and chords')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    if args.chart and len(args.audio) != 1:
        parser.error('--chart requires exactly one recording')
    chart = json.loads(args.chart.read_text()) if args.chart else None
    recordings = []
    for path in args.audio:
        report = measure(path)
        chroma = report.pop('chroma')
        if chart:
            report['chartAgreement'] = compare_chart(chroma, chart)
        recordings.append({'file': path.name, **report})
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({'method': 'offline-prototype-v1', 'recordings': recordings}, indent=2) + '\n')


if __name__ == '__main__':
    main()
