# The Last Lamp: A Night in Kashi

One playable level of a 3D action adventure in the manner of Raji: a wide camera and a small hero, one
colour of light for each place, painted surfaces, light-footed fighting, leaps, a turning-stone puzzle and a great enemy at the end.
The characters, story and art are our own.

## Story (Shiva Purana, Rudra Samhita, Yuddha Khanda, chapter 57)

- Gajasura is the son of Mahishasura. To avenge his father he did hard penance, and Brahma
  granted that no man or woman overcome by desire could kill him.
- He drove the gods from heaven and came to Kashi. The gods asked Shiva for help.
- He fought with arrows, which Shiva broke, and then with a sword. Only the trishul could end it.
- Pierced, he felt he was raised up like an umbrella, and praised Shiva, who had conquered desire.
- He asked Shiva to wear his hide, and to be called Krittivasa, "clad in hide". Shiva agreed, and
  said his body would become the linga Krittivaseshvara in Kashi.

Ours, not the Purana's: the devotee and Shiva coming through him, the soldiers, the three rings, the pillars, and the order of places.

## How Shiva is shown

The player is a human devotee, never Shiva himself. Against Gajasura he fills the bar and calls, and
Shiva is present for a few seconds: he cannot be hurt, and Brahma's boon does not hold against him.
Calm, with a closed mouth; anger only in the eyes. When the devotee's strength is gone he wakes at
the last lit shrine. The end is a blessing, not a kill, and there is no blood. No glow over Shiva's face.

## The level

Landing, steps, first court (fight), broken causeway (leaps), court of the three rings (puzzle),
bridge, bell court (fight with archers and a brute), steps, temple court (Gajasura).

The devotee cannot wear Gajasura down while he stands. Make him charge into a pillar, strike while he
is down, call Shiva when the bar is full, and at the last throw Shiva's trishul.

The evening passes on the way: sunset at the landing, rose over the causeway, violet at the rings, blue
hour in the bell court, midnight and a full moon in the temple court. `MOODS` in `src/world.js` holds
the light, the air and the camera of each place.

## Files

`src/level.js` where things are · `src/sim.js` the rules, no drawing · `src/main.js` drawing and
menus · `src/input.js` controls · `tools/playtest.js` plays the level by script

## Movement

The hero's poses are in `K` in `src/actors.js`, drawn by eye from the clips Muse made (`art/muse/2-moves.md`).
A pose says where the right hand is, which way the trishul looks and where the left hand holds it; both arms
are then bent to reach, so the hands stay on the shaft. Only the drawing changed: when a blow lands is still
decided in `src/sim.js`. Shiva's third strike is a whirl, the devotee's an overhead blow.

Story pages play a film from `assets/films` over the still picture, which stays if the film cannot play.
