import {createHash, randomUUID} from 'node:crypto'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {context, reddit, redis, settings} from '@devvit/web/server'
import type {
  PartialJsonValue,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {
  type CheckCourseRsp,
  type CommunityRecap,
  type DayRsp,
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type FeaturedChase,
  type Ghost,
  type JoinRsp,
  medalFor,
  type PublishCourseRsp,
  type RunReq,
  type RunRsp,
  type ShareReq,
  type ShareRsp,
} from '../shared/api.ts'
import {autopilot, dailyCourse} from '../shared/bot.ts'
import {
  type CommunityCourse,
  parseLayout,
  proveCourse,
  starterSectors,
} from '../shared/community.ts'
import {
  addDays,
  type DayKey,
  dayKey,
  formatTime,
  isDayKey,
  mondayOf,
  prettyDay,
  weekday,
} from '../shared/day.ts'
import {isValidInput, simulate} from '../shared/sim.ts'
import {
  dbBest,
  dbBoard,
  dbClaimDayPost,
  dbClaimShare,
  dbCommunityWeek,
  dbCountFlight,
  dbDayPost,
  dbFlairDay,
  dbFlaired,
  dbFlights,
  dbGhosts,
  dbInput,
  dbJoined,
  dbMarkFinished,
  dbPlayers,
  dbRank,
  dbRecordCommunityChallenge,
  dbRecordCommunityFinish,
  dbRefreshWeek,
  dbReleaseDayPost,
  dbReleaseShare,
  dbSaveRun,
  dbSetDayPost,
  dbSetFlairDay,
  dbSetJoined,
  dbSetShare,
  dbShare,
  dbSlowerThan,
  dbStreak,
  dbWeekBoard,
  dbWeekRank,
} from './db.ts'

const ghostCount = 24

type AnyRsp =
  | DayRsp
  | RunRsp
  | ShareRsp
  | CheckCourseRsp
  | PublishCourseRsp
  | UiResponse
  | TriggerResponse
  | ErrorRsp

class HttpError extends Error {
  readonly status: number
  constructor(status: number, msg: string) {
    super(msg)
    this.status = status
  }
}

export async function onReq(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  try {
    await route(reqMsg, rspMsg)
  } catch (err) {
    if (err instanceof HttpError) {
      writeJson<ErrorRsp>(
        err.status,
        {error: err.message, status: err.status},
        rspMsg,
      )
      return
    }
    const msg = `server error; ${err instanceof Error ? err.stack : err}`
    console.error(msg)
    writeJson<ErrorRsp>(
      500,
      {error: 'internal server error', status: 500},
      rspMsg,
    )
  }
}

async function route(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  const endpoint = reqMsg.url?.slice(1).split('?')[0] as Endpoint
  const method = EndpointMethod[endpoint]

  let rsp: AnyRsp
  if (method !== reqMsg.method) {
    rsp = {error: 'not found', status: 404}
  } else {
    switch (endpoint) {
      case Endpoint.Day:
        rsp = await routeDay(new URLSearchParams(reqMsg.url?.split('?')[1]))
        break
      case Endpoint.Run:
        rsp = await routeRun(await readJson<RunReq>(reqMsg))
        break
      case Endpoint.Share:
        rsp = await routeShare(await readJson<ShareReq>(reqMsg))
        break
      case Endpoint.Join:
        rsp = await routeJoin()
        break
      case Endpoint.OnMenuNewPost:
        rsp = await routeMenuNewPost()
        break
      case Endpoint.CheckCourse:
        rsp = {
          frames: checkCommunity(await readJson<unknown>(reqMsg)).proof.bot
            .frames,
        }
        break
      case Endpoint.PublishCourse:
        rsp = await publishCommunity(await readJson<unknown>(reqMsg))
        break
      case Endpoint.PublishChallenge:
        rsp = await publishChallenge(
          await readJson<Partial<FeaturedChase>>(reqMsg),
        )
        break
      case Endpoint.OnRemoveCourse:
        rsp = await removeCommunity()
        break
      case Endpoint.OnFeatureCourse:
        rsp = await featureCommunity()
        break
      case Endpoint.OnCourseCuration:
        await curateCourses()
        rsp = {}
        break
      case Endpoint.OnAppInstall:
      case Endpoint.OnDailyPost:
        await ensureDayPost(dayKey())
        if (endpoint === Endpoint.OnDailyPost) await clearLapsedFlair(dayKey())
        rsp = {}
        break
      default:
        endpoint satisfies never
        rsp = {error: 'not found', status: 404}
        break
    }
  }

  const status =
    'error' in rsp && typeof rsp.status === 'number' ? rsp.status : 200
  writeJson<PartialJsonValue>(status, rsp as PartialJsonValue, rspMsg)
}

/** The day a post races: set when the post was made, so old posts keep their own course. */
function postDay(): DayKey {
  const day = context.postData?.day
  return isDayKey(day) ? day : dayKey()
}

const courseKey = (id: string) => `community-course:${id}`
const featuredKey = 'community-featured'
const featuredSubreddit = 'updraft_daily_dev'
const showcaseId = '93eef402-c9d8-460c-9155-d5e9cd71ba83'
const showcaseReceipt = 'community-showcase-post'
const featureEnabled = () =>
  context.subredditName?.toLowerCase() === featuredSubreddit

function checkCommunity(body: unknown) {
  const layout = parseLayout(body)
  if (!layout)
    throw new HttpError(400, 'Enter a valid title and eight valid sectors.')
  const proof = proveCourse(layout)
  if (!proof)
    throw new HttpError(
      422,
      'The test pilot could not finish. Try changing the wind or obstacles.',
    )
  return {layout, proof}
}

async function publishCommunity(body: unknown): Promise<PublishCourseRsp> {
  if (!featureEnabled())
    throw new HttpError(404, 'Course publishing unavailable.')
  const {username, userId} = context
  if (!username || !userId)
    throw new HttpError(401, 'Sign in to publish a course.')
  const {layout} = checkCommunity(body)
  const reservation = await redis.set(`community-publish:${userId}`, '1', {
    nx: true,
    expiration: new Date(Date.now() + 60 * 60 * 1000),
  })
  if (reservation !== 'OK')
    throw new HttpError(429, 'You can publish one course per hour.')
  const record: CommunityCourse = {id: randomUUID(), creator: username, layout}
  await redis.set(courseKey(record.id), JSON.stringify(record))
  const post = await submitCourse(record)
  await redis.set(`community-post:${post.id}`, record.id)
  return {url: post.url}
}

function submitCourse(record: CommunityCourse) {
  const {id, layout} = record
  return reddit.submitCustomPost({
    title: `Updraft Workshop · ${layout.title}`,
    subredditName: featuredSubreddit,
    postData: {community: id},
    textFallback: {text: 'Updraft community course'},
  })
}

function coursePostId(value: string) {
  const suffix = /^t3_([a-z0-9]+)$/.exec(value.trim())?.[1]
  if (suffix) return `t3_${suffix}` as const
}

async function retireCourse(postId: `t3_${string}`) {
  const key = `community-post:${postId}`
  const id = await redis.get(key)
  if (!id) return
  const post = await reddit.getPostById(postId)
  if (post.subredditName.toLowerCase() !== featuredSubreddit) return
  if (!post.removed) await post.remove()
  await redis.del(courseKey(id), key)
  console.log(`Retired Updraft community course ${postId}`)
}

async function publishShowcase() {
  const receipt = await redis.get(showcaseReceipt)
  if (receipt) {
    if (receipt !== 'pending') {
      if (await redis.get(courseKey(showcaseId)))
        await redis.set(`community-post:${receipt}`, showcaseId)
    }
    return
  }
  const {layout, proof} = checkCommunity({
    title: 'Updraft Ridge Showcase',
    theme: 0,
    sectors: starterSectors.map(feature => ({feature, level: 1})),
  })
  const record: CommunityCourse = {id: showcaseId, creator: null, layout}
  await redis.set(courseKey(showcaseId), JSON.stringify(record), {nx: true})
  const claimed = await redis.set(showcaseReceipt, 'pending', {nx: true})
  if (claimed !== 'OK') return
  const post = await submitCourse(record)
  console.log(
    `Published Updraft showcase ${post.id}; test pilot finished in ${proof.bot.frames} frames`,
  )
  await redis.set(showcaseReceipt, post.id)
  await redis.set(`community-post:${post.id}`, showcaseId)
}

async function resetShowcase() {
  const key = courseKey(showcaseId)
  const tx = await redis.watch(showcaseReceipt, key)
  let queued = false
  let ended = false
  try {
    if (
      (await redis.get(showcaseReceipt)) !== 'pending' ||
      (await redis.get(key))
    )
      return
    await tx.multi()
    queued = true
    await tx.del(showcaseReceipt)
    const result = await tx.exec()
    ended = true
    if (result?.length) console.log('Reset the unsubmitted Updraft showcase')
  } finally {
    if (!ended) {
      if (queued) await tx.discard().catch(() => undefined)
      else await tx.unwatch().catch(() => undefined)
    }
  }
}

async function curateCourses() {
  if (!featureEnabled()) return
  const retired = await settings.get('retiredCoursePostIds')
  if (typeof retired === 'string') {
    for (const value of new Set(retired.split(/[\s,]+/))) {
      const postId = coursePostId(value)
      if (postId)
        await retireCourse(postId).catch(err => {
          console.warn(`Could not retire Updraft course ${postId}; ${err}`)
        })
    }
  }
  const mode = await settings.get('publishShowcaseCourse')
  if (mode === 'publish') await publishShowcase()
  if (mode === 'reset') await resetShowcase()
}

async function postCommunity(): Promise<CommunityCourse | undefined> {
  const id = context.postData?.community
  if (id === undefined) return undefined
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id))
    throw new HttpError(404, 'Course unavailable.')
  const record = await readFeaturedCourse(id)
  if (!record) throw new HttpError(404, 'Course unavailable.')
  return record
}

