import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, test} from 'node:test'
import {
  type Context,
  reddit,
  redis,
  runWithContext,
  settings,
} from '@devvit/web/server'
import {
  type DayRsp,
  Endpoint,
  type ErrorRsp,
  type JoinRsp,
  type PublishCourseRsp,
  type RunRsp,
  type ShareRsp,
} from '../shared/api.ts'
import {autopilot, dailyCourse} from '../shared/bot.ts'
import {
  authoredCourse,
  courseDesigner,
  type Layout,
  starterSectors,
} from '../shared/community.ts'
import {addDays, dayKey, mondayOf} from '../shared/day.ts'
import {type RunInput, simulate} from '../shared/sim.ts'
import {weekScore} from '../shared/week.ts'
import {
  dbBest,
  dbInput,
  dbRecordCommunityChallenge,
  dbSaveRun,
  dbSetDayPost,
  dbSetWeek,
  dbWeekBoard,
} from './db.ts'
import {installMemoryRedis} from './memoryRedis.ts'
import {onReq} from './server.ts'

const today = dayKey()
let server: Server
let serverURL: string
let restoreRedis: () => void
let comments: string[] = []
const submitComment = reddit.submitComment.bind(reddit)
const getComments = reddit.getComments.bind(reddit)
const setUserFlair = reddit.setUserFlair.bind(reddit)
const removeUserFlair = reddit.removeUserFlair.bind(reddit)

