"""Rebuild the revised effects bank with Python 3 and FFmpeg."""

import argparse
from array import array
from math import exp, sin, tau
from pathlib import Path
from random import Random
from subprocess import check_output, run
from tempfile import TemporaryDirectory
import wave

RATE = 24000
ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(__file__).resolve().parent


def samples(seconds):
    return round(seconds * RATE)


def envelope(t, length, attack, decay):
    return min(1, t / attack, max(0, (length - t) / 0.018)) * exp(-t / decay)


def tone(length, start, end, gain=1, attack=0.009, decay=0.07):
    result = []
    for frame in range(samples(length)):
        t = frame / RATE
        phase = tau * t * (start + (end - start) * t / (2 * length))
        result.append(gain * sin(phase) * envelope(t, length, attack, decay))
    return result


def lowpass(signal, cutoff):
    memory = 0
    amount = 1 - exp(-tau * cutoff / RATE)
    result = []
    for value in signal:
        memory += amount * (value - memory)
        result.append(memory)
    return result


def bandpass(signal, low, high):
    upper = lowpass(signal, high)
    return [value - base for value, base in zip(upper, lowpass(upper, low))]


def noise(length, low, high, gain, seed, attack=0.012, decay=0.09):
    rng = Random(seed)
    signal = bandpass([rng.uniform(-1, 1) for _ in range(samples(length))], low, high)
    return [gain * value * envelope(i / RATE, length, attack, decay) for i, value in enumerate(signal)]


def layer(length, *events):
    result = [0.0] * samples(length)
    for delay, signal in events:
        for i, value in enumerate(signal, samples(delay)):
            if i >= len(result):
                break
            result[i] += value
    return result


def knock(length, pitch, seed):
    return layer(length,
                 (0, tone(length, pitch, pitch * 0.84, 0.8, 0.0025, 0.026)),
                 (0, tone(length, pitch * 2.63, pitch * 2.48, 0.32, 0.002, 0.016)),
                 (0.002, noise(length, 550, 2650, 0.46, seed, 0.002, 0.018)))


def growl(length, pitch, seed, deep=False):
    breath = noise(length, 150, 1250 if deep else 2200, 1.25, seed, 0.036, 0.20)
    throat = tone(length, pitch, pitch * 0.58, 0.70, 0.035, 0.22)
    overtones = tone(length, pitch * 2.88, pitch * 1.35, 0.34, 0.028, 0.16)
    return [(air + voice + grit) * (0.62 + 0.38 * sin(tau * (18 if deep else 23) * i / RATE))
            for i, (air, voice, grit) in enumerate(zip(breath, throat, overtones))]


def read_recording(ffmpeg, name):
    pcm = check_output([ffmpeg, '-v', 'error', '-i', str(SOURCE / name), '-ac', '1',
                        '-ar', str(RATE), '-f', 'f32le', '-'])
    result = array('f')
    result.frombytes(pcm)
    return result


def excerpt(recording, start, length, low, high):
    take = recording[samples(start):samples(start + length)]
    return bandpass(take, low, high)


