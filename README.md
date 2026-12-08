# Updraft

Throw a paper plane through a new daily wind course inside a Reddit post and race the live ghosts of every pilot who flew before you.

[Play today's race on Reddit](https://www.reddit.com/r/updraft_daily_dev/) (newest daily post is at the top) ·
[Demo subreddit](https://www.reddit.com/r/updraft_daily_dev/) ·
[Live Reddit capture](https://youtu.be/KYHMYAWMuhU) ·
[Devpost](https://devpost.com/software/updraft-vjakg5) ·
[Devvit app listing](https://developers.reddit.com/apps/updraft-daily)

![Updraft paper plane mid-flight threading boost rings and riding thermals alongside rival ghosts](https://raw.githubusercontent.com/himanshu748/updraft/main/docs/devpost/thumbnail.png)

## How a round plays

1. **Open today's post** at the top of [r/updraft_daily_dev](https://www.reddit.com/r/updraft_daily_dev/) (a new course posts itself at 00:01 UTC every day) and tap **Throw** or **Chase**.
2. **Launch and fly in two controls:** Tap **Throw** (or drag back from the plane and release to aim your launch angle). Hold anywhere in the sky—or press `Space` / `↑`—to climb; release to glide.
3. **Read the sky:** Ride rising thermals for lift, thread boost rings for speed bursts, weave around headwinds and drifting balloons, and cross the finish gate. Your time appears the instant you cross.
4. **Chase ghosts and shave off seconds:** Race the par pilot, your personal best, or any rival from today's leaderboard. Check checkpoint splits to see where you gained or lost time, set a local personal time goal, and climb the Monday–Sunday weekly medal standings.

You can fly and chase ghosts as a guest. Sign in on Reddit to save verified times, ghosts, streaks, your seven-day weekly flight log, and optional thread result shares.

## Course workshop & community challenges

Open **Course workshop** from any race splash to build your own eight-sector sky—choosing thermals, wind bands, boost rings, and balloons. **Test course** flies the server autopilot to confirm the layout is finishable before you publish it as its own Reddit race post with a dedicated leaderboard and ghosts (one community course per hour per signed-in account; moderators can remove posts from the post menu).

- Try the live showcase course: [Updraft Ridge Showcase](https://www.reddit.com/r/updraft_daily_dev/comments/1yabmbx/).
- Sunday's daily post highlights the week's most-flown community courses and newest challenges.
- Finish a pinned challenge post to unlock **Share verified time as Updraft**—an opt-in share comparing your verified time directly against the challenge ghost.

## Try it locally

Requires Node.js 24 or newer:

```sh
npm ci && npm run preview
```

Open `http://localhost:5180` for a full local race (with seeded ghosts and working Course Workshop) using in-memory storage.

## Under the hood

- **Architecture:** Devvit Web Interactive Post with a zero-dependency TypeScript Canvas client (`src/client/`) and deterministic fixed-step physics simulation (`src/shared/sim.ts`). Instead of trusting client-reported times, the client submits only the launch vector and climb toggle frames; the server replays the exact inputs in `src/shared/sim.ts` before writing scores, ghosts, medals, and streaks to Devvit Redis.
- **Daily automation:** A scheduled Devvit job posts a fresh date-seeded sky every day at UTC midnight; an autopilot verifies every generated course is finishable and computes gold, silver, and bronze par times automatically.
- **Devvit compliance & resilience:** Guest play works offline from post metadata; stalled requests abort cleanly without blocking flight; comment sharing and subreddit joining require explicit player action and fail gracefully to copyable text or community links.
- **Verification & links:** Full live Reddit records, multi-account leaderboard checks, mobile touch controls, and caveats are documented in [PROOF.md](PROOF.md) and [Development](docs/development.md) (including the [mobile judge check](docs/development.md#mobile-judge-check)). See also the [local Devvit walkthrough](https://youtu.be/-eHnO1w_3ok) and [MIT License](LICENSE) (the Devvit template's BSD-3-Clause notice is kept in [LICENSE-devvit-template.md](LICENSE-devvit-template.md)).
