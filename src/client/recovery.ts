import {Flight, type RunInput} from '../shared/sim.ts'

const startsBeforeImpact = [45, 90, 150]
const clearanceFrames = 90
const escapeDistance = 80

export function recoveryCue(flight: Flight, input: RunInput): string | null {
  if (flight.status !== 'crashed') return null
  let best: {action: string; crossedAt: number} | undefined
  for (const offset of startsBeforeImpact) {
    const start = Math.max(0, flight.frame - offset)
    for (const hold of [true, false]) {
      const retry = new Flight(flight.course, input.lx, input.ly)
      let recordedHold = false
      let next = 0
      let crossedAt: number | undefined
      let action: string | undefined
      while (retry.status === 'flying') {
        const wasHolding = recordedHold
        if (input.toggles[next] === retry.frame) {
          recordedHold = !recordedHold
          next++
        }
        const retryHold: boolean = retry.frame < start ? recordedHold : hold
        if (!action && retryHold !== recordedHold) {
          action = retryHold
            ? wasHolding
              ? 'holding the climb longer'
              : 'holding to climb'
            : wasHolding
              ? 'releasing earlier to glide'
              : 'skipping that climb and gliding'
        }
        const status = retry.step(retryHold)
        if (status === 'crashed' || status === 'timeout') break
        if (retry.x > flight.x) crossedAt ??= retry.frame
        if (
          action &&
          crossedAt !== undefined &&
          (status === 'finished' ||
            (retry.frame - crossedAt >= clearanceFrames &&
              retry.x >= flight.x + escapeDistance))
        ) {
          if (!best || crossedAt < best.crossedAt) best = {action, crossedAt}
          break
        }
      }
    }
  }
  if (best) return `On the same throw, try ${best.action} before that spot.`
  return 'Try a different throw angle on your next flight.'
}
