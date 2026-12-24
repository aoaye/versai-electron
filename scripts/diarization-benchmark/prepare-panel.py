"""Build disposable speech overlap controls from the two existing recordings."""
import argparse
import hashlib
from pathlib import Path
import struct
import wave


def samples(path):
    with wave.open(str(path), 'rb') as audio:
        if (audio.getnchannels(), audio.getframerate(), audio.getsampwidth()) != (1, 16000, 2):
            raise ValueError(f'Expected mono 16 kHz PCM16 input at {path}')
        return [s[0] for s in struct.iter_unpack('<h', audio.readframes(audio.getnframes()))]


def normalize(data):
    peak = max(map(abs, data)) + 1
    return [s * 13500 / peak for s in data]


def render(path, voices, panel):
    mix = []
    for i, voice in enumerate(voices):
        if i and panel and i >= 3:
            overlap = 19200
            for j in range(overlap):
                mix[j - overlap] += voice[j]
            mix.extend(voice[overlap:])
        else:
            if i:
                mix.extend([0] * 6400)
            mix.extend(voice)
    mix.extend([0] * (12800 if panel else 38400))
    with path.open('xb') as output, wave.open(output, 'wb') as audio:
        audio.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
        audio.writeframes(struct.pack(f'<{len(mix)}h', *map(int, mix)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('fixture_dir', type=Path)
    folder = parser.parse_args().fixture_dir
    pair = folder / '1.wav'
    if hashlib.sha256(pair.read_bytes()).hexdigest() != 'f1c877dc01595e28be7147bf2fe38e5268147a868bf3fdb5c37b97f5940e21f3':
        raise ValueError('Expected upstream 1-two-speakers-en.wav as 1.wav')
    audio = samples(pair)
    a, b = normalize(audio[:104000]), normalize(audio[148800:241600])
    c = normalize(samples(Path(__file__).resolve().parents[1] / 'transcribe-spike/fixtures/speech/clip-order/concord.wav'))
    render(folder / 'panel.wav', [a, b, c, b, a, c, b, c, a], True)
    render(folder / 'solo.wav', [a] * 4, False)
