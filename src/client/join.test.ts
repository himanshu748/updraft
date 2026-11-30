import assert from 'node:assert/strict'
import {test} from 'node:test'
import {joinButtonLabel, joinCommunityUrl} from './join.ts'

test('join failure offers the community fallback path', () => {
  assert.equal(
    joinCommunityUrl('updraft_daily_dev'),
    'https://www.reddit.com/r/updraft_daily_dev/',
  )
  assert.equal(
    joinButtonLabel(true, 'updraft_daily_dev'),
    'Open the community to join',
  )
})

test('the initial join label uses the subreddit when it is known', () => {
  assert.equal(
    joinButtonLabel(false, 'updraft_daily_dev'),
    "Join r/updraft_daily_dev for tomorrow's race",
  )
  assert.equal(joinButtonLabel(false, undefined), "Join for tomorrow's race")
  assert.equal(joinCommunityUrl(undefined), null)
})
