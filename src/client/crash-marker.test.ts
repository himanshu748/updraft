import assert from 'node:assert/strict'
import {test} from 'node:test'
import {autopilot, dailyCourse} from '../shared/bot.ts'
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
          marker.record(flight)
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
  marker.record({course: another, status: 'finished', x: another.finishX})
  assert.notEqual(marker.position(course.day), undefined)
  const result = simulate(course, autopilot(course), flight => {
    if (flight.status === 'finished') marker.record(flight)
  })
  assert.equal(result.status, 'finished')
  assert.equal(marker.position(course.day), undefined)
})

test('a timeout does not create a crash marker', () => {
  const {course} = dailyCourse('2026-11-21')
  const marker = new CrashMarker()
  marker.record({course, status: 'timeout', x: course.start.x})
  assert.equal(marker.position(course.day), undefined)
})
