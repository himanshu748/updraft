# Updraft development

Use Node 24 or newer. From the repo root:

```sh
npm ci
npm run preview
npm test
```

The preview at http://localhost:5180 uses in-memory Redis and seeded ghosts.
`npm test` checks types and formatting, runs the unit tests, and builds the client
and server. `npm run playtest` installs a build on a Reddit test community
using the Devvit CLI. `npm run publish` prepares and uploads a release for review.

## Set the featured course from the CLI

After a version with the setting is uploaded and installed, run these from the
repository with Devvit signed in as the app owner:

```sh
npx devvit whoami
npx devvit settings set featuredCoursePostId
npx devvit settings list
```

At the prompt, enter the post fullname. Only an existing, unremoved Updraft community-course post in
`r/updraft_daily_dev` can override the moderator selection. A blank or invalid
value falls back to **Feature Updraft community course** in the mod menu.
This setting changes neither the Reddit post author nor the designer credit.

## Retire a course and publish the app showcase

After installing the release on `r/updraft_daily_dev`, run the following as
`u/jhahimanshu653`:

```sh
npx devvit settings set retiredCoursePostIds
npx devvit settings set publishShowcaseCourse
npx devvit settings list
npx devvit logs r/updraft_daily_dev updraft-daily
```

Enter `t3_1ya491h` (or a comma-separated list) for retirement and `publish`
for the showcase. The curation job runs every five minutes. It removes only
posts mapped to this installation's Workshop courses in the development
subreddit. Retired courses are no longer playable or eligible for featuring.
Look for `Retired Updraft community course` and `Published Updraft showcase`
in the logs, then set `featuredCoursePostId` to the new post ID.

The showcase is posted by the app account, credited in-game to **Updraft**,
and tested by the deterministic test pilot before publication. That test
does not write a score. If saving the course fails, the scheduler automatically
tries again. To clear a pending receipt left by the older write order, set
`publishShowcaseCourse` to `reset` and wait for `Reset the unsubmitted Updraft
showcase` in the logs, then set it back to `publish`. Reset only clears a
pending receipt when there is no saved course record; it never clears a known
post ID or retries an ambiguous Reddit submission.

## Local playtest results

At commit `4016986`, keyboard and touch emulation each completed five local
flight attempts through the result screen. The two current-day and two archived
attempts per viewport returned a server response. The fifth opened the archived
Nov 21 Lucky Ridge course with all API requests blocked and showed that the
leaderboard was unavailable. A separate blocked-API check on both viewports
opened the current-day course from its splash and reached the result screen.

One assisted finish per viewport used drag to launch and a scripted climb.
The local server replay saved both at 1,157 frames (19.28 seconds).
`npm test` passed all 65 tests, type checking, lint, and the production build.
[Local Devvit walkthrough](https://youtu.be/-eHnO1w_3ok)

## Mobile judge check

1. Open the [submitted Nov 21 Lucky Ridge post](https://www.reddit.com/r/updraft_daily_dev/comments/1y1itqc/updraft_nov_21_lucky_ridge_starlit_saturday/) in a narrow mobile browser while signed out. The post should offer the archived course on its splash. In builds with the flight briefing, look for a course-specific tip beside the posted course's name and gold par; these details should render even when the leaderboard is unavailable.
2. Tap **Throw** and complete a flight. The result should show your finish time. A guest result stays local. Sign in if you want to save a time or ghost to Reddit.
3. If the inline player is unavailable, use the [local Devvit walkthrough](https://youtu.be/-eHnO1w_3ok) or the preview command above. Those routes use the local server. Track native mobile evidence in [issue #30](https://github.com/himanshu748/updraft/issues/30).

For builds with the expanded game's **Throw plane** button, check that tapping it
launches the plane, touching and holding the sky climbs, and **Fly again**
restores the launch control. A left drag still sets the launch angle; returning
the drag to its starting point before lifting your finger should not launch.

## How the race works

Use **Throw plane** for a ready-made launch, or drag back to the left across the
sky and release to set your own aim. Hold to pitch up and release to glide.
Space and Up Arrow work as keyboard controls. Thermals provide lift, rings
give a boost, and balloons slow the plane down. Each course has bronze, silver
and gold times.

[Shared simulation](../src/shared) handles the course, physics and par times.
The [Devvit server](../src/server) replays each input sequence before accepting
a time into Redis. [The client](../src/client) draws the race and ghosts on canvas.

The daily job posts at 00:01 UTC. Moderators can post on demand. Old posts keep
their own courses and leaderboards. Signed-out players can fly, and signing in
saves results. Streaks use Reddit flair, and players can share a time in a comment.

[Install the Reddit app](https://developers.reddit.com/apps/updraft-daily)
