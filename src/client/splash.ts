import {context, navigateTo, requestExpandedMode} from '@devvit/web/client'
import {
  type CommunityRecap,
  type DayRsp,
  featuredChaseKey,
} from '../shared/api.ts'
import {dailyCourse} from '../shared/bot.ts'
import {authoredCourse, courseDesigner} from '../shared/community.ts'
import {groundAt} from '../shared/course.ts'
import {
  countdown,
  dayKey,
  formatTime,
  isDayKey,
  prettyDay,
} from '../shared/day.ts'
import {simulate} from '../shared/sim.ts'
import {flightBriefing} from './briefing.ts'
import {fetchDay, postChallenge} from './fetch.ts'
import {type Camera, drawPlane, ghostColors} from './render.ts'
import {
  featuredChaseLabel,
  parPilot,
  personalBest,
  pickRaceTarget,
  pilotName,
} from './rival.ts'
import {installWorkshop} from './workshop.ts'

const canvas = document.getElementById('map') as HTMLCanvasElement
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
const startBtn = document.getElementById('start-btn') as HTMLButtonElement
const title = document.getElementById('title') as HTMLElement
const blurb = document.getElementById('blurb') as HTMLElement
const stats = document.getElementById('stats') as HTMLElement
const countdownEl = document.getElementById('countdown') as HTMLElement
const podium = document.getElementById('podium') as HTMLElement
const guestInvite = document.getElementById('guest-invite')
const dailyCourses = document.getElementById('daily-courses')
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const postDay = context?.postData?.day
const communityPost = context?.postData?.community !== undefined
const challengePost =
  context?.postData?.challenge !== undefined ||
  new URLSearchParams(location.search).has('challenge')
const initialDay = dayKey()
const previewDay = isDayKey(postDay) ? postDay : initialDay

startBtn.addEventListener('click', ev => {
  try {
    requestExpandedMode(ev, 'game')
  } catch {
    location.href = `game.html${location.search}`
  }
})
dailyCourses?.addEventListener('click', () => {
  const destination = info?.todayCourseUrl ?? courseFeed
  if (destination) navigateTo(destination)
})

const subreddit = context?.subredditName
document.getElementById('support')?.addEventListener('click', () => {
  navigateTo('https://www.reddit.com/message/compose/?to=r%2Fupdraft_daily_dev')
})
const courseFeed =
  subreddit && /^[a-z0-9_]+$/i.test(subreddit)
    ? `https://www.reddit.com/r/${subreddit}/new/`
    : null
let info: DayRsp | undefined
let backdrop: HTMLCanvasElement | undefined
let backdropW = 0
let backdropH = 0

/** The whole course at a glance, with every ghost's line drawn over it. */
function paintBackdrop(w: number, h: number): void {
  canvas.width = w
  canvas.height = h
  if (!backdrop) backdrop = document.createElement('canvas')
  backdrop.width = w
  backdrop.height = h
  backdropW = w
  backdropH = h
  const b = backdrop.getContext('2d') as CanvasRenderingContext2D
  const course = info?.community
    ? authoredCourse(info.community.layout)
    : dailyCourse(info?.day ?? previewDay).course
  const t = course.theme
  const sx = (x: number): number => (x / (course.finishX + 200)) * w
  const sy = (y: number): number => h - (y / 760) * h
  const sky = b.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, t.skyTop)
  sky.addColorStop(1, t.skyBottom)
  b.fillStyle = sky
  b.fillRect(0, 0, w, h)
  for (const th of course.thermals) {
    b.fillStyle = 'rgba(255,190,110,0.3)'
    b.fillRect(
      sx(th.x - th.w / 2),
      sy(th.top),
      sx(th.w),
      sy(groundAt(course, th.x)) - sy(th.top),
    )
  }
  for (const balloon of course.balloons) {
    b.fillStyle = `hsl(${balloon.hue} 80% 60%)`
    b.beginPath()
    b.arc(
      sx(balloon.x),
      sy(balloon.y),
      Math.max(3, (balloon.r / 760) * h),
      0,
      Math.PI * 2,
    )
    b.fill()
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const lines = info?.ghosts ?? []
  lines.forEach((g, i) => {
    b.strokeStyle =
      g.name === info?.username
        ? '#fff'
        : (ghostColors[i % ghostColors.length] as string)
    b.globalAlpha = 0.55
    b.lineWidth = 2 * dpr
    b.beginPath()
    simulate(course, g.input, f => {
      if (f.frame % 6 === 0) b.lineTo(sx(f.x), sy(f.y))
    })
    b.stroke()
  })
  b.globalAlpha = 1
  b.fillStyle = t.ground
  b.beginPath()
  b.moveTo(0, h)
  for (let x = 0; x <= course.finishX + 200; x += 80)
    b.lineTo(sx(x), sy(groundAt(course, x)))
  b.lineTo(w, h)
  b.fill()
  b.fillStyle = 'rgba(0,0,0,0.18)'
  b.fillRect(0, 0, w, h)
}

