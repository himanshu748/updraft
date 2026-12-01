import type {DayKey} from '../shared/day.ts'
import {fps, maxFrames} from '../shared/sim.ts'

export const maxGoalSeconds = maxFrames / fps

export function goalKey(day: DayKey): string {
  return `updraft:goal:${day}`
}

export function parseGoal(text: string): number | null {
  const value = text.trim()
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return null
  const seconds = Number(value)
  return seconds > 0 && seconds <= maxGoalSeconds ? seconds : null
}

export function goalDelta(frames: number, goal: number): number {
  const displayed = (frames / fps).toFixed(2)
  return (Math.round(Number(displayed) * 100) - Math.round(goal * 100)) / 100
}
