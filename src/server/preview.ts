#!/usr/bin/env -S node --experimental-strip-types --no-warnings=ExperimentalWarning
// Local browser preview: the real server routes over in-memory Redis, with a few seeded ghosts.
import {readFile} from 'node:fs/promises'
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'
import {extname, join} from 'node:path'
import {type Context, reddit, redis, runWithContext} from '@devvit/web/server'
import {autopilot, dailyCourse} from '../shared/bot.ts'
import {authoredCourse, starterSectors} from '../shared/community.ts'
import {dayKey} from '../shared/day.ts'
import {simulate} from '../shared/sim.ts'
import {dbSaveRun} from './db.ts'
import {installMemoryRedis} from './memoryRedis.ts'
import {onReq} from './server.ts'

installMemoryRedis(redis)
let comments = 0
reddit.submitComment = (async (opts: {text: string}) => {
  console.log(`comment #${++comments}: ${opts.text}`)
  return {
    id: `t1_c${comments}`,
    permalink: `/r/updraft_daily_dev/comments/preview/updraft/c${comments}/`,
  }
}) as unknown as typeof reddit.submitComment
reddit.getPostById = (async () => ({
  subredditName: 'updraft_daily_dev',
  removed: false,
  spam: false,
})) as unknown as typeof reddit.getPostById
reddit.submitCustomPost = (async ({
  postData,
}: {
  postData: {community?: string; challenge?: string}
}) => {
  const id = postData.challenge ?? postData.community
  return {
    id: `t3_${id}`,
    url: `/splash.html?${postData.challenge ? 'challenge' : 'course'}=${id}`,
  }
}) as unknown as typeof reddit.submitCustomPost
reddit.getModerators = (({username}: {username: string}) => ({
  all: async () =>
    username === 'preview_mod'
      ? [{username, moderatorInfo: {modPermissions: ['posts']}}]
      : [],
})) as unknown as typeof reddit.getModerators
const port = Number(process.env.PORT ?? 5180)
const publicDir = join(import.meta.dirname, '../../public')
const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.map': 'application/json',
}

async function seed(): Promise<void> {
  const id = 'aacae6cd-022f-43cf-8c2b-d80d8aa96a42'
  const layout = {
    title: 'Updraft Ridge Showcase',
    theme: 0,
    sectors: starterSectors.map(feature => ({feature, level: 1})),
  }
  await redis.set(
    `community-course:${id}`,
    JSON.stringify({id, creator: null, layout}),
  )
  await redis.set('community-featured', id)
  const authored = authoredCourse(layout)
  const replay = autopilot(authored)
  await dbSaveRun(
    `community:${id}`,
    'paper_ace',
    simulate(authored, replay).frames,
    replay,
  )
  const day = dayKey()
  const {course} = dailyCourse(day)
  const base = autopilot(course)
  const pilots = [
    'gust_buster',
    'paper_ace',
    'origami_otto',
    'kite_runner',
    'thermal_tina',
    'loopdeloop',
  ]
  let n = 0
  for (let shift = 0; shift < 40 && n < pilots.length; shift++) {
    const input = {
      ...base,
      lx: base.lx + ((shift * 7) % 23) - 11,
      ly: base.ly + ((shift * 5) % 31) - 15,
    }
    const r = simulate(course, input)
    if (r.status === 'finished')
      await dbSaveRun(day, pilots[n++] as string, r.frames, input)
  }
}

async function handleRequest(
  req: IncomingMessage,
  rsp: ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/internal/on/menu/feature-course'
  ) {
    const user = req.headers.cookie?.match(/user=(\w+)/)?.[1] ?? 'himanshu748'
    let referer: URL
    try {
      referer = new URL(req.headers.referer ?? '/', url)
    } catch {
      rsp.writeHead(400).end('invalid referer')
      return
    }
    const community = referer.searchParams.get('course')
    const challenge = referer.searchParams.get('challenge')
    const ctx = {
      appName: 'updraft',
      postId: challenge
        ? `t3_${challenge.replaceAll('-', '')}`
        : community
          ? `t3_${community}`
          : 't3_preview',
      subredditName: 'updraft_daily_dev',
      userId: `t2_${user}`,
      username: user,
      postData: challenge ? {challenge} : community ? {community} : undefined,
    }
    await runWithContext(ctx as unknown as Context, () => onReq(req, rsp))
    return
  }
  const file = url.pathname === '/' ? 'game.html' : url.pathname.slice(1)
  try {
    const body = await readFile(join(publicDir, file.replace(/\.\./g, '')))
    rsp.writeHead(200, {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    })
    rsp.end(body)
  } catch {
    rsp.writeHead(404).end('not found')
  }
}

const server = createServer((req, rsp) => {
  void handleRequest(req, rsp).catch(() => {
    if (rsp.headersSent) rsp.destroy()
    else rsp.writeHead(500).end('internal server error')
  })
})

await seed()
server.listen(port, () => {
  const address = server.address()
  console.log(
    `Updraft preview on http://localhost:${typeof address === 'object' && address ? address.port : port} (splash: /splash.html)`,
  )
})
