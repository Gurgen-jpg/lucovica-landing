// Колесо фортуны (/wheel):
// 1. Выбор категории (электро / лазер / шугаринг) над колесом — сектора обновляются сразу.
// 2. Ввод номера и имени прямо под категорией → клик по центру колеса (или кнопке «Крутить колесо»).
// 3. Физическое вращение с плавным разгоном, длинным торможением, живой стрелкой и подсветкой выпавшего сектора.
import { clearFieldError, setFieldError } from '../ds/primitives/field/field.client.ts'
import { formatPhone, isValidPhone, normalizePhone } from '../shared/phone.ts'
import {
  isWheelCategoryId,
  spinEase,
  targetRotationForSector,
  type WheelCategoryId,
  type WheelErrorResponse,
  type WheelSpinPublic,
  type WheelSpinResponse,
} from '../shared/wheel.ts'
import { track } from './analytics.ts'
import { attachPhoneMask } from './phone-mask.ts'
import { readUtm } from './utm.ts'

const NAME_ERROR = 'Укажите имя'
const PHONE_ERROR = 'Введите номер полностью'
const CONSENT_ERROR = 'Подтвердите согласие, чтобы сыграть'
const NETWORK_ERROR = 'Не удалось связаться с сервером. Попробуйте ещё раз.'
const STORAGE_PREFIX = 'lucovica_wheel_v5_'
const DEFAULT_SPIN_MS = 6200
const REVEAL_PAUSE_MS = 520

export interface InitWheelOptions {
  /** Длительность анимации вращения в мс (для тестов можно передать 0) */
  durationMs?: number
  /** Ускоренный режим без анимации */
  reducedMotion?: boolean
  /** Пауза после остановки перед раскрытием карточки (для тестов — 0) */
  revealDelayMs?: number
}

interface SavedState {
  campaignId: string
  name: string
  phoneDisplay: string
  spin: WheelSpinPublic
}

function storageKey(campaignId: string): string {
  return `${STORAGE_PREFIX}${campaignId}`
}

