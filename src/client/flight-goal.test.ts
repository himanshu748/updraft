import assert from 'node:assert/strict'
import {test} from 'node:test'
import {goalDelta, goalKey, maxGoalSeconds, parseGoal} from './flight-goal.ts'

test('personal goals are scoped to a daily course and accept only usable times', () => {
  assert.notEqual(goalKey('2026-12-01'), goalKey('2026-12-02'))
  assert.equal(parseGoal(' 12.30 '), 12.3)
  assert.equal(parseGoal('.5'), 0.5)
  assert.equal(parseGoal('0.01'), 0.01)
  assert.equal(parseGoal(String(maxGoalSeconds)), maxGoalSeconds)
  for (const invalid of ['', '0', '-1', '90.01', '1.234', '1e1', 'Infinity'])
    assert.equal(parseGoal(invalid), null, invalid)
})

test('goal comparisons use the same precision as the displayed flight time', () => {
  assert.equal(goalDelta(601, 10.02), 0)
  assert.equal(goalDelta(601, 10), 0.02)
  assert.equal(goalDelta(601, 10.05), -0.03)
})
