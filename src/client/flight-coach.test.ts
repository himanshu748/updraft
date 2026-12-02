import assert from 'node:assert/strict'
import {test} from 'node:test'
import {fps} from '../shared/sim.ts'
import {FlightCoach, launchCue} from './flight-coach.ts'

test('the first-flight cues wait for actual climb and glide inputs', () => {
  const coach = new FlightCoach()
  coach.start()
  assert.match(launchCue(true), /Tap Throw plane/)
  assert.match(launchCue(false), /Press Space/)
  assert.equal(coach.cue(200, false, true), 'Hold the sky to climb')
  assert.equal(coach.cue(201, true, true), 'Climbing · release to glide')
  assert.equal(coach.cue(250, true, true), 'Climbing · release to glide')
  assert.equal(coach.cue(251, false, true), 'Gliding · chase the ghost')
  assert.equal(coach.cue(251 + fps, false, true), '')
  coach.start()
  assert.equal(coach.cue(1, false, false), 'Hold to climb · release to glide')
  assert.equal(coach.cue(2.5 * fps, false, false), '')
})

test('an unfinished coaching sequence starts over on retry', () => {
  const coach = new FlightCoach()
  coach.start()
  coach.cue(10, true, false)
  coach.start()
  assert.equal(coach.cue(1, false, false), 'Hold Space or ↑ to climb')
})
