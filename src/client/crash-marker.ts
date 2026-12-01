import type {DayKey} from '../shared/day.ts'
import type {Flight} from '../shared/sim.ts'

export class CrashMarker {
  private last: {day: DayKey; x: number} | undefined

  record(flight: Pick<Flight, 'course' | 'status' | 'x'>): void {
    const day = flight.course.day
    if (flight.status === 'crashed') this.last = {day, x: flight.x}
    if (flight.status === 'finished' && this.last?.day === day)
      this.last = undefined
  }

  position(day: DayKey): number | undefined {
    return this.last?.day === day ? this.last.x : undefined
  }
}
