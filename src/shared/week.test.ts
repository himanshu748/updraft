import assert from 'node:assert/strict'
import {test} from 'node:test'
import {weekPoints, weekScore} from './week.ts'

const par = {gold: 100, silver: 120, bronze: 150}

test('weekScore awards medal points and sums finished frames', () => {
  assert.deepEqual(weekScore([90], [par]), {
    points: 4,
    frames: 90,
    score: 39_999_910,
  })
  assert.deepEqual(weekScore([110], [par]).points, 3)
  assert.deepEqual(weekScore([140], [par]).points, 2)
  assert.deepEqual(weekScore([160], [par]).points, 1)
  assert.deepEqual(weekScore([undefined], [par]).points, 0)
  assert.equal(weekScore([90, 110], [par, par]).points, 7)
  assert.equal(weekScore([90, 110], [par, par]).frames, 200)
})

test('weekScore ties on points break toward less total time', () => {
  const fast = weekScore([90, 110], [par, par])
  const slow = weekScore([100, 120], [par, par])
  assert.equal(fast.points, slow.points)
  assert.ok(fast.score > slow.score)
  assert.equal(weekPoints(fast.score), fast.points)
})
