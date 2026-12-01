import assert from 'node:assert/strict'
import {readFileSync, statSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

if (process.argv[2] === 'generate') {
  const game = readFileSync('public/game.html', 'utf8')
  const featured = game.replace(
    '<body class="game">',
    '<body class="game" data-featured>',
  )
  assert.notEqual(featured, game, 'Could not mark the featured game entrypoint')
  writeFileSync('public/featured.html', featured)
} else {
  const {blocks, post, server} = JSON.parse(readFileSync('devvit.json', 'utf8'))
  const files = []
  if (blocks) files.push(['blocks', blocks.entry ?? 'src/main.tsx'])
  if (post) {
    for (const [name, {entry = 'index.html'}] of Object.entries(
      post.entrypoints,
    )) {
      if (!entry.startsWith('/api/'))
        files.push([`post.${name}`, join(post.dir ?? 'public', entry)])
    }
  }
  if (server)
    files.push([
      'server',
      join(server.dir ?? 'dist/server', server.entry ?? 'index.js'),
    ])
  for (const [name, path] of files) {
    assert.ok(
      statSync(path, {throwIfNoEntry: false})?.isFile(),
      `Missing Devvit entry file (${name}): ${path}`,
    )
  }
  console.log(`Verified ${files.length} Devvit entry files`)
}
