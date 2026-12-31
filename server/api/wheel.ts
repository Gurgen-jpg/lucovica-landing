// GET /api/wheel/config и POST /api/wheel/spin — Колесо фортуны.
// Розыгрыш выполняется строго на сервере в рамках выбранной категории (электро / лазер / шугаринг);
// правило «1 номер телефона = 1 игра» защищено синхронной резервацией и сохранением в WheelStore до ответа клиенту.
// Тестовый номер (+7 (999) 000-00-00 по умолчанию, настраивается через WHEEL_TEST_PHONES) может крутить
// колесо неограниченно без сохранения, без расхода лимитов и без отправки уведомлений (код TEST-XXXX).
import express, { type Request, type Response, type Router } from 'express'
import { randomInt as cryptoRandomInt } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  findWheelCategory,
  publicCategories,
  wheelConfig,
  type WheelCategory,
  type WheelConfig,
  type WheelPrize,
} from '../../src/content/wheel.ts'
import { formatPhone, hasFullPhone, normalizePhone } from '../../src/shared/phone.ts'
import { formatMoscowDate, isWheelCategoryId, type WheelSpinPublic } from '../../src/shared/wheel.ts'
import { escapeHtml } from '../lib/escape-html.ts'
import type { SendToCrm } from '../lib/crm.ts'
import { formatWheelSpin } from '../lib/notify/format-wheel.ts'
import { delivered, notify as defaultNotify, type Notify } from '../lib/notify/index.ts'
import { createRateLimiter, type RateLimiter } from '../lib/rate-limit.ts'
import { withTimeout } from '../lib/timeout.ts'
import { createFileWheelStore, resolveWritableWheelStorePath, type WheelSpinRecord, type WheelStore } from '../lib/wheel-store.ts'

export const WHEEL_ERRORS = {
  disabled: 'Розыгрыш сейчас приостановлен. Следите за новостями студии!',
  rateLimit: 'Слишком много запросов. Попробуйте через минуту.',
  badRequest: 'Ошибка запроса. Попробуйте ещё раз.',
  invalid: 'Выберите направление, укажите корректный номер телефона, имя и согласие с политикой конфиденциальности.',
  busy: 'Запрос уже обрабатывается, подождите секунду.',
  exhausted: 'Призовой фонд этого направления исчерпан.',
  storage: 'Не удалось сохранить результат. Попробуйте ещё раз.',
} as const

/** Тестовый номер по умолчанию: +7 (999) 000-00-00 */
export const DEFAULT_WHEEL_TEST_PHONE = '79990000000'

/** Не задерживаем вращение колеса дольше 8 с, если Telegram/почта отвечают медленно. */
export const WHEEL_NOTIFY_TIMEOUT_MS = 8_000

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

export type RandomInt = (min: number, max: number) => number

export interface WheelRouterDeps {
  config?: WheelConfig
  store?: WheelStore
  notify?: Notify
  /** Копия выигрыша в лиды CRM (/api/public/leads); не задано — только уведомления */
  sendToCrm?: SendToCrm
  rateLimiter?: RateLimiter
  randomInt?: RandomInt
  now?: () => Date
  /** Нормализованные тестовые номера («79990000000»); пустой массив отключает тестовый режим */
  testPhones?: readonly string[]
  /** Каталог сборки — для CSS страницы результата без JS */
  distDir?: string
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const opt = (v: unknown, max: number): string | undefined => str(v, max) || undefined

function isConsent(v: unknown): boolean {
  return v === true || v === 'on' || v === 'true' || v === 'yes'
}

/** Список тестовых номеров из окружения WHEEL_TEST_PHONES (по умолчанию +7 (999) 000-00-00; «none»/«off» — отключить). */
export function defaultWheelTestPhones(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.WHEEL_TEST_PHONES?.trim()
  if (!raw) return [DEFAULT_WHEEL_TEST_PHONE]
  if (/^(none|off|false|0)$/i.test(raw)) return []
  return raw
    .split(',')
    .map((p) => normalizePhone(p))
    .filter((p) => /^7\d{10}$/.test(p))
}

/** Выбор приза по весам в рамках выбранной категории с учётом лимитов кампании. */
export function drawPrize(
  config: WheelConfig,
  category: WheelCategory,
  store: WheelStore,
  randomInt: RandomInt = cryptoRandomInt,
): { prize: WheelPrize; sectorIndex: number } | null {
  const candidates: Array<{ prize: WheelPrize; sectorIndex: number }> = []
  let totalWeight = 0

  for (let i = 0; i < category.prizes.length; i++) {
    const prize = category.prizes[i]!
    if (prize.weight <= 0) continue
    if (prize.limit !== undefined && store.countPrize(config.campaignId, category.id, prize.id) >= prize.limit) continue
    candidates.push({ prize, sectorIndex: i })
    totalWeight += prize.weight
  }

  if (totalWeight <= 0 || candidates.length === 0) return null

  let roll = randomInt(0, totalWeight)
  for (const item of candidates) {
    roll -= item.prize.weight
    if (roll < 0) return item
  }
  return candidates[candidates.length - 1]!
}

/** Читаемый промокод формата LV-4K8M без неоднозначных символов (0/O/1/I). */
export function generatePrizeCode(prefix: string, store: WheelStore, randomInt: RandomInt = cryptoRandomInt): string {
  const make = (len: number) => {
    let body = ''
    for (let i = 0; i < len; i++) body += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)]!
    return `${prefix}-${body}`
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = make(4)
    if (!store.hasCode(code)) return code
  }
  return make(6)
}

