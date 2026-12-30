import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { wheelRouter } from '../../server/api/wheel.ts'
import { createApp } from '../../server/app.ts'
import type { Notify, StaffMessage } from '../../server/lib/notify/index.ts'
import { createRateLimiter } from '../../server/lib/rate-limit.ts'
import { createFileWheelStore, createMemoryWheelStore } from '../../server/lib/wheel-store.ts'
import { wheelConfig, type WheelConfig } from '../../src/content/wheel.ts'

const testConfig = (overrides: Partial<WheelConfig> = {}): WheelConfig => ({
  ...wheelConfig,
  campaignId: 'test-2026',
  validDays: 30,
  codePrefix: 'LV',
  defaultCategory: 'electro',
  categories: [
    {
      id: 'electro',
      shortLabel: 'Электро',
      label: 'Электроэпиляция',
      note: 'Скидки на электроэпиляцию',
      bookingService: 'Электроэпиляция',
      prizes: [
        { id: 'e1', shortLabel: 'Скидка\n10%', title: 'Скидка 10% на электро', description: 'Описание e1', weight: 70, tone: 'onyx' },
        { id: 'e2', shortLabel: 'Скидка\n25%', title: 'Скидка 25% на электро', description: 'Описание e2', weight: 30, limit: 1, tone: 'graphite', featured: true },
        { id: 'e3', shortLabel: 'Скрытый', title: 'Скрытый вес 0', description: 'Описание e3', weight: 0, tone: 'onyx' },
      ],
    },
    {
      id: 'laser',
      shortLabel: 'Лазер',
      label: 'Лазерная эпиляция',
      note: 'Скидки на лазер',
      bookingService: 'Лазерная эпиляция — Девушки',
      prizes: [
        { id: 'l1', shortLabel: 'Скидка\n15%', title: 'Скидка 15% на лазер', description: 'Описание l1', weight: 100, tone: 'onyx' },
      ],
    },
    {
      id: 'sugaring',
      shortLabel: 'Шугаринг',
      label: 'Шугаринг',
      note: 'Скидки на шугаринг',
      bookingService: 'Шугаринг — Девушки',
      prizes: [
        { id: 's1', shortLabel: 'Скидка\n20%', title: 'Скидка 20% на шугаринг', description: 'Описание s1', weight: 100, tone: 'onyx' },
      ],
    },
  ],
  ...overrides,
})

const validBody = {
  category: 'electro',
  name: 'Анна',
  phone: '+7 (977) 123-45-67',
  privacy_consent: true,
}

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('GET /api/wheel/config', () => {
  it('отдаёт категории и их сектора без весов и лимитов', async () => {
    const app = createApp({ api: [wheelRouter({ config: testConfig(), store: createMemoryWheelStore() })] })
    const res = await request(app).get('/api/wheel/config').expect(200)
    expect(res.body.ok).toBe(true)
    expect(res.body.defaultCategory).toBe('electro')
    expect(res.body.categories).toHaveLength(3)
    expect(res.body.categories.map((c: { id: string }) => c.id)).toEqual(['electro', 'laser', 'sugaring'])
    for (const cat of res.body.categories) {
      expect(cat.prizes.length).toBeGreaterThan(0)
      for (const p of cat.prizes) {
        expect(p).not.toHaveProperty('weight')
        expect(p).not.toHaveProperty('limit')
      }
    }
  })
})