async function requirePostModerator() {
  const {username, subredditName, postId} = context
  if (!featureEnabled() || !username || !subredditName || !postId)
    throw new HttpError(403, 'Moderator access required.')
  const mods = await reddit
    .getModerators({subredditName, username, limit: 1})
    .all()
  if (
    !mods.some(
      mod =>
        mod.username === username &&
        mod.moderatorInfo.modPermissions.some(
          p => p === 'all' || p === 'posts',
        ),
    )
  )
    throw new HttpError(403, 'Post moderation permission required.')
  return postId
}

async function removeCommunity(): Promise<UiResponse> {
  const postId = await requirePostModerator()
  const id = await redis.get(`community-post:${postId}`)
  if (!id) return {showToast: {text: 'This is not a community course.'}}
  await (await reddit.getPostById(postId)).remove()
  await redis.del(courseKey(id))
  return {showToast: {text: 'Community course removed.', appearance: 'success'}}
}

async function readFeaturedCourse(id: string | undefined) {
  if (!id) return
  const record = await redis.get(courseKey(id))
  if (record) return JSON.parse(record) as CommunityCourse
}

async function isVisibleCommunityPost(postId: `t3_${string}`) {
  const post = await reddit.getPostById(postId).catch(() => undefined)
  return Boolean(
    post &&
      post.subredditName.toLowerCase() === featuredSubreddit &&
      !post.removed &&
      !post.spam &&
      !post.removedByCategory,
  )
}