/** A paper plane already in the air, so the post is moving the moment it opens. */
function drawGlider(now: number): void {
  const w = canvas.width
  const h = canvas.height
  if (w < 2 || h < 2) return
  const scale = Math.max(1.6, Math.min(w, h) / 380)
  const t = reduceMotion ? 0.5 : (now % 8000) / 8000
  // Stay inside the sky so a wing is never cut off, and fade the loop.
  const sx = (0.18 + t * 0.64) * w
  const sy = h * 0.15 + Math.sin(t * Math.PI * 2) * h * 0.025
  const fade = Math.min(1, t * 8, (1 - t) * 8)
  const cam: Camera = {x: 0, y: 0, scale, w, h, dpr: 1}
  drawPlane(ctx, cam, {
    x: sx / scale,
    y: (h - sy) / scale,
    hx: 1,
    hy: Math.cos(t * Math.PI * 2) * 0.35,
    color: '#fffaf3',
    alpha: fade,
  })
}

function renderSplash(now = 0): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = Math.round(canvas.clientWidth * dpr)
  const h = Math.round(canvas.clientHeight * dpr)
  if (w < 2 || h < 2) return
  if (!backdrop || w !== backdropW || h !== backdropH) paintBackdrop(w, h)
  if (!backdrop) return
  ctx.drawImage(backdrop, 0, 0)
  drawGlider(now)
}

function loop(now: number): void {
  renderSplash(now)
  if (!reduceMotion) requestAnimationFrame(loop)
}

/** The rival the game will pick, so the button names who you're about to race. */
function storedRival(day: string): string | null {
  try {
    return localStorage.getItem(`updraft:rival:${day}`)
  } catch {
    return null
  }
}

function renderCountdown(): void {
  if (communityPost || challengePost || info?.community) return
  countdownEl.textContent = `Next course in ${countdown()}`
  if (dailyCourses) {
    dailyCourses.hidden =
      !(info?.todayCourseUrl || courseFeed) ||
      (info?.day ?? previewDay) >= (info?.today ?? dayKey())
    dailyCourses.textContent = info?.todayCourseUrl
      ? 'Fly today’s course'
      : 'Browse daily courses'
  }
}

function renderCourse(day: string): string[] {
  const {course, par} = dailyCourse(day)
  title.textContent = `${prettyDay(day)} · ${course.name}`
  blurb.textContent = flightBriefing(course)
  return [course.theme.name, `🥇 par ${formatTime(par.gold)}`]
}

function renderCommunityRecap(recap: CommunityRecap): void {
  const card = document.getElementById('community-recap')
  const dates = document.getElementById('community-recap-dates')
  const courses = document.getElementById('community-recap-courses')
  const challenges = document.getElementById('community-recap-challenges')
  if (!card || !dates || !courses || !challenges) return
  dates.textContent = `${prettyDay(recap.start)} – ${prettyDay(recap.end)} UTC`
  for (const course of recap.courses) {
    const item = document.createElement('li')
    item.textContent = `${course.title} · ${course.finishes} verified ${course.finishes === 1 ? 'finish' : 'finishes'}`
    courses.append(item)
  }
  if (!recap.courses.length) {
    const item = document.createElement('li')
    item.textContent = 'No recorded finishes this week.'
    courses.append(item)
  }
  for (const challenge of recap.challenges) {
    const item = document.createElement('li')
    const link = document.createElement('a')
    link.href = challenge.url
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = `Chase ${challenge.title}`
    item.append(link)
    challenges.append(item)
  }
  if (!recap.challenges.length) {
    const item = document.createElement('li')
    item.textContent = 'No recorded challenge posts this week.'
    challenges.append(item)
  }
  card.hidden = false
}

