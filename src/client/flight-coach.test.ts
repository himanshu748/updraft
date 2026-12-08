import assert from 'node:assert/strict'
import {test} from 'node:test'
import {fps} from '../shared/sim.ts'
import {FlightCoach, launchCue} from './flight-coach.ts'

test('the first-flight cues wait for actual climb and glide inputs', () => {
  const coach = new FlightCoach()
  coach.start('pointer')
  assert.match(launchCue(true), /Tap Throw plane/)
  assert.match(launchCue(false), /Press Space/)
  assert.equal(coach.cue(200, false), 'Hold the button or sky to climb')
  assert.equal(coach.cue(201, true), 'Climbing · release to glide')
  assert.equal(coach.cue(250, true), 'Climbing · release to glide')
  assert.equal(coach.cue(251, false), 'Gliding · chase the ghost')
  assert.equal(coach.cue(251 + fps, false), '')
  coach.start('keyboard')
  assert.equal(coach.cue(1, false), 'Hold to climb · release to glide')
  assert.equal(coach.cue(2.5 * fps, false), '')
})

test('an unfinished coaching sequence starts over with the new launch input', () => {
  const coach = new FlightCoach()
  coach.start('pointer')
  coach.cue(10, true)
  coach.start('keyboard')
  assert.equal(coach.cue(1, false), 'Hold Space or ↑ to climb')
})

test('desktop pointer launches do not mention a hidden touch climb button', () => {
  const coach = new FlightCoach()
  coach.start('pointer', false)
  assert.equal(coach.cue(10, false), 'Click & hold sky (or Space) to climb')
  coach.start('pointer', true)
  assert.equal(coach.cue(10, false), 'Hold the button or sky to climb')
})

test('climbing interrupts a glide cue and releasing starts a fresh glide cue', () => {
  const coach = new FlightCoach()
  coach.start('keyboard')
  assert.equal(coach.cue(20, true), 'Climbing · release to glide')
  assert.equal(coach.cue(21, false), 'Gliding · chase the ghost')
  assert.equal(coach.cue(22, true), 'Climbing · release to glide')
  assert.equal(coach.cue(23, false), 'Gliding · chase the ghost')
  assert.equal(coach.cue(23 + fps - 1, false), 'Gliding · chase the ghost')
  assert.equal(coach.cue(23 + fps, false), '')
  assert.equal(coach.cue(23 + fps + 1, true), 'Climbing · release to glide')
})