async function recapEntries<T>(
  day: DayKey,
  kind: 'finishes' | 'challenges',
  resolve: (member: string, score: number) => Promise<T | undefined>,
): Promise<T[]> {
  const entries: T[] = []
  for (let offset = 0; entries.length < 3; offset += 10) {
    const rows = await dbCommunityWeek(day, kind, offset)
    for (const {member, score} of rows) {
      const item = await resolve(member, score)
      if (item !== undefined) entries.push(item)
      if (entries.length === 3) break
    }
    if (rows.length < 10) break
  }
  return entries
}

async function communityRecap(
  day: DayKey,
): Promise<CommunityRecap | undefined> {
  if (!featureEnabled() || weekday(day) !== 0) return
  const [courses, challenges] = await Promise.all([
    recapEntries(day, 'finishes', async (id, finishes) => {
      const course = await readFeaturedCourse(id)
      if (course) return {title: course.layout.title, finishes}
    }),
    recapEntries(day, 'challenges', async member => {
      const [postId, id] = member.split(':')
      const challengePostId = postId && coursePostId(postId)
      if (!challengePostId) return
      const course = await readFeaturedCourse(id)
      if (course && (await isVisibleCommunityPost(challengePostId)))
        return {
          title: course.layout.title,
          url: `https://www.reddit.com/r/${featuredSubreddit}/comments/${challengePostId.slice(3)}/`,
        }
    }),
  ])
  return {start: mondayOf(day), end: day, courses, challenges}
}

async function configuredFeaturedCourse(): Promise<
  CommunityCourse | undefined
> {
  const configured = await settings.get('featuredCoursePostId')
  if (typeof configured !== 'string') return
  const postId = coursePostId(configured)
  if (!postId) return
  const course = await readFeaturedCourse(
    await redis.get(`community-post:${postId}`),
  )
  if (course && (await isVisibleCommunityPost(postId))) return course
}

async function featuredCommunity(): Promise<CommunityCourse | undefined> {
  if (!featureEnabled()) return
  const configured = await configuredFeaturedCourse().catch(() => undefined)
  return configured ?? readFeaturedCourse(await redis.get(featuredKey))
}

