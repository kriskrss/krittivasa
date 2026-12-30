# The Last Lamp

(First called Krittivasa. The folder on the Mac still has that name.)

One level of a 3D action adventure in the manner of Raji. You are a young devotee of Shiva who climbs
through Kashi from sunset to midnight and calls Shiva down to face the demon Gajasura.
Play it at https://kriskrss.github.io/the-last-lamp/

To run it on your own computer, from this folder:

```bash
python3 -m http.server 8123
```

Then open http://localhost:8123

| | Keyboard | Controller (Xbox) | Phone |
|---|---|---|---|
| Walk | `W A S D` or arrows | Left stick | Stick |
| Strike, up to three in a row | `J` or click | X | Strike |
| Throw the trishul | `K` or right click | Y | Throw |
| Leap | `Space` | A | Leap |
| Dodge | `Shift` or `L` | B | Dodge |
| Damaru, when the blue bar is half full | `F` | LB or RB | Damaru |
| Call Shiva, against Gajasura, when the bar is full | `F` | LB or RB | Shiva |
| Turn a wheel | `E` | D-pad up | Turn |
| Pause | `Esc` or `P` | Start | - |

## Files

The story, its source and the rules of the level are in [docs/DESIGN.md](docs/DESIGN.md).

| | |
|---|---|
| `src/sim.js`, `src/level.js` | The rules and the layout, with no drawing |
| `src/main.js`, `world.js`, `actors.js` | Drawing, story cards, scenery, how the figures move |
| `src/input.js`, `src/sound.js` | Controls and sound |
| `art/sheets`, `art/figures` | The painted model sheets and the measurements taken from them |
| `tools/playtest.js` | Plays the whole level by script: `node tools/playtest.js 40` |
| `tools/lift_mesh.py`, `rig_model.py` | Turn a painted sheet into a 3D figure with a skeleton, using TripoSR |
| `art/muse/` | The prompts Muse worked from, and its pictures. The clips stay on the Mac (not in git); small copies are in `assets/films` |
| `tools/lift_statue.py` | Turns one painting of a statue into a model, with TripoSR |
| `tools/make_kit.py` | Models the buildings, cliffs, trees and plants: `blender -b --python tools/make_kit.py` |
| `tools/make_audio.py`, `synth.py` | Make the music (raga Bhairav) and sounds |

Figures: put TripoSR's code in `folder/code` and its model in `folder/model`, then
`TRIPOSR=folder python tools/lift_mesh.py shiva /tmp/shiva.npz` and
`blender -b --python tools/rig_model.py -- shiva /tmp/shiva.npz 999999`.
`synth.py` reads its recorded instruments from the baby-hanuman-platformer folder beside this one.

## Credits

Three.js (MIT, `lib/`). Paintings made with Muse, turned into 3D with TripoSR (MIT, Tripo AI and Stability AI). Instruments from MuseScore General (MIT).
