# Updraft

**Tagline:** Throw a paper plane through a new daily wind course inside a Reddit post—and race the live ghosts of every pilot who flew before you.

## Inspiration

Everyone has folded a paper plane, thrown it across a room, and immediately argued over why it nose-dived. Turning that two-second impulse into a shared daily ritual on Reddit felt irresistible: one sky for the entire subreddit, changing every midnight, where the planes gliding beside you aren't AI bots—they're the real flights of the Redditors ahead of you on today's leaderboard.

## What it does

- **Instant two-control flight inside a Reddit post:** Tap **Throw** or pull back from the plane to slingshot your launch angle, then hold anywhere (or press `Space` / `↑`) to pitch up and climb, and release to glide forward. First-time flyers get context-aware climb/glide cues matched to touch or desktop controls, and an instant finish clock the millisecond they cross the gate.
- **Real ghost racing with checkpoint splits:** Pick any rival on the board, your personal best, or the par pilot to chase side-by-side. Colored flight trails show exactly where rivals caught a thermal or threaded a boost ring, and the result card breaks down checkpoint splits so you immediately see where to shave off another half-second.
- **A new verified wind course every day:** Each UTC date seeds a fresh sky theme (from Tailwind Tuesday to Sunday Drift) with thermals, wind bands, boost rings, and drifting balloons. An autopilot tests every course to guarantee it's finishable and sets gold, silver, and bronze par times automatically. Daily medals roll into Monday–Sunday weekly standings, seven-day personal flight logs, streaks, and local per-course personal time goals.
- **Built for subreddit communities:** Players can design their own eight-sector tracks in the **Course workshop**, prove them with the server test pilot, and publish them as playable Reddit race posts with separate leaderboards and pinned challenge ghosts. Sunday's post automatically spotlights the week's top community courses and newest challenges.

## How we built it

- **Shared deterministic physics (`src/shared/sim.ts`):** Both the HTML5 Canvas client and the Devvit server run the exact same 60 fps fixed-timestep aerodynamics engine.
- **Server-replayed leaderboards & real ghosts (`src/server/`):** When you cross the finish gate, the client sends only your launch vector `(lx, ly)` and the frame numbers where you pressed or released climb. The server re-simulates the entire flight before storing your verified time and input ghost in Devvit Redis—so every leaderboard rank is cheat-resistant and every ghost is a real flight, never interpolated positions.
- **Devvit Web Interactive Posts (`src/client/`, `public/`):** Split into an ultra-fast inline feed preview (`splash.html` showing live ghost trails, yesterday's podium, featured community course, and countdown) and a responsive expanded canvas (`game.html`) with dedicated touch hold-to-climb controls, keyboard accessibility, and graceful offline fallbacks.

## Challenges we ran into

- **Making two inputs feel genuinely aerodynamic:** Balancing lift, drag, stall recovery, and thermal boosts took dozens of physics iterations so a 30-second first flight feels joyful and forgiving while still rewarding skilled players who chain thermals into boost rings.
- **Guaranteeing 365 playable daily courses:** Procedural wind bands and balloons can accidentally form unfair walls. Running an automated pilot across every generated day—and testing 365 days in our unit suite—ensures every daily sky is solvable and par times stay sharp.
- **Resilient webview networking:** Reddit mobile sessions drop or stall mid-flight. We engineered strict request timeouts, single-flight share locks, atomic best-run updates, and decoupled non-critical reads (streaks, tallies, podiums) so a Redis hiccup never discards a verified finish.

## Accomplishments that we're proud of

- **Ghosts you can trust:** Every rival plane soaring alongside you on screen is re-simulated live from server-verified player inputs, down to the exact frame they pulled up into a thermal.
- **Full zero-ops community loop:** Automated daily posts, instant finishes, live rival splits, personal goals, Course Workshop publishing with server autopilot gating, moderator removal menus, Sunday weekly recaps, and opt-in comment sharing—backed by 114 automated tests.

## What's next for Updraft

- **Head-to-head comment brackets:** Turn pinned challenge posts into multi-round subreddit tournaments where top ghosts advance automatically.
- **Custom wind-course playlists:** Let moderators curate weekly themed packs from top-voted Course Workshop builds.
- **Seasonal sky themes & paper liveries:** Unlock clean origami fold patterns tied to weekly medal streaks.

## Built with

`devvit` `devvit-web` `typescript` `html5-canvas` `esbuild` `redis` `biome` `node-test`

## Links

- **Play today's race:** https://www.reddit.com/r/updraft_daily_dev/comments/1ydvydz/updraft_dec_6_brisk_spire_sunday_drift/
- **Community course showcase:** https://www.reddit.com/r/updraft_daily_dev/comments/1yabmbx/
- **Demo subreddit:** https://www.reddit.com/r/updraft_daily_dev/
- **Devvit app listing:** https://developers.reddit.com/apps/updraft-daily
- **Live Reddit video:** https://youtu.be/KYHMYAWMuhU
- **Local Devvit walkthrough:** https://youtu.be/-eHnO1w_3ok
- **Repository:** https://github.com/himanshu748/updraft
- **Devpost:** https://devpost.com/software/updraft-vjakg5