function loadSaved(campaignId: string): SavedState | null {
  try {
    const raw = window.localStorage.getItem(storageKey(campaignId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedState>
    if (
      parsed.campaignId !== campaignId ||
      !parsed.spin?.code ||
      typeof parsed.spin.sectorIndex !== 'number' ||
      !isWheelCategoryId(parsed.spin.categoryId)
    ) {
      return null
    }
    return parsed as SavedState
  } catch {
    return null
  }
}

function saveState(state: SavedState): void {
  try {
    window.localStorage.setItem(storageKey(state.campaignId), JSON.stringify(state))
  } catch {
    // Приватный режим или переполненный storage — не мешаем пользователю
  }
}

function clearSaved(campaignId: string): void {
  try {
    window.localStorage.removeItem(storageKey(campaignId))
  } catch {
    // Игнорируем
  }
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Отклонение верхнего указателя при проходе штифта-разделителя мимо 12 часов. */
function pointerDeflectionForAngle(deg: number, step: number, speedFactor: number): number {
  const phase = ((deg % step) + step) % step
  const dist = phase < step / 2 ? phase : phase - step
  if (dist >= -9 && dist <= 3) {
    const push = (dist + 9) / 12
    return -(6 + 15 * push) * Math.max(0.45, speedFactor)
  }
  if (dist > 3 && dist <= 11) {
    const spring = 1 - (dist - 3) / 8
    return -7 * spring * spring * Math.cos(spring * Math.PI)
  }
  return 0
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Пробуем резервный способ ниже
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

function queryCategory(): WheelCategoryId | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('category')
    return isWheelCategoryId(raw) ? raw : null
  } catch {
    return null
  }
}

export function initWheel(root: Document = document, opts: InitWheelOptions = {}): void {
  const section = root.querySelector<HTMLElement>('[data-wheel]')
  const form = section?.querySelector<HTMLFormElement>('[data-wheel-form]')
  const dial = section?.querySelector<HTMLElement>('[data-wheel-dial]')
  const rotor = section?.querySelector<SVGGElement>('[data-wheel-rotor]')
  const guideBox = section?.querySelector<HTMLElement>('[data-wheel-guide]')
  const resultBox = section?.querySelector<HTMLElement>('[data-wheel-result]')
  if (!section || !form || !dial || !rotor || !guideBox || !resultBox) return

  const campaignId = section.dataset.campaign ?? 'default'
  const svg = section.querySelector<SVGSVGElement>('[data-wheel-svg]')
  const pointer = section.querySelector<HTMLElement>('[data-wheel-pointer]')
  const hubSpinBtn = section.querySelector<HTMLButtonElement>('[data-wheel-hub-spin]')
  const submitBtn = section.querySelector<HTMLButtonElement>('[data-wheel-submit]')
  const stageCaptionEl = section.querySelector<HTMLElement>('[data-wheel-stage-caption]')
  const categoryNoteEl = section.querySelector<HTMLElement>('[data-wheel-category-note]')
  const categoryInputs = Array.from(section.querySelectorAll<HTMLInputElement>('input[name="category"]'))
  const sectorGroups = Array.from(rotor.querySelectorAll<SVGGElement>('[data-wheel-sectors]'))
  const prizeGroups = Array.from(section.querySelectorAll<HTMLElement>('[data-wheel-prize-group]'))

  const phoneInput = form.querySelector<HTMLInputElement>('[name="phone"]')!
  const nameInput = form.querySelector<HTMLInputElement>('[name="name"]')!
  const consentInput = form.querySelector<HTMLInputElement>('[name="privacy_consent"]')!
  const hpInput = form.querySelector<HTMLInputElement>('[name="_hp"]')
  const errorBox = form.querySelector<HTMLElement>('[data-wheel-error]')

  const badgeEl = resultBox.querySelector<HTMLElement>('[data-wheel-badge]')
  const resultCategoryEl = resultBox.querySelector<HTMLElement>('[data-wheel-category]')
  const titleEl = resultBox.querySelector<HTMLElement>('[data-wheel-title]')
  const descEl = resultBox.querySelector<HTMLElement>('[data-wheel-desc]')
  const codeEl = resultBox.querySelector<HTMLElement>('[data-wheel-code]')
  const expiresEl = resultBox.querySelector<HTMLElement>('[data-wheel-expires]')
  const phoneEchoEl = resultBox.querySelector<HTMLElement>('[data-wheel-phone-echo]')
  const copyBtn = resultBox.querySelector<HTMLButtonElement>('[data-wheel-copy]')
  const bookBtn = resultBox.querySelector<HTMLElement>('[data-wheel-book]')
  const switchBtn = resultBox.querySelector<HTMLButtonElement>('[data-wheel-switch]')

  form.noValidate = true
  attachPhoneMask(phoneInput)

  let activeCategory: WheelCategoryId = isWheelCategoryId(section.dataset.category) ? section.dataset.category : 'electro'
  let totalSectors = Math.max(1, Number(dial.dataset.sectors) || 6)
  let currentAngle = 0
  let spinning = false
  let activeCode = ''
  let copyTimer: number | undefined

  const setRotation = (deg: number) => {
    currentAngle = deg
    rotor.style.transform = `rotate(${deg.toFixed(3)}deg)`
  }

  const setPointerAngle = (deg: number) => {
    if (!pointer) return
    pointer.style.transform = `translateX(-50%) rotate(${deg.toFixed(2)}deg)`
  }

  const clearWinnerHighlight = () => {
    for (const el of rotor.querySelectorAll<Element>('[data-winner]')) el.removeAttribute('data-winner')
  }

  const highlightWinner = (categoryId: WheelCategoryId, sectorIndex: number) => {
    clearWinnerHighlight()
    rotor
      .querySelector(`[data-wheel-sectors="${categoryId}"] [data-sector="${sectorIndex}"]`)
      ?.setAttribute('data-winner', '')
  }

  const setError = (msg: string) => {
    if (!errorBox) return
    errorBox.textContent = msg
    errorBox.hidden = !msg
  }

  const setInputsDisabled = (disabled: boolean) => {
    for (const input of categoryInputs) input.disabled = disabled
    if (hubSpinBtn) hubSpinBtn.disabled = disabled
    if (submitBtn) submitBtn.disabled = disabled
  }

  const selectCategory = (categoryId: WheelCategoryId, resetRotation = true) => {
    activeCategory = categoryId
    section.dataset.category = categoryId

    let label = ''
    let note = ''
    for (const input of categoryInputs) {
      const match = input.value === categoryId
      input.checked = match
      if (match) {
        label = input.dataset.label ?? ''
        note = input.dataset.note ?? ''
      }
    }

    for (const group of sectorGroups) {
      const match = group.dataset.wheelSectors === categoryId
      group.toggleAttribute('hidden', !match)
      if (match) {
        const count = Number(group.dataset.count)
        if (count > 0) {
          totalSectors = count
          dial.dataset.sectors = String(count)
        }
      }
    }

    for (const group of prizeGroups) {
      group.hidden = group.dataset.wheelPrizeGroup !== categoryId
    }

    if (categoryNoteEl && note) categoryNoteEl.textContent = note
    if (svg && label) {
      svg.setAttribute('aria-label', `Колесо фортуны LUCOVICA — ${label}, ${totalSectors} секторов со скидками`)
    }

    if (resetRotation) {
      clearWinnerHighlight()
      setRotation(0)
      setPointerAngle(0)
    }
  }

  const animateTo = (targetDeg: number): Promise<void> => {
    const duration = opts.durationMs ?? DEFAULT_SPIN_MS
    const skipAnim = opts.reducedMotion ?? (prefersReducedMotion() || duration <= 0)
    if (skipAnim) {
      setRotation(targetDeg)
      setPointerAngle(0)
      return Promise.resolve()
    }

    const startDeg = currentAngle
    const delta = targetDeg - startDeg
    const step = 360 / totalSectors

    return new Promise((resolve) => {
      const started = performance.now()
      let prevDeg = startDeg
      const frame = (now: number) => {
        const elapsed = now - started
        const t = Math.min(1, elapsed / duration)
        const deg = startDeg + delta * spinEase(t)
        const stepSpeed = Math.min(1, Math.abs(deg - prevDeg) / 12)
        prevDeg = deg

        setRotation(deg)
        setPointerAngle(t < 1 ? pointerDeflectionForAngle(deg, step, Math.max(0.6, stepSpeed)) : 0)

        if (t < 1) requestAnimationFrame(frame)
        else resolve()
      }
      requestAnimationFrame(frame)
    })
  }

  const showResult = (state: SavedState, alreadyPlayed: boolean, testMode = false, moveFocus = true) => {
    const { spin } = state
    activeCode = spin.code
    guideBox.hidden = true
    resultBox.hidden = false
    section.dataset.state = testMode ? 'idle' : 'result'
    setInputsDisabled(false)

    if (spin.categoryId !== activeCategory) {
      selectCategory(spin.categoryId, false)
    }
    highlightWinner(spin.categoryId, spin.sectorIndex)

    if (badgeEl) {
      badgeEl.textContent = testMode
        ? 'Тестовый режим — ваша скидка'
        : alreadyPlayed
          ? 'Вы уже участвовали — ваша скидка'
          : 'Ваша скидка'
    }
    if (resultCategoryEl) resultCategoryEl.textContent = `Направление: ${spin.categoryLabel}`
    if (titleEl) titleEl.textContent = spin.title
    if (descEl) descEl.textContent = spin.description
    if (codeEl) codeEl.textContent = spin.code
    if (expiresEl) expiresEl.textContent = spin.expiresLabel
    if (phoneEchoEl) phoneEchoEl.textContent = state.phoneDisplay
    if (copyBtn) copyBtn.textContent = 'Скопировать'
    if (stageCaptionEl) {
      stageCaptionEl.textContent = testMode
        ? 'Тестовый номер: можно выбрать любую категорию и нажать на центр ещё раз'
        : 'Выигрышный сектор подсвечен под верхней стрелкой'
    }

    if (bookBtn) {
      bookBtn.dataset.service = spin.bookingService
      bookBtn.dataset.promoText = `Колесо фортуны (${spin.categoryLabel}): ${spin.title} (${spin.code})`
      bookBtn.dataset.prefillName = state.name
      bookBtn.dataset.prefillPhone = state.phoneDisplay
    }
    if (moveFocus) resultBox.focus()
  }

  const resetToForm = () => {
    clearSaved(campaignId)
    clearWinnerHighlight()
    setRotation(0)
    setPointerAngle(0)
    activeCode = ''
    section.dataset.state = 'idle'
    resultBox.hidden = true
    guideBox.hidden = false
    if (stageCaptionEl) stageCaptionEl.textContent = 'Скидку определяет верхняя стрелка — заполните форму и нажмите на центр'
    setError('')
    phoneInput.focus()
  }

  const validate = (): boolean => {
    let first: HTMLElement | null = null
    if (!isValidPhone(phoneInput.value)) {
      setFieldError(phoneInput, PHONE_ERROR)
      first = phoneInput
    } else clearFieldError(phoneInput)

    if (!nameInput.value.trim()) {
      setFieldError(nameInput, NAME_ERROR)
      first ??= nameInput
    } else clearFieldError(nameInput)

    if (!consentInput.checked) {
      setFieldError(consentInput, CONSENT_ERROR)
      first ??= consentInput
    } else clearFieldError(consentInput)

    first?.focus()
    return !first
  }

  const submitSpin = async () => {
    if (spinning) return
    setError('')
    if (!validate()) return

    spinning = true
    section.dataset.state = 'spinning'
    clearWinnerHighlight()
    resultBox.hidden = true
    guideBox.hidden = false
    if (stageCaptionEl) stageCaptionEl.textContent = 'Колесо крутится… Смотрим, где остановится верхняя стрелка!'
    setInputsDisabled(true)

    const name = nameInput.value.trim()
    const phoneDisplay = formatPhone(normalizePhone(phoneInput.value))

    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          category: activeCategory,
          name,
          phone: phoneDisplay,
          privacy_consent: consentInput.checked,
          _hp: hpInput?.value ?? '',
          ...readUtm(),
        }),
      })
      const body = (await res.json().catch(() => null)) as WheelSpinResponse | WheelErrorResponse | null
      if (!res.ok || !body || !body.ok) {
        const errMsg = body && 'error' in body && body.error ? body.error : NETWORK_ERROR
        setError(errMsg)
        section.dataset.state = 'idle'
        setInputsDisabled(false)
        return
      }

      const testMode = Boolean(body.testMode)
      const saved: SavedState = { campaignId, name, phoneDisplay, spin: body.spin }
      if (!testMode) saveState(saved)

      if (body.spin.categoryId !== activeCategory) {
        selectCategory(body.spin.categoryId, false)
      }

      const jitter = (Math.random() - 0.5) * 0.62
      const baseAngle = Math.floor(currentAngle / 360) * 360

      if (body.alreadyPlayed) {
        setRotation(baseAngle + targetRotationForSector(body.spin.sectorIndex, totalSectors, 0, 0))
        showResult(saved, true, false)
      } else {
        const target = baseAngle + targetRotationForSector(body.spin.sectorIndex, totalSectors, 7, jitter)
        await animateTo(target)
        // Подсвечиваем выпавший сектор под верхней стрелкой, затем открываем карточку скидки
        highlightWinner(body.spin.categoryId, body.spin.sectorIndex)
        const revealDelay =
          opts.revealDelayMs ??
          ((opts.reducedMotion ?? prefersReducedMotion()) || (opts.durationMs ?? DEFAULT_SPIN_MS) <= 0 ? 0 : REVEAL_PAUSE_MS)
        if (revealDelay > 0) await new Promise((r) => window.setTimeout(r, revealDelay))
        if (!testMode) track('wheel_spin')
        showResult(saved, false, testMode)
      }
    } catch {
      setError(NETWORK_ERROR)
      section.dataset.state = 'idle'
      setInputsDisabled(false)
    } finally {
      spinning = false
    }
  }

  for (const input of categoryInputs) {
    input.addEventListener('change', () => {
      if (spinning || !input.checked) return
      if (isWheelCategoryId(input.value)) {
        selectCategory(input.value, true)
        setError('')
      }
    })
  }

  hubSpinBtn?.addEventListener('click', () => {
    void submitSpin()
  })

  form.addEventListener('input', (e) => {
    const t = e.target
    if (t === phoneInput && isValidPhone(phoneInput.value)) clearFieldError(phoneInput)
    if (t === nameInput && nameInput.value.trim()) clearFieldError(nameInput)
    setError('')
  })
  consentInput.addEventListener('change', () => {
    if (consentInput.checked) clearFieldError(consentInput)
    setError('')
  })

  copyBtn?.addEventListener('click', async () => {
    if (!activeCode) return
    const ok = await copyText(activeCode)
    if (!ok) return
    copyBtn.textContent = 'Скопировано'
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copyBtn.textContent = 'Скопировать'
    }, 2000)
  })

  switchBtn?.addEventListener('click', resetToForm)

  form.addEventListener('submit', (e) => {
    e.preventDefault()
    void submitSpin()
  })

  const restored = loadSaved(campaignId)
  if (restored) {
    phoneInput.value = restored.phoneDisplay
    nameInput.value = restored.name
    consentInput.checked = true
    selectCategory(restored.spin.categoryId, false)
    setRotation(targetRotationForSector(restored.spin.sectorIndex, totalSectors, 0, 0))
    showResult(restored, true, false, false)
  } else {
    selectCategory(queryCategory() ?? activeCategory, true)
  }
}