def build(ffmpeg):
    grass = read_recording(ffmpeg, 'grass-steps.mp3')
    stone = read_recording(ffmpeg, 'stone-steps.mp3')
    cues = {
        'close': (0.14, [layer(0.13, (0, tone(0.12, 405, 310, 0.78, 0.006, 0.045)),
                               (0, noise(0.08, 380, 1850, 0.30, 52, 0.008, 0.028)))]),
        'gather': (0.24, [layer(0.29, (0, noise(0.13, 420, 2900, 0.8, 11)),
                                (0.036, tone(0.19, 523, 520, 0.45, 0.014)),
                                (0.11, tone(0.18, 660, 657, 0.32, 0.014)))]),
        'turf': (0.26, [excerpt(grass, start, 0.215, 180, 4650) for start in (0.105, 1.225)]),
        'stone': (0.26, [excerpt(stone, start, length, 105, 4300)
                         for start, length in [(0.205, 0.110), (1.132, 0.093), (1.635, 0.080)]]),
        'jump': (0.17, [layer(0.18, (0, noise(0.16, 160, 1550, 0.8, seed, 0.030, 0.09)),
                             (0.018, tone(0.12, pitch, pitch * 1.27, 0.24, 0.022, 0.062)))
                        for seed, pitch in [(65, 200), (21, 215)]]),
        'strike': (0.32, [knock(0.16, 314, 17), knock(0.16, 346, 42)]),
        'warning': (0.33, [layer(0.37, (0, noise(0.32, 580, 2800, 0.98, 3, 0.065, 0.24)),
                                (0.086, growl(0.28, 148, 14)))]),
        'lunge': (0.39, [layer(0.26, (0, growl(0.255, pitch, seed)),
                              (0.018, noise(0.20, 430, 1900, 0.65, seed + 1, 0.02)))
                         for seed, pitch in [(12, 179), (32, 160)]]),
        'snap': (0.37, [layer(0.14, (0, knock(0.10, 455, 8)), (0.018, knock(0.10, 315, 13)))]),
        'bite': (0.41, [layer(0.29, (0, knock(0.13, 337, 5)), (0.032, growl(0.25, 167, 61)))]),
        'caveLunge': (0.40, [layer(0.44, (0, growl(0.42, 139, 43, deep=True)),
                                  (0.025, noise(0.27, 200, 1500, 0.62, 18, 0.045, 0.15)))]),
        'caveBite': (0.43, [layer(0.36, (0, knock(0.16, 248, 56)),
                                 (0.028, growl(0.32, 117, 27, deep=True)))]),
        'reel': (0.23, [layer(0.35, (0, noise(0.33, 470, 2300, 0.42, 82, 0.026, 0.17)),
                              *((i * 0.037, knock(0.065, 395 + i * 19, 12 + i)) for i in range(7)))]),
        'catchSplash': (0.30, [layer(0.44, (0, noise(0.35, 440, 3800, 1.1, 46, 0.023, 0.16)),
                                     *((delay, tone(0.115, pitch, pitch * 1.6, gain, 0.007, 0.033))
                                       for delay, pitch, gain in [(0.01, 330, 0.53), (0.081, 555, 0.29),
                                                                  (0.15, 468, 0.27), (0.238, 702, 0.17)]))]),
        'catchFish': (0.25, [layer(0.56, (0, tone(0.33, 392, 391, 0.65, 0.019, 0.11)),
                                  (0.082, tone(0.39, 494, 492, 0.59, 0.020, 0.15)),
                                  (0.165, tone(0.38, 587, 587, 0.50, 0.021, 0.14)))]),
    }

    bank = array('h', [0] * samples(0.08))
    index = []
    for cue, (peak, takes) in cues.items():
        timings = []
        for signal in takes:
            multiplier = peak / max(map(abs, signal))
            timings.append(f'[{len(bank) / RATE:.6f}, {len(signal) / RATE:.6f}]')
            for i, value in enumerate(signal):
                ramp = min(1, i / samples(0.004), (len(signal) - 1 - i) / samples(0.02))
                bank.append(round(value * multiplier * ramp * 32767))
            bank.extend([0] * samples(0.080))
        index.append(f"  {cue}: [{', '.join(timings)}],")

    with TemporaryDirectory() as temp:
        source = Path(temp) / 'foley.wav'
        with wave.open(str(source), 'wb') as wav:
            wav.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
            wav.writeframes(bank.tobytes())
        run([ffmpeg, '-v', 'error', '-y', '-i', str(source), '-codec:a', 'libmp3lame',
             '-b:a', '96k', str(ROOT / 'public/audio/foley.mp3')], check=True)
    (ROOT / 'src/content/foleyClips.ts').write_text(
        "import type { soundClips } from './soundClips';\n\n"
        "// Generated by assets/audio-source/render_foley.py. Times refer to foley.mp3.\n"
        "export const foleyClips: Partial<Record<keyof typeof soundClips, readonly (readonly [number, number])[]>> = {\n"
        + '\n'.join(index) + '\n};\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ffmpeg', default='ffmpeg')
    build(parser.parse_args().ffmpeg)
