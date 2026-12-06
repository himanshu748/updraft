import type {Par} from './bot.ts'
import type {CommunityCourse} from './community.ts'
import type {DayKey} from './day.ts'
import type {FlightStatus, RunInput} from './sim.ts'

/** Generic error detail for all responses. */
export type ErrorRsp = {error: string; status: number}

export type Medal = 'gold' | 'silver' | 'bronze' | 'none'

export type BoardEntry = {rank: number; name: string; frames: number}
export type WeekEntry = {rank: number; name: string; points: number}
export type WeekFlight = {day: DayKey; best: number | null}
export type Ghost = {name: string; frames: number; input: RunInput}
export type FeaturedChase = {courseId: string; ghostId: string; rival: string}
export type CommunityRecap = {
  start: DayKey
  end: DayKey
  courses: {title: string; finishes: number}[]
  challenges: {title: string; url: string}[]
}
export const featuredChaseKey = (postId: string) => `updraft:featured:${postId}`

/** Everything a post needs to render: its day, the board and ghosts to race. */
export type DayRsp = {
  community?: CommunityCourse
  challengeGhost?: Ghost
  challengeBest?: number
  communityRecap?: CommunityRecap
  featured?: FeaturedChase & {
    title: string
    creator: CommunityCourse['creator']
  }
  day: DayKey
  today: DayKey
  todayCourseUrl?: string
  username: string | null
  /** Null when the respective tally could not be confirmed. */
  players: number | null
  flights: number | null
  par: Par
  board: BoardEntry[]
  /** The board could not be read, so an empty list does not imply no times. */
  boardUnavailable?: true
  /** The day before's top three, so each post celebrates the last podium. */
  yesterday: BoardEntry[]
  ghosts: Ghost[]
  me: {frames: number; rank: number; input: RunInput} | null
  /** Link to the comment you posted about your current best, if any. */
  myComment: string | null
  /** Null when the streak could not be confirmed. */
  streak: number | null
  /** Null when the weekly standings could not be read. */
  week: {
    board: WeekEntry[]
    me: {rank: number; points: number} | null
  } | null
  /** Saved personal times for the post's UTC week; null for guests or a read failure. */
  weekLog: WeekFlight[] | null
  joined: boolean
}

export type RunReq = {day: DayKey; input: RunInput; featuredCourse?: string}
export type RunRsp = {
  status: FlightStatus
  frames: number
  progress: number
  rings: number
  medal: Medal
  saved: boolean
  improved: boolean
  best: number | null
  rank: number | null
  challengeBest?: number
  /** Null when the player tally could not be confirmed. */
  players: number | null
  /** Share of other finishers this flight beat, 0-100. Null if unavailable. */
  beat: number | null
  /** Null when the streak could not be confirmed. */
  streak: number | null
}

export type ShareReq = {day: DayKey; asUser?: boolean}
/** `existing` when your best was already commented, so nothing new was posted. */
export type ShareRsp = {commentUrl: string; existing: boolean} | {text: string}
export type JoinRsp = {joined: true}
export type CheckCourseRsp = {frames: number}
export type PublishCourseRsp = {url: string}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  Day: 'api/day',
  Run: 'api/run',
  Share: 'api/share',
  Join: 'api/join',
  CheckCourse: 'api/community/check',
  PublishCourse: 'api/community/publish',
  PublishChallenge: 'api/community/challenge',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
  OnRemoveCourse: 'internal/on/menu/remove-course',
  OnFeatureCourse: 'internal/on/menu/feature-course',
  OnDailyPost: 'internal/scheduler/daily-post',
  OnCourseCuration: 'internal/scheduler/course-curation',
} as const

export const EndpointMethod = {
  [Endpoint.Day]: 'GET',
  [Endpoint.Run]: 'POST',
  [Endpoint.Share]: 'POST',
  [Endpoint.Join]: 'POST',
  [Endpoint.CheckCourse]: 'POST',
  [Endpoint.PublishCourse]: 'POST',
  [Endpoint.PublishChallenge]: 'POST',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
  [Endpoint.OnRemoveCourse]: 'POST',
  [Endpoint.OnFeatureCourse]: 'POST',
  [Endpoint.OnDailyPost]: 'POST',
  [Endpoint.OnCourseCuration]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}

export function medalFor(frames: number, par: Par): Medal {
  if (frames <= par.gold) return 'gold'
  if (frames <= par.silver) return 'silver'
  if (frames <= par.bronze) return 'bronze'
  return 'none'
}
