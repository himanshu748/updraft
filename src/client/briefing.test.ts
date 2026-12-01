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

test('briefing distinguishes headwinds from tailwinds and high rings from low rings', () => {
  const wind = {x0: 1000, x1: 1300, y0: 200, y1: 450}
  assert.match(
    flightBriefing({...course, winds: [{...wind, wx: 1}]}),
    /Tailwind/,
  )
  assert.match(
    flightBriefing({...course, winds: [{...wind, wx: -1}]}),
    /Headwind/,
  )
  assert.match(
    flightBriefing({...course, rings: [{x: 1000, y: 500}]}),
    /climb to catch it/,
  )
  assert.match(
    flightBriefing({...course, rings: [{x: 1000, y: 180}]}),
    /glide down to catch it/,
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

test('below-launch ring on Paper Bluff still needs a climb after the standard throw', () => {
  const {course} = dailyCourse('2026-12-12')
  assert.equal(course.name, 'Paper Bluff')
  const first = course.rings.reduce((a, b) => (a.x < b.x ? a : b))
  assert.ok(first.y < course.start.y)
  const index = course.rings.indexOf(first)
  let glidingPicksUpRing = false
  let climbingPicksUpRing = false
  simulate(course, {...coachedThrow, toggles: []}, flight => {
    if (flight.rings[index]) glidingPicksUpRing = true
  })
  simulate(course, {...coachedThrow, toggles: [0, 5]}, flight => {
    if (flight.rings[index]) climbingPicksUpRing = true
  })
  assert.equal(glidingPicksUpRing, false)
  assert.equal(climbingPicksUpRing, true)
  assert.equal(flightBriefing(course), 'Boost ring ahead: climb to catch it.')
})
