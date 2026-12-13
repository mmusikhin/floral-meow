# Audio sources

The original short effects load from `public/audio/effects.mp3` using the time index in `src/content/soundClips.ts`. Cues in `foley.mp3` take precedence when that bank is available. The source sounds were trimmed, filtered, layered and level-matched for the game. The downloaded recordings below are CC0 1.0 and carry no mandatory attribution.

| Source | Used for |
| --- | --- |
| [Impact Sounds by Kenney](https://kenney.nl/assets/impact-sounds) | Five grass footsteps |
| [Fantozzi’s Footsteps](https://opengameart.org/content/fantozzis-footsteps-grasssand-stone) | Four stone footsteps |
| [Different Steps by TinyWorlds](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) | Leaf rustle for grass steps, plants and flower pickup |
| [100 CC0 SFX #2 by rubberduck](https://opengameart.org/content/100-cc0-sfx-2) | Three wood footsteps |
| [Creature SFX](https://opengameart.org/content/80-cc0-creature-sfx) and [Creature SFX #2](https://opengameart.org/content/80-cc0-creture-sfx-2) by rubberduck | Frog hop, plant anticipation, lunges and bites |
| [Water, Splash and Slime by rubberduck](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | Sinking, falling in and pulling a fish from the water |
| [Breaking, Falling and Hit by rubberduck](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | Jaw snaps, impacts, crystals and rockfall |
| [Swishes by artisticdude](https://opengameart.org/content/swishes-sound-pack) | Quick movement, casts, lunges and transitions |
| [Interface Sounds](https://kenney.nl/assets/interface-sounds), [RPG Audio](https://kenney.nl/assets/rpg-audio) and [Short Music Jingles](https://opengameart.org/content/85-short-music-jingles) by Kenney | Menus, journal, equipment, jump foley, fishing reel and reward cues |
| [Ambient Bird Sounds by isaiah658](https://opengameart.org/content/ambient-bird-sounds) | Birdsong in the forest ambience loop |
| [Windy Mountain Plains by dwightsabeast](https://freesound.org/people/dwightsabeast/sounds/321412/), [restored by Godhasspoken4](https://freesound.org/people/Godhasspoken4/sounds/581531/) | Wind recorded on an exposed summit near Manti, Utah. A filtered excerpt with a crossfade forms the 22-second mono MP3 loop for Cedar Peak. |

The sound bank also contains level-matched edits of the project’s supplied sword swing, bobber landing and bite recordings. The unmodified source MP3s are kept in `assets/audio-source/` for editing the bank. The runtime loads the sword and bobber cues by offset from `effects.mp3`. The supplied menu, meadow, Pip and Hazel recordings are individual MP3 loops alongside the existing cave theme and river and forest ambience in `public/audio/`.

Level-match short cues over the loudest 100 ms using a perceptual filter and control their peaks before encoding. In-game volume sliders control music and effects independently.

Edit `src/content/audioMix.ts` to set the gain for each recording. The sound-bank clips use short fades at their boundaries and a high-shelf cut to soften sharp high frequencies.

The revised grass steps use trimmed [Dry Grass Steps by qubodup](https://freesound.org/people/qubodup/sounds/442826/). The stone steps use isolated taps from [Retro-Styled Footsteps – Stone by MalikArsYasakani](https://freesound.org/people/MalikArsYasakani/sounds/845027/). Both recordings are CC0. The copies used to build the bank are in `assets/audio-source/`.

The six recordings below were supplied for Floral Meow. The CC0 designation above does not apply to them. The original files are stored in `assets/audio-source/`. The builder trims unused silence, sets peaks and packs the clips into `foley.mp3`.

| Supplied file | Local source | Cue and trigger |
| --- | --- | --- |
| Click.wav | click.wav | `ui` on control activation |
| Hint_Light.mp3 | hint-light.mp3 | `hint` on entering a control with a pointer |
| Meow.mp3 | meow.mp3 | `meow` on drowning, being eaten, falling out of the world or dropping from the summit |
| Preparation_Atack.mp3 | preparation.mp3 | `warning` when a snapflower winds up |
| Teeth_Chattering.mp3 | teeth.mp3 | `snap` on a miss and `shield` on a block share a clip |
| Сrunch.mp3 | crunch.mp3 | `bite` and `caveBite` share a clip when the kitten is caught |

The bank also contains synthesized cues for flower pickup, jumping, sword impact, plant lunges and fishing. Run `python assets/audio-source/render_foley.py` with FFmpeg on PATH to regenerate the bank and its time index. Production builds load the checked-in audio files directly.
