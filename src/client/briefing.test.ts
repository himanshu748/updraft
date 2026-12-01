import assert from 'node:assert/strict'
import {test} from 'node:test'
import {dailyCourse} from '../shared/bot.ts'
import {type Course, generateCourse} from '../shared/course.ts'
import {simulate} from '../shared/sim.ts'
import {flightBriefing} from './briefing.ts'
import {coachedThrow} from './throw.ts'

const course: Course = {
  ...generateCourse('2026-11-21'),
  thermals: [],
  winds: [],
  rings: [],
  balloons: [],
}

test('briefing picks the first feature to enter, not the first type or center', () => {
  assert.match(
    flightBriefing({
      ...course,
      thermals: [{x: 1100, w: 300, lift: 2, top: 500}],
      winds: [{x0: 1200, x1: 1400, y0: 200, y1: 450, wx: 1}],
      rings: [{x: 1000, y: 200}],
    }),
    /^Thermal ahead:/,
  )
})

test('briefing distinguishes headwinds from tailwinds', () => {
  const wind = {x0: 1000, x1: 1300, y0: 200, y1: 450}
  assert.match(
    flightBriefing({...course, winds: [{...wind, wx: 1}]}),
    /Tailwind/,
  )
  assert.match(
    flightBriefing({...course, winds: [{...wind, wx: -1}]}),
    /Headwind/,
  )
})

test('briefing skips features behind launch or past the finish', () => {
  assert.equal(
    flightBriefing({
      ...course,
      rings: [
        {x: 30, y: 200},
        {x: course.finishX + 100, y: 400},
      ],
    }),
    'Hold to climb, release to glide.',
  )
})

test('Paper Bluff ring briefing is valid for both the quick throw and an upward drag', () => {
  const {course} = dailyCourse('2026-12-12')
  assert.equal(course.name, 'Paper Bluff')
  const first = course.rings.reduce((a, b) => (a.x < b.x ? a : b))
  assert.ok(first.y < course.start.y)
  const index = course.rings.indexOf(first)
  const picksUpRing = (launch: typeof coachedThrow, toggles: number[]) => {
    let pickedUp = false
    simulate(course, {...launch, toggles}, flight => {
      if (flight.rings[index]) pickedUp = true
    })
    return pickedUp
  }
  const upwardDrag = {lx: -95, ly: 70}
  assert.equal(picksUpRing(coachedThrow, []), false)
  assert.equal(picksUpRing(coachedThrow, [0, 5]), true)
  assert.equal(picksUpRing(upwardDrag, []), true)
  assert.equal(picksUpRing(upwardDrag, [0, 5]), false)
  assert.equal(
    flightBriefing(course),
    'Boost ring ahead: line up your throw to fly through it.',
  )
})
