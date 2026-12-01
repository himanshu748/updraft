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

test('does not prescribe a climb or glide when neither tested change clears the crash', () => {
  const input = {...coachedThrow, toggles: []}
  assert.equal(
    recoveryCue(crash(input), input),
    'Try a different throw angle on your next flight.',
  )
  assert.equal(recoveryCue(new Flight(course, input.lx, input.ly), input), null)
})
