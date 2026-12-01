import {context, navigateTo} from '@devvit/web/client'
import {
  features,
  type Layout,
  type Sector,
  starterSectors,
} from '../shared/community.ts'
import {themes} from '../shared/course.ts'
import {formatTime} from '../shared/day.ts'
import {checkLayout, publishLayout} from './fetch.ts'

export function installWorkshop(): void {
  const dialog = document.getElementById(
    'workshop-dialog',
  ) as HTMLDialogElement | null
  if (!dialog) return
  const open = document.querySelector<HTMLButtonElement>('#workshop')
  const form = dialog.querySelector<HTMLFormElement>('#workshop-form')
  if (!open || !form) return
  const title = form.elements.namedItem('title') as HTMLInputElement
  const theme = form.elements.namedItem('theme') as HTMLSelectElement
  const list = dialog.querySelector('#workshop-sectors')
  const check = dialog.querySelector<HTMLButtonElement>('#workshop-check')
  const publish = dialog.querySelector<HTMLButtonElement>('#workshop-publish')
  const status = dialog.querySelector('#workshop-status')
  const post = dialog.querySelector<HTMLAnchorElement>('#workshop-post')
  if (!list || !check || !publish || !status || !post) return
  let proof: string | null = null
  let busy = false
  const sectorRows: {feature: HTMLSelectElement; level: HTMLSelectElement}[] =
    []
  theme.append(...themes.map((t, i) => new Option(t.name, String(i))))
  for (const [i, planned] of starterSectors.entries()) {
    const li = document.createElement('li')
    const feature = document.createElement('select')
    const level = document.createElement('select')
    feature.setAttribute('aria-label', `Sector ${i + 1} feature`)
    level.setAttribute('aria-label', `Sector ${i + 1} height`)
    feature.append(...features.map(label => new Option(label)))
    level.append(
      ...['Low', 'Middle', 'High'].map(
        (label, j) => new Option(label, String(j)),
      ),
    )
    feature.value = planned
    level.value = '1'
    li.append(feature, level)
    list.append(li)
    sectorRows.push({feature, level})
  }
  const layout = (): Layout => ({
    title: title.value,
    theme: Number(theme.value),
    sectors: sectorRows.map(({feature, level}) => ({
      feature: feature.value as Sector['feature'],
      level: Number(level.value),
    })),
  })
  const sync = () => {
    check.disabled = busy
    publish.disabled = busy || proof !== JSON.stringify(layout())
  }
  const apply = async (publishing: boolean) => {
    if (busy || !form.reportValidity()) return
    const snapshot = layout()
    const key = JSON.stringify(snapshot)
    if (publishing && key !== proof) return
    busy = true
    sync()
    post.hidden = true
    status.textContent = publishing ? 'Publishing…' : 'Test pilot flying…'
    try {
      if (publishing) {
        const {url} = await publishLayout(snapshot)
        post.href = url
        post.hidden = false
        status.textContent = 'Published. Your course has its own leaderboard.'
        proof = null
      } else {
        const {frames} = await checkLayout(snapshot)
        proof = key
        status.textContent =
          key === JSON.stringify(layout())
            ? `Test pilot finished in ${formatTime(frames)}. Ready to publish.`
            : 'Course changed during the test. Test this version before publishing.'
      }
    } catch (error) {
      status.textContent =
        error instanceof Error
          ? error.message
          : 'Course unavailable. Try again.'
    } finally {
      busy = false
      sync()
    }
  }
  open.addEventListener('click', () => dialog.showModal())
  form.addEventListener('input', () => {
    proof = null
    sync()
    if (!busy) status.textContent = 'Test the updated course before publishing.'
  })
  check.addEventListener('click', () => void apply(false))
  form.addEventListener('submit', event => {
    event.preventDefault()
    void apply(true)
  })
  post.addEventListener('click', event => {
    if (!context) return
    try {
      navigateTo(post.href)
      event.preventDefault()
    } catch {}
  })
}
