import type {Flight} from '../shared/sim.ts'

export class CrashMarker {
  private last: {courseKey: string; x: number} | undefined

  record(courseKey: string, flight: Pick<Flight, 'status' | 'x'>): void {
    if (flight.status === 'crashed') this.last = {courseKey, x: flight.x}
    if (flight.status === 'finished' && this.last?.courseKey === courseKey)
      this.last = undefined
  }

  position(courseKey: string): number | undefined {
    return this.last?.courseKey === courseKey ? this.last.x : undefined
  }
}
