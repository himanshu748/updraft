import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
import {build} from 'esbuild'
import {dailyCourse} from '../shared/bot.ts'
import {formatTime, prettyDay} from '../shared/day.ts'

test('the workshop dialog opts into pointer input inside the splash overlay', async () => {
  const css = await readFile(
    new URL('../../public/style.css', import.meta.url),
    'utf8',
  )
  assert.match(css, /#workshop-dialog\s*\{[^}]*pointer-events:\s*auto;/)
})

test('the splash can scroll without centering overflowing controls offscreen', async () => {
  const css = await readFile(
    new URL('../../public/style.css', import.meta.url),
    'utf8',
  )
  assert.match(
    css,
    /\.splash main\s*\{[^}]*place-content:\s*safe center;[^}]*overflow-y:\s*auto;/,
  )
})

test('an archived splash names the posted course while the leaderboard is offline', async () => {
  const day = '2026-11-21'
  const {outputFiles} = await build({
    entryPoints: [fileURLToPath(new URL('./splash.ts', import.meta.url))],
    bundle: true,
    external: ['@devvit/web/client'],
    format: 'cjs',
    write: false,
  })
  const [splash] = outputFiles
  assert.ok(splash)
  const title = {textContent: "Today's course"}
  const blurb = {textContent: ''}
  const stats = {textContent: ''}
  const button = {addEventListener() {}, textContent: 'Throw'}
  let browse = () => {}
  let destination = ''
  const dailyCourses = {
    hidden: true,
    addEventListener(_event: string, listener: () => void) {
      browse = listener
    },
  }
  const elements = new Map<string, object>([
    ['map', {getContext() {}, clientWidth: 0, clientHeight: 0}],
    ['start-btn', button],
    ['title', title],
    ['blurb', blurb],
    ['stats', stats],
    ['countdown', {textContent: ''}],
    ['daily-courses', dailyCourses],
  ])
  runInNewContext(splash.text, {
    require: () => ({
      context: {postData: {day}, subredditName: 'updraft_daily_dev'},
      navigateTo: (url: string) => {
        destination = url
      },
    }),
    document: {getElementById: (id: string) => elements.get(id)},
    location: {search: ''},
    URLSearchParams,
    window: {addEventListener() {}},
    matchMedia: () => ({matches: true}),
    requestAnimationFrame() {},
    setInterval() {},
    setTimeout,
    clearTimeout,
    AbortController,
    fetch: () => Promise.reject(Error('offline')),
  })

  assert.equal(
    title.textContent,
    `${prettyDay(day)} · ${dailyCourse(day).course.name}`,
  )
  assert.equal(button.textContent, 'Fly this course')
  assert.equal(dailyCourses.hidden, false)
  browse()
  assert.equal(destination, 'https://www.reddit.com/r/updraft_daily_dev/new/')
  assert.match(blurb.textContent, /ahead:/)
  const {course, par} = dailyCourse(day)
  assert.equal(
    stats.textContent,
    `${course.theme.name} · 🥇 par ${formatTime(par.gold)}`,
  )
})