before(async () => {
  restoreRedis = installMemoryRedis(redis)
  reddit.getComments = (({postId}: {postId: string}) => ({
    all: async () => [{id: 't1_results', stickied: true, parentId: postId}],
  })) as unknown as typeof reddit.getComments
  reddit.submitComment = (async (opts: {text: string; runAs?: string}) => {
    assert.equal(opts.runAs, 'USER')
    assert.doesNotMatch(opts.text, /u\//i)
    comments.push(opts.text)
    return {permalink: '/r/updraft/comments/abc/def/'}
  }) as unknown as typeof reddit.submitComment
  reddit.setUserFlair = async () => {}
  reddit.removeUserFlair = async () => {}
  server = createServer(async (req, rsp) => {
    const username = req.headers['x-user'] as string | undefined
    const day = req.headers['x-day'] as string | undefined
    const community = req.headers['x-community'] as string | undefined
    const challenge = req.headers['x-challenge'] as string | undefined
    await runWithContext(
      {
        appName: 'updraft',
        postId: 't3_123',
        subredditName: req.headers['x-subreddit'] ?? 'updraft_daily_dev',
        userId: username ? `t2_${username}` : undefined,
        username,
        postData: challenge
          ? {challenge}
          : community
            ? {community}
            : day
              ? {day}
              : undefined,
      } as unknown as Context,
      () => onReq(req, rsp),
    )
  })
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  serverURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

after(async () => {
  restoreRedis()
  reddit.submitComment = submitComment
  reddit.getComments = getComments
  reddit.setUserFlair = setUserFlair
  reddit.removeUserFlair = removeUserFlair
  await new Promise<void>((resolve, reject) =>
    server.close(err => (err ? reject(err) : resolve())),
  )
})

async function call<T>(
  endpoint: string,
  opts: {
    user?: string
    day?: string
    community?: string
    challenge?: string
    subreddit?: string
    body?: unknown
  } = {},
): Promise<{status: number; json: T}> {
  const headers: Record<string, string> = {}
  if (opts.user) headers['x-user'] = opts.user
  if (opts.day) headers['x-day'] = opts.day
  if (opts.community) headers['x-community'] = opts.community
  if (opts.challenge) headers['x-challenge'] = opts.challenge
  if (opts.subreddit) headers['x-subreddit'] = opts.subreddit
  const rsp = await fetch(`${serverURL}/${endpoint}`, {
    method: opts.body === undefined ? 'GET' : 'POST',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  return {status: rsp.status, json: (await rsp.json()) as T}
}

const best = (day: string): RunInput => autopilot(dailyCourse(day).course)

test('archive responses link to the indexed daily race in the current subreddit', async () => {
  const archive = {day: addDays(today, -1), subreddit: 'paper_pilots'}
  assert.equal(
    (await call<DayRsp>(Endpoint.Day, archive)).json.todayCourseUrl,
    undefined,
  )
  await dbSetDayPost(today, 't3_todayrace')
  try {
    assert.equal(
      (await call<DayRsp>(Endpoint.Day, archive)).json.todayCourseUrl,
      'https://www.reddit.com/r/paper_pilots/comments/todayrace/',
    )
    assert.equal(
      (await call<DayRsp>(Endpoint.Day)).json.todayCourseUrl,
      undefined,
    )
  } finally {
    await redis.del(`post:${today}`)
  }
})

test('the Sunday daily recap ranks community finishes and links that UTC week’s challenges', async t => {
  const sunday = '2026-11-29'
  const monday = addDays(sunday, 1)
  const ids = [
    '11110000-1111-4111-8111-111100001111',
    '22220000-2222-4222-8222-222200002222',
  ]
  const [ridge, valley] = ids
  assert.ok(ridge && valley)
  const layout = (title: string) => ({
    title,
    theme: 0,
    sectors: starterSectors.map(feature => ({feature, level: 1})),
  })
  for (const [id, title] of [
    [ridge, 'Sunday Ridge'],
    [valley, 'Sunday Valley'],
  ] as const)
    await redis.set(
      `community-course:${id}`,
      JSON.stringify({id, creator: null, layout: layout(title)}),
    )
  t.mock.timers.enable({apis: ['Date'], now: new Date(`${sunday}T23:59:59Z`)})
  const submit = reddit.submitCustomPost
  const getPost = reddit.getPostById
  reddit.getPostById = (async (id: string) => {
    if (id === 't3_missing') throw new Error('Post not found')
    return {
      subredditName: 'updraft_daily_dev',
      removed: id === 't3_removed',
      spam: id === 't3_spam',
      removedByCategory:
        id === 't3_filtered'
          ? 'automod_filtered'
          : id === 't3_deleted'
            ? 'deleted'
            : undefined,
    }
  }) as unknown as typeof reddit.getPostById
  let posts = 0
  reddit.submitCustomPost = (async (opts: Parameters<typeof submit>[0]) => {
    assert.equal(opts.subredditName, 'updraft_daily_dev')
    assert.doesNotMatch(JSON.stringify([opts.title, opts.textFallback]), /u\//i)
    const id = `recap${++posts}`
    return {
      id: `t3_${id}`,
      url: `https://www.reddit.com/r/updraft_daily_dev/comments/${id}/`,
    }
  }) as unknown as typeof reddit.submitCustomPost
  const recap = (day: string, subreddit?: string) =>
    call<DayRsp>(Endpoint.Day, {day, ...(subreddit ? {subreddit} : {})})
  const fly = async (id: string, user?: string) => {
    const input = autopilot(authoredCourse(layout('Same layout')))
    const result = await call<RunRsp>(Endpoint.Run, {
      community: id,
      ...(user ? {user} : {}),
      body: {day: sunday, input},
    })
    assert.equal(result.json.status, 'finished')
    assert.equal(result.json.saved, Boolean(user))
  }
  const share = async (id: string, user: string) => {
    await redis.set('community-featured', id)
    const {json} = await recap(sunday)
    assert.equal(
      (await call(Endpoint.PublishChallenge, {user, body: json.featured}))
        .status,
      200,
    )
  }
  try {
    const before = (await recap(sunday)).json
    await fly(ridge, 'recap-ace')
    await fly(valley, 'recap-ace')
    await fly(valley, 'recap-bob')
    await fly(ridge)
    await share(ridge, 'recap-owner-one')
    await share(valley, 'recap-owner-two')
    t.mock.timers.setTime(Date.parse(`${monday}T00:00:00Z`))
    await fly(ridge, 'recap-bob')
    await share(ridge, 'recap-owner-three')
    const after = (await recap(sunday)).json
    assert.deepEqual(after.communityRecap, {
      start: addDays(sunday, -6),
      end: sunday,
      courses: [
        {title: 'Sunday Valley', finishes: 2},
        {title: 'Sunday Ridge', finishes: 1},
      ],
      challenges: [
        {
          title: 'Sunday Valley',
          url: 'https://www.reddit.com/r/updraft_daily_dev/comments/recap2/',
        },
        {
          title: 'Sunday Ridge',
          url: 'https://www.reddit.com/r/updraft_daily_dev/comments/recap1/',
        },
      ],
    })
    assert.deepEqual(
      [after.board, after.week?.board, after.players, after.flights],
      [before.board, before.week?.board, before.players, before.flights],
    )
    assert.equal((await recap(monday)).json.communityRecap, undefined)
    assert.equal(
      (await recap(sunday, 'foreign')).json.communityRecap,
      undefined,
    )
    await dbRecordCommunityChallenge(
      new Date(`${sunday}T23:59:58Z`),
      't3_older',
      valley,
    )
    for (const id of ['removed', 'spam', 'filtered', 'deleted', 'missing'])
      await dbRecordCommunityChallenge(
        new Date(`${sunday}T23:59:59.500Z`),
        `t3_${id}`,
        ridge,
      )
    assert.deepEqual((await recap(sunday)).json.communityRecap?.challenges, [
      ...(after.communityRecap?.challenges ?? []),
      {
        title: 'Sunday Valley',
        url: 'https://www.reddit.com/r/updraft_daily_dev/comments/older/',
      },
    ])
    await redis.del(`community-course:${valley}`)
    assert.deepEqual((await recap(sunday)).json.communityRecap?.courses, [
      {title: 'Sunday Ridge', finishes: 1},
    ])
    assert.equal(
      (await recap(sunday)).json.communityRecap?.challenges.length,
      1,
    )
    assert.deepEqual(
      (await recap(addDays(sunday, 7))).json.communityRecap?.courses,
      [{title: 'Sunday Ridge', finishes: 1}],
    )
  } finally {
    reddit.submitCustomPost = submit
    reddit.getPostById = getPost
    await redis.del(
      'community-featured',
      ...ids.map(id => `community-course:${id}`),
    )
  }
})

test('a challenge post snapshots a verified ghost and only opens in its subreddit', async () => {
  const id = '89999999-9999-9999-9999-999999999999'
  const layout = {
    title: 'Challenge Ridge',
    theme: 0,
    sectors: starterSectors.map(feature => ({feature, level: 1})),
  }
  const course = authoredCourse(layout)
  const input = autopilot(course)
  const run = simulate(course, input)
  const rival = 'challenge-pilot'
  const submit = reddit.submitCustomPost
  let challenge: string | undefined
  reddit.submitCustomPost = (async (opts: Parameters<typeof submit>[0]) => {
    assert.equal(opts.runAs, undefined)
    assert.equal(opts.subredditName, 'updraft_daily_dev')
    assert.doesNotMatch(JSON.stringify([opts.title, opts.textFallback]), /u\//i)
    challenge = String(opts.postData?.challenge)
    return {
      url: 'https://www.reddit.com/r/updraft_daily_dev/comments/challenge/',
    }
  }) as unknown as typeof reddit.submitCustomPost
  try {
    await redis.set(
      `community-course:${id}`,
      JSON.stringify({id, creator: null, layout}),
    )
    await redis.set('community-featured', id)
    assert.equal(run.status, 'finished')
    await dbSaveRun(`community:${id}`, rival, run.frames, input)
    const {json} = await call<DayRsp>(Endpoint.Day)
    assert.equal(json.featured?.rival, rival)
    const opts = {user: 'challenge-maker', body: json.featured}
    assert.equal(
      (await call(Endpoint.PublishChallenge, {...opts, subreddit: 'foreign'}))
        .status,
      404,
    )
    assert.equal(
      (await call(Endpoint.PublishChallenge, {...opts, user: undefined}))
        .status,
      401,
    )
    assert.equal(
      (
        await call(Endpoint.PublishChallenge, {
          ...opts,
          body: {...json.featured, ghostId: 'stale'},
        })
      ).status,
      404,
    )
    assert.equal((await call(Endpoint.PublishChallenge, opts)).status, 200)
    assert.equal((await call(Endpoint.PublishChallenge, opts)).status, 429)
    assert.ok(challenge)
    await redis.del('community-featured')
    const improved = {...input, lx: input.lx + 1}
    await dbSaveRun(`community:${id}`, rival, run.frames - 1, improved)
    assert.equal(
      (await call(Endpoint.Day, {challenge, subreddit: 'foreign'})).status,
      404,
    )
    const pinned = (await call<DayRsp>(Endpoint.Day, {challenge, user: rival}))
      .json
    assert.equal(pinned.community?.id, id)
    assert.deepEqual(pinned.challengeGhost, {
      name: rival,
      frames: run.frames,
      input,
    })
    assert.equal(pinned.board[0]?.frames, run.frames - 1)
    assert.deepEqual(
      pinned.ghosts.find(ghost => ghost.name === rival),
      {
        name: rival,
        frames: run.frames - 1,
        input: improved,
      },
    )
    const flight = (
      await call<RunRsp>(Endpoint.Run, {
        challenge,
        user: 'challenge-friend',
        body: {day: today, input},
      })
    ).json
    assert.equal(flight.saved, true)
    assert.equal(await dbBest(today, 'challenge-friend'), undefined)
    assert.equal(
      await dbBest(`community:${id}`, 'challenge-friend'),
      run.frames,
    )
    await redis.del(`community-course:${id}`)
    assert.equal((await call(Endpoint.Day, {challenge})).status, 404)
  } finally {
    reddit.submitCustomPost = submit
    await redis.del(
      `community-course:${id}`,
      `community-challenge:${challenge}`,
      'community-featured',
    )
  }
})

test('challenge replies require a verified time on that exact post and are app-authored once', async () => {
  const id = 'c0000000-0000-0000-0000-000000000001'
  const challenge = 'c0000000-0000-0000-0000-000000000002'
  const other = 'c0000000-0000-0000-0000-000000000003'
  const layout = {
    title: 'Challenge Ridge',
    theme: 0,
    sectors: starterSectors.map(feature => ({feature, level: 1})),
  }
  const course = authoredCourse(layout)
  const input = autopilot(course)
  const {frames} = simulate(course, input)
  const profile = {user: 'reply-pilot', challenge}
  const publish = reddit.submitComment
  const getPost = reddit.getPostById
  const replies: Parameters<typeof publish>[0][] = []
  let visible = true
  let rejected = false
  let ambiguous = false
  reddit.getPostById = (async () => ({
    subredditName: 'updraft_daily_dev',
    removed: !visible,
  })) as unknown as typeof getPost
  reddit.submitComment = (async (options: Parameters<typeof publish>[0]) => {
    if (rejected) throw new Error('failed to reply to comment')
    replies.push(options)
    if (ambiguous) throw new Error('connection closed before receiving reply')
    return {id: 't1_reply'}
  }) as unknown as typeof publish
  const share = (opts = profile) =>
    call<ShareRsp>(Endpoint.Share, {...opts, body: {day: today, asUser: true}})
  try {
    await redis.set(
      `community-course:${id}`,
      JSON.stringify({id, layout, creator: null}),
    )
    for (const value of [challenge, other])
      await redis.set(
        `community-challenge:${value}`,
        JSON.stringify({
          courseId: id,
          ghost: {name: 'other-pilot', frames, input},
        }),
      )
    assert.equal((await share()).status, 400)
    await call<RunRsp>(Endpoint.Run, {
      community: id,
      user: profile.user,
      body: {input},
    })
    assert.equal((await share()).status, 400)
    const finish = await call<RunRsp>(Endpoint.Run, {...profile, body: {input}})
    assert.equal(finish.json.challengeBest, frames)
    assert.equal((await share({...profile, challenge: other})).status, 400)
    assert.equal(
      (
        await call(Endpoint.Share, {
          ...profile,
          subreddit: 'foreign',
          body: {day: today},
        })
      ).status,
      404,
    )
    assert.equal(
      (await call(Endpoint.Share, {challenge, body: {day: today}})).status,
      401,
    )
    visible = false
    assert.equal((await share()).status, 404)
    assert.equal(replies.length, 0)
    visible = true
    rejected = true
    assert.ok('text' in (await share()).json)
    rejected = false
    const results = await Promise.all([share(), share()])
    assert.ok(
      results.some(
        ({status, json}) =>
          status === 200 && 'existing' in json && !json.existing,
      ),
    )
    assert.equal(replies.length, 1)
    assert.equal(replies[0]?.id, 't1_results')
    assert.equal(replies[0]?.runAs, 'USER')
    const reply = replies[0]
    assert.ok(reply && 'text' in reply && typeof reply.text === 'string')
    assert.match(reply.text, /Tied the pinned ghost!/)
    assert.doesNotMatch(reply.text, /u\/|reply-pilot|other-pilot/i)
    const duplicate = await share()
    assert.ok('commentUrl' in duplicate.json)
    assert.deepEqual(duplicate.json, {
      commentUrl:
        'https://www.reddit.com/r/updraft_daily_dev/comments/123/_/reply/',
      existing: true,
    })
    const day = await call<DayRsp>(Endpoint.Day, profile)
    assert.equal(day.json.challengeBest, frames)
    assert.equal(day.json.myComment, duplicate.json.commentUrl)

    await call<RunRsp>(Endpoint.Run, {
      ...profile,
      challenge: other,
      body: {input},
    })
    ambiguous = true
    assert.ok('text' in (await share({...profile, challenge: other})).json)
    ambiguous = false
    assert.equal((await share({...profile, challenge: other})).status, 409)
    assert.equal(replies.length, 2)
  } finally {
    reddit.getPostById = getPost
    reddit.submitComment = publish
  }
})

test('the CLI setting features an existing same-subreddit course and falls back to the moderator selection', async () => {
  const getSetting = settings.get
  const getPost = reddit.getPostById
  const archive = addDays(today, -2)
  const modCourse = '11111111-1111-1111-1111-111111111111'
  const cliCourse = '22222222-2222-2222-2222-222222222222'
  const layout = {
    title: 'Paper Ridge',
    theme: 0,
    sectors: starterSectors.map(feature => ({feature, level: 1})),
  }
  let value = 't3_paper'
  let subredditName = 'updraft_daily_dev'
  let removed = false
  let spam = false
  let removedByCategory: string | undefined
  let postLookups = 0
  settings.get = (async (key: string) => {
    assert.equal(key, 'featuredCoursePostId')
    return value
  }) as typeof settings.get
  reddit.getPostById = (async (id: string) => {
    assert.equal(id, 't3_paper')
    postLookups++
    return {subredditName, removed, spam, removedByCategory}
  }) as unknown as typeof reddit.getPostById
  try {
    for (const id of [modCourse, cliCourse])
      await redis.set(
        `community-course:${id}`,
        JSON.stringify({id, creator: 'designer', layout}),
      )
    await redis.set('community-post:t3_paper', cliCourse)
    await redis.set('community-featured', modCourse)
    const {json} = await call<DayRsp>(Endpoint.Day, {day: archive})
    assert.equal(json.featured?.courseId, cliCourse)
    assert.equal(json.featured?.creator, 'designer')
    const chase = await call<DayRsp>(
      `${Endpoint.Day}?featured=${cliCourse}&ghost=par&rival=par+pilot`,
      {day: archive},
    )
    assert.equal(chase.json.community?.id, cliCourse)
    const otherSubreddit = await call<DayRsp>(Endpoint.Day, {
      subreddit: 'other',
    })
    assert.equal(otherSubreddit.json.featured, undefined)
    assert.equal(postLookups, 2)
    const assertModFallback = async () => {
      const {json} = await call<DayRsp>(Endpoint.Day)
      assert.equal(json.featured?.courseId, modCourse)
    }
    for (value of ['', 'https://www.reddit.com/', 't3_unknown'])
      await assertModFallback()
    assert.equal(postLookups, 2)
    value = 't3_paper'
    subredditName = 'other'
    await assertModFallback()
    subredditName = 'updraft_daily_dev'
    removed = true
    await assertModFallback()
    removed = false
    removedByCategory = 'automod_filtered'
    await assertModFallback()
    removedByCategory = undefined
    spam = true
    await assertModFallback()
    await redis.del(`community-course:${cliCourse}`)
    await assertModFallback()
    assert.equal(postLookups, 6)
  } finally {
    settings.get = getSetting
    reddit.getPostById = getPost
    await redis.del(
      'community-post:t3_paper',
      'community-featured',
      `community-course:${modCourse}`,
      `community-course:${cliCourse}`,
    )
  }
})

test('scheduled curation retires only mapped local courses and publishes one verified app showcase', async () => {
  const getSetting = settings.get
  const getPost = reddit.getPostById
  const submit = reddit.submitCustomPost
  const values: Record<string, string> = {}
  settings.get = (async (key: string) => values[key]) as typeof settings.get
  const oldId = '81111111-1111-1111-1111-111111111111'
  const retiredId = '82222222-2222-2222-2222-222222222222'
  const foreignId = '83333333-3333-3333-3333-333333333333'
  const showcasePost = 't3_showcase'
  const removed: string[] = []
  let published = 0
  let showcaseId = ''
  let showcaseTitle = ''
  reddit.getPostById = (async (id: string) => {
    assert.ok(['t3_old', 't3_foreign', 't3_already', showcasePost].includes(id))
    return {
      subredditName: id === 't3_foreign' ? 'other' : 'updraft_daily_dev',
      removed: id === 't3_already' || removed.includes(id),
      remove: async () => {
        removed.push(id)
      },
    }
  }) as unknown as typeof reddit.getPostById
  reddit.submitCustomPost = (async (opts: Parameters<typeof submit>[0]) => {
    assert.equal(opts.runAs, undefined)
    assert.deepEqual(opts.textFallback, {text: 'Updraft community course'})
    assert.doesNotMatch(
      `${opts.title} ${JSON.stringify(opts.textFallback)}`,
      /u\//i,
    )
    assert.equal(typeof opts.postData?.community, 'string')
    showcaseId = String(opts.postData?.community)
    showcaseTitle = opts.title
    published++
    return {id: showcasePost}
  }) as unknown as typeof reddit.submitCustomPost
  const runCuration = (subreddit?: string) =>
    call(Endpoint.OnCourseCuration, {body: {}, subreddit})
  try {
    assert.equal((await runCuration()).status, 200)
    assert.equal(published, 0)
    const layout: Layout = {
      title: 'Old Course',
      theme: 0,
      sectors: starterSectors.map(feature => ({feature, level: 1})),
    }
    for (const id of [oldId, retiredId, foreignId])
      await redis.set(
        `community-course:${id}`,
        JSON.stringify({id, creator: 'other-author', layout}),
      )
    await redis.set('community-post:t3_old', oldId)
    await redis.set('community-post:t3_already', retiredId)
    await redis.set('community-post:t3_foreign', foreignId)
    await redis.set('community-featured', oldId)
    values.featuredCoursePostId = 't3_old'
    values.retiredCoursePostIds =
      't3_old, t3_old, t3_already, invalid, t3_noncourse, t3_foreign'
    values.publishShowcaseCourse = 'publish'
    assert.equal((await runCuration('other')).status, 200)
    assert.equal(
      (await call<DayRsp>(Endpoint.Day)).json.featured?.courseId,
      oldId,
    )
    assert.deepEqual(removed, [])
    assert.equal(published, 0)
    values.publishShowcaseCourse = ''
    assert.equal((await runCuration()).status, 200)
    values.publishShowcaseCourse = 'publish'
    const attempts = await Promise.all([runCuration(), runCuration()])
    assert.deepEqual(
      attempts.map(attempt => attempt.status),
      [200, 200],
    )
    assert.equal((await runCuration()).status, 200)
    assert.deepEqual(removed, ['t3_old'])
    assert.equal(await redis.get('community-post:t3_foreign'), foreignId)
    assert.ok(await redis.get(`community-course:${foreignId}`))
    assert.equal((await call<DayRsp>(Endpoint.Day)).json.featured, undefined)
    assert.equal((await call(Endpoint.Day, {community: oldId})).status, 404)
    assert.equal((await call(Endpoint.Day, {community: retiredId})).status, 404)
    assert.equal(published, 1)
    assert.equal(showcaseTitle, 'Updraft Workshop · Updraft Ridge Showcase')
    values.featuredCoursePostId = showcasePost
    const day = (await call<DayRsp>(Endpoint.Day)).json
    assert.equal(day.featured?.courseId, showcaseId)
    assert.equal(day.featured?.ghostId, 'par')
    assert.equal(day.featured?.creator, null)
    const course = (await call<DayRsp>(Endpoint.Day, {community: showcaseId}))
      .json
    assert.equal(course.community?.creator, null)
    assert.deepEqual(course.board, [])
    assert.deepEqual(course.ghosts, [])
    assert.ok(course.community)
    assert.equal(course.community.layout.sectors.length, 8)
    const authored = authoredCourse(course.community.layout)
    assert.equal(simulate(authored, autopilot(authored)).status, 'finished')
  } finally {
    settings.get = getSetting
    reddit.getPostById = getPost
    reddit.submitCustomPost = submit
    await redis.del(
      'community-post:t3_old',
      'community-post:t3_already',
      'community-post:t3_foreign',
      `community-post:${showcasePost}`,
      'community-featured',
      'community-showcase-post',
      `community-course:${oldId}`,
      `community-course:${retiredId}`,
      `community-course:${foreignId}`,
      `community-course:${showcaseId}`,
    )
  }
})

test('designer credit names showcase and workshop creators', () => {
  assert.equal(courseDesigner(null), 'Updraft')
  assert.equal(courseDesigner('JhaHimanshu653'), 'u/JhaHimanshu653')
  assert.equal(courseDesigner('Sad-Magazine9819'), 'u/Sad-Magazine9819')
})

test('showcase publication retries course storage failures and resets only a no-submit receipt', async () => {
  const getSetting = settings.get
  const set = redis.set
  const submit = reddit.submitCustomPost
  const receipt = 'community-showcase-post'
  const postId = 't3_retried'
  let mode = 'publish'
  let savedKey = ''
  let published = 0
  let failStorage = true
  settings.get = (async (key: string) =>
    key === 'publishShowcaseCourse' ? mode : undefined) as typeof settings.get
  redis.set = async (key, value, options) => {
    if (key.startsWith('community-course:')) {
      savedKey = key
      if (failStorage) throw Error('Course Redis write failed')
    }
    return set.call(redis, key, value, options)
  }
  reddit.submitCustomPost = (async () => {
    published++
    return {id: postId}
  }) as unknown as typeof reddit.submitCustomPost
  const runCuration = () => call(Endpoint.OnCourseCuration, {body: {}})
  try {
    assert.equal((await runCuration()).status, 500)
    assert.equal(published, 0)
    assert.equal(await redis.get(receipt), undefined)
    failStorage = false
    assert.equal((await runCuration()).status, 200)
    assert.equal(published, 1)
    assert.equal(await redis.get(receipt), postId)
    mode = 'reset'
    assert.equal((await runCuration()).status, 200)
    assert.equal(await redis.get(receipt), postId)
    await redis.del(`community-post:${postId}`)
    mode = 'publish'
    assert.equal((await runCuration()).status, 200)
    assert.equal(
      await redis.get(`community-post:${postId}`),
      savedKey.split(':')[1],
    )
    assert.equal(published, 1)

    await redis.set(receipt, 'pending')
    mode = 'reset'
    assert.equal((await runCuration()).status, 200)
    assert.equal(await redis.get(receipt), 'pending')
    await redis.del(savedKey, `community-post:${postId}`)
    const resets = await Promise.all([runCuration(), runCuration()])
    assert.deepEqual(
      resets.map(result => result.status),
      [200, 200],
    )
    assert.equal(await redis.get(receipt), undefined)
    assert.equal(published, 1)
    mode = 'publish'
    assert.equal((await runCuration()).status, 200)
    assert.equal(published, 2)
    assert.equal(await redis.get(receipt), postId)
  } finally {
    settings.get = getSetting
    redis.set = set
    reddit.submitCustomPost = submit
    await redis.del(savedKey, receipt, `community-post:${postId}`)
  }
})

test('a verified community design publishes one race, saves isolated times, and can be removed by a post moderator', async t => {
  const today = '2027-01-03'
  t.mock.timers.enable({apis: ['Date'], now: new Date(`${today}T12:00:00Z`)})
  const layout: Layout = {
    title: 'Paper Ridge',
    theme: 0,
    sectors: starterSectors.map(feature => ({feature, level: 1})),
  }
  const creator = 'workshop-author'
  const submit = reddit.submitCustomPost
  const getPost = reddit.getPostById
  const getMods = reddit.getModerators
  let community = ''
  let removed = false
  reddit.submitCustomPost = (async (opts: Parameters<typeof submit>[0]) => {
    assert.deepEqual(opts.textFallback, {text: 'Updraft community course'})
    assert.doesNotMatch(
      `${opts.title} ${JSON.stringify(opts.textFallback)}`,
      /u\//i,
    )
    community = String(opts.postData?.community)
    return {id: 't3_123', url: 'https://reddit.example/post'}
  }) as unknown as typeof reddit.submitCustomPost
  reddit.getModerators = (({username}: {username: string}) => ({
    all: async () =>
      username === 'mod'
        ? [{username, moderatorInfo: {modPermissions: ['posts']}}]
        : [],
  })) as unknown as typeof reddit.getModerators
  reddit.getPostById = (async () => ({
    remove: async () => {
      removed = true
    },
  })) as unknown as typeof reddit.getPostById
  try {
    assert.equal(
      (await call(Endpoint.PublishCourse, {body: layout})).status,
      401,
    )
    assert.equal(
      (
        await call(Endpoint.PublishCourse, {
          user: creator,
          body: {...layout, sectors: []},
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await call(Endpoint.PublishCourse, {
          user: creator,
          body: {...layout, title: 'Race by u/other-author'},
        })
      ).status,
      400,
    )
    const publish = await call<PublishCourseRsp>(Endpoint.PublishCourse, {
      user: creator,
      body: layout,
    })
    assert.equal(publish.status, 200)
    assert.equal(publish.json.url, 'https://reddit.example/post')
    assert.equal(
      (await call(Endpoint.PublishCourse, {user: creator, body: layout}))
        .status,
      429,
    )
    const run = await call<RunRsp>(Endpoint.Run, {
      user: creator,
      community,
      body: {day: today, input: autopilot(authoredCourse(layout))},
    })
    assert.equal(run.json.status, 'finished')
    assert.equal(run.json.saved, true)
    const {json} = await call<DayRsp>(Endpoint.Day, {user: creator, community})
    assert.equal(json.community?.layout.title, layout.title)
    assert.equal(json.board[0]?.name, creator)
    assert.equal(json.week, null)
    assert.equal(await dbBest(today, creator), undefined)
    assert.equal(
      (await call(Endpoint.OnFeatureCourse, {user: creator, body: {}})).status,
      403,
    )
    assert.equal((await call<DayRsp>(Endpoint.Day)).json.featured, undefined)
    assert.equal(
      (await call(Endpoint.OnFeatureCourse, {user: 'mod', body: {}})).status,
      200,
    )
    const daily = await call<DayRsp>(Endpoint.Day)
    assert.deepEqual(daily.json.featured, {
      courseId: community,
      ghostId: daily.json.featured?.ghostId,
      title: layout.title,
      creator,
      rival: creator,
    })
    assert.equal(daily.json.community, undefined)
    const featured = daily.json.featured
    assert.ok(featured)
    const chasePath = `${Endpoint.Day}?${new URLSearchParams({featured: featured.courseId, ghost: featured.ghostId, rival: featured.rival})}`
    await redis.set('community-featured', 'another-course')
    assert.equal((await call(chasePath)).status, 404)
    await redis.set('community-featured', community)
    assert.equal(
      (await call(chasePath.replace(featured.ghostId, 'another-ghost'))).status,
      404,
    )
    const chase = await call<DayRsp>(chasePath)
    assert.equal(chase.json.community?.id, community)
    assert.equal(chase.json.ghosts[0]?.name, creator)
    const input = autopilot(authoredCourse(layout))
    const chaseRun = await call<RunRsp>(Endpoint.Run, {
      user: 'chaser',
      body: {day: today, input, featuredCourse: community},
    })
    assert.equal(chaseRun.json.saved, true)
    assert.equal(await dbBest(today, 'chaser'), undefined)
    const archived = addDays(today, -35)
    const archivePilot = 'archive-chaser'
    const archiveInput = best(archived)
    const archiveFlight = simulate(dailyCourse(archived).course, archiveInput)
    assert.equal(archiveFlight.status, 'finished')
    await dbSaveRun(archived, archivePilot, archiveFlight.frames, archiveInput)
    const beforeArchive = await call<DayRsp>(Endpoint.Day, {
      user: archivePilot,
      day: archived,
    })
    const beforeToday = await call<DayRsp>(Endpoint.Day, {user: archivePilot})
    assert.equal(beforeArchive.json.day, archived)
    assert.equal(beforeArchive.json.today, today)
    assert.deepEqual(beforeArchive.json.featured, beforeToday.json.featured)
    const archivedFeature = beforeArchive.json.featured
    assert.equal(archivedFeature?.courseId, community)
    const archivedChasePath = `${Endpoint.Day}?${new URLSearchParams({featured: archivedFeature.courseId, ghost: archivedFeature.ghostId, rival: archivedFeature.rival})}`
    const archivedChase = await call<DayRsp>(archivedChasePath, {
      user: archivePilot,
      day: archived,
    })
    assert.equal(archivedChase.status, 200)
    assert.equal(archivedChase.json.community?.id, community)
    assert.equal(archivedChase.json.ghosts[0]?.name, archivedFeature.rival)
    const archivedRun = await call<RunRsp>(Endpoint.Run, {
      user: archivePilot,
      day: archived,
      body: {day: archivedChase.json.day, input, featuredCourse: community},
    })
    assert.equal(archivedRun.json.saved, true)
    assert.equal(
      await dbBest(`community:${community}`, archivePilot),
      archivedRun.json.frames,
    )
    assert.deepEqual(
      await call<DayRsp>(Endpoint.Day, {user: archivePilot, day: archived}),
      beforeArchive,
    )
    const afterToday = await call<DayRsp>(Endpoint.Day, {user: archivePilot})
    const {communityRecap: beforeRecap, ...beforeRanked} = beforeToday.json
    const {communityRecap: afterRecap, ...afterRanked} = afterToday.json
    assert.equal(afterToday.status, beforeToday.status)
    assert.deepEqual(afterRanked, beforeRanked)
    assert.ok(beforeRecap && afterRecap)
    const beforeCourse = beforeRecap.courses.find(
      course => course.title === layout.title,
    )
    assert.ok(beforeCourse)
    assert.equal(
      afterRecap.courses.find(course => course.title === layout.title)
        ?.finishes,
      beforeCourse.finishes + 1,
    )
    assert.equal(
      (
        await call(Endpoint.Run, {
          user: 'chaser',
          body: {day: today, input, featuredCourse: 'stale'},
        })
      ).status,
      409,
    )
    assert.equal(
      (await call(Endpoint.OnRemoveCourse, {user: creator, body: {}})).status,
      403,
    )
    assert.equal(removed, false)
    assert.equal(
      (await call(Endpoint.OnRemoveCourse, {user: 'mod', body: {}})).status,
      200,
    )
    assert.equal(removed, true)
    assert.equal((await call(Endpoint.Day, {community})).status, 404)
    assert.equal((await call<DayRsp>(Endpoint.Day)).json.featured, undefined)
    assert.equal(
      (await call<DayRsp>(Endpoint.Day, {day: archived})).json.featured,
      undefined,
    )
    assert.equal((await call(chasePath)).status, 404)
  } finally {
    reddit.submitCustomPost = submit
    reddit.getPostById = getPost
    reddit.getModerators = getMods
  }
})
/** Same route as the autopilot but releasing late, so it lands a slower (or no) time. */
function slower(input: RunInput): RunInput {
  return {...input, lx: input.lx + 30}
}

async function finish(user: string, day: string, input: RunInput = best(day)) {
  return call<RunRsp>(Endpoint.Run, {user, day, body: {day, input}})
}

test('a fresh post has an empty board and the day course par', async () => {
  const {status, json} = await call<DayRsp>(Endpoint.Day, {user: 'alice'})
  assert.equal(status, 200)
  assert.equal(json.day, today)
  assert.equal(json.players, 0)
  assert.deepEqual(json.board, [])
  assert.deepEqual(json.par, dailyCourse(today).par)
  assert.equal(json.me, null)
})

test('an unreadable personal replay does not block the course or scoreboard', async () => {
  const day = addDays(today, -41)
  const user = 'unreadable-personal-replay'
  const input = best(day)
  const {frames} = simulate(dailyCourse(day).course, input)
  await dbSaveRun(day, user, frames, input)
  const read = redis.hGet
  redis.hGet = async (key, field) => {
    if (key === `runs:${day}` && field === user)
      throw Error('personal replay unavailable')
    return read(key, field)
  }
  try {
    const {status, json} = await call<DayRsp>(Endpoint.Day, {user, day})
    assert.equal(status, 200)
    assert.equal(json.day, day)
    assert.deepEqual(json.board, [{rank: 1, name: user, frames}])
    assert.deepEqual(json.ghosts, [{name: user, frames, input}])
    assert.equal(json.me, null)
  } finally {
    redis.hGet = read
  }
})

test('unavailable race tallies do not hide the course or scoreboard', async () => {
  const day = addDays(today, -42)
  const user = 'unavailable-race-tallies'
  const input = best(day)
  const {frames} = simulate(dailyCourse(day).course, input)
  await dbSaveRun(day, user, frames, input)
  const get = redis.get
  const zCard = redis.zCard
  redis.get = async key => {
    if (key === `flights:${day}`) throw Error('flight counter unavailable')
    return get(key)
  }
  redis.zCard = async key => {
    if (key === `board:${day}`) throw Error('player tally unavailable')
    return zCard(key)
  }
  try {
    const {status, json} = await call<DayRsp>(Endpoint.Day, {user, day})
    assert.equal(status, 200)
    assert.equal(json.day, day)
    assert.equal(json.players, null)
    assert.equal(json.flights, null)
    assert.deepEqual(json.board, [{rank: 1, name: user, frames}])
    assert.deepEqual(json.ghosts, [{name: user, frames, input}])
  } finally {
    redis.get = get
    redis.zCard = zCard
  }
})

test('the server re-flies the input and ranks the time it measured', async () => {
  const input = best(today)
  const expected = dailyCourse(today).bot.frames
  const {json} = await call<RunRsp>(Endpoint.Run, {
    user: 'alice',
    body: {day: today, input},
  })
  assert.equal(json.status, 'finished')
  assert.equal(json.frames, expected)
  assert.equal(json.medal, 'silver')
  assert.equal(json.improved, true)
  assert.equal(json.rank, 1)
  assert.equal(json.streak, 1)

  const again = await call<RunRsp>(Endpoint.Run, {
    user: 'alice',
    body: {day: today, input},
  })
  assert.equal(again.json.improved, false)
  assert.equal(again.json.streak, 1)

  const day = await call<DayRsp>(Endpoint.Day, {user: 'alice'})
  assert.equal(day.json.players, 1)
  assert.equal(day.json.flights, 2)
  assert.deepEqual(day.json.board, [{rank: 1, name: 'alice', frames: expected}])
  assert.deepEqual(day.json.ghosts[0]?.input, input)
  assert.equal(day.json.me?.frames, expected)
})

test('a delayed slower finish cannot overwrite a concurrent faster score or ghost', async () => {
  const day = addDays(today, -12)
  const user = 'concurrent-finish'
  const fasterInput = {lx: -40, ly: 10, toggles: []}
  const slowerInput = {lx: -45, ly: 10, toggles: []}
  const score = redis.zScore
  let signalRead = () => {}
  const read = new Promise<void>(resolve => {
    signalRead = resolve
  })
  let resume = () => {}
  const wait = new Promise<void>(resolve => {
    resume = resolve
  })
  let holdFirstRead = true
  redis.zScore = async (key, member) => {
    const result = await score(key, member)
    if (holdFirstRead && key === `board:${day}` && member === user) {
      holdFirstRead = false
      signalRead()
      await wait
    }
    return result
  }
  const lateFinish = dbSaveRun(day, user, 900, slowerInput)
  try {
    await Promise.race([read, lateFinish])
    assert.equal(await dbSaveRun(day, user, 700, fasterInput), true)
    resume()
    assert.equal(await lateFinish, false)
    assert.equal(await dbBest(day, user), 700)
    assert.deepEqual(await dbInput(day, user), fasterInput)
  } finally {
    resume()
    redis.zScore = score
    await lateFinish.catch(() => undefined)
  }
})

test('unreadable saved replays do not block the daily course or other ghosts', async () => {
  const day = addDays(today, -11)
  const input = best(day)
  for (const user of ['damaged-replay', 'invalid-replay', 'valid-replay']) {
    const run = await call<RunRsp>(Endpoint.Run, {
      user,
      day,
      body: {day, input},
    })
    assert.equal(run.json.saved, true)
  }
  await redis.hSet(`runs:${day}`, {
    'damaged-replay': '{',
    'invalid-replay': JSON.stringify({lx: 0}),
  })

  const rsp = await call<DayRsp>(Endpoint.Day, {user: 'damaged-replay', day})
  assert.equal(rsp.status, 200)
  assert.equal(rsp.json.day, day)
  assert.ok(rsp.json.board.some(entry => entry.name === 'damaged-replay'))
  assert.ok(rsp.json.board.some(entry => entry.name === 'invalid-replay'))
  assert.deepEqual(
    rsp.json.ghosts.map(ghost => ghost.name),
    ['valid-replay'],
  )
  assert.equal(rsp.json.me, null)
})

test('a crash is not saved and a slower finish ranks behind', async () => {
  const crash = await call<RunRsp>(Endpoint.Run, {
    user: 'bob',
    body: {day: today, input: {lx: -5, ly: 0, toggles: []}},
  })
  assert.equal(crash.json.status, 'crashed')
  assert.equal(crash.json.saved, false)
  assert.equal(crash.json.best, null)

  const r = await call<RunRsp>(Endpoint.Run, {
    user: 'bob',
    body: {day: today, input: slower(best(today))},
  })
  if (r.json.status === 'finished') {
    assert.ok(r.json.frames !== dailyCourse(today).bot.frames)
    const board = (await call<DayRsp>(Endpoint.Day, {user: 'bob'})).json.board
    assert.equal(board.length, 2)
    assert.ok((board[0]?.frames ?? 0) <= (board[1]?.frames ?? 0))
  }
})

test('logged-out players can fly but nothing is saved', async () => {
  const {json} = await call<RunRsp>(Endpoint.Run, {
    body: {day: today, input: best(today)},
  })
  assert.equal(json.status, 'finished')
  assert.equal(json.saved, false)
  assert.equal(json.rank, null)
  const day = await call<DayRsp>(Endpoint.Day)
  assert.equal(day.json.username, null)
  assert.ok(!day.json.board.some(b => b.name === 'undefined'))
})

test('old posts keep their own day and do not touch the streak', async () => {
  const past = addDays(today, -3)
  const {json} = await call<RunRsp>(Endpoint.Run, {
    user: 'carol',
    day: past,
    body: {day: past, input: best(past)},
  })
  assert.equal(json.status, 'finished')
  assert.equal(json.streak, 0)
  const d = await call<DayRsp>(Endpoint.Day, {user: 'carol', day: past})
  assert.equal(d.json.day, past)
  assert.equal(d.json.board[0]?.name, 'carol')
})

test('tampered input is rejected', async () => {
  const {status, json} = await call<ErrorRsp>(Endpoint.Run, {
    user: 'alice',
    body: {day: today, input: {lx: 999, ly: 0, toggles: []}},
  })
  assert.equal(status, 400)
  assert.equal(json.error, 'bad input')
})

test('sharing posts the best time as a comment', async () => {
  comments = []
  const {status, json} = await call<ShareRsp>(Endpoint.Share, {
    user: 'alice',
    body: {day: today, asUser: true},
  })
  assert.equal(status, 200)
  assert.ok('commentUrl' in json)
  assert.equal(
    json.commentUrl,
    'https://www.reddit.com/r/updraft/comments/abc/def/',
  )
  assert.equal(json.existing, false)
  assert.match(comments[0] ?? '', /#1 of \d+/)
  const again = await call<ShareRsp>(Endpoint.Share, {
    user: 'alice',
    body: {day: today, asUser: true},
  })
  assert.ok('commentUrl' in again.json)
  assert.equal(again.json.existing, true)
  assert.equal(again.json.commentUrl, json.commentUrl)
  assert.equal(comments.length, 1, 'a second tap must not post again')
  const day = await call<DayRsp>(Endpoint.Day, {user: 'alice'})
  assert.equal(day.json.myComment, json.commentUrl)
  const anon = await call<ErrorRsp>(Endpoint.Share, {body: {day: today}})
  assert.equal(anon.status, 401)
})

test('sharing without consent or a sticky returns copy text without posting', async t => {
  const user = 'copy-pilot'
  await call<RunRsp>(Endpoint.Run, {user, body: {input: best(today)}})
  const submit = t.mock.method(reddit, 'submitComment')
  const share = (asUser: boolean) =>
    call<ShareRsp>(Endpoint.Share, {user, body: {day: today, asUser}})
  const refused = await share(false)
  assert.equal(refused.status, 200)
  assert.ok('text' in refused.json)
  t.mock.method(reddit, 'getComments', () => ({
    all: async () => [{id: 't1_unpinned', parentId: 't3_123', stickied: false}],
  }))
  assert.deepEqual(await share(true), refused)
  assert.equal(submit.mock.callCount(), 0)
})

test('a denied USER comment returns verified copy text without posting as APP', async t => {
  const user = 'share-permission-denied'
  await call<RunRsp>(Endpoint.Run, {user, body: {input: best(today)}})
  const submit = t.mock.method(
    reddit,
    'submitComment',
    async (_options: Parameters<typeof reddit.submitComment>[0]) => {
      throw Error('User permission not granted')
    },
  )
  const share = (asUser: boolean) =>
    call<ShareRsp>(Endpoint.Share, {user, body: {day: today, asUser}})
  const copy = await share(false)
  assert.equal(copy.status, 200)
  assert.ok('text' in copy.json)
  assert.deepEqual(await share(true), copy)
  assert.deepEqual(await share(true), copy)
  assert.equal(submit.mock.callCount(), 2)
  const options = submit.mock.calls[0]?.arguments[0]
  assert.equal(options?.runAs, 'USER')
  assert.equal(options?.id, 't1_results')
})

test('Reddit posting and joining are unavailable outside the demo subreddit', async () => {
  for (const endpoint of [
    Endpoint.Share,
    Endpoint.PublishCourse,
    Endpoint.PublishChallenge,
    Endpoint.OnAppInstall,
    Endpoint.OnDailyPost,
    Endpoint.OnMenuNewPost,
    Endpoint.Join,
  ]) {
    const {status} = await call(endpoint, {
      user: 'alice',
      subreddit: 'foreign',
      body: {},
    })
    assert.equal(status, 404, endpoint)
  }
})

test('the server replays the input and ignores a client-supplied time', async () => {
  const input = best(today)
  const flown = simulate(dailyCourse(today).course, input)
  const {json} = await call<RunRsp>(Endpoint.Run, {
    user: 'nils',
    body: {day: today, input, frames: 1, status: 'finished'},
  })
  assert.equal(json.status, 'finished')
  assert.equal(json.frames, flown.frames)
  assert.notEqual(json.frames, 1)
  const again = await call<RunRsp>(Endpoint.Run, {
    user: 'nils',
    body: {day: today, input, frames: 1},
  })
  assert.equal(again.json.frames, flown.frames)
  assert.equal(again.json.improved, false)
})

test('bad toggle lists are rejected before they can rank', async () => {
  const bad = [
    {lx: -90, ly: 40, toggles: [5, 5]},
    {lx: -90, ly: 40, toggles: [9, 3]},
    {lx: -90, ly: 40, toggles: [1.5]},
    {lx: -90, ly: 40, toggles: Array.from({length: 4001}, (_, i) => i)},
  ]
  for (const input of bad) {
    const {status, json} = await call<ErrorRsp>(Endpoint.Run, {
      user: 'mina',
      body: {day: today, input},
    })
    assert.equal(status, 400)
    assert.equal(json.error, 'bad input')
  }
  const day = await call<DayRsp>(Endpoint.Day)
  assert.equal(
    day.json.board.some(b => b.name === 'mina'),
    false,
  )
})

test('a day in the body cannot score a different course', async () => {
  const other = addDays(today, -2)
  const input = best(today)
  const {json} = await call<RunRsp>(Endpoint.Run, {
    user: 'otto',
    body: {day: other, input},
  })
  assert.equal(json.frames, simulate(dailyCourse(today).course, input).frames)
  const todayBoard = await call<DayRsp>(Endpoint.Day, {user: 'otto'})
  const otherBoard = await call<DayRsp>(Endpoint.Day, {
    user: 'otto',
    day: other,
  })
  assert.equal(
    todayBoard.json.board.some(b => b.name === 'otto'),
    true,
  )
  assert.equal(
    otherBoard.json.board.some(b => b.name === 'otto'),
    false,
  )
})

test('unexpected failures return a generic error to the player', async t => {
  t.mock.method(console, 'error', () => {})
  t.mock.method(redis, 'zScore', async () => {
    throw new Error('redis diagnostic')
  })
  const {status, json} = await call<ErrorRsp>(Endpoint.Share, {
    user: 'share-error',
    body: {day: today},
  })
  assert.equal(status, 500)
  assert.deepEqual(json, {error: 'internal server error', status: 500})
})

test('invalid saved post dates fall back to today', async () => {
  const {status, json} = await call<DayRsp>(Endpoint.Day, {day: '2026-13-01'})
  assert.equal(status, 200)
  assert.equal(json.day, today)
})

test('unknown routes 404', async () => {
  assert.equal((await call<ErrorRsp>('api/nope')).status, 404)
  assert.equal((await call<ErrorRsp>(Endpoint.Day, {body: {}})).status, 404)
})

test('one share posts while a concurrent request and a missing receipt cannot post again', async () => {
  const user = 'concurrent-share'
  await call<RunRsp>(Endpoint.Run, {user, body: {input: best(today)}})
  const saveHash = redis.hSet
  const postComment = reddit.submitComment
  let signalSubmit = () => {}
  const submitted = new Promise<void>(resolve => {
    signalSubmit = resolve
  })
  let releasePost = () => {}
  const posted = new Promise<void>(resolve => {
    releasePost = resolve
  })
  let posts = 0
  reddit.submitComment = async opts => {
    posts++
    signalSubmit()
    await posted
    return postComment(opts)
  }
  redis.hSet = async (key, values) => {
    if (key === `shares:${today}`) throw Error('share receipt unavailable')
    return saveHash(key, values)
  }
  const share = () =>
    call<ShareRsp>(Endpoint.Share, {user, body: {day: today, asUser: true}})
  try {
    const first = share()
    await Promise.race([submitted, first])
    try {
      assert.equal((await share()).status, 409)
    } finally {
      releasePost()
    }
    assert.equal((await first).status, 200)
    assert.equal((await share()).status, 409)
    assert.equal(posts, 1)
  } finally {
    reddit.submitComment = postComment
    redis.hSet = saveHash
  }
})

test('a failed flight counter does not discard a verified finish', async () => {
  const user = 'counter-failure'
  const increment = redis.incrBy
  redis.incrBy = async (key, amount) => {
    if (key === `flights:${today}`) throw Error('counter unavailable')
    return increment(key, amount)
  }
  try {
    const input = best(today)
    const {status, json} = await call<RunRsp>(Endpoint.Run, {
      user,
      body: {day: today, input},
    })
    assert.equal(status, 200)
    assert.equal(json.saved, true)
    assert.equal(json.improved, true)
    const day = await call<DayRsp>(Endpoint.Day, {user})
    assert.equal(day.json.me?.frames, json.frames)
  } finally {
    redis.incrBy = increment
  }
})

test('an unavailable field comparison does not discard a verified finish', async () => {
  const user = 'field-comparison-failure'
  const range = redis.zRange
  redis.zRange = async (key, start, stop, options) => {
    if (key === `board:${today}` && options?.by === 'score')
      throw Error('field comparison unavailable')
    return range(key, start, stop, options)
  }
  try {
    const input = best(today)
    const {status, json} = await call<RunRsp>(Endpoint.Run, {
      user,
      body: {day: today, input},
    })
    assert.equal(status, 200)
    assert.equal(json.saved, true)
    assert.equal(json.improved, true)
    assert.equal(json.beat, null)
    assert.equal(json.best, json.frames)
    const day = await call<DayRsp>(Endpoint.Day, {user})
    assert.equal(day.json.me?.frames, json.frames)
  } finally {
    redis.zRange = range
  }
})

for (const failure of ['read', 'write'] as const) {
  test(`a failed streak ${failure} does not discard a verified finish`, async () => {
    const user = `streak-${failure}-failure`
    const key = `streak:${user}`
    const readHash = redis.hGetAll
    const writeHash = redis.hSet
    if (failure === 'read') {
      redis.hGetAll = async k => {
        if (k === key) throw Error('streak read unavailable')
        return readHash(k)
      }
    } else {
      redis.hSet = async (k, values) => {
        if (k === key) throw Error('streak write unavailable')
        return writeHash(k, values)
      }
    }
    const body = {day: today, input: best(today)}
    let frames: number
    try {
      const {status, json} = await call<RunRsp>(Endpoint.Run, {user, body})
      assert.equal(status, 200)
      assert.equal(json.saved, true)
      assert.equal(json.improved, true)
      assert.equal(json.streak, null)
      frames = json.frames
    } finally {
      redis.hGetAll = readHash
      redis.hSet = writeHash
    }
    const day = await call<DayRsp>(Endpoint.Day, {user})
    assert.equal(day.json.me?.frames, frames)
    const retry = await call<RunRsp>(Endpoint.Run, {user, body})
    assert.equal(retry.json.improved, false)
    assert.equal(retry.json.streak, 1)
  })
}

test('the daily race survives an unavailable streak', async t => {
  const user = 'day-streak-failure'
  const input = best(today)
  const frames = simulate(dailyCourse(today).course, input).frames
  await dbSaveRun(today, user, frames, input)
  const get = redis.hGetAll.bind(redis)
  t.mock.method(console, 'error', () => {})
  t.mock.method(console, 'warn', () => {})
  t.mock.method(redis, 'hGetAll', async (key: string) => {
    if (key === `streak:${user}`) throw new Error('streak read unavailable')
    return get(key)
  })
  const {status, json} = await call<DayRsp>(Endpoint.Day, {user})
  assert.equal(status, 200)
  assert.equal(json.day, today)
  assert.equal(json.username, user)
  assert.deepEqual(json.par, dailyCourse(today).par)
  assert.equal(json.me?.frames, frames)
  assert.ok(json.board.some(row => row.name === user))
  assert.equal(json.streak, null)
})

test('the daily race survives an unreadable comment receipt', async t => {
  const user = 'broken-comment-receipt'
  const input = best(today)
  const frames = simulate(dailyCourse(today).course, input).frames
  await dbSaveRun(today, user, frames, input)
  await redis.hSet(`shares:${today}`, {[user]: 'invalid-json'})
  t.mock.method(console, 'error', () => {})
  t.mock.method(console, 'warn', () => {})

  const {status, json} = await call<DayRsp>(Endpoint.Day, {user})
  assert.equal(status, 200)
  assert.deepEqual(json.par, dailyCourse(today).par)
  assert.equal(json.me?.frames, frames)
  assert.ok(json.board.some(row => row.name === user))
  assert.equal(json.myComment, null)
})

test('the daily race survives an unavailable ghost lookup', async t => {
  const user = 'ghost-lookup-failure'
  const input = best(today)
  const frames = simulate(dailyCourse(today).course, input).frames
  await dbSaveRun(today, user, frames, input)
  t.mock.method(console, 'error', () => {})
  t.mock.method(console, 'warn', () => {})
  t.mock.method(redis, 'hMGet', async () => {
    throw new Error('ghost lookup unavailable')
  })

  const {status, json} = await call<DayRsp>(Endpoint.Day, {user})
  assert.equal(status, 200)
  assert.deepEqual(json.par, dailyCourse(today).par)
  assert.deepEqual(json.ghosts, [])
  assert.deepEqual(json.me?.input, input)
  assert.ok(json.board.some(row => row.name === user))
})

test('the daily race survives an unavailable previous podium', async t => {
  const user = 'historical-podium-failure'
  const input = best(today)
  const frames = simulate(dailyCourse(today).course, input).frames
  await dbSaveRun(today, user, frames, input)
  const read = redis.zRange.bind(redis)
  t.mock.method(console, 'error', () => {})
  t.mock.method(console, 'warn', () => {})
  t.mock.method(redis, 'zRange', async (...args: Parameters<typeof read>) => {
    if (args[0] === `board:${addDays(today, -1)}`)
      throw new Error('historical podium unavailable')
    return read(...args)
  })

  const {status, json} = await call<DayRsp>(Endpoint.Day, {user})
  assert.equal(status, 200)
  assert.deepEqual(json.par, dailyCourse(today).par)
  assert.deepEqual(json.yesterday, [])
  assert.deepEqual(json.me?.input, input)
  assert.ok(json.board.some(row => row.name === user))
})

test('unavailable current rankings leave the course and personal ghost available', async t => {
  const user = 'current-rankings-failure'
  const input = best(today)
  const frames = simulate(dailyCourse(today).course, input).frames
  await dbSaveRun(today, user, frames, input)
  const read = redis.zRange.bind(redis)
  t.mock.method(console, 'warn', () => {})
  t.mock.method(redis, 'zRange', async (...args: Parameters<typeof read>) => {
    if (args[0] === `board:${today}`)
      throw Error('current rankings unavailable')
    return read(...args)
  })

  const {status, json} = await call<DayRsp>(Endpoint.Day, {user})
  assert.equal(status, 200)
  assert.equal(json.day, today)
  assert.deepEqual(json.par, dailyCourse(today).par)
  assert.equal(json.boardUnavailable, true)
  assert.deepEqual(json.board, [])
  assert.deepEqual(json.ghosts, [])
  assert.deepEqual(json.me?.input, input)
})

test('a failed player tally does not discard a verified finish', async t => {
  const user = 'player-tally-unavailable'
  const input = best(today)
  const frames = simulate(dailyCourse(today).course, input).frames
  t.mock.method(console, 'error', () => {})
  t.mock.method(console, 'warn', () => {})
  t.mock.method(redis, 'zCard', async () => {
    throw new Error('player tally unavailable')
  })

  const {status, json} = await call<RunRsp>(Endpoint.Run, {
    user,
    body: {day: today, input},
  })
  assert.equal(status, 200)
  assert.equal(json.status, 'finished')
  assert.equal(json.saved, true)
  assert.equal(json.best, frames)
  assert.equal(json.players, null)
  assert.equal(json.beat, null)
  assert.equal(await dbBest(today, user), frames)
})

for (const stat of ['personal best', 'rank'] as const) {
  test(`a failed ${stat} lookup does not discard a verified finish`, async t => {
    const user = `run-stat-${stat.replace(' ', '-')}`
    const input = best(today)
    const frames = simulate(dailyCourse(today).course, input).frames
    const score = redis.zScore
    t.mock.method(console, 'error', () => {})
    t.mock.method(console, 'warn', () => {})
    if (stat === 'personal best') {
      let reads = 0
      t.mock.method(redis, 'zScore', async (key: string, member: string) => {
        if (key === `board:${today}` && member === user && ++reads === 2)
          throw new Error('personal best unavailable after save')
        return score(key, member)
      })
    } else {
      t.mock.method(redis, 'zRank', async () => {
        throw new Error('rank unavailable')
      })
    }

    const {status, json} = await call<RunRsp>(Endpoint.Run, {
      user,
      body: {day: today, input},
    })
    assert.equal(status, 200)
    assert.equal(json.status, 'finished')
    assert.equal(json.saved, true)
    assert.equal(json.improved, true)
    assert.equal(json.best, stat === 'personal best' ? null : frames)
    if (stat === 'personal best') assert.equal(json.beat, null)
    else assert.equal(json.rank, null)
    assert.equal(await dbBest(today, user), frames)
    assert.deepEqual(await dbInput(today, user), input)
  })
}

test('weekly points replace same-day improvements and add across days', async () => {
  const monday = '2026-10-05'
  const tuesday = '2026-10-06'
  const user = 'weekly-score-user'
  const slowInput = {...best(monday), lx: best(monday).lx + 40}
  const slowResult = simulate(dailyCourse(monday).course, slowInput)
  assert.equal(slowResult.status, 'finished')
  const slow = await finish(user, monday, slowInput)
  assert.equal(slow.json.improved, true)
  const first = await redis.zScore(`week:${monday}`, user)
  assert.ok(first !== undefined)

  const fastInput = best(monday)
  const fastResult = simulate(dailyCourse(monday).course, fastInput)
  const fast = await finish(user, monday, fastInput)
  assert.equal(fast.json.improved, true)
  const expectedOne = weekScore(
    [
      fastResult.frames,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ],
    Array.from({length: 7}, (_, i) => dailyCourse(addDays(monday, i)).par),
  )
  assert.equal(await redis.zScore(`week:${monday}`, user), expectedOne.score)

  await finish(user, tuesday)
  const tuesdayFrames = simulate(
    dailyCourse(tuesday).course,
    best(tuesday),
  ).frames
  const expectedTwo = weekScore(
    [
      fastResult.frames,
      tuesdayFrames,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ],
    Array.from({length: 7}, (_, i) => dailyCourse(addDays(monday, i)).par),
  )
  assert.equal(await redis.zScore(`week:${monday}`, user), expectedTwo.score)
  assert.equal(expectedTwo.points, 6)
})

test('weekly ties break toward less total time', async () => {
  const monday = '2026-10-12'
  const par = {gold: 100, silver: 120, bronze: 150}
  await dbSetWeek(monday, 'weekly-slow', weekScore([100], [par]).score)
  await dbSetWeek(monday, 'weekly-fast', weekScore([90], [par]).score)
  const board = await dbWeekBoard(monday, 2)
  assert.deepEqual(
    board.map(row => row.name),
    ['weekly-fast', 'weekly-slow'],
  )
  assert.deepEqual(
    board.map(row => row.points),
    [4, 4],
  )
})

test('a weekly write failure still returns the saved run', async () => {
  const day = '2026-10-19'
  const user = 'weekly-write-failure'
  const zAdd = redis.zAdd
  redis.zAdd = async (key, ...members) => {
    if (key === `week:${mondayOf(day)}`) throw Error('weekly write failed')
    return zAdd(key, ...members)
  }
  try {
    const rsp = await finish(user, day)
    assert.equal(rsp.status, 200)
    assert.equal(rsp.json.saved, true)
    assert.equal(rsp.json.improved, true)
  } finally {
    redis.zAdd = zAdd
  }
})

test('DayRsp weekly shape includes a player outside the top five', async () => {
  const monday = '2026-10-26'
  const day = '2026-10-28'
  const par = {gold: 100, silver: 120, bronze: 150}
  for (let i = 1; i <= 5; i++)
    await dbSetWeek(
      monday,
      `weekly-leader-${i}`,
      weekScore([100 + i], [par]).score,
    )
  await dbSetWeek(monday, 'weekly-outsider', weekScore([160], [par]).score)
  const rsp = await call<DayRsp>(Endpoint.Day, {user: 'weekly-outsider', day})
  assert.equal(rsp.status, 200)
  assert.equal(rsp.json.week?.board.length, 5)
  assert.equal(
    rsp.json.week?.board.some(row => row.name === 'weekly-outsider'),
    false,
  )
  assert.deepEqual(rsp.json.week?.me, {rank: 6, points: 1})
})

test("the weekly flight log shows only this pilot's bests for the post's week", async () => {
  const monday = '2026-10-26'
  const friday = addDays(monday, 4)
  const user = 'weekly-log-pilot'
  await dbSaveRun(monday, user, 900, best(monday))
  await dbSaveRun(monday, user, 950, best(monday))
  await dbSaveRun(friday, user, 800, best(friday))
  await dbSaveRun(addDays(monday, 1), 'another-pilot', 700, best(monday))
  await dbSaveRun(addDays(monday, 7), user, 750, best(monday))
  const {json} = await call<DayRsp>(Endpoint.Day, {user, day: friday})
  assert.deepEqual(
    json.weekLog,
    [900, null, null, null, 800, null, null].map((best, i) => ({
      day: addDays(monday, i),
      best,
    })),
  )
  assert.equal(
    (await call<DayRsp>(Endpoint.Day, {day: friday})).json.weekLog,
    null,
  )
})

test('a weekly flight log read failure is not reported as no finishes', async () => {
  const day = '2026-10-28'
  const zScore = redis.zScore
  redis.zScore = async (key, member) => {
    if (key === 'board:2026-10-26') throw Error('daily board unavailable')
    return zScore(key, member)
  }
  try {
    const {status, json} = await call<DayRsp>(Endpoint.Day, {
      user: 'weekly-log-unavailable',
      day,
    })
    assert.equal(status, 200)
    assert.equal(json.weekLog, null)
    assert.notEqual(json.week, null)
  } finally {
    redis.zScore = zScore
  }
})

test('join requires a signed-in user and records success idempotently', async () => {
  const subscribe = reddit.subscribeToCurrentSubreddit.bind(reddit)
  let calls = 0
  reddit.subscribeToCurrentSubreddit = async () => {
    calls++
  }
  try {
    const signedOut = await call<ErrorRsp>(Endpoint.Join, {body: {}})
    assert.equal(signedOut.status, 401)
    const user = 'join-success-user'
    const first = await call<JoinRsp>(Endpoint.Join, {user, body: {}})
    assert.equal(first.status, 200)
    assert.deepEqual(first.json, {joined: true})
    assert.equal(await redis.hGet('joined', user), '1')
    const second = await call<JoinRsp>(Endpoint.Join, {user, body: {}})
    assert.equal(second.status, 200)
    assert.equal(calls, 2)
  } finally {
    reddit.subscribeToCurrentSubreddit = subscribe
  }
})

test('join failure does not record the user', async () => {
  const subscribe = reddit.subscribeToCurrentSubreddit.bind(reddit)
  reddit.subscribeToCurrentSubreddit = async () => {
    throw Error('subscribe failed')
  }
  try {
    const user = 'join-failure-user'
    const rsp = await call<ErrorRsp>(Endpoint.Join, {user, body: {}})
    assert.equal(rsp.status, 502)
    assert.equal(await redis.hGet('joined', user), undefined)
  } finally {
    reddit.subscribeToCurrentSubreddit = subscribe
  }
})
