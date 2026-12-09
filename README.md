# Box Crew

A back garden platform fighter for 2 to 5 friends, played in the browser. Five fighters, one garden, and Devan's ultimate turns the whole fight 3D for 25 seconds.

Play it at https://box-crew.vercel.app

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

## Accounts

Playing as a guest needs nothing. Players can also create an account with a username, email and password, which keeps their name and tracks their stats on a profile page: matches, wins, losses, win rate, KOs, KOs per match and favourite fighter. Only online matches count. Accounts use a free Supabase project. Profiles are public to read, and stats can only change through one database function that adds a match to your own record, with KOs capped per match.

## Controls

| Action | Keys |
| --- | --- |
| Move | A D or arrows |
| Jump | W, Up or Space. Tap for a short hop, hold for a full jump |
| Drop through or fast fall | S or Down |
| Light attack | J |
| Heavy attack | K |
| Special | L |
| Ultimate | U |
| Dodge | Shift |
| Small hop on the trampoline | Hold S or Down |
| Menu | Tab or Esc |

In 3D mode, W and S move in depth and Space jumps.

## Rules

The trampoline on the lawn throws you up to the pergola or the treehouse. Hold down on it for a small hop instead.

If you get knocked off, touching the side of the garden lets you hang on and slowly slide down. Jump to climb back. You can hang twice before you need to land again, for about two seconds each time.


Everyone starts on 100 health. The lower your health, the further hits send you. You lose a life at zero health or if you fly past the edge of the screen. Three lives by default, and you come back on a cloud and can't be hit for 2 seconds.

The host can change lives, the timer, teams and friendly fire in the lobby. When time runs out, most lives wins, then most health, then sudden death.

Your ultimate charge and cooldowns are only shown to you. Everyone can see everyone's health and lives.

Tab opens the menu with resume, settings and leave. Practice pauses while it's open. Online matches keep going for everyone else.

## Sound

All sound effects and both music tracks are made live in the browser with the Web Audio API, so there are no audio files. "Sunny Patio" plays in the menus and lobby, and "Garden Brawl" plays in matches and gets busier in 3D mode and sudden death. Master, music, effects and screen shake can be changed in settings and are saved in the browser.

## Project layout

- `src/game` has the rules: fighters, moves, the stage and the simulation
- `src/render` loads the models and draws the garden with the toon look
- `src/net` connects players
- `src/audio` has the sound engine, every sound effect, the music and the code that matches sounds to what happens
- `src/ui` has the in match HUD and the settings panel
- `scripts/prep-assets.mjs` trims the Blender exports into `public/assets`

## Assets

The fighters and garden are modelled and animated in Blender and exported as GLB files. To refresh them after changes in Blender, export again, then run:

```
node scripts/prep-assets.mjs path/to/BoxCrewExport public/assets
```
