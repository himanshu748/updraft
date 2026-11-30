export function joinCommunityUrl(
  subreddit: string | null | undefined,
): string | null {
  return subreddit ? `https://www.reddit.com/r/${subreddit}/` : null
}

export function joinButtonLabel(
  failed: boolean,
  subreddit: string | null | undefined,
): string {
  if (failed) return 'Open the community to join'
  return subreddit
    ? `Join r/${subreddit} for tomorrow's race`
    : "Join for tomorrow's race"
}