async function featureCommunity(): Promise<UiResponse> {
  if (!featureEnabled()) throw new HttpError(404, 'Featuring is unavailable.')
  const postId = await requirePostModerator()
  const id = await redis.get(`community-post:${postId}`)
  if (!id || !(await redis.get(courseKey(id))))
    return {showToast: {text: 'This is not an available community course.'}}
  await redis.set(featuredKey, id)
  return {
    showToast: {text: 'Community course featured.', appearance: 'success'},
  }
}

const parRival = 'par pilot'
const ghostId = (ghost: Ghost) =>
  createHash('sha256')
    .update(JSON.stringify([ghost.name, ghost.frames, ghost.input]))
    .digest('hex')

type Challenge = {courseId: string; ghost: Ghost}
const challengeKey = (id: string) => `community-challenge:${id}`
const challengeTimes = (id: string) => `challenge-times:${id}`

async function featuredGhost(
  community: CommunityCourse,
  selected: unknown,
  requested: unknown,
): Promise<Ghost | undefined> {
  if (selected === parRival && requested === 'par') return
  if (
    typeof selected !== 'string' ||
    !selected ||
    selected === context.username
  )
    throw new HttpError(404, 'Featured ghost unavailable.')
  const key = `community:${community.id}`
  const [frames, input] = await Promise.all([
    dbBest(key, selected),
    dbInput(key, selected),
  ])
  const ghost =
    frames !== undefined && input ? {name: selected, frames, input} : undefined
  if (!ghost || ghostId(ghost) !== requested)
    throw new HttpError(404, 'Featured ghost unavailable.')
  return ghost
}

async function publishChallenge(
  req: Partial<FeaturedChase> | null,
): Promise<PublishCourseRsp> {
  if (
    !featureEnabled() ||
    context.postData?.community !== undefined ||
    context.postData?.challenge !== undefined
  )
    throw new HttpError(404, 'Challenge publishing is unavailable.')
  if (!context.username || !context.userId)
    throw new HttpError(401, 'Sign in to create a challenge post.')
  const community = await featuredCommunity()
  if (!community || community.id !== req?.courseId)
    throw new HttpError(404, 'Featured course changed. Reopen the daily post.')
  const {course} = checkCommunity(community.layout).proof
  const selected = await featuredGhost(community, req.rival, req.ghostId)
  const input = selected?.input ?? autopilot(course)
  const proof = simulate(course, input)
  if (
    proof.status !== 'finished' ||
    (selected && proof.frames !== selected.frames)
  )
    throw new HttpError(422, 'This replay could not be verified.')
  const reservation = await redis.set(
    `challenge-publish:${context.userId}`,
    '1',
    {
      nx: true,
      expiration: new Date(Date.now() + 60 * 60 * 1000),
    },
  )
  if (reservation !== 'OK')
    throw new HttpError(429, 'You can create one challenge post per hour.')
  const id = randomUUID()
  const challenge: Challenge = {
    courseId: community.id,
    ghost: selected ?? {name: parRival, frames: proof.frames, input},
  }
  await redis.set(challengeKey(id), JSON.stringify(challenge))
  const post = await reddit.submitCustomPost({
    title: `Updraft Challenge · ${community.layout.title}`,
    subredditName: featuredSubreddit,
    textFallback: {
      text: 'Race a verified ghost in this Updraft community challenge.',
    },
    postData: {challenge: id},
  })
  if (post.id)
    await dbRecordCommunityChallenge(new Date(), post.id, community.id).catch(
      err => console.warn('weekly challenge index unavailable:', err),
    )
  return {url: post.url}
}

async function postChallenge() {
  const id = context.postData?.challenge
  if (id === undefined) return
  if (
    !featureEnabled() ||
    typeof id !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(id)
  )
    throw new HttpError(404, 'Challenge unavailable.')
  const record = await redis.get(challengeKey(id))
  const challenge = record ? (JSON.parse(record) as Challenge) : undefined
  const community = await readFeaturedCourse(challenge?.courseId)
  if (!challenge || !community)
    throw new HttpError(404, 'Challenge unavailable.')
  return {id, community, ghost: challenge.ghost}
}

