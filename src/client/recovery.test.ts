import assert from 'node:assert/strict'
import {test} from 'node:test'
import {dailyCourse} from '../shared/bot.ts'
import {Flight, type RunInput} from '../shared/sim.ts'
import {recoveryCue} from './recovery.ts'
import {coachedThrow} from './throw.ts'

const {course} = dailyCourse('2026-11-21')

function crash(input: RunInput) {
  const flight = new Flight(course, input.lx, input.ly)
  let next = 0
  let hold = false
  while (flight.status === 'flying') {
    if (input.toggles[next] === flight.frame) {
      next++
      hold = !hold
    }
    flight.step(hold)
  }
  assert.equal(flight.status, 'crashed')
  return flight
}

test('the cue depends on the actual launch and hold history on the same course', () => {
  const climbing = {...coachedThrow, toggles: [5]}
  const gliding = {...coachedThrow, ly: 70, toggles: []}
  assert.match(
    recoveryCue(crash(climbing), climbing) ?? '',
    /release|releasing/,
  )
  assert.match(recoveryCue(crash(gliding), gliding) ?? '', /hold|holding/)
})

test('Lucky Ridge can recover from the standard throw after the old replay cutoff', () => {
  const input = {...coachedThrow, toggles: []}
  const failed = crash(input)
  const retry = new Flight(course, input.lx, input.ly)
  let crossedAt = 0
  while (retry.status === 'flying') {
    retry.step(retry.frame >= failed.frame - 150)
    if (!crossedAt && retry.x > failed.x) crossedAt = retry.frame
  }
  assert.ok(crossedAt > failed.frame + 90)
  assert.equal(retry.status, 'finished')
  assert.match(recoveryCue(failed, input) ?? '', /holding to climb/)
})

test('does not show crash guidance while a flight is still in progress', () => {
  const input = {...coachedThrow, toggles: []}
  assert.equal(recoveryCue(new Flight(course, input.lx, input.ly), input), null)
})
