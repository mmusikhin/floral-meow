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


def read_recording(ffmpeg, name, rate=RATE):
    pcm = check_output([ffmpeg, '-v', 'error', '-i', str(SOURCE / name), '-ac', '1',
                        '-ar', str(rate), '-f', 'f32le', '-'])
    result = array('f')
    result.frombytes(pcm)
    return result


def excerpt(recording, start, length, low, high):
    take = recording[samples(start):samples(start + length)]
    return bandpass(take, low, high)


def paw_step(grass, start, length):
    signal = lowpass(excerpt(grass, start, length, 165, 2300), 2600)
    # Shorten the shoe drag and match the energy of each contact before peak limiting.
    signal = [v * envelope(i / RATE, length, 0.008, 0.135) for i, v in enumerate(signal)]
    rms = (sum(v * v for v in signal) / len(signal)) ** 0.5
    return [v / max(0.000001, rms) for v in signal]


def build(ffmpeg):
    grass = read_recording(ffmpeg, 'grass-steps.mp3')
    stone = read_recording(ffmpeg, 'stone-steps.mp3')
    swish = read_recording(ffmpeg, 'plant-swish.wav')
    grunt = read_recording(ffmpeg, 'snapflower-grunt.wav')
    growl = read_recording(ffmpeg, 'cave-growl.wav')
    # Keep a little air behind each voice without triggering a second playback.
    air = [v * 0.19 for v in swish]
    jump = bandpass(read_recording(ffmpeg, 'plant-swish.wav', 20000), 280, 3200)
    cues = {
        'ui': (0.38, [read_recording(ffmpeg, 'click.wav')]),
        'hint': (0.24, [read_recording(ffmpeg, 'hint-light.mp3')]),
        'meow': (0.46, [read_recording(ffmpeg, 'meow.mp3')[samples(0.09):samples(1.02)]]),
        'gather': (0.35, [read_recording(ffmpeg, 'flower-pick.wav')]),
        'quest': (0.29, [read_recording(ffmpeg, 'quest-notification.wav')]),
        # Each pair in the recording contains two contacts. Cut before the next rustle.
        'turf': (0.28, [paw_step(grass, start, length)
                        for start, length in [(0.255, 0.190), (0.566, 0.148), (1.213, 0.175), (1.465, 0.165),
                                              (2.842, 0.178), (3.093, 0.187), (3.690, 0.166), (3.980, 0.196)]]),
        'stone': (0.26, [excerpt(stone, start, length, 105, 4300)
                         for start, length in [(0.205, 0.110), (1.132, 0.093), (1.635, 0.080)]]),
        'jump': (0.14, [jump]),
        'strike': (0.32, [knock(0.16, 314, 17), knock(0.16, 346, 42)]),
        'warning': (0.42, [read_recording(ffmpeg, 'preparation.mp3')[:samples(0.72)]]),
        'lunge': (0.40, [layer(len(grunt) / RATE, (0, grunt), (0, air))]),
        'snap': (0.40, [read_recording(ffmpeg, 'teeth.mp3')[:samples(0.22)]]),
        'bite': (0.47, [read_recording(ffmpeg, 'crunch.mp3')[:samples(0.34)]]),
        'caveLunge': (0.39, [layer(len(growl) / RATE, (0, growl), (0.026, air))]),
        'reel': (0.26, [lowpass(read_recording(ffmpeg, 'fishing-reel.wav'), 4400)]),
        'catchSplash': (0.40, [read_recording(ffmpeg, 'fish-splash.wav')[:samples(0.57)]]),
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
            if cue == 'turf':
                multiplier = min(multiplier, 0.031)
            timings.append(f'[{len(bank) / RATE:.6f}, {len(signal) / RATE:.6f}]')
            for i, value in enumerate(signal):
                ramp = min(1, i / samples(0.004), (len(signal) - 1 - i) / samples(0.02))
                bank.append(round(value * multiplier * ramp * 32767))
            bank.extend([0] * samples(0.080))
        names = {'snap': ('snap', 'shield'), 'bite': ('bite', 'caveBite'),
                 'quest': ('quest', 'bouquet')}.get(cue, (cue,))
        for name in names:
            index.append(f"  {name}: [{', '.join(timings)}],")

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
        "export type CueName = keyof typeof soundClips | 'hint' | 'meow' | 'jump' | 'quest' | 'bouquet';\n"
        "export const foleyClips: Partial<Record<CueName, readonly (readonly [number, number])[]>> = {\n"
        + '\n'.join(index) + '\n};\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ffmpeg', default='ffmpeg')
    build(parser.parse_args().ffmpeg)