async function routeDay(query: URLSearchParams): Promise<DayRsp> {
  if (query.has('featured')) {
    const community = await featuredCommunity()
    if (
      !community ||
      community.id !== query.get('featured') ||
      context.postData?.community !== undefined ||
      context.postData?.challenge !== undefined
    )
      throw new HttpError(404, 'Featured chase unavailable.')
    const ghost = await featuredGhost(
      community,
      query.get('rival'),
      query.get('ghost'),
    )
    const result = await communityInfo(community)
    if (!ghost) return result
    return {
      ...result,
      ghosts: [
        ghost,
        ...result.ghosts.filter(entry => entry.name !== ghost.name),
      ],
    }
  }
  const challenge = await postChallenge()
  if (challenge) {
    const {id, community, ghost} = challenge
    const user = context.userId
    const key = challengeTimes(id)
    const [result, best, receipt] = await Promise.all([
      communityInfo(community),
      user ? dbBest(key, user) : undefined,
      user ? dbShare(key, user) : undefined,
    ])
    return {
      ...result,
      challengeGhost: ghost,
      ...(best === undefined ? {} : {challengeBest: best}),
      myComment: receipt?.url ?? null,
    }
  }
  const community = await postCommunity()
  if (community) return communityInfo(community)
  const day = postDay()
  const today = dayKey()
  const todayCourse =
    day < today ? dbDayPost(today).catch(() => undefined) : undefined
  const user = context.username ?? null
  const {par} = dailyCourse(day)
  const recap = communityRecap(day).catch(err => {
    console.warn('community recap unavailable:', err)
    return undefined
  })
  const feature = await featuredCommunity()
    .then(async course => {
      if (!course) return
      const key = `community:${course.id}`
      const ghosts = await dbGhosts(key, await dbBoard(key, ghostCount))
      const rival = ghosts.find(ghost => ghost.name !== user)
      return {
        courseId: course.id,
        ghostId: rival ? ghostId(rival) : 'par',
        title: course.layout.title,
        creator: course.creator,
        rival: rival?.name ?? parRival,
      }
    })
    .catch(() => undefined)
  const board = await dbBoard(day, ghostCount).catch(() => {
    console.warn('current rankings unavailable')
    return null
  })
  const ghosts = await dbGhosts(day, board ?? []).catch(() => {
    console.warn('ghost replays unavailable')
    return []
  })
  const monday = mondayOf(day)
  const weekLog = user
    ? await Promise.all(
        Array.from({length: 7}, async (_, index) => {
          const date = addDays(monday, index)
          return {
            day: date,
            best: date <= today ? ((await dbBest(date, user)) ?? null) : null,
          }
        }),
      ).catch(() => {
        console.warn('weekly flight log unavailable')
        return null
      })
    : null
  const week = await Promise.all([
    dbWeekBoard(monday, 5),
    user ? dbWeekRank(monday, user) : Promise.resolve(undefined),
  ])
    .then(([board, me]) => ({board, me: me ?? null}))
    .catch((err: unknown) => {
      console.warn(`weekly standings unavailable; ${err}`)
      return null
    })
  let me: DayRsp['me'] = null
  let myComment: string | null = null
  if (user) {
    try {
      const frames = await dbBest(day, user)
      if (frames !== undefined) {
        const share = await dbShare(day, user).catch(() => {
          console.warn('comment receipt unavailable')
          return undefined
        })
        if (share && share.frames <= frames) myComment = share.url
        const [input, rank] = await Promise.all([
          dbInput(day, user),
          dbRank(day, user),
        ])
        if (input && rank) me = {frames, rank, input}
      }
    } catch (error) {
      console.warn('personal result unavailable:', error)
    }
  }
  const summary = await recap
  const todayPost = coursePostId((await todayCourse) ?? '')
  const {subredditName} = context
  const todayCourseUrl =
    todayPost && subredditName && /^[a-z0-9_]+$/i.test(subredditName)
      ? `https://www.reddit.com/r/${subredditName}/comments/${todayPost.slice(3)}/`
      : undefined
  return {
    ...(feature ? {featured: feature} : {}),
    ...(summary ? {communityRecap: summary} : {}),
    day,
    today,
    ...(todayCourseUrl ? {todayCourseUrl} : {}),
    username: user,
    players: await dbPlayers(day).catch((err: unknown) => {
      console.warn(`player tally unavailable; ${err}`)
      return null
    }),
    flights: await dbFlights(day).catch((err: unknown) => {
      console.warn(`flight count unavailable; ${err}`)
      return null
    }),
    par,
    board: board?.slice(0, 10) ?? [],
    ...(board === null ? {boardUnavailable: true} : {}),
    yesterday: await dbBoard(addDays(day, -1), 3).catch(() => {
      console.warn('previous podium unavailable')
      return []
    }),
    ghosts,
    me,
    myComment,
    streak: user ? await dbStreak(user, today).catch(unavailableStreak) : 0,
    week,
    weekLog,
    joined: user
      ? await dbJoined(user).catch((err: unknown) => {
          console.warn(`join state unavailable; ${err}`)
          return false
        })
      : false,
  }
}

