import {autopilot, type DailyCourse} from './bot.ts'
import {type Course, groundStep, themes} from './course.ts'
import {simulate} from './sim.ts'

export const features = [
  'Clear',
  'Thermal',
  'Tailwind',
  'Headwind',
  'Ring',
  'Balloon',
] as const
export type Feature = (typeof features)[number]
export type Sector = {feature: Feature; level: number}
export type Layout = {title: string; theme: number; sectors: Sector[]}
export type CommunityCourse = {
  id: string
  creator: string | null
  layout: Layout
}

export function courseDesigner(
  creator: CommunityCourse['creator'],
): string | undefined {
  if (creator === null) return 'Updraft'
  if (creator.toLowerCase() === 'jhahimanshu653') return 'u/jhahimanshu653'
}

export const starterSectors: readonly Feature[] = [
  'Clear',
  'Thermal',
  'Tailwind',
  'Ring',
  'Thermal',
  'Headwind',
  'Balloon',
  'Ring',
]

export function parseLayout(value: unknown): Layout | null {
  if (!value || typeof value !== 'object') return null
  const {title, theme, sectors} = value as Partial<Layout>
  if (
    typeof title !== 'string' ||
    !/^[\p{L}\p{N}][\p{L}\p{N} .,'!?-]{2,47}$/u.test(title.trim()) ||
    typeof theme !== 'number' ||
    !Number.isInteger(theme) ||
    !themes[theme] ||
    !Array.isArray(sectors) ||
    sectors.length !== 8
  )
    return null
  const checked: Sector[] = []
  for (const sector of sectors) {
    if (
      !sector ||
      !features.includes(sector.feature) ||
      ![0, 1, 2].includes(sector.level)
    )
      return null
    checked.push({feature: sector.feature, level: sector.level})
  }
  return {title: title.trim(), theme, sectors: checked}
}

export function authoredCourse(layout: Layout): Course {
  const finishX = 6200
  const theme = themes[layout.theme]
  if (!theme) throw Error('Unknown sky theme')
  const course: Course = {
    day: '2000-01-01',
    name: layout.title,
    theme,
    variant: 0,
    finishX,
    start: {x: 120, y: 340},
    ground: Array.from(
      {length: Math.ceil((finishX + 1200) / groundStep)},
      (_, i) =>
        i < 3 ? 300 : i >= 74 ? 40 : 76 + Math.round(22 * Math.sin(i * 0.29)),
    ),
    thermals: [],
    winds: [],
    rings: [],
    balloons: [],
  }
  layout.sectors.forEach(({feature, level}, i) => {
    const x = 900 + i * 640
    const y = 170 + level * 135
    switch (feature) {
      case 'Clear':
        break
      case 'Thermal':
        course.thermals.push({x, w: 290, lift: 2, top: y + 185})
        break
      case 'Tailwind':
      case 'Headwind':
        course.winds.push({
          x0: x - 150,
          x1: x + 250,
          y0: y - 50,
          y1: y + 80,
          wx: feature === 'Tailwind' ? 1 : -1,
        })
        break
      case 'Ring':
        course.rings.push({x, y})
        break
      case 'Balloon':
        course.balloons.push({
          x,
          y,
          r: 32,
          amp: 38,
          period: 200,
          phase: i * 20,
          hue: i * 39,
        })
        break
    }
  })
  return course
}

export function proveCourse(layout: Layout): DailyCourse | null {
  const course = authoredCourse(layout)
  const bot = simulate(course, autopilot(course))
  if (bot.status !== 'finished') return null
  return {
    course,
    bot,
    par: {
      gold: Math.round(bot.frames * 0.9),
      silver: bot.frames,
      bronze: Math.round(bot.frames * 1.2),
    },
  }
}
