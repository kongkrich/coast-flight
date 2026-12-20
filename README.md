# Coast Flight

A flight game over a coast of hills and water, built for the [make.fun](https://make.fun) best flight game
bounty. It is plain static files: `game/` opens in a desktop browser and plays with no build step, no
network request and no library.

![the aircraft on the strip before the departure](screenshots/1-departure.jpg)

## The flying

The aircraft is a light one, and it flies like one. The flight is the standard two-degree-of-freedom
point-mass model:

- the **speed** follows the thrust along the nose less the drag;
- the **flight path angle** follows the lift along the path less the weight along it;
- the **pitch attitude** is what the pilot commands through the elevator, and the **angle of attack** is the
  difference between the attitude and the flight path;
- the wing **stalls** past its limit angle, and the lift falls away with it.

The numbers are a real aeroplane's: 1150 kg, a 19.7 square metre wing, cruising at 60 m/s, stalling at
25 m/s, and topping out at 88 m/s at full throttle. The stall, the drag that grows with the angle of
attack, the gear's extra drag and its fuel, and the fuel gauge that runs down, are all in the model.

![the coast and the hills from the air, the instruments lit](screenshots/2-over-the-coast.jpg)

## The world

The world is a pure function of distance along it, so it can be read at any point without keeping a mesh:
two sine trains of hills, a beach, a sea that rises slowly along the coast, and three **runway strips** cut
as level shelves into the hills, so an aircraft on final has level ground under it before it reaches the
threshold.

## The missions

Four missions, flown as one sortie:

1. **Departure** — take off from the strip, climb to 300 m and hold it.
2. **Target Ring** — fly through the three target rings, in order.
3. **Circuit** — past the beacon, then back to the strip.
4. **Landing** — land on the strip: on the centreline, under 4 m/s down, on the wheels.

The fuel, the stall and the clock are what make a sortie a decision rather than a set piece.

![the aircraft on final over the runway](screenshots/3-on-final.jpg)

## The controls

| key | what it does |
|---|---|
| `W` / `S` or `↑` / `↓` | pitch: nose up, nose down |
| `A` / `D` or `←` / `→` | roll |
| `Q` / `E` | rudder |
| `R` / `Shift` | throttle up |
| `F` / `Ctrl` | throttle down |
| `G` | landing gear |
| mouse | look around |

## Running it

Serve the folder with any static server and open `game/index.html`:

```
node serve.ts            # http://localhost:8080
```

Then `?shot=start`, `?shot=play` and `?shot=end` stage one frame of a real flight each, which is how the
screenshots in `screenshots/` were taken.

The test in `tools/flight-test.mjs` flies the whole sortie with a simple pilot and checks it — take off,
climb, three rings, approach, land:

```
node tools/flight-test.mjs
```

## The layout

| file | what it does |
|---|---|
| `game/src/flight-model.js` | every tuning number and colour, in one place |
| `game/src/flight-physics.js` | the flight: lift, drag, thrust, the stall, the gear, the fuel |
| `game/src/world.js` | the terrain, the sea, the strips and the rings |
| `game/src/mission.js` | the four missions and what counts as doing them |
| `game/src/input.js` | the keyboard and the mouse |
| `game/src/render.js` | what the pilot sees: the world, the cockpit and the instruments |
| `game/src/shots.js` | the screenshot scenes, flown by the same pilot the test uses |
| `game/src/main.js` | the game loop and the screens |
| `main.ts` | hands the game in: copies `game/` and `screenshots/` and writes the dossier |
| `tools/flight-test.mjs` | the test that flies the sortie and checks it |

## Licence

MIT. See `LICENSE`.
