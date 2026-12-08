import assert from 'node:assert/strict'
import {test} from 'node:test'
import {windBandLabelTx} from './render.ts'

test('wind label stays inside a band partly off the right viewport edge', () => {
  const tx = windBandLabelTx(350, 620, 500, 100, 1)
  assert.equal(tx, 362)
  assert.ok(tx >= 350)
  assert.ok(tx + 100 <= 500)
  assert.ok(tx + 100 <= 620)
})

test('wind label is skipped when the visible band slice is narrower than the text', () => {
  assert.equal(windBandLabelTx(450, 520, 500, 100, 1), undefined)
})

test('wind label stays inside the viewport when the band is partly off the left edge', () => {
  const tx = windBandLabelTx(-80, 180, 500, 100, 1)
  assert.equal(tx, 12)
  assert.ok(tx >= 0)
  assert.ok(tx + 100 <= 180)
})
