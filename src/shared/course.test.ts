import assert from 'node:assert/strict'
import {test} from 'node:test'
import {nextCourseTeaser} from './course.ts'

test('next course teaser advances the daily theme at UTC midnight', () => {
  assert.match(
    nextCourseTeaser(new Date('2026-12-05T23:59:50Z')),
    /Sunday Drift · New course day in 10s$/,
  )
  assert.match(
    nextCourseTeaser(new Date('2026-12-06T00:00:00Z')),
    /Mist Monday · New course day in 24h 00m 00s$/,
  )
})
