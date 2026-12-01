import assert from 'node:assert/strict'
import {test} from 'node:test'
import {autopilot, dailyCourse} from '../shared/bot.ts'
import {authoredCourse, starterSectors} from '../shared/community.ts'
import {simulate} from '../shared/sim.ts'
import {CrashMarker} from './crash-marker.ts'
import {coachedThrow} from './throw.ts'

test('a retry gets only the latest crash x on the same course, until a finish', () => {
  const {course} = dailyCourse('2026-11-21')
  const another = dailyCourse('2026-11-23').course
  const marker = new CrashMarker()
  const retry = (ly: number) => {
    let x = 0
    const result = simulate(
      course,
      {...coachedThrow, ly, toggles: []},
      flight => {
        if (flight.status === 'crashed') {
          x = flight.x
          marker.record(course.day, flight)
        }
      },
    )
    assert.equal(result.status, 'crashed')
    assert.equal(marker.position(course.day), x)
    return x
  }

  assert.equal(marker.position(course.day), undefined)
  const first = retry(coachedThrow.ly)
  assert.equal(marker.position(another.day), undefined)
  assert.notEqual(retry(70), first)
  marker.record(another.day, {status: 'finished', x: another.finishX})
  assert.notEqual(marker.position(course.day), undefined)
  const result = simulate(course, autopilot(course), flight => {
    if (flight.status === 'finished') marker.record(course.day, flight)
  })
  assert.equal(result.status, 'finished')
  assert.equal(marker.position(course.day), undefined)
})

test('a timeout does not create a crash marker', () => {
  const {course} = dailyCourse('2026-11-21')
  const marker = new CrashMarker()
  marker.record(course.day, {status: 'timeout', x: course.start.x})
  assert.equal(marker.position(course.day), undefined)
})

test('community retries use the course identity instead of the authored date', () => {
  const course = authoredCourse({
    title: 'Paper Ridge',
    theme: 0,
    sectors: starterSectors.map(feature => ({feature, level: 1})),
  })
  const marker = new CrashMarker()
  simulate(course, {...coachedThrow, toggles: []}, flight => {
    if (flight.status === 'crashed') marker.record('paper-ridge-id', flight)
  })
  assert.ok(marker.position('paper-ridge-id'))
  assert.equal(marker.position(course.day), undefined)
  assert.equal(marker.position('another-course-id'), undefined)
  marker.record('another-course-id', {status: 'finished', x: course.finishX})
  assert.ok(marker.position('paper-ridge-id'))
  marker.record('paper-ridge-id', {status: 'finished', x: course.finishX})
  assert.equal(marker.position('paper-ridge-id'), undefined)
})