function toPublicSpin(record: WheelSpinRecord, config: WheelConfig): WheelSpinPublic {
  const fallbackCategory = findWheelCategory(config, config.defaultCategory) ?? config.categories[0]!
  const category =
    (isWheelCategoryId(record.categoryId) ? findWheelCategory(config, record.categoryId) : undefined) ?? fallbackCategory
  const idx = category.prizes.findIndex((p) => p.id === record.prizeId)

  return {
    code: record.code,
    categoryId: category.id,
    categoryLabel: record.categoryLabel || category.label,
    bookingService: category.bookingService,
    prizeId: record.prizeId,
    sectorIndex: idx >= 0 ? idx : 0,
    shortLabel: record.shortLabel,
    title: record.title,
    description: record.description,
    spunAt: record.spunAt,
    expiresAt: record.expiresAt,
    expiresLabel: formatMoscowDate(record.expiresAt),
  }
}

function wantsJson(req: Request): boolean {
  return req.is('application/json') === 'application/json' || req.accepts(['html', 'json']) === 'json'
}

function stylesheets(distDir: string | undefined): string[] {
  if (!distDir) return []
  const file = join(resolve(distDir), 'assets.json')
  if (!existsSync(file)) return []
  try {
    return (JSON.parse(readFileSync(file, 'utf8')) as { css?: string[] }).css ?? []
  } catch {
    return []
  }
}

/** Страница результата для отправки формы без JavaScript. */
export function wheelResultPage(opts: {
  ok: boolean
  alreadyPlayed?: boolean
  spin?: WheelSpinPublic
  error?: string
  css: string[]
}): string {
  const title = !opts.ok
    ? 'Не удалось прокрутить колесо'
    : opts.alreadyPlayed
      ? 'Вы уже участвовали — ваша скидка'
      : 'Ваша скидка готова'
  const body =
    opts.ok && opts.spin
      ? `<p>Направление: <b>${escapeHtml(opts.spin.categoryLabel)}</b></p>
<p class="ds-lead"><b>${escapeHtml(opts.spin.title)}</b></p>
<p>${escapeHtml(opts.spin.description)}</p>
<p>Код: <b>${escapeHtml(opts.spin.code)}</b> · Действует до ${escapeHtml(opts.spin.expiresLabel)}</p>
<p><a class="ds-button" data-variant="solid" data-size="3" href="/#contacts">Записаться со скидкой</a></p>`
      : `<p class="ds-lead">${escapeHtml(opts.error ?? WHEEL_ERRORS.storage)}</p>
<p><a class="ds-button" data-variant="solid" data-size="3" href="/wheel">Вернуться к колесу</a></p>`

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(title)} — LUCOVICA</title>
${opts.css.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`).join('\n')}
</head>
<body>
<main class="ds-container ds-section">
<h1 class="ds-h1">${escapeHtml(title)}</h1>
${body}
<p><a href="/">На главную</a></p>
</main>
</body>
</html>
`
}

