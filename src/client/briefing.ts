import {type Course, ringRadius} from '../shared/course.ts'

export function flightBriefing(course: Course): string {
  let firstX = course.finishX
  let message = 'Hold to climb, release to glide.'
  const consider = (entry: number, exit: number, tip: string): void => {
    if (exit <= course.start.x) return
    const x = Math.max(course.start.x, entry)
    if (x >= firstX) return
    firstX = x
    message = tip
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
  for (const {x, y} of course.rings) {
    consider(
      x - ringRadius,
      x + ringRadius,
      `Boost ring ahead: ${y >= course.start.y ? 'climb' : 'glide down'} to catch it.`,
    )
  }
  for (const {x, r} of course.balloons)
    consider(
      x - r,
      x + r,
      'Balloon ahead: give it room as it bobs up and down.',
    )

  return message
}