async function init(): Promise<void> {
  stats.textContent = renderCourse(previewDay).join(' · ')
  if (previewDay !== initialDay) startBtn.textContent = 'Fly this course'
  renderCountdown()
  renderSplash()
  try {
    info = await fetchDay()
  } catch {
    if (communityPost || challengePost) {
      title.textContent = challengePost
        ? 'Challenge unavailable'
        : 'Community course unavailable'
      startBtn.disabled = true
      if (guestInvite) guestInvite.hidden = true
      countdownEl.hidden = true
      stats.textContent = ''
    }
    return
  }
  backdropW = 0
  renderCountdown()
  if (guestInvite) guestInvite.hidden = Boolean(info.username)
  const parts = info.community
    ? [`🥇 par ${formatTime(info.par.gold)}`]
    : renderCourse(info.day)
  if (info.community) {
    const designer = courseDesigner(info.community.creator)
    parts.unshift(`Designed by ${designer}`)
    title.textContent = info.community.layout.title
    blurb.textContent = flightBriefing(authoredCourse(info.community.layout))
    countdownEl.textContent = info.challengeGhost
      ? 'Pinned ghost challenge · community leaderboard'
      : 'Community race · separate leaderboard'
    startBtn.textContent = 'Fly this course'
  }
  if (info.players)
    parts.push(`${info.players} pilot${info.players > 1 ? 's' : ''}`)
  if (info.board[0])
    parts.push(
      `fastest ${formatTime(info.board[0].frames)} by u/${info.board[0].name}`,
    )
  else if (info.boardUnavailable) parts.push('Rankings unavailable')
  if (info.me)
    parts.push(`your best ${formatTime(info.me.frames)} (#${info.me.rank})`)
  const today = info.day === info.today
  if (info.streak !== null && info.streak > 1)
    parts.push(
      today && !info.me
        ? `🔥 ${info.streak}-day streak, fly today to keep it`
        : `🔥 ${info.streak}-day streak`,
    )
  stats.textContent = parts.join(' · ')
  const medals = ['🥇', '🥈', '🥉']
  podium.textContent = info.yesterday.length
    ? `Yesterday: ${info.yesterday.map((r, i) => `${medals[i]}\u00a0u/${r.name}\u00a0${formatTime(r.frames)}`).join(' · ')}`
    : ''
  podium.hidden = !info.yesterday.length
  if (info.communityRecap) renderCommunityRecap(info.communityRecap)
  if (info.featured) {
    const feature = document.getElementById('featured-course')
    const chase = document.getElementById('featured-chase')
    const name = document.getElementById('featured-name')
    if (feature && chase && name) {
      const {title, creator, rival, courseId, ghostId} = info.featured
      chase.textContent = featuredChaseLabel(rival)
      const designer = courseDesigner(creator)
      name.textContent = `${title} · by ${designer}`
      feature.hidden = false
      const publish =
        document.querySelector<HTMLButtonElement>('#publish-challenge')
      const link = document.querySelector<HTMLAnchorElement>('#challenge-link')
      const status = document.querySelector('#challenge-status')
      if (info.username && publish && link && status) {
        publish.hidden = false
        publish.addEventListener('click', async () => {
          publish.disabled = true
          status.textContent = 'Creating challenge…'
          try {
            const {url} = await postChallenge({courseId, ghostId, rival})
            link.href = url
            link.hidden = false
            status.textContent =
              'Challenge ready. Copy the link to send it to a friend.'
          } catch (err) {
            status.textContent =
              err instanceof Error ? err.message : 'Challenge unavailable.'
            publish.disabled = false
          }
        })
      }
      chase.addEventListener('click', event => {
        try {
          if (!context?.postId) throw Error('No Devvit host')
          localStorage.setItem(
            featuredChaseKey(context.postId),
            JSON.stringify({courseId, ghostId, rival}),
          )
          requestExpandedMode(event, 'featured')
        } catch {
          location.href = `featured.html?${new URLSearchParams({featured: courseId, ghost: ghostId, rival})}`
        }
      })
    }
  }
  const stored = storedRival(info.community?.id ?? info.day)
  const rival = pickRaceTarget(
    info.ghosts,
    info.username,
    info.me?.frames ?? null,
    stored,
  )
  if (info.challengeGhost)
    startBtn.textContent = `Chase ${pilotName(info.challengeGhost.name)}`
  else if (rival === personalBest) startBtn.textContent = 'Beat your ghost'
  else if (rival !== parPilot || stored === parPilot)
    startBtn.textContent = `Chase ${pilotName(rival)}`
  else if (info.day !== info.today) startBtn.textContent = 'Fly this course'
  renderSplash()
}

window.addEventListener('resize', () => {
  backdropW = 0
  renderSplash()
})
setInterval(renderCountdown, 1000)
requestAnimationFrame(loop)
installWorkshop()
void init()
