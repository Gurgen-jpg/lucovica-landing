// Цели Яндекс Метрики и пикселя VK Рекламы (Top.Mail.Ru).
// Сниппеты в <head> сразу создают очереди window.ym и window._tmr, поэтому цели до загрузки скриптов не теряются.
// Если ym ещё нет (сниппет вставлен позже скрипта), ждём её появления до 10 секунд.

type Ym = (id: number, method: string, ...args: unknown[]) => void
type TmrEvent = { id: string; type: string; goal?: string }

declare global {
  interface Window {
    ym?: Ym
    __YM_ID?: number
    _tmr?: TmrEvent[]
    __VK_PIXEL_ID?: string
  }
}

const POLL_MS = 200
const WAIT_LIMIT_MS = 10_000

function trackVk(goal: string): void {
  const vkId = window.__VK_PIXEL_ID
  if (!vkId) return
  const tmr = (window._tmr = window._tmr || [])
  tmr.push({ id: vkId, type: 'reachGoal', goal })
}

function trackYm(goal: string): void {
  const id = window.__YM_ID
  if (!id) return
  if (typeof window.ym === 'function') {
    window.ym(id, 'reachGoal', goal)
    return
  }
  const started = Date.now()
  const timer = setInterval(() => {
    if (typeof window.ym === 'function') {
      clearInterval(timer)
      window.ym(id, 'reachGoal', goal)
    } else if (Date.now() - started >= WAIT_LIMIT_MS) {
      clearInterval(timer)
    }
  }, POLL_MS)
}

export function track(goal: string): void {
  trackYm(goal)
  trackVk(goal)
}

/** Декларативные цели: клик по элементу с data-goal и цель просмотра страницы из body[data-page-goal]. */
export function initAnalytics(root: Document = document): void {
  root.addEventListener('click', (event) => {
    const target = (event.target as Element | null)?.closest?.('[data-goal]')
    const goal = target?.getAttribute('data-goal')
    if (goal) track(goal)
  })
  const pageGoal = root.body?.dataset.pageGoal
  if (pageGoal) track(pageGoal)
}
