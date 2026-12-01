import assert from 'node:assert/strict'
import {test} from 'node:test'
import {dailyCourse} from '../shared/bot.ts'
import {Flight, type RunInput, simulate} from '../shared/sim.ts'
import {recoveryCue} from './recovery.ts'
import {coachedThrow} from './throw.ts'

const {course} = dailyCourse('2026-11-21')

function crash(input: RunInput, layout = course) {
  const flight = new Flight(layout, input.lx, input.ly)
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
  const climbing = {...coachedThrow, toggles: [15]}
  const gliding = {...coachedThrow, ly: 70, toggles: []}
  assert.match(
    recoveryCue(crash(climbing), climbing) ?? '',
    /release|releasing/,
  )
  assert.match(recoveryCue(crash(gliding), gliding) ?? '', /hold|holding/)
})

test('does not coach a glide that clears the crash point but dies too soon', () => {
  const input = {...coachedThrow, toggles: [5]}
  assert.equal(
    recoveryCue(crash(input), input),
    'Try a different throw angle on your next flight.',
  )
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

test('Sleepy Harbor tells the player to skip the climb, not release after it', () => {
  const {course: harbor} = dailyCourse('2026-11-23')
  assert.equal(harbor.name, 'Sleepy Harbor')
  const input = {...coachedThrow, toggles: [115, 180]}
  const failed = crash(input, harbor)
  assert.ok(failed.frame - 180 < 20)
  const releaseEarlier = simulate(harbor, {...input, toggles: [115, 150]})
  assert.ok(releaseEarlier.progress < failed.progress)
  const skipClimb = simulate(harbor, {...input, toggles: []})
  assert.ok(skipClimb.progress > failed.progress)
  assert.match(
    recoveryCue(failed, input) ?? '',
    /skipping that climb and gliding/,
  )
})

test('Sleepy Harbor tells the player to glide from launch when neither single skip works', () => {
  const {course: harbor} = dailyCourse('2026-11-23')
  const input = {lx: -83, ly: 47, toggles: [100, 115, 149, 165]}
  const failed = crash(input, harbor)
  for (const toggles of [
    [100, 115],
    [149, 165],
  ]) {
    assert.ok(simulate(harbor, {...input, toggles}).progress < failed.progress)
  }
  assert.ok(
    simulate(harbor, {...input, toggles: []}).progress > failed.progress,
  )
  assert.match(
    recoveryCue(failed, input) ?? '',
    /glide from launch without climbing/,
  )
})
