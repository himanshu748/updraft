import {fps} from '../shared/sim.ts'

export function launchCue(touch: boolean): string {
  return touch
    ? 'Tap Throw plane, or drag left to aim.'
    : 'Press Space to throw, or drag left to aim.'
}

export class FlightCoach {
  private climbed = false
  private glidedAt: number | undefined
  private practiced = false

  start(): void {
    this.climbed = false
    this.glidedAt = undefined
  }

  cue(frame: number, holding: boolean, touch: boolean): string {
    if (this.glidedAt !== undefined)
      return frame < this.glidedAt + fps ? 'Gliding · chase the ghost' : ''
    if (this.practiced)
      return frame < 2.5 * fps ? 'Hold to climb · release to glide' : ''
    if (holding) {
      this.climbed = true
      return 'Climbing · release to glide'
    }
    if (this.climbed) {
      this.glidedAt = frame
      this.practiced = true
      return 'Gliding · chase the ghost'
    }
    return touch ? 'Hold the sky to climb' : 'Hold Space or ↑ to climb'
  }
}