describe('POST /api/wheel/spin', () => {
  it('отклоняет неполные данные или неизвестную категорию с 422', async () => {
    const app = createApp({ api: [wheelRouter({ config: testConfig(), store: createMemoryWheelStore() })] })
    await request(app).post('/api/wheel/spin').send({ name: 'Анна', phone: '+7 (977) 123-45-67', privacy_consent: true }).expect(422)
    await request(app).post('/api/wheel/spin').send({ category: 'unknown', name: 'Анна', phone: '+7 (977) 123-45-67', privacy_consent: true }).expect(422)
    await request(app).post('/api/wheel/spin').send({ category: 'electro', name: '', phone: '+7 (977) 123-45-67', privacy_consent: true }).expect(422)
    await request(app).post('/api/wheel/spin').send({ category: 'electro', name: 'Анна', phone: '+7 (977) 12', privacy_consent: true }).expect(422)
    await request(app).post('/api/wheel/spin').send({ category: 'electro', name: 'Анна', phone: '+7 (977) 123-45-67', privacy_consent: false }).expect(422)
  })

  it('разыгрывает скидку строго в выбранной категории и соблюдает «1 номер = 1 игра» даже при смене категории', async () => {
    const sent: StaffMessage[] = []
    const notify: Notify = vi.fn(async (msg) => {
      sent.push(msg)
      return { email: true, telegram: true }
    })
    const store = createMemoryWheelStore()
    const app = createApp({
      api: [
        wheelRouter({
          config: testConfig(),
          store,
          notify,
          randomInt: () => 0,
          now: () => new Date('2026-12-29T10:00:00.000Z'),
        }),
      ],
    })

    const first = await request(app).post('/api/wheel/spin').send({ ...validBody, category: 'laser' }).expect(200)
    expect(first.body.ok).toBe(true)
    expect(first.body.alreadyPlayed).toBe(false)
    expect(first.body.spin.categoryId).toBe('laser')
    expect(first.body.spin.categoryLabel).toBe('Лазерная эпиляция')
    expect(first.body.spin.bookingService).toBe('Лазерная эпиляция — Девушки')
    expect(first.body.spin.prizeId).toBe('l1')
    expect(first.body.spin.code).toMatch(/^LV-[23456789A-HJ-NP-Z]{4}$/)
    expect(first.body.spin.expiresLabel).toBe('28.01.2027')
    expect(sent).toHaveLength(1)
    expect(sent[0]!.telegram).toContain('Лазерная эпиляция')

    for (const [category, phone] of [
      ['electro', '89771234567'],
      ['sugaring', '79771234567'],
      ['laser', '+7 977 123 45 67'],
    ] as const) {
      const repeat = await request(app)
        .post('/api/wheel/spin')
        .send({ category, name: 'Другое имя', phone, privacy_consent: true })
        .expect(200)
      expect(repeat.body.alreadyPlayed).toBe(true)
      expect(repeat.body.spin.code).toBe(first.body.spin.code)
      expect(repeat.body.spin.categoryId).toBe('laser')
      expect(repeat.body.spin.prizeId).toBe('l1')
    }

    expect(sent).toHaveLength(1)
    expect(store.list()).toHaveLength(1)
  })

  it('отправляет выигрыш в лиды CRM (sendToCrm), но не шлёт тестовые и повторные прокрутки', async () => {
    const sendToCrm = vi.fn(async () => true)
    const store = createMemoryWheelStore()
    const app = createApp({
      api: [
        wheelRouter({
          config: testConfig(),
          store,
          notify: async () => ({ email: true, telegram: true }),
          sendToCrm,
          randomInt: () => 0,
        }),
      ],
    })

    // Тестовый номер в CRM не уходит
    await request(app)
      .post('/api/wheel/spin')
      .send({ category: 'laser', name: 'Тест', phone: '+7 (999) 000-00-00', privacy_consent: true })
      .expect(200)
    expect(sendToCrm).not.toHaveBeenCalled()

    // Реальная прокрутка уходит в CRM с направлением и промокодом
    const first = await request(app)
      .post('/api/wheel/spin')
      .send({ ...validBody, category: 'laser', utm_source: 'vk' })
      .expect(200)
    expect(sendToCrm).toHaveBeenCalledTimes(1)
    expect(sendToCrm).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Анна',
        phone: '+7 (977) 123-45-67',
        service: 'Лазерная эпиляция — Девушки',
        time: 'Колесо фортуны',
        promo: `Колесо: Скидка 15% на лазер (${first.body.spin.code})`,
        utm_source: 'vk',
      }),
    )

    // Повторная попытка тем же номером не дублирует лид в CRM
    await request(app).post('/api/wheel/spin').send({ ...validBody, category: 'sugaring' }).expect(200)
    expect(sendToCrm).toHaveBeenCalledTimes(1)
  })

  it('тестовый номер +7 (999) 000-00-00 крутится неограниченно, не сохраняется и не шлёт уведомления', async () => {
    const notify: Notify = vi.fn(async () => ({ email: true, telegram: true }))
    const store = createMemoryWheelStore()
    const app = createApp({
      api: [wheelRouter({ config: testConfig(), store, notify })],
    })

    const r1 = await request(app)
      .post('/api/wheel/spin')
      .send({ category: 'electro', name: 'Тест', phone: '+7 (999) 000-00-00', privacy_consent: true })
      .expect(200)
    expect(r1.body.testMode).toBe(true)
    expect(r1.body.alreadyPlayed).toBe(false)
    expect(r1.body.spin.code).toMatch(/^TEST-[23456789A-HJ-NP-Z]{4}$/)

    const r2 = await request(app)
      .post('/api/wheel/spin')
      .send({ category: 'laser', name: 'Тест', phone: '89990000000', privacy_consent: true })
      .expect(200)
    expect(r2.body.testMode).toBe(true)
    expect(r2.body.alreadyPlayed).toBe(false)
    expect(r2.body.spin.categoryId).toBe('laser')

    expect(store.list()).toHaveLength(0)
    expect(notify).not.toHaveBeenCalled()
  })

  it('защищает от гонки при одновременных запросах с одним номером', async () => {
    const notify: Notify = vi.fn(async () => ({ email: true, telegram: true }))
    const dir = mkdtempSync(join(tmpdir(), 'wheel-race-'))
    tempDirs.push(dir)
    const store = createFileWheelStore(join(dir, 'spins.json'))
    const app = createApp({
      api: [wheelRouter({ config: testConfig(), store, notify, rateLimiter: createRateLimiter({ limit: 20, windowMs: 60_000 }) })],
    })

    const [a, b] = await Promise.all([
      request(app).post('/api/wheel/spin').send(validBody),
      request(app).post('/api/wheel/spin').send({ ...validBody, category: 'sugaring', phone: '89771234567' }),
    ])

    expect(store.list()).toHaveLength(1)
    expect(notify).toHaveBeenCalledTimes(1)
    expect([a.status, b.status].every((s) => s === 200 || s === 409)).toBe(true)
    expect([a.status, b.status]).toContain(200)
  })

  it('учитывает веса, лимиты и игнорирует weight = 0 внутри выбранной категории', async () => {
    const store = createMemoryWheelStore()
    const maxRandom = (_min: number, max: number) => max - 1
    const app = createApp({
      api: [wheelRouter({ config: testConfig(), store, notify: async () => ({ email: true, telegram: true }), randomInt: maxRandom })],
    })

    const r1 = await request(app)
      .post('/api/wheel/spin')
      .send({ category: 'electro', name: 'Ольга', phone: '+7 (977) 111-11-11', privacy_consent: true })
      .expect(200)
    expect(r1.body.spin.prizeId).toBe('e2')

    const r2 = await request(app)
      .post('/api/wheel/spin')
      .send({ category: 'electro', name: 'Мария', phone: '+7 (977) 222-22-22', privacy_consent: true })
      .expect(200)
    expect(r2.body.spin.prizeId).toBe('e1')
  })

  it('сохраняет историю и категорию на диск и помнит игроков после перезапуска', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wheel-persist-'))
    tempDirs.push(dir)
    const file = join(dir, 'nested', 'spins.json')
    const notify: Notify = vi.fn(async () => ({ email: true, telegram: true }))

    const app1 = createApp({ api: [wheelRouter({ config: testConfig(), store: createFileWheelStore(file), notify })] })
    const first = await request(app1).post('/api/wheel/spin').send({ ...validBody, category: 'sugaring' }).expect(200)
    expect(first.body.alreadyPlayed).toBe(false)

    const app2 = createApp({ api: [wheelRouter({ config: testConfig(), store: createFileWheelStore(file), notify })] })
    const second = await request(app2)
      .post('/api/wheel/spin')
      .send({ category: 'electro', name: 'Анна', phone: '89771234567', privacy_consent: true })
      .expect(200)
    expect(second.body.alreadyPlayed).toBe(true)
    expect(second.body.spin.code).toBe(first.body.spin.code)
    expect(second.body.spin.categoryId).toBe('sugaring')
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('ловушка для ботов _hp не сохраняет игру и не шлёт уведомление', async () => {
    const notify = vi.fn(async () => ({ email: true, telegram: true }))
    const store = createMemoryWheelStore()
    const app = createApp({ api: [wheelRouter({ config: testConfig(), store, notify })] })
    const res = await request(app).post('/api/wheel/spin').send({ ...validBody, _hp: 'bot' }).expect(200)
    expect(res.body.ok).toBe(true)
    expect(store.list()).toHaveLength(0)
    expect(notify).not.toHaveBeenCalled()
  })

  it('при отключённой акции новые игроки получают 403, а уже игравшие видят свой приз', async () => {
    const store = createMemoryWheelStore()
    const notify = vi.fn(async () => ({ email: true, telegram: true }))
    const activeApp = createApp({ api: [wheelRouter({ config: testConfig({ enabled: true }), store, notify })] })
    const first = await request(activeApp).post('/api/wheel/spin').send(validBody).expect(200)

    const closedApp = createApp({ api: [wheelRouter({ config: testConfig({ enabled: false }), store, notify })] })
    const repeat = await request(closedApp).post('/api/wheel/spin').send(validBody).expect(200)
    expect(repeat.body.alreadyPlayed).toBe(true)
    expect(repeat.body.spin.code).toBe(first.body.spin.code)

    await request(closedApp)
      .post('/api/wheel/spin')
      .send({ category: 'electro', name: 'Новый', phone: '+7 (977) 999-99-99', privacy_consent: true })
      .expect(403)
  })

  it('ограничивает частоту запросов (429) и отдаёт HTML без JS', async () => {
    const app = createApp({
      api: [
        wheelRouter({
          config: testConfig(),
          store: createMemoryWheelStore(),
          notify: async () => ({ email: true, telegram: true }),
          rateLimiter: createRateLimiter({ limit: 1, windowMs: 60_000 }),
        }),
      ],
    })

    const htmlRes = await request(app)
      .post('/api/wheel/spin')
      .set('Accept', 'text/html')
      .type('form')
      .send({ category: 'laser', name: 'Елена', phone: '+79775554433', privacy_consent: 'on' })
      .expect(200)
    expect(htmlRes.type).toMatch(/html/)
    expect(htmlRes.text).toContain('Ваша скидка готова')
    expect(htmlRes.text).toContain('Лазерная эпиляция')

    await request(app).post('/api/wheel/spin').send(validBody).expect(429)
  })
})
