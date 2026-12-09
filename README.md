# Box Crew

A back garden platform fighter for 2 to 5 friends, played in the browser. Five fighters, one garden, and Devan's ultimate turns the whole fight 3D for 8 seconds.

## Play locally

```
npm install
npm run dev
```

Then open the address Vite prints. `npm run build` makes a static site in `dist` that can go on any free static host.

## How multiplayer works

There's no game server. One player hosts and gets a 4 letter code. Friends type the code to join, and the browsers connect straight to each other. The free PeerJS service is only used to find each other.

The host's browser runs the match at 60 frames a second. Everyone else sends their keys to the host and draws what the host sends back.

For testing without internet, run a local PeerJS server and add `?peer=127.0.0.1:9000` to the page address. Add `?debug` to expose the game state in the console.

## Controls

| Action | Keys |
| --- | --- |
| Move | A D or arrows |
| Jump | W, Up or Space |
| Drop through or fast fall | S or Down |
| Light attack | J |
| Heavy attack | K |
| Special | L |
| Ultimate | U |
| Dodge | Shift |
| Controls and leave | Esc |

In 3D mode, W and S move in depth and Space jumps.

## Rules

Everyone starts on 100 health. The lower your health, the further hits send you. You lose a life at zero health or if you fly past the edge of the screen. Three lives by default, and you come back on a cloud and can't be hit for 2 seconds.

The host can change lives, the timer, teams and friendly fire in the lobby. When time runs out, most lives wins, then most health, then sudden death.

Your ultimate charge and cooldowns are only shown to you. Everyone can see everyone's health and lives.

## Project layout

- `src/game` has the rules: fighters, moves, the stage and the simulation
- `src/render` loads the models and draws the garden with the toon look
- `src/net` connects players
- `src/ui` has the in match HUD
- `scripts/prep-assets.mjs` trims the Blender exports into `public/assets`

## Assets

The fighters and garden are modelled and animated in Blender and exported as GLB files. To refresh them after changes in Blender, export again, then run:

```
node scripts/prep-assets.mjs path/to/BoxCrewExport public/assets
```
