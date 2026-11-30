import assert from 'node:assert/strict'
import {test} from 'node:test'
import {countdown, isDayKey, mondayOf, untilNextDay} from './day.ts'

test('day keys must be real UTC calendar dates', () => {
  assert.equal(isDayKey('2028-02-29'), true)
  assert.equal(isDayKey('2026-02-29'), false)
  assert.equal(isDayKey('2026-04-31'), false)
  assert.equal(isDayKey('2026-13-01'), false)
  assert.equal(isDayKey('2026-01-01T00:00:00Z'), false)
})

test('untilNextDay counts down to the next UTC midnight', () => {
  assert.equal(untilNextDay(new Date('2026-11-20T16:48:00Z')), '7h 12m')
  assert.equal(untilNextDay(new Date('2026-11-20T23:00:00Z')), '1h 00m')
  assert.equal(untilNextDay(new Date('2026-11-20T23:47:30Z')), '13m')
  assert.equal(untilNextDay(new Date('2026-11-20T23:59:59Z')), '1m')
  assert.equal(untilNextDay(new Date('2026-12-31T00:00:00Z')), '24h 00m')
})

test('countdown includes seconds until the next UTC midnight', () => {
  assert.equal(countdown(new Date('2026-11-20T16:48:00Z')), '7h 12m 00s')
  assert.equal(countdown(new Date('2026-11-20T23:47:30Z')), '12m 30s')
  assert.equal(countdown(new Date('2026-11-20T23:59:59.100Z')), '1s')
  assert.equal(countdown(new Date('2026-12-31T00:00:00Z')), '24h 00m 00s')
})

test('mondayOf finds the Monday of the UTC week', () => {
  assert.equal(mondayOf('2026-11-30'), '2026-11-30')
  assert.equal(mondayOf('2026-12-06'), '2026-11-30')
  assert.equal(mondayOf('2026-12-07'), '2026-12-07')
  assert.equal(mondayOf('2026-01-01'), '2025-12-29')
})
