import {medalFor} from './api.ts'
import type {Par} from './bot.ts'

const weekScoreBase = 10_000_000

/** Weekly points and the descending zset score for one player's best time each day. */
export function weekScore(
  bests: readonly (number | undefined)[],
  pars: readonly Par[],
): {points: number; frames: number; score: number} {
  let points = 0
  let frames = 0
  bests.forEach((best, i) => {
    if (best === undefined) return
    const par = pars[i]
    if (!par) return
    const medal = medalFor(best, par)
    points += {gold: 4, silver: 3, bronze: 2, none: 1}[medal]
    frames += best
  })
  return {
    points,
    frames,
    score: points * weekScoreBase - Math.min(frames, 9_999_999),
  }
}

/** Medal points encoded in a weekly zset score. */
export function weekPoints(score: number): number {
  return Math.ceil(score / weekScoreBase)
}
