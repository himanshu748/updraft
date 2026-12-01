import {Flight, type RunInput} from '../shared/sim.ts'

const startsBeforeImpact = [45, 90, 150]
const clearanceFrames = 90
const escapeDistance = 80

export function recoveryCue(flight: Flight, input: RunInput): string | null {
  if (flight.status !== 'crashed') return null
  for (const offset of startsBeforeImpact) {
    const start = Math.max(0, flight.frame - offset)
    for (const hold of [true, false]) {
      const retry = new Flight(flight.course, input.lx, input.ly)
      let recordedHold = false
      let next = 0
      while (
        retry.status === 'flying' &&
        retry.frame < flight.frame + clearanceFrames
      ) {
        if (input.toggles[next] === retry.frame) {
          recordedHold = !recordedHold
          next++
        }
        const status = retry.step(retry.frame < start ? recordedHold : hold)
        if (
          status === 'finished' ||
          (status === 'flying' && retry.x >= flight.x + escapeDistance)
        ) {
          const action = hold ? 'holding to climb' : 'releasing to glide'
          return `On the same throw, try ${action} before that spot.`
        }
      }
    }
  }
  return 'Try a different throw angle on your next flight.'
}