async function communityInfo(community: CommunityCourse): Promise<DayRsp> {
  const key = `community:${community.id}`
  const day = dayKey()
  const username = context.username ?? null
  const {par} = checkCommunity(community.layout).proof
  const [board, players, flights, frames, rank, input] = await Promise.all([
    dbBoard(key, ghostCount),
    dbPlayers(key),
    dbFlights(key),
    username ? dbBest(key, username) : undefined,
    username ? dbRank(key, username) : undefined,
    username ? dbInput(key, username) : undefined,
  ])
  return {
    community,
    day,
    today: day,
    username,
    par,
    players,
    flights,
    board: board.slice(0, 10),
    ghosts: await dbGhosts(key, board),
    me:
      frames !== undefined && rank !== undefined && input
        ? {frames, rank, input}
        : null,
    yesterday: [],
    myComment: null,
    streak: 0,
    week: null,
    weekLog: null,
    joined: true,
  }
}

async function routeRun(req: RunReq): Promise<RunRsp> {
  if (!isValidInput(req?.input)) throw new HttpError(400, 'bad input')
  const challenge = await postChallenge()
  let community = challenge?.community ?? (await postCommunity())
  if (req.featuredCourse !== undefined) {
    const featured = await featuredCommunity()
    if (community || !featured || req.featuredCourse !== featured.id)
      throw new HttpError(409, 'Featured course changed. Reopen the chase.')
    community = featured
  }
  if (community) {
    const key = `community:${community.id}`
    const {course, par} = checkCommunity(community.layout).proof
    const result = simulate(course, req.input)
    const user = context.username
    const saved = Boolean(user && result.status === 'finished')
    const improved =
      user && saved
        ? await dbSaveRun(key, user, result.frames, req.input)
        : false
    const challengeUser = context.userId
    let challengeBest: number | undefined
    if (challenge && challengeUser && saved) {
      const challengeKey = challengeTimes(challenge.id)
      await dbSaveRun(challengeKey, challengeUser, result.frames, req.input)
      challengeBest = await dbBest(challengeKey, challengeUser)
    }
    const [, best, rank, players] = await Promise.all([
      dbCountFlight(key),
      user ? dbBest(key, user) : undefined,
      user ? dbRank(key, user) : undefined,
      dbPlayers(key),
      saved && featureEnabled()
        ? dbRecordCommunityFinish(dayKey(), community.id).catch(err =>
            console.warn('weekly community finish index unavailable:', err),
          )
        : undefined,
    ])
    return {
      status: result.status,
      frames: result.frames,
      progress: result.progress,
      rings: result.rings,
      medal:
        result.status === 'finished' ? medalFor(result.frames, par) : 'none',
      saved,
      improved,
      best: best ?? null,
      rank: rank ?? null,
      ...(challengeBest === undefined ? {} : {challengeBest}),
      players,
      beat: null,
      streak: 0,
    }
  }
  const day = postDay()
  const today = dayKey()
  const {course, par} = dailyCourse(day)
  const result = simulate(course, req.input)
  const user = context.username
  await dbCountFlight(day).catch((err: unknown) => {
    console.warn(`flight count skipped; ${err}`)
  })
  const finished = result.status === 'finished'

  const improved =
    finished && user
      ? await dbSaveRun(day, user, result.frames, req.input)
      : false
  let streak = user ? await dbStreak(user, today).catch(unavailableStreak) : 0
  if (finished && user && day === today) {
    const before = streak
    streak = await dbMarkFinished(user, today).catch(unavailableStreak)
    if (streak !== null && (streak !== before || improved))
      await syncFlair(user, streak, today)
  }
  const players = await dbPlayers(day).catch((err: unknown) => {
    console.warn(`player tally unavailable; ${err}`)
    return null
  })
  const best = user
    ? await dbBest(day, user).catch((err: unknown) => {
        console.warn(`personal best unavailable; ${err}`)
        return null
      })
    : undefined
  const rank = user
    ? await dbRank(day, user).catch((err: unknown) => {
        console.warn(`rank unavailable; ${err}`)
        return null
      })
    : undefined
  // A failed lookup leaves it unknown whether the player is already in the tally.
  const others =
    players === null || best === null
      ? null
      : players - (best === undefined ? 0 : 1)
  const slower =
    finished && others !== null
      ? await dbSlowerThan(day, result.frames).catch((err: unknown) => {
          console.warn(`field comparison unavailable; ${err}`)
          return null
        })
      : 0
  if (improved && user)
    await dbRefreshWeek(day, user).catch((err: unknown) => {
      console.warn(`weekly standings write skipped; ${err}`)
    })
  return {
    status: result.status,
    frames: result.frames,
    progress: result.progress,
    rings: result.rings,
    medal: finished ? medalFor(result.frames, par) : 'none',
    saved: Boolean(user) && finished,
    improved,
    best: best ?? null,
    rank: rank ?? null,
    players,
    beat:
      slower === null || others === null
        ? null
        : others > 0
          ? Math.round((100 * Math.min(slower, others)) / others)
          : 100,
    streak,
  }
}