export function defaultWheelStorePath(env: NodeJS.ProcessEnv = process.env): string {
  return resolveWritableWheelStorePath(env.WHEEL_DATA_FILE)
}

export function wheelRouter(deps: WheelRouterDeps = {}): Router {
  const config = deps.config ?? wheelConfig
  const store =
    deps.store ??
    (() => {
      const path = defaultWheelStorePath()
      console.log(`[wheel] хранилище: ${path}`)
      return createFileWheelStore(path)
    })()
  const notify = deps.notify ?? defaultNotify
  const limiter = deps.rateLimiter ?? createRateLimiter({ limit: 12, windowMs: 60_000 })
  const randomInt = deps.randomInt ?? cryptoRandomInt
  const now = deps.now ?? (() => new Date())
  const testPhones = new Set((deps.testPhones ?? defaultWheelTestPhones()).map((p) => normalizePhone(p)).filter(Boolean))
  const router = express.Router()

  router.get('/wheel/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json({
      ok: true,
      campaignId: config.campaignId,
      enabled: config.enabled,
      validDays: config.validDays,
      defaultCategory: config.defaultCategory,
      categories: publicCategories(config.categories),
    })
  })

  router.post('/wheel/spin', async (req: Request, res: Response) => {
    const json = wantsJson(req)
    const replyError = (status: number, error: string) => {
      if (json) return void res.status(status).json({ ok: false, error })
      res.status(status).type('html').send(wheelResultPage({ ok: false, error, css: stylesheets(deps.distDir) }))
    }
    const replySuccess = (alreadyPlayed: boolean, spin: WheelSpinPublic, testMode = false) => {
      if (json) return void res.status(200).json({ ok: true, alreadyPlayed, ...(testMode ? { testMode: true } : {}), spin })
      res.status(200).type('html').send(wheelResultPage({ ok: true, alreadyPlayed, spin, css: stylesheets(deps.distDir) }))
    }

    if (!limiter.hit(req.ip ?? 'unknown')) return replyError(429, WHEEL_ERRORS.rateLimit)
    const body = (req.body ?? {}) as Record<string, unknown>
    if (typeof body !== 'object' || Array.isArray(body)) return replyError(400, WHEEL_ERRORS.badRequest)

    const rawCategory = str(body.category, 30)
    const requestedCategory = isWheelCategoryId(rawCategory) ? findWheelCategory(config, rawCategory) : undefined

    // Ловушка для ботов: не сохраняем, не шлём уведомления, возвращаем правдоподобный ответ
    if (str(body._hp, 200)) {
      const cat = requestedCategory ?? findWheelCategory(config, config.defaultCategory) ?? config.categories[0]
      const first = cat?.prizes[0]
      if (!cat || !first) return replyError(400, WHEEL_ERRORS.badRequest)
      const dt = now()
      const exp = new Date(dt.getTime() + config.validDays * 86_400_000)
      return replySuccess(false, {
        code: `${config.codePrefix}-0000`,
        categoryId: cat.id,
        categoryLabel: cat.label,
        bookingService: cat.bookingService,
        prizeId: first.id,
        sectorIndex: 0,
        shortLabel: first.shortLabel,
        title: first.title,
        description: first.description,
        spunAt: dt.toISOString(),
        expiresAt: exp.toISOString(),
        expiresLabel: formatMoscowDate(exp.toISOString()),
      })
    }

    const name = str(body.name, 100)
    const rawPhone = str(body.phone, 30)
    const consent = isConsent(body.privacy_consent)
    if (!requestedCategory || !name || !hasFullPhone(rawPhone) || !consent) return replyError(422, WHEEL_ERRORS.invalid)

    const phoneNormalized = normalizePhone(rawPhone)
    const phoneDisplay = formatPhone(phoneNormalized)

    // Тестовый номер: крутится неограниченно, не сохраняется в хранилище и не шлёт уведомления персоналу
    if (testPhones.has(phoneNormalized)) {
      const drawn = drawPrize(config, requestedCategory, store, randomInt)
      if (!drawn) return replyError(409, WHEEL_ERRORS.exhausted)
      const spunDate = now()
      const validDays = drawn.prize.validDays ?? config.validDays
      const expiresDate = new Date(spunDate.getTime() + validDays * 86_400_000)
      return replySuccess(
        false,
        {
          code: generatePrizeCode('TEST', store, randomInt),
          categoryId: requestedCategory.id,
          categoryLabel: requestedCategory.label,
          bookingService: requestedCategory.bookingService,
          prizeId: drawn.prize.id,
          sectorIndex: drawn.sectorIndex,
          shortLabel: drawn.prize.shortLabel,
          title: drawn.prize.title,
          description: drawn.prize.description,
          spunAt: spunDate.toISOString(),
          expiresAt: expiresDate.toISOString(),
          expiresLabel: formatMoscowDate(expiresDate.toISOString()),
        },
        true,
      )
    }

    // Даже если акция выключена или выбрана другая категория, уже игравший номер получает свою прежнюю скидку
    const existing = store.find(config.campaignId, phoneNormalized)
    if (existing) {
      return replySuccess(true, toPublicSpin(existing, config))
    }

    if (!config.enabled) return replyError(403, WHEEL_ERRORS.disabled)

    const reservation = store.reserve(config.campaignId, phoneNormalized)
    if (reservation === 'exists') {
      const prev = store.find(config.campaignId, phoneNormalized)!
      return replySuccess(true, toPublicSpin(prev, config))
    }
    if (reservation === 'busy') return replyError(409, WHEEL_ERRORS.busy)

    let record: WheelSpinRecord
    try {
      const drawn = drawPrize(config, requestedCategory, store, randomInt)
      if (!drawn) {
        store.release(config.campaignId, phoneNormalized)
        return replyError(409, WHEEL_ERRORS.exhausted)
      }

      const spunDate = now()
      const validDays = drawn.prize.validDays ?? config.validDays
      const expiresDate = new Date(spunDate.getTime() + validDays * 86_400_000)

      record = {
        campaignId: config.campaignId,
        phoneNormalized,
        phoneDisplay,
        name,
        categoryId: requestedCategory.id,
        categoryLabel: requestedCategory.label,
        code: generatePrizeCode(config.codePrefix, store, randomInt),
        prizeId: drawn.prize.id,
        shortLabel: drawn.prize.shortLabel,
        title: drawn.prize.title,
        description: drawn.prize.description,
        spunAt: spunDate.toISOString(),
        expiresAt: expiresDate.toISOString(),
        utm_source: opt(body.utm_source, 50),
        utm_medium: opt(body.utm_medium, 50),
        utm_campaign: opt(body.utm_campaign, 100),
      }

      await store.save(record)
    } catch (err) {
      store.release(config.campaignId, phoneNormalized)
      console.error(`[wheel] не удалось сохранить розыгрыш (${name}): ${(err as Error).message}`)
      return replyError(500, WHEEL_ERRORS.storage)
    }

    // Копия выигрыша в CRM (/admin/leads) — параллельно и без ожидания: недоступность CRM не влияет на ответ клиенту
    if (deps.sendToCrm) {
      void deps
        .sendToCrm({
          name: record.name,
          phone: record.phoneDisplay,
          service: requestedCategory.bookingService,
          time: 'Колесо фортуны',
          contact_method: 'Колесо фортуны',
          promo: `Колесо: ${record.title} (${record.code})`.slice(0, 100),
          utm_source: record.utm_source,
          utm_medium: record.utm_medium,
          utm_campaign: record.utm_campaign,
        })
        .catch(() => {})
    }

    // Приз уже надёжно сохранён; отправляем уведомление персоналу (Telegram + почта)
    try {
      const delivery = await withTimeout(notify(formatWheelSpin(record)), WHEEL_NOTIFY_TIMEOUT_MS, 'notify')
      if (!delivered(delivery)) {
        console.error(`[wheel] уведомление не доставлено ни по одному каналу (${record.name}, код ${record.code})`)
      }
    } catch (err) {
      console.error(`[wheel] ошибка уведомления (${record.name}, код ${record.code}): ${(err as Error).message}`)
    }

    return replySuccess(false, toPublicSpin(record, config))
  })

  return router
}
