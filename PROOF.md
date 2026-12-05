# Judge proof

A daily paper-plane race inside Reddit.

[Open the submitted Reddit post](https://www.reddit.com/r/updraft_daily_dev/comments/1y1itqc/).

| Claim                                                      | Evidence                         | How to verify                                                                   |
| ---------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------- |
| The archive links directly to today's course when indexed. | [Open evidence](docs/DEVPOST.md) | On the Reddit post, choose Fly today’s course. The course feed is the fallback. |

**Limits.** Live navigation does not prove scores were submitted or that player counts reached any threshold.

## Owner test accounts

On December 2, 2026, at 390px, `u/jhahimanshu653` opened the archived November 21 Lucky Ridge course and saw [“vs your best”](docs/evidence/owner-primary-390.png). In a separate signed-in Chrome profile, `u/Sad-Magazine9819` opened the same course and saw [“vs u/jhahimanshu653”](docs/evidence/owner-secondary-390.png). This verifies that a saved ghost from one account is offered to another. No new flight, score, or challenge post was submitted.
On December 5, 2026 UTC, `u/Sad-Magazine9819` finished the live December 5 course in 1,320 frames (22.00 seconds). The real server returned silver, rank 1, one player and streak 1; the Reddit UI showed the pilot count, best time, stored ghost trace and expanded “vs your best” state. The [real Reddit capture](https://youtu.be/KYHMYAWMuhU) shows that server-verified state. The input was a valid scripted flight submitted through the live webview API, so it is server evidence rather than human performance evidence. A second owner-account flight remains unverified.

On December 5, 2026 UTC, the archived [November 21 live post](https://www.reddit.com/r/updraft_daily_dev/comments/1y1itqc/) still showed “1 pilot”, fastest 16.15 seconds by `u/jhahimanshu653`, yesterday’s 37.82-second primary-account result, and a “Chase u/jhahimanshu653” action: [archived receipt](docs/evidence/live-nov-21-primary-ghost.png). The live server response for that post confirmed the rank-1 969-frame entry and returned its stored ghost input. Together with the December 5 `u/Sad-Magazine9819` flight above, both owner accounts have server-verified flights with ghost/leaderboard evidence. Those archived flights were on different days, and the November 21 flight predates this verification pass.

Later on December 5, 2026 UTC, `u/jhahimanshu653` also finished the live December 5 course in 1,320 frames (22.00 seconds). The real server returned silver, saved the flight, rank 2, two players and streak 1; `/api/day` then listed `u/Sad-Magazine9819` rank 1 and `u/jhahimanshu653` rank 2. The Reddit splash showed “2 pilots”, fastest 22.00 seconds, the primary account’s best at #2, and a “Chase u/Sad-Magazine9819” action: [same-day receipt](docs/evidence/live-dec-5-two-owner.png). Both December 5 flights used the same valid scripted input, so this is server-verified leaderboard and ghost evidence rather than independent human performance or varied play.

On December 5, 2026 UTC, the mobile control fix from [updraft #94](https://github.com/himanshu748/updraft/pull/94) was merged, privately uploaded as `updraft-daily` 0.0.28, and installed in `r/updraft_daily_dev`. The live 0.0.28 webview was then checked at 390×844 with trusted touch events: tapping **Throw plane** revealed the large **Hold to climb** control, holding it changed the control and coach cue to **Release to glide** / “Climbing · release to glide”, and releasing restored **Hold to climb** with the gliding cue. This verifies the deployed touch-control behavior, not a human score.

After the owner reported playing manually at 13:56 IST, the live `/api/day` response for the December 5 post returned `flights: 7`, `players: 2`, and the unchanged two-owner 1,320-frame leaderboard. The flight counter increments for each submitted run attempt, including crashes and non-improving finishes, so this is consistent with owner-reported manual attempts but does not prove a completed human flight or a third player.

Later on December 5, 2026 UTC, a read-only scan of `/api/day` across the live archived daily posts found `u/iced_americano_26`, outside the two documented owner test accounts, as the sole finisher on the December 4 leaderboard at 1,541 frames. The December 5 post also returned that entry as yesterday’s leader. The raw server rows are in [live-leaderboard-scan-2026-12-05.json](docs/evidence/live-leaderboard-scan-2026-12-05.json). This is server-recorded outside participation; the scan does not show how the flight was input and does not prove human performance.
