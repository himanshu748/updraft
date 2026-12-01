import {redis} from '@devvit/web/server'
import type {T3} from '@devvit/web/shared'
import type {BoardEntry, Ghost} from '../shared/api.ts'
import {dailyCourse} from '../shared/bot.ts'
import {addDays, type DayKey, mondayOf} from '../shared/day.ts'
import {isValidInput, type RunInput} from '../shared/sim.ts'
import {weekPoints, weekScore} from '../shared/week.ts'

const boardKey = (day: DayKey): string => `board:${day}`
const runsKey = (day: DayKey): string => `runs:${day}`
const flightsKey = (day: DayKey): string => `flights:${day}`
const streakKey = (user: string): string => `streak:${user}`
const dayPostKey = (day: DayKey): string => `post:${day}`
const sharesKey = (day: DayKey): string => `shares:${day}`
const weekKey = (monday: DayKey): string => `week:${monday}`
const communityWeekKey = (day: DayKey, kind: 'finishes' | 'challenges') =>
  `community-week:${mondayOf(day)}:${kind}`
const joinedKey = 'joined'

export function dbRecordCommunityFinish(day: DayKey, id: string) {
  return redis.zIncrBy(communityWeekKey(day, 'finishes'), id, 1)
}

export function dbRecordCommunityChallenge(
  now: Date,
  postId: T3,
  courseId: string,
) {
  return redis.zAdd(
    communityWeekKey(now.toISOString().slice(0, 10), 'challenges'),
    {
      member: `${postId}:${courseId}`,
      score: now.getTime(),
    },
  )
}

export function dbCommunityWeek(
  day: DayKey,
  kind: 'finishes' | 'challenges',
  offset: number,
) {
  return redis.zRange(communityWeekKey(day, kind), offset, offset + 9, {
    by: 'rank',
    reverse: true,
  })
}

export async function dbBest(
  day: DayKey,
  user: string,
): Promise<number | undefined> {
  return redis.zScore(boardKey(day), user)
}

/** Saves the run if it beats the user's best. Returns whether it did. */
export async function dbSaveRun(
  day: DayKey,
  user: string,
  frames: number,
  input: RunInput,
): Promise<boolean> {
  const board = boardKey(day)
  const replay = JSON.stringify(input)
  for (let attempt = 0; attempt < 4; attempt++) {
    const tx = await redis.watch(board)
    let queued = false
    let ended = false
    try {
      const best = await dbBest(day, user)
      if (best !== undefined && best <= frames) return false
      await tx.multi()
      queued = true
      await tx.zAdd(board, {member: user, score: frames})
      await tx.hSet(runsKey(day), {[user]: replay})
      const result = await tx.exec()
      ended = true
      if (result?.length === 2) return true
    } finally {
      if (!ended) {
        if (queued) await tx.discard().catch(() => undefined)
        else await tx.unwatch().catch(() => undefined)
      }
    }
  }
  throw Error('Leaderboard changed while saving this run. Try again.')
}

export async function dbRank(
  day: DayKey,
  user: string,
): Promise<number | undefined> {
  const r = await redis.zRank(boardKey(day), user)
  return r === undefined ? undefined : r + 1
}

export async function dbPlayers(day: DayKey): Promise<number> {
  return redis.zCard(boardKey(day))
}

/** How many saved finishers are strictly slower than `frames`. */
export async function dbSlowerThan(
  day: DayKey,
  frames: number,
): Promise<number> {
  const slower = await redis.zRange(boardKey(day), frames + 1, '+inf', {
    by: 'score',
  })
  return slower.length
}

export async function dbBoard(day: DayKey, n: number): Promise<BoardEntry[]> {
  const rows = await redis.zRange(boardKey(day), 0, n - 1, {by: 'rank'})
  return rows.map((r, i) => ({rank: i + 1, name: r.member, frames: r.score}))
}

/** Recomputes one player's weekly score from that week's saved daily bests. */
export async function dbRefreshWeek(day: DayKey, user: string): Promise<void> {
  const monday = mondayOf(day)
  const days = Array.from({length: 7}, (_, i) => addDays(monday, i))
  const bests = await Promise.all(days.map(d => dbBest(d, user)))
  const pars = days.map(d => dailyCourse(d).par)
  const scored = weekScore(bests, pars)
  await dbSetWeek(monday, user, scored.score)
}

export async function dbSetWeek(
  monday: DayKey,
  user: string,
  score: number,
): Promise<void> {
  await redis.zAdd(weekKey(monday), {member: user, score})
}

/** Highest-scoring weekly standings, one-based. */
export async function dbWeekBoard(
  monday: DayKey,
  n: number,
): Promise<{rank: number; name: string; points: number}[]> {
  const rows = await redis.zRange(weekKey(monday), 0, n - 1, {
    by: 'rank',
    reverse: true,
  })
  return rows.map((r, i) => ({
    rank: i + 1,
    name: r.member,
    points: weekPoints(r.score),
  }))
}

