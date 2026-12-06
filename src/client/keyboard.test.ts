import assert from 'node:assert/strict'
import {test} from 'node:test'
import {flightKey} from './keyboard.ts'

test('flight shortcuts do not intercept editing or selecting a shared score', () => {
  for (const code of ['Space', 'ArrowUp']) {
    for (const tagName of ['INPUT', 'TEXTAREA']) {
      assert.equal(
        flightKey(code, false, {tagName, isContentEditable: false}),
        false,
      )
    }
    assert.equal(
      flightKey(code, false, {tagName: 'SPAN', isContentEditable: true}),
      false,
    )
  }
})

test('flight shortcuts preserve the button and repeat guards', () => {
  const button = {tagName: 'BUTTON', isContentEditable: false}
  assert.equal(flightKey('ArrowUp', false, button), true)
  assert.equal(flightKey('Space', false, button), false)
  assert.equal(flightKey('Space', false, null), true)
  assert.equal(flightKey('Space', true, null), false)
})
