import {type Course, ringRadius} from '../shared/course.ts'
import {Flight} from '../shared/sim.ts'
import {coachedThrow} from './throw.ts'

function ringTip(course: Course, index: number, x: number, y: number): string {
  const flight = new Flight(course, coachedThrow.lx, coachedThrow.ly)
  while (flight.status === 'flying' && flight.x < x && !flight.rings[index])
    flight.step(false)
  if (flight.rings[index]) return 'Boost ring ahead: keep gliding to catch it.'
  if (flight.x < x) return 'Boost ring ahead: fly through it for extra speed.'
  return `Boost ring ahead: ${flight.y < y ? 'climb' : 'glide down'} to catch it.`
}

export function flightBriefing(course: Course): string {
  const first: {x: number; advice: () => string} = {
    x: course.finishX,
    advice: () => 'Hold to climb, release to glide.',
  }
  const consider = (
    entry: number,
    exit: number,
    tip: string | (() => string),
  ): void => {
    if (exit <= course.start.x) return
    const x = Math.max(course.start.x, entry)
    if (x >= first.x) return
    first.x = x
    first.advice = typeof tip === 'string' ? () => tip : tip
  }

  for (const {x, w} of course.thermals)
    consider(
      x - w / 2,
      x + w / 2,
      'Thermal ahead: ride the rising air to gain height.',
    )
  for (const {x0, x1, wx} of course.winds) {
    if (!wx) continue
    consider(
      x0,
      x1,
      wx > 0
        ? 'Tailwind ahead: fly through it for extra speed.'
        : 'Headwind ahead: fly above or below it to keep your speed.',
    )
  }
  course.rings.forEach(({x, y}, index) => {
    consider(x - ringRadius, x + ringRadius, () => ringTip(course, index, x, y))
  })
  for (const {x, r} of course.balloons)
    consider(
      x - r,
      x + r,
      'Balloon ahead: give it room as it bobs up and down.',
    )

  return first.advice()
}