function unavailableStreak(error: unknown): null {
  console.warn(`streak unavailable; ${error}`)
  return null
}

async function syncFlair(
  username: string,
  streak: number,
  today: DayKey,
): Promise<void> {
  const sub = context.subredditName
  if (!sub || !featureEnabled()) return
  try {
    if (streak >= 2) {
      await reddit.setUserFlair({
        subredditName: sub,
        username,
        text: `✈ ${streak}-day updraft`,
      })
      await dbSetFlairDay(username, today)
    } else if (await dbFlairDay(username)) {
      await reddit.removeUserFlair(sub, username)
      await dbSetFlairDay(username, '')
    }
  } catch (err) {
    console.warn(`flair skipped; ${err}`)
  }
}

/** Streaks lapse at midnight without a request, so the daily cron clears their flair (retrying failures). */
async function clearLapsedFlair(today: DayKey): Promise<void> {
  for (const user of await dbFlaired())
    if ((await dbStreak(user, today)) === 0) await syncFlair(user, 0, today)
}

async function routeJoin(): Promise<JoinRsp> {
  if (!featureEnabled()) throw new HttpError(404, 'Joining unavailable.')
  const user = context.username
  if (!user) throw new HttpError(401, 'log in to join')
  try {
    await reddit.subscribeToCurrentSubreddit()
  } catch {
    throw new HttpError(502, 'could not join the subreddit')
  }
  await dbSetJoined(user)
  return {joined: true}
}

async function routeShare(req: ShareReq): Promise<ShareRsp> {
  if (!featureEnabled())
    throw new HttpError(404, 'Comment sharing unavailable.')
  if (context.postData?.challenge !== undefined)
    return shareChallengeTime(req?.asUser === true)
  if (context.postData?.community !== undefined)
    throw new HttpError(
      400,
      'Daily comment sharing is not available on community courses.',
    )
  const user = context.username
  const t3 = context.postId
  if (!user || !t3) throw new HttpError(401, 'log in to share')
  const day = postDay()
  if (req?.day !== day) throw new HttpError(400, 'wrong day')
  const best = await dbBest(day, user)
  const rank = await dbRank(day, user)
  if (best === undefined || !rank)
    throw new HttpError(400, 'finish a flight first')
  const prev = await dbShare(day, user)
  if (prev && prev.frames <= best) return {commentUrl: prev.url, existing: true}
  const {par} = dailyCourse(day)
  const medal = medalFor(best, par)
  const badge = {gold: '🥇', silver: '🥈', bronze: '🥉', none: '✈️'}[medal]
  const players = await dbPlayers(day)
  const text = `${badge} I flew ${prettyDay(day)}'s Updraft in **${formatTime(best)}**, #${rank} of ${players}.`
  const sticky = req.asUser === true ? await shareSticky(t3) : undefined
  if (!sticky) return {text}
  if (!(await dbClaimShare(day, user, best))) {
    const receipt = await dbShare(day, user)
    if (receipt && receipt.frames <= best)
      return {commentUrl: receipt.url, existing: true}
    throw new HttpError(409, 'share already started; check the post comments')
  }
  let comment: Awaited<ReturnType<typeof reddit.submitComment>>
  try {
    comment = await reddit.submitComment({
      id: sticky,
      text,
      runAs: 'USER',
    })
  } catch (err) {
    await releaseRejectedComment(err, day, user, best)
    return {text}
  }
  const url = new URL(comment.permalink, 'https://www.reddit.com/').toString()
  try {
    await dbSetShare(day, user, {frames: best, url})
  } catch (err) {
    console.warn(`share receipt skipped; ${err}`)
  }
  return {commentUrl: url, existing: false}
}

async function shareSticky(
  postId: `t3_${string}`,
): Promise<`t1_${string}` | undefined> {
  try {
    const comments = await reddit
      .getComments({postId, depth: 1, limit: 25})
      .all()
    return comments.find(
      comment =>
        comment.parentId === postId && comment.stickied && !comment.removed,
    )?.id
  } catch {
    return undefined
  }
}

