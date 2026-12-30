import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test.describe('/wheel', () => {
  test('выбирает категорию, вводит номер и имя над колесом, крутит по центру, поддерживает тестовый номер и проходит axe', async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/wheel')

    await expect(page).toHaveTitle('Колесо фортуны — LUCOVICA')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
    await expect(page.locator('.wheel-stage-cat')).toHaveCount(3)
    await expect(page.locator('#wheel-cat-electro')).toBeChecked()
    await expect(page.locator('[data-wheel-sectors="electro"] .wheel-sector')).toHaveCount(6)
    await expect(page.locator('[data-tone="champagne"]')).toHaveCount(0)

    const axeIdle = await new AxeBuilder({ page }).analyze()
    expect(axeIdle.violations).toEqual([])

    // Тестовый номер +7 (999) 000-00-00 крутится многократно с кодом TEST-XXXX
    await page.locator('#wheel-phone').pressSequentially('9990000000')
    await page.fill('#wheel-name', 'Тест')
    await page.locator('#wheel-consent').check()
    await page.locator('[data-wheel-hub-spin]').click()

    const result = page.locator('[data-wheel-result]')
    await expect(result).toBeVisible()
    await expect(page.locator('[data-wheel-badge]')).toContainText('Тестовый режим')
    expect((await page.locator('[data-wheel-code]').textContent())?.trim() ?? '').toMatch(/^TEST-[23456789A-HJ-NP-Z]{4}$/)

    // Обычный номер: переключаем на «Лазер», крутим, проверяем правило «1 номер = 1 игра»
    await page.locator('label[for="wheel-cat-laser"]').click()
    await expect(page.locator('#wheel-cat-laser')).toBeChecked()
    await expect(page.locator('[data-wheel-sectors="laser"]')).toBeVisible()

    const rand = String(Math.floor(100000 + Math.random() * 899999))
    const suffix = `${testInfo.parallelIndex % 10}${rand}`
    const phone1 = `977${suffix}`
    const phone2 = `8977${suffix}`

    await page.fill('#wheel-phone', '')
    await page.locator('#wheel-phone').pressSequentially(phone1)
    await page.fill('#wheel-name', 'Екатерина')
    await page.locator('[data-wheel-hub-spin]').click()

    await expect(result).toBeVisible()
    await expect(page.locator('[data-wheel-badge]')).toHaveText('Ваша скидка')
    await expect(page.locator('[data-wheel-category]')).toHaveText('Направление: Лазерная эпиляция')
    const code = (await page.locator('[data-wheel-code]').textContent())?.trim() ?? ''
    expect(code).toMatch(/^LV-[23456789A-HJ-NP-Z]{4}$/)

    const axeResult = await new AxeBuilder({ page }).analyze()
    expect(axeResult.violations).toEqual([])

    // Повторная попытка тем же номером в другой категории → прежняя скидка и категория «Лазер»
    await page.locator('[data-wheel-switch]').click()
    await page.locator('label[for="wheel-cat-sugaring"]').click()
    await page.fill('#wheel-phone', '')
    await page.locator('#wheel-phone').pressSequentially(phone2)
    await page.locator('[data-wheel-hub-spin]').click()

    await expect(page.locator('[data-wheel-badge]')).toContainText('Вы уже участвовали')
    await expect(page.locator('[data-wheel-code]')).toHaveText(code)
    await expect(page.locator('[data-wheel-sectors="laser"]')).toBeVisible()

    // Кнопка «Записаться со скидкой» предзаполняет диалог записи
    await page.locator('[data-wheel-book]').click()
    const dialog = page.locator('#booking')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('#booking-form-service')).toHaveValue('Лазерная эпиляция — Девушки')
    await expect(dialog.locator('#booking-form-name')).toHaveValue('Екатерина')
    expect(await dialog.locator('#booking-form-phone').inputValue()).toMatch(/^\+7 \(977\)/)
  })
})
