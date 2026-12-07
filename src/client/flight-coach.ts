import {fps} from '../shared/sim.ts'

export type LaunchInput = 'keyboard' | 'pointer'

export function launchCue(touch: boolean): string {
  return touch
    ? 'Tap Throw plane, or drag left to aim.'
    : 'Press Space to throw, or drag left to aim.'
}

export class FlightCoach {
  private climbed = false
  private glidedAt: number | undefined
  private practiced = false
  private input: LaunchInput = 'keyboard'
  private touch = true

  start(input: LaunchInput, touch = true): void {
    this.climbed = false
    this.glidedAt = undefined
    this.input = input
    this.touch = touch
  }

  cue(frame: number, holding: boolean): string {
    if (holding) {
      this.climbed = true
      this.glidedAt = undefined
      return 'Climbing · release to glide'
    }
    if (this.climbed) {
      this.climbed = false
      this.glidedAt = frame
      this.practiced = true
    }
    if (this.glidedAt !== undefined)
      return frame < this.glidedAt + fps ? 'Gliding · chase the ghost' : ''
    if (this.practiced)
      return frame < 2.5 * fps ? 'Hold to climb · release to glide' : ''
    if (this.input === 'pointer') {
      return this.touch
        ? 'Hold the button or sky to climb'
        : 'Click & hold sky (or Space) to climb'
    }
    return 'Hold Space or ↑ to climb'
  }
}