async function releaseRejectedComment(
  error: unknown,
  day: DayKey,
  user: string,
  frames: number,
): Promise<void> {
  const code =
    error && typeof error === 'object' && 'code' in error ? error.code : null
  const message = error instanceof Error ? error.message : ''
  const denied =
    code === 7 ||
    code === 16 ||
    code === 'PERMISSION_DENIED' ||
    code === 'UNAUTHENTICATED' ||
    message === 'User permission not granted' ||
    message.startsWith('To call this API with \'runAs: "USER"\'') ||
    message.startsWith('UserActions plugin is not enabled.')
  if (!denied && message !== 'failed to reply to comment') return
  await dbReleaseShare(day, user, frames).catch(err =>
    console.warn('Share claim could not be released:', err),
  )
}

async function shareChallengeTime(asUser: boolean): Promise<ShareRsp> {
  const challenge = await postChallenge()
  const post = coursePostId(context.postId ?? '')
  if (!challenge || !post) throw new HttpError(404, 'Challenge unavailable.')
  const user = context.userId
  if (!user || !context.username) throw new HttpError(401, 'Sign in to share.')
  const key = challengeTimes(challenge.id)
  const receipt = await dbShare(key, user)
  if (receipt) return {commentUrl: receipt.url, existing: true}
  const frames = await dbBest(key, user)
  if (frames === undefined)
    throw new HttpError(
      400,
      'Finish a verified flight on this challenge first.',
    )
  if (!(await isVisibleCommunityPost(post)))
    throw new HttpError(404, 'Challenge post unavailable.')
  const delta = frames - challenge.ghost.frames
  const comparison =
    delta === 0
      ? 'Tied the pinned ghost!'
      : `${formatTime(Math.abs(delta))} ${delta < 0 ? 'ahead of' : 'behind'} the pinned ghost.`
  const text = `✈ I finished this Updraft challenge in **${formatTime(frames)}**. ${comparison}`
  const sticky = asUser ? await shareSticky(post) : undefined
  if (!sticky) return {text}
  if (!(await dbClaimShare(key, user, 0))) {
    const previous = await dbShare(key, user)
    if (previous) return {commentUrl: previous.url, existing: true}
    throw new HttpError(409, 'Reply already started; check the post comments.')
  }
  let comment: Awaited<ReturnType<typeof reddit.submitComment>>
  try {
    comment = await reddit.submitComment({
      id: sticky,
      text,
      runAs: 'USER',
    })
  } catch (err) {
    await releaseRejectedComment(err, key, user, 0)
    return {text}
  }
  const url = `https://www.reddit.com/r/${featuredSubreddit}/comments/${post.slice(3)}/_/${comment.id.slice(3)}/`
  await dbSetShare(key, user, {frames, url}).catch(err =>
    console.warn('challenge reply receipt unavailable:', err),
  )
  return {commentUrl: url, existing: false}
}

async function ensureDayPost(day: DayKey): Promise<string> {
  if (!featureEnabled()) throw new HttpError(404, 'Daily posting unavailable.')
  const existing = await dbDayPost(day)
  if (existing) return existing
  if (!(await dbClaimDayPost(day)))
    throw Error(`${day} post is already being created`)
  const {course} = dailyCourse(day)
  let post: Awaited<ReturnType<typeof reddit.submitCustomPost>>
  try {
    post = await reddit.submitCustomPost({
      title: `Updraft · ${prettyDay(day)} · ${course.name} (${course.theme.name})`,
      subredditName: featuredSubreddit,
      postData: {day},
      textFallback: {
        text: 'Throw a paper plane through today’s wind course and race everyone’s ghosts.',
      },
    })
  } catch (err) {
    await dbReleaseDayPost(day)
    throw err
  }
  await dbSetDayPost(day, post.id)
  return post.id
}

async function routeMenuNewPost(): Promise<UiResponse> {
  const day = dayKey()
  const id = await ensureDayPost(day)
  const post = await reddit.getPostById(id as `t3_${string}`)
  return {
    showToast: {text: `Today's Updraft is up.`, appearance: 'success'},
    navigateTo: post.url,
  }
}

async function readJson<T>(reqMsg: IncomingMessage): Promise<T> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of reqMsg.iterator({destroyOnReturn: false})) {
    size += chunk.length
    if (size > 32_768) throw new HttpError(413, 'Request is too large.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(`${Buffer.concat(chunks)}`)
  } catch {
    throw new HttpError(400, 'bad json')
  }
}

function writeJson<T extends PartialJsonValue>(
  status: number,
  json: Readonly<T>,
  rsp: ServerResponse,
): void {
  const body = JSON.stringify(json)
  const len = Buffer.byteLength(body)
  rsp.writeHead(status, {
    'Content-Length': len,
    'Content-Type': 'application/json',
  })
  rsp.end(body)
}
