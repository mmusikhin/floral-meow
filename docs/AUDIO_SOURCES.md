# Audio sources

The short effects load from `public/audio/effects.mp3`. `src/content/soundClips.ts` addresses each clip in the recording. The source sounds were trimmed, filtered, layered and level-matched for the game. The downloaded recordings below are CC0 1.0 and carry no mandatory attribution.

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

The sound bank also contains level-matched edits of the project’s supplied sword swing, bobber landing and bite recordings. The unmodified source MP3s are kept in `assets/audio-source/` for editing the bank. The runtime loads the sword and bobber cues by offset from `effects.mp3`. The main theme, cave theme, river and forest ambience remain separate loops in `public/audio/`.

Both music loops are mastered to approximately −23 LUFS integrated. Level-match short cues over the loudest 100 ms using a perceptual filter and control their peaks before encoding. In-game volume sliders control music and effects independently.

Edit `src/content/audioMix.ts` to set the gain for each recording. The sound-bank clips use short fades at their boundaries and a high-shelf cut to soften sharp high frequencies.
