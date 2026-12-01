import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

test('the preview rejects a malformed referrer and keeps serving races', {
  timeout: 5000,
}, async t => {
  const preview = spawn(
    process.execPath,
    [
      '--experimental-strip-types',
      fileURLToPath(new URL('./preview.ts', import.meta.url)),
    ],
    {env: {...process.env, PORT: '0'}, stdio: ['ignore', 'pipe', 'inherit']},
  )
  t.after(() => {
    preview.kill()
  })
  const line = await Promise.race([
    once(preview.stdout, 'data').then(([chunk]) => String(chunk)),
    once(preview, 'exit').then(([code]) => {
      throw Error(`Preview exited early: ${code}`)
    }),
  ])
  const base = line.match(/http:\/\/localhost:\d+/)?.[0]
  assert.ok(base, line)
  const malformed = await fetch(`${base}/api/day`, {
    headers: {Referer: 'http://['},
  })
  assert.equal(malformed.status, 400)
  assert.equal(await malformed.text(), 'invalid referer')
  const day = await fetch(`${base}/api/day`)
  assert.equal(day.status, 200)
  await day.json()
})
