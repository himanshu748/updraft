# Updraft

A daily paper-plane race inside a Reddit post.

**How a round plays (about a minute):** open today's post and tap **Throw**. Drag back
from the plane and let go to launch. Hold to climb, release to glide. Ride thermals for
lift, thread boost rings for speed, dodge balloons, and cross the finish gate. Your time
shows up straight away. Then race the par pilot, your own ghost, or a pilot from the
leaderboard, and shave off another second. Everyone in the subreddit flies the same
course today, and tomorrow brings a new one.

[Play today's judge race](https://www.reddit.com/r/updraft_daily_dev/comments/1ydvydz/updraft_dec_6_brisk_spire_sunday_drift/) · [Judge proof and limits](PROOF.md)

<img src="docs/preview.jpg" width="640" alt="Updraft paper plane ready to launch on the daily course">

[Open the current race on Reddit](https://www.reddit.com/r/updraft_daily_dev/comments/1ydvydz/updraft_dec_6_brisk_spire_sunday_drift/) ·
[Demo subreddit](https://www.reddit.com/r/updraft_daily_dev/) ·
[Live Reddit evidence](https://youtu.be/KYHMYAWMuhU) ·
[Local Devvit walkthrough](https://youtu.be/-eHnO1w_3ok) ·
[Devpost](https://devpost.com/software/updraft-vjakg5)

## How to play

1. [Open the current judge race](https://www.reddit.com/r/updraft_daily_dev/comments/1ydvydz/updraft_dec_6_brisk_spire_sunday_drift/) and choose **Throw** or **Chase**. For newer courses, use [the demo subreddit](https://www.reddit.com/r/updraft_daily_dev/).
2. Tap to launch, or drag back from the plane and release to aim your throw. Hold to climb and release to glide. Space and Up Arrow also launch and climb.
3. Use thermals for lift and boost rings for speed. Avoid balloons and fly through the finish gate to set a time.

You can race ghosts as a guest. The first flight gives you a cue when you hold to climb and again when you release to glide. Sign in only if you want to save your time and ghost. See the [mobile judge check](docs/development.md#mobile-judge-check).
Your finish time appears immediately. The leaderboard waits for the server to replay your flight.
After your run, check the splits to see where you gained or lost time. Race your personal best, the par pilot, or a pilot from the leaderboard next. Daily medals build the weekly standings from Monday through Sunday. Signed-in pilots can see seven days of their own saved finishes in the post's UTC week and can join the subreddit from the result card.

Set a **personal time goal** on the results card, then try to meet it on your
next flight. Goals are saved locally per course, work without signing in,
and never affect medals, scores, or the leaderboard.

### Course workshop

Open **Course workshop** from a race preview. Name your course, then choose a
sky and what to place in each of eight sectors. **Test course** runs the test
pilot on the server. Publish a passing design to give it a separate race post,
leaderboard, and ghosts. Publishing requires a signed-in Reddit account and is
limited to one course per hour per account. Moderators with post permissions can
choose **Remove Updraft community course** from a community post's menu.
Community flights do not affect daily or weekly standings.

Sunday’s daily post shows that Monday–Sunday UTC week’s three most-flown
community courses (signed-in, verified finishes) and three newest community
challenge posts. Past Sunday posts retain their own weekly recap. Activity is
recorded from this release onward; the recap does not backfill old races.

Finish a race from a pinned challenge post to unlock **Share verified time as
Updraft**. The app posts one anonymous time and its gap to that challenge's
original ghost. Only the challenge's own verified flights qualify; a personal
best set elsewhere on the same course does not. No reply is posted automatically.

Try [Updraft Ridge Showcase, the live community-course example](https://www.reddit.com/r/updraft_daily_dev/comments/1yabmbx/).

When a course is featured, use its chase button on the daily post. Open the
**Course leaderboard** after flying, then return to the daily post to see its
separate daily board.

The local preview uses in-memory storage and a mock Reddit post, so it can run
the whole workshop-to-race flow without posting to Reddit.

## Judge notes

Latest live evidence: the December 5 post recorded both owner test accounts on the same leaderboard, and the archived December 4 leaderboard recorded `u/iced_americano_26`, a username outside those owner accounts. The deployed mobile build shows a large hold-to-climb control on touch screens. These are server records; the outside username is not proof of human performance. Exact evidence and caveats are in [PROOF.md](PROOF.md).

## How it uses Devvit

Devvit Web puts the race inside a Reddit post. A scheduled job posts the daily
course, and Devvit Redis stores times, ghosts, and streaks. The server replays the
same flight inputs before recording a leaderboard time.

## Quickstart

From a fresh clone with Node 24 or newer:

```sh
npm ci && npm run preview
```

Open http://localhost:5180 for a local race with seeded ghosts.

[Devvit app listing](https://developers.reddit.com/apps/updraft-daily) ·
[Development](docs/development.md) · [BSD 3-Clause](LICENSE)
