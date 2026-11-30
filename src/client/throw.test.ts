import assert from 'node:assert/strict'
import {test} from 'node:test'
import {isValidInput} from '../shared/sim.ts'
import {coachedThrow, dragAim, resolveThrow} from './throw.ts'

test('a tap launches the coached throw', () => {
  assert.deepEqual(resolveThrow(0, 0, 0), coachedThrow)
  assert.deepEqual(resolveThrow(4, -2, 12), coachedThrow)
})

test('a drag back to the left keeps that aim', () => {
  assert.deepEqual(resolveThrow(-80, 30, 90), {lx: -80, ly: 30})
})

test('a forward drag, or a left drag too small to be a throw, does nothing', () => {
  assert.equal(resolveThrow(40, 10, 60), null)
  assert.equal(resolveThrow(-4, 0, 40), null)
})

test('a gesture that left the tap zone and returned to it does not launch', () => {
  assert.equal(resolveThrow(-11, 0, 12, 90), null)
  assert.deepEqual(resolveThrow(-11, 0, 12, 15), coachedThrow)
})

test('the final CSS-pixel position yields a replay-safe aim on a phone', () => {
  const final = dragAim(-72, 24, 360)
  assert.deepEqual(final, {lx: -69, ly: 23})
  assert.deepEqual(resolveThrow(final.lx, final.ly, Math.hypot(72, 24)), final)
  assert.equal(isValidInput({...final, toggles: []}), true)
  assert.deepEqual(dragAim(-500, 500, 360), {lx: -120, ly: 120})
  const reversed = dragAim(45, 0, 360)
  assert.equal(resolveThrow(reversed.lx, reversed.ly, 45, 100), null)
})
