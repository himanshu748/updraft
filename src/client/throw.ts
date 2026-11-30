import {clampLaunch, maxLaunch} from '../shared/sim.ts'

/** The throw a tap (and the Space key) launches. Pulled back and a little up. */
export const coachedThrow = {lx: -95, ly: 35}

/** Movement under this, in CSS pixels, is a tap rather than an aim. */
export const tapSlop = 18

export function dragAim(dx: number, dy: number, shortSide: number) {
  const gain = maxLaunch / (Math.max(1, shortSide) * 0.35)
  return clampLaunch(dx * gain, dy * gain)
}

/**
 * A tap launches the coached throw. A drag back to the left uses its final aim.
 * A drag that points forward or returns to the tap zone is not a throw.
 */
export function resolveThrow(
  lx: number,
  ly: number,
  movedPx: number,
  furthestPx = movedPx,
): {lx: number; ly: number} | null {
  if (furthestPx < tapSlop) return {...coachedThrow}
  if (movedPx < tapSlop) return null
  if (lx < 0 && Math.hypot(lx, ly) > maxLaunch * 0.12) return {lx, ly}
  return null
}
