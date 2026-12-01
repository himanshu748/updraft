import assert from 'node:assert/strict'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
import {build} from 'esbuild'

test('the workshop race link uses Devvit navigation only when hosted', async () => {
  const {outputFiles} = await build({
    entryPoints: [fileURLToPath(new URL('./workshop.ts', import.meta.url))],
    bundle: true,
    external: ['@devvit/web/client'],
    format: 'cjs',
    write: false,
  })
  const [workshop] = outputFiles
  assert.ok(workshop)

  for (const hosted of [false, true]) {
    const post = Object.assign(new EventTarget(), {
      href: 'https://example.test/race',
    })
    const navigations: string[] = []
    const element = Object.assign(new EventTarget(), {
      append() {},
      setAttribute() {},
    })
    const form = Object.assign(new EventTarget(), {
      elements: {namedItem: () => element},
    })
    const dialog = {
      querySelector(selector: string) {
        if (selector === '#workshop-post') return post
        if (selector === '#workshop-form') return form
        return element
      },
    }
    const module = {exports: {installWorkshop() {}}}
    runInNewContext(workshop.text, {
      module,
      require: () => ({
        context: hosted ? {} : undefined,
        navigateTo: (url: string) => navigations.push(url),
      }),
      document: {
        getElementById: () => dialog,
        querySelector: () => element,
        createElement: () => element,
      },
      Option: class {},
    })
    module.exports.installWorkshop()
    const click = new Event('click', {cancelable: true})
    post.dispatchEvent(click)
    assert.equal(click.defaultPrevented, hosted)
    assert.deepEqual(navigations, hosted ? [post.href] : [])
  }
})
