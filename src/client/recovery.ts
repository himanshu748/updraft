import {Flight, type RunInput} from '../shared/sim.ts'

const startsBeforeImpact = [45, 90, 150]
const clearanceFrames = 90
const escapeDistance = 80

export function recoveryCue(flight: Flight, input: RunInput): string | null {
  if (flight.status !== 'crashed') return null
  let cleared: boolean | undefined
  for (const offset of startsBeforeImpact) {
    const start = Math.max(0, flight.frame - offset)
    for (const hold of [true, false]) {
      const retry = new Flight(flight.course, input.lx, input.ly)
      let recordedHold = false
      let next = 0
      let crossedAt: number | undefined
      while (retry.status === 'flying') {
        if (input.toggles[next] === retry.frame) {
          recordedHold = !recordedHold
          next++
        }
        const status = retry.step(retry.frame < start ? recordedHold : hold)
        if (status === 'finished') {
          const action = hold ? 'holding to climb' : 'releasing to glide'
          return `On the same throw, try ${action} before that spot.`
        }
        if (status !== 'flying') break
        if (retry.x > flight.x) crossedAt ??= retry.frame
        if (
          crossedAt !== undefined &&
          retry.frame - crossedAt >= clearanceFrames &&
          retry.x >= flight.x + escapeDistance
        ) {
          cleared ??= hold
        }
      }
    }
  }
  if (cleared !== undefined) {
    const action = cleared ? 'holding to climb' : 'releasing to glide'
    return `On the same throw, try ${action} before that spot.`
  }
  return 'Try a different throw angle on your next flight.'
}