export async function dbWeekRank(
  monday: DayKey,
  user: string,
): Promise<{rank: number; points: number} | undefined> {
  const key = weekKey(monday)
  const [score, lowRank, count] = await Promise.all([
    redis.zScore(key, user),
    redis.zRank(key, user),
    redis.zCard(key),
  ])
  if (score === undefined || lowRank === undefined) return undefined
  return {rank: count - lowRank, points: weekPoints(score)}
}

export async function dbSetJoined(user: string): Promise<void> {
  await redis.hSet(joinedKey, {[user]: '1'})
}

export async function dbJoined(user: string): Promise<boolean> {
  return (await redis.hGet(joinedKey, user)) === '1'
}

function decodeReplay(json: string | null | undefined): RunInput | undefined {
  if (!json) return undefined
  try {
    const input: unknown = JSON.parse(json)
    return isValidInput(input) ? input : undefined
  } catch {
    return undefined
  }
}

export async function dbInput(
  day: DayKey,
  user: string,
): Promise<RunInput | undefined> {
  return decodeReplay(await redis.hGet(runsKey(day), user))
}

export async function dbGhosts(
  day: DayKey,
  board: readonly BoardEntry[],
): Promise<Ghost[]> {
  if (!board.length) return []
  const inputs = await redis.hMGet(
    runsKey(day),
    board.map(b => b.name),
  )
  const ghosts: Ghost[] = []
  board.forEach((b, i) => {
    const input = decodeReplay(inputs[i])
    if (input) ghosts.push({name: b.name, frames: b.frames, input})
  })
  return ghosts
}

export async function dbCountFlight(day: DayKey): Promise<number> {
  return redis.incrBy(flightsKey(day), 1)
}

export async function dbFlights(day: DayKey): Promise<number> {
  return Number((await redis.get(flightsKey(day))) ?? 0)
}

/** Current streak of consecutive days finished, as of `today`. */
export async function dbStreak(user: string, today: DayKey): Promise<number> {
  const s = await redis.hGetAll(streakKey(user))
  if (s.last !== today && s.last !== addDays(today, -1)) return 0
  return Number(s.count ?? 0)
}

export async function dbMarkFinished(
  user: string,
  today: DayKey,
): Promise<number> {
  const s = await redis.hGetAll(streakKey(user))
  if (s.last === today) return Number(s.count ?? 1)
  const count = s.last === addDays(today, -1) ? Number(s.count ?? 0) + 1 : 1
  await redis.hSet(streakKey(user), {last: today, count: `${count}`})
  return count
}

/** Users wearing Updraft's streak flair, with the day it was last set ('' once removed). */
const flairKey = 'flair'

export async function dbSetFlairDay(
  user: string,
  day: DayKey | '',
): Promise<void> {
  await redis.hSet(flairKey, {[user]: day})
}

export async function dbFlairDay(user: string): Promise<string | undefined> {
  return (await redis.hGet(flairKey, user)) || undefined
}

export async function dbFlaired(): Promise<string[]> {
  const all = await redis.hGetAll(flairKey)
  return Object.keys(all).filter(user => all[user])
}

export async function dbDayPost(day: DayKey): Promise<T3 | undefined> {
  return (await redis.get(dayPostKey(day))) as T3 | undefined
}

/** True for exactly one caller per day, so concurrent cron/menu calls post once. */
export async function dbClaimDayPost(day: DayKey): Promise<boolean> {
  return (await redis.incrBy(`postlock:${day}`, 1)) === 1
}

export async function dbReleaseDayPost(day: DayKey): Promise<void> {
  await redis.set(`postlock:${day}`, '0')
}

export async function dbSetDayPost(day: DayKey, t3: T3): Promise<void> {
  await redis.set(dayPostKey(day), t3)
}

export type Share = {frames: number; url: string}

const shareClaimKey = (day: DayKey, user: string, frames: number): string =>
  `sharelock:${day}:${user}:${frames}`

/** Only one request may submit a comment for this exact saved time. */
export async function dbClaimShare(
  day: DayKey,
  user: string,
  frames: number,
): Promise<boolean> {
  return (await redis.incrBy(shareClaimKey(day, user, frames), 1)) === 1
}

export async function dbReleaseShare(
  day: DayKey,
  user: string,
  frames: number,
): Promise<void> {
  await redis.set(shareClaimKey(day, user, frames), '0')
}

/** The comment a user last posted about their time on `day`. */
export async function dbShare(
  day: DayKey,
  user: string,
): Promise<Share | undefined> {
  const json = await redis.hGet(sharesKey(day), user)
  return json ? (JSON.parse(json) as Share) : undefined
}

/** Records `share` unless a comment for a faster time is already stored. */
export async function dbSetShare(
  day: DayKey,
  user: string,
  share: Share,
): Promise<void> {
  const prev = await dbShare(day, user)
  if (prev && prev.frames < share.frames) return
  await redis.hSet(sharesKey(day), {[user]: JSON.stringify(share)})
}
