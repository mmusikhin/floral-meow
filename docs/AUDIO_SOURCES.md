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
| [Mild Wind Background Noise by Bashar3A](https://opengameart.org/content/mild-wind-background-noise) | Cedar Peak wind. The section from 8 to 33 seconds uses two 120 Hz high-pass filters, a 7.6 kHz low-pass filter and a 3-second equal-power crossfade between the tail and head. The resulting 22-second loop is stored as mono MP3 at 24 kHz and 40 kbps. |

The sound bank also contains level-matched edits of the project’s supplied sword swing, bobber landing and bite recordings. The unmodified source MP3s are kept in `assets/audio-source/` for editing the bank. The runtime loads the sword and bobber cues by offset from `effects.mp3`. The supplied menu, meadow, Pip and Hazel recordings are individual MP3 loops alongside the existing cave theme and river and forest ambience in `public/audio/`.

Level-match short cues over the loudest 100 ms using a perceptual filter and control their peaks before encoding. In-game volume sliders control music and effects independently.

Edit `src/content/audioMix.ts` to set the shared gain of each of the five music themes, three ambience loops and individual effects. Local overrides in the optional, Git-ignored `src/content/audioMix.local.ini` are bundled by Vite as described in the [README](../README.md#настройка-звука). The sound-bank clips use short fades at their boundaries and a high-shelf cut to soften sharp high frequencies. The original quest chime in `effects.mp3` is now the hand-in sound (`turnIn`).

The revised effects bank uses these CC0 recordings in `assets/audio-source/`.

| Source | Local file | In-game use |
| --- | --- | --- |
| [SlowStepsOnGrass04 by falcospizaetus](https://freesound.org/people/falcospizaetus/sounds/489950/) | grass-steps.mp3 | Eight individual contacts, filtered and shortened to soften the scrape |
| [Retro-Styled Footsteps – Stone by MalikArsYasakani](https://freesound.org/people/MalikArsYasakani/sounds/845027/) | stone-steps.mp3 | Three isolated taps for rocks and cave floors |
| [Plant Harvest 04 by Valenspire](https://freesound.org/people/Valenspire/sounds/699493/) | flower-pick.wav | Soft stem pluck, 0.040–0.500 seconds with short fades |
| [Swishes by artisticdude](https://opengameart.org/content/swishes-sound-pack) | plant-swish.wav | Swish 7 under both plant voices, filtered and shortened for jumps |
| [Monster Grunt 1 by jackieAZ](https://freesound.org/people/jackieAZ/sounds/262430/) | snapflower-grunt.wav | Snapflower lunge, 0.045–0.540 seconds |
| [Monster snarl 3 by pikachu09](https://freesound.org/people/pikachu09/sounds/204610/) | cave-growl.wav | Cave bloom lunge, 0.440–1.300 seconds at original speed, selection 03 «Резкий оскал» |
| [reel.wav by j1987](https://freesound.org/people/j1987/sounds/95564/) | fishing-reel.wav | Line retrieval, 14.610–15.390 seconds with short fades |
| [75 CC0 breaking / falling / hit sfx by rubberduck](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | wood-hit.wav | `bfh1_wood_hit_03.ogg` for `strike` on contact, separate from the swing |
| [Water, Splash and Slime by rubberduck](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | fish-splash.wav | Splash 02 on a successful hook |
| [Level up, power up, Coin get by WobbleBoxx](https://opengameart.org/content/level-up-power-up-coin-get-13-sounds) | gift-bells.wav | `Rise06.aif` (04 «Золотые колокольчики») for `reward` when claiming a gift |
| [85 Short music jingles by Kenney](https://opengameart.org/content/85-short-music-jingles) | catch-jingle.wav | `jingles_STEEL15.ogg` (08 «Солнечный улов») for `catchFish` when showing the catch |

Ground travel drives both the paw animation and the audio cadence. Running raises playback rate and gain. Takeoff and landing use the material at each contact, including wood from the original bank. A push-off within 95 ms of the previous contact shares its sound. Each jump also triggers a 156 ms air swish at takeoff, including frog and pogo jumps.

The recordings below were supplied for Floral Meow. The CC0 designation above does not apply to them. The original files are stored in `assets/audio-source/`. The builder trims unused silence, sets peaks and packs the clips into `foley.mp3`.

| Supplied file | Local source | Cue and trigger |
| --- | --- | --- |
| Click.wav | click.wav | `ui` on control activation, including Resume, Close, dialogue replies and keyboard dismissals |
| Hint_Light.mp3 | hint-light.mp3 | `hint` on entering a control with a pointer |
| email-notification-inbox-click.wav | quest-notification.wav | `quest` on acceptance and `bouquet` on the last required flower use one clip with separate levels |
| Meow.mp3 | meow.mp3 | `meow` on drowning, being eaten, falling out of the world or dropping from the summit. The summit uses a single softer playback at original speed, delayed by 650 ms only when the floor breaks. Petting the kitten in the main menu uses two thirds of the normal defeat volume. |
| Preparation_Atack.mp3 | preparation.mp3 | `warning` when a snapflower winds up |
| Teeth_Chattering.mp3 | teeth.mp3 | `snap` on a miss and `shield` on a block share a clip |
| Сrunch.mp3 | crunch.mp3 | `bite` and `caveBite` share a clip when the kitten is caught |

Run `python assets/audio-source/render_foley.py` with FFmpeg on PATH to regenerate the bank, its time index and its content hash. The game appends this hash to the bank URL so cached audio stays in sync with the offsets. Production builds load the checked-in audio files directly.
