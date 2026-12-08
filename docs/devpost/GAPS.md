# Updraft — First-30-Seconds UX & Polish Audit

Audit of what a first-time player or reviewer hits in the first 30 seconds of opening Updraft, grounded in the built client (`public/splash.html`, `public/game.html`, `public/style.css`, `src/client/game.ts`, `src/client/flight-coach.ts`).

## Fixed on this branch (`hark/devpost-polish`)

1. **Desktop first-flight coaching cue referenced a hidden touch button (`src/client/flight-coach.ts`, `src/client/game.ts`)**
   - _Before:_ Launching via mouse click/drag on desktop triggered the pointer cue `"Hold the button or sky to climb"` even though the `#climb` touch button is hidden on non-touch screens.
   - _Fix:_ Passed `touchControls()` into `flightCoach.start(input, touch)` so desktop pointer launches show `"Click & hold sky (or Space) to climb"` while touch devices keep `"Hold the button or sky to climb"`. Added regression unit test in `src/client/flight-coach.test.ts`.

2. **Paper plane stayed frozen horizontal while dragging the slingshot (`src/client/game.ts`)**
   - _Before:_ Dragging left/down to aim updated the dotted trajectory arc, but the paper plane sprite stayed flat until release, dulling the tactile launch feel.
   - _Fix:_ Computed the preview heading from `new Flight(flight.course, aim.lx, aim.ly)` while dragging so the paper plane tilts live into the exact launch angle.

3. **Initial throw-drag cue arrow overlapped the red launch flag (`src/client/game.ts`)**
   - _Before:_ `drawThrowCue` drew its drag-left indicator at `py - 26 * u`, colliding with the red launch flag right above the plane on desktop viewports.
   - _Fix:_ Raised the cue to `py - Math.max(46 * u, 44 * camScale)` so it floats cleanly above the flag.

4. **Splash CTA clutter & Course Workshop dialog readability (`public/splash.html`, `public/game.html`, `public/style.css`)**
   - _Before:_ `Report an issue` sat at full button weight right between `Course workshop` and the featured course card; the Course Workshop modal inherited centered text and white text-shadow over form fields; the personal time goal input lacked a placeholder and crisp background contrast; HTML pages lacked an inline favicon (causing a 404 console error locally).
   - _Fix:_ Moved `Report an issue` to a subtle `.subtle-btn` below the cards, cleaned up Course Workshop alignment/typography/input contrast, added `placeholder="24.00"` and solid contrast to the goal input, and added an inline SVG paper-plane favicon to `splash.html` and `game.html`.

## Remaining gaps (not shipped here)

1. **Top remaining gap — Two identical "Chase u/paper_ace" buttons on the splash screen when a featured community course shares the same top rival:** On `splash.html` (`01-splash.png`), the main daily CTA says `Chase u/paper_ace` and the **Moderator's featured course** card directly underneath also renders `Chase u/paper_ace`, which can briefly confuse a judge about which button launches today's daily race versus the featured community course. Prefixing the featured button with `"Fly featured"` or `"Chase on featured"` (and showing the course's par/time on the card) would immediately disambiguate them.
2. **Splash plane peeks partially behind the top edge of the `.plate` card:** On wide 1280×800 screens, the animated background plane passes directly behind the top border of the centered splash header card. Shifting the splash preview camera slightly lower or offsetting the plane band would frame the plane cleanly in open sky.
3. **Wind-band labels clip at the viewport edge before entering full view:** When a `HEADWIND` / `TAILWIND` zone enters from the right edge of the canvas (`02-launch-aim.png`), its text label can appear partially clipped (`← HE`) until the zone scrolls fully on screen. Clamping label X inside the visible portion of the band would keep wind warnings readable from the first pixel they appear.
4. **Course Workshop offers no live mini-preview of the 8 sectors before clicking "Test course":** Players choose features from 8 dropdown pairs without seeing the sky layout until they publish and open the post. Adding a small live silhouette strip inside `#workshop-dialog` would make course creation far more visual and playful.
