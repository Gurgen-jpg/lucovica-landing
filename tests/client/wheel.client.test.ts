// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { initWheel } from '../../src/client/wheel.ts'
import { wheelSection } from '../../src/sections/wheel/wheel.ts'
import { spinEase, targetRotationForSector } from '../../src/shared/wheel.ts'

function mountWheel() {
  document.body.innerHTML = wheelSection().value
  window.localStorage.clear()
  window.history.replaceState({}, '', '/wheel')
  initWheel(document, { durationMs: 0, reducedMotion: true, revealDelayMs: 0 })
}

describe('targetRotationForSector & spinEase', () => {
  it('выводит центр каждого сектора точно на 12 часов (0° mod 360)', () => {
    for (const total of [6, 8]) {
      const step = 360 / total
      for (let i = 0; i < total; i++) {
        const rot = targetRotationForSector(i, total, 7, 0)
        const center = (i + 0.5) * step
        expect((center + rot) % 360).toBeCloseTo(0, 6)
      }
    }
  })

  it('spinEase плавно разгоняется, строго возрастает и сохраняет интригу в последние 25% времени', () => {
    expect(spinEase(0)).toBe(0)
    expect(spinEase(1)).toBe(1)
    let prev = -1
    for (let i = 0; i <= 100; i++) {
      const v = spinEase(i / 100)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
    const remainingAt75 = (1 - spinEase(0.75)) * (7 * 360)
    expect(remainingAt75).toBeGreaterThan(70)
  })
})

describe('initWheel', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    mountWheel()
  })

  it('до выигрыша ни один сектор не выделен цветом champagne, а валидация проверяет номер и имя', () => {
    expect(document.querySelectorAll('[data-tone="champagne"]')).toHaveLength(0)
    expect(document.querySelectorAll('[data-winner]')).toHaveLength(0)

    const laserRadio = document.getElementById('wheel-cat-laser') as HTMLInputElement
    laserRadio.checked = true
    laserRadio.dispatchEvent(new Event('change'))
    expect(document.querySelector('[data-wheel-sectors="laser"]')?.hasAttribute('hidden')).toBe(false)
    expect(document.querySelector('[data-wheel-sectors="electro"]')?.hasAttribute('hidden')).toBe(true)

    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    document.querySelector<HTMLButtonElement>('[data-wheel-hub-spin]')!.click()
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(document.getElementById('wheel-phone-error')?.hidden).toBe(false)
    expect(document.getElementById('wheel-name-error')?.hidden).toBe(false)
    expect(document.getElementById('wheel-consent-error')?.hidden).toBe(false)
  })

  it('крутит колесо по центру после ввода номера и имени, подсвечивает выпавший сектор и подставляет услугу в запись', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          alreadyPlayed: false,
          spin: {
            code: 'LV-7K3M',
            categoryId: 'sugaring',
            categoryLabel: 'Шугаринг',
            bookingService: 'Шугаринг — Девушки',
            prizeId: 'sugaring-discount-15',
            sectorIndex: 2,
            shortLabel: 'Скидка\n15%',
            title: 'Скидка 15% на шугаринг',
            description: 'Действует на одну или несколько зон шугаринга.',
            spunAt: '2026-12-29T10:00:00.000Z',
            expiresAt: '2027-01-28T10:00:00.000Z',
            expiresLabel: '28.01.2027',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const sugaringRadio = document.getElementById('wheel-cat-sugaring') as HTMLInputElement
    sugaringRadio.checked = true
    sugaringRadio.dispatchEvent(new Event('change'))

    const form = document.querySelector<HTMLFormElement>('[data-wheel-form]')!
    form.querySelector<HTMLInputElement>('[name="phone"]')!.value = '+7 (977) 123-45-67'
    form.querySelector<HTMLInputElement>('[name="name"]')!.value = 'Анна'
    form.querySelector<HTMLInputElement>('[name="privacy_consent"]')!.checked = true

    document.querySelector<HTMLButtonElement>('[data-wheel-hub-spin]')!.click()
    await vi.waitFor(() => {
      expect(document.querySelector<HTMLElement>('[data-wheel]')?.dataset.state).toBe('result')
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[data-wheel-code]')?.textContent).toBe('LV-7K3M')
    expect(document.querySelector('[data-wheel-sectors="sugaring"] [data-sector="2"]')?.hasAttribute('data-winner')).toBe(true)

    const bookBtn = document.querySelector<HTMLElement>('[data-wheel-book]')!
    expect(bookBtn.dataset.service).toBe('Шугаринг — Девушки')
    expect(bookBtn.dataset.promoText).toContain('LV-7K3M')
  })

  it('в тестовом режиме не сохраняет результат в localStorage и оставляет колесо готовым к повторному запуску', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          alreadyPlayed: false,
          testMode: true,
          spin: {
            code: 'TEST-4K8M',
            categoryId: 'electro',
            categoryLabel: 'Электроэпиляция',
            bookingService: 'Электроэпиляция',
            prizeId: 'electro-discount-10',
            sectorIndex: 1,
            shortLabel: 'Скидка\n10%',
            title: 'Скидка 10% на электроэпиляцию',
            description: 'От 30 минут.',
            spunAt: '2026-12-29T10:00:00.000Z',
            expiresAt: '2027-01-28T10:00:00.000Z',
            expiresLabel: '28.01.2027',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const form = document.querySelector<HTMLFormElement>('[data-wheel-form]')!
    form.querySelector<HTMLInputElement>('[name="phone"]')!.value = '+7 (999) 000-00-00'
    form.querySelector<HTMLInputElement>('[name="name"]')!.value = 'Тест'
    form.querySelector<HTMLInputElement>('[name="privacy_consent"]')!.checked = true
    document.querySelector<HTMLButtonElement>('[data-wheel-hub-spin]')!.click()

    await vi.waitFor(() => {
      expect(document.querySelector('[data-wheel-code]')?.textContent).toBe('TEST-4K8M')
    })

    expect(document.querySelector('[data-wheel-badge]')?.textContent).toContain('Тестовый режим')
    expect(document.querySelector<HTMLElement>('[data-wheel]')?.dataset.state).toBe('idle')
    expect(window.localStorage.length).toBe(0)
  })
})
