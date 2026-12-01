import {formatTime} from '../shared/day.ts'
import {Flight, type RunInput} from '../shared/sim.ts'

const startsBeforeImpact = [45, 90, 150]
const clearanceFrames = 90
const escapeDistance = 80

interface Maneuver {
  frame: number
  hold: boolean
  recordedToggles: number
  wasHolding: boolean
}

function describe(input: RunInput, change: Maneuver, impact: number): string {
  const when = formatTime(change.frame)
  if (change.hold) {
    return change.wasHolding
      ? `On the same throw, keep holding from ${when} until past that spot.`
      : `On the same throw, try holding to climb from ${when} until past that spot.`
  }
  if (!change.wasHolding) {
    const climbs = input.toggles.filter(
      (frame, index) =>
        index % 2 === 0 && frame >= change.frame && frame < impact,
    ).length
    if (change.recordedToggles === 1) {
      return climbs === 1
        ? 'On the same throw, try skipping that climb and gliding past that spot.'
        : 'On the same throw, glide from launch without climbing until past that spot.'
    }
  }
  return `On the same throw, try releasing to glide at ${when} and stay released until past that spot.`
}

export function recoveryCue(flight: Flight, input: RunInput): string | null {
  if (flight.status !== 'crashed') return null
  let best: {change: Maneuver; crossedAt: number} | undefined
  for (const offset of startsBeforeImpact) {
    const start = Math.max(0, flight.frame - offset)
    for (const hold of [true, false]) {
      const retry = new Flight(flight.course, input.lx, input.ly)
      let recordedHold = false
      let next = 0
      let crossedAt: number | undefined
      let change: Maneuver | undefined
      while (retry.status === 'flying') {
        const wasHolding = recordedHold
        if (input.toggles[next] === retry.frame) {
          recordedHold = !recordedHold
          next++
        }
        const retryHold: boolean = retry.frame < start ? recordedHold : hold
        if (!change && retryHold !== recordedHold) {
          change = {
            frame: retry.frame,
            hold: retryHold,
            recordedToggles: next,
            wasHolding,
          }
        }
        const status = retry.step(retryHold)
        if (status === 'crashed' || status === 'timeout') break
        if (retry.x > flight.x) crossedAt ??= retry.frame
        if (
          change &&
          crossedAt !== undefined &&
          (status === 'finished' ||
            (retry.frame - crossedAt >= clearanceFrames &&
              retry.x >= flight.x + escapeDistance))
        ) {
          if (!best || crossedAt < best.crossedAt) best = {change, crossedAt}
          break
        }
      }
    }
  }
  if (best) return describe(input, best.change, flight.frame)
  return 'Try a different throw angle on your next flight.'
}
