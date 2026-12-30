import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { leadRouter, parseLead } from '../../server/api/lead.ts'
import { createApp } from '../../server/app.ts'
import type { NotifyResult, StaffMessage } from '../../server/lib/notify/index.ts'
import { createRateLimiter } from '../../server/lib/rate-limit.ts'

let dist: string
let result: NotifyResult
const notify = vi.fn(async (_msg: StaffMessage) => result)

function app(limit = 100) {
  return createApp({
    distDir: dist,
    api: [leadRouter({ notify, distDir: dist, rateLimiter: createRateLimiter({ limit, windowMs: 60_000, cleanupMs: 0 }) })],
  })
}

const valid = { name: 'Анна', phone: '8 977 016-97-75', service: 'Шугаринг — Девушки' }

beforeAll(() => {
  dist = mkdtempSync(join(tmpdir(), 'lv-lead-'))
  mkdirSync(join(dist, 'assets'))
  writeFileSync(join(dist, 'assets.json'), JSON.stringify({ css: ['/assets/site-ABC.css'], js: [], preload: [] }))
  writeFileSync(join(dist, 'routes.json'), '{}')
})

afterAll(() => rmSync(dist, { recursive: true, force: true }))

beforeEach(() => {
  result = { email: true, telegram: true }
  notify.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('POST /api/lead', () => {
  it('200 при успехе, телефон нормализован, значения по умолчанию', async () => {
    const res = await request(app()).post('/api/lead').send({ name: ' Анна ', phone: '8 977 016 97 75' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
    const msg = notify.mock.calls[0]![0]
    expect(msg.telegram).toContain('+7 (977) 016-97-75')
    expect(msg.telegram).toContain('<b>Услуга:</b> Не указана')
    expect(msg.telegram).toContain('<b>Время:</b> Не указано')
    expect(msg.telegram).toContain('<b>Связь:</b> Звонок')
  })

  it('ник в мессенджере попадает в уведомление, при звонке — отбрасывается', async () => {
    await request(app()).post('/api/lead').send({ ...valid, contact_method: 'Telegram', messenger: ' @anna_lv ' })
    expect(notify.mock.calls[0]![0].telegram).toContain('Telegram — <a href="https://t.me/anna_lv">@anna_lv</a>')
    expect(parseLead({ ...valid, contact_method: 'Звонок', messenger: '@anna_lv' }).messenger).toBeUndefined()
    expect(parseLead({ ...valid }).messenger).toBeUndefined()
  })

  it('200, если доставлен хотя бы один канал', async () => {
    result = { email: false, telegram: true }
    const res = await request(app()).post('/api/lead').send(valid)
    expect(res.status).toBe(200)
  })

  it('500, если не доставлен ни один канал', async () => {
    result = { email: false, telegram: false }
    const res = await request(app()).post('/api/lead').send(valid)
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ ok: false, error: 'Не удалось отправить заявку.' })
  })

  it('422 без имени и с телефоном «123», уведомления не отправляются', async () => {
    for (const body of [{ phone: valid.phone }, { name: '   ', phone: valid.phone }, { name: 'Анна', phone: '123' }]) {
      const res = await request(app()).post('/api/lead').send(body)
      expect(res.status).toBe(422)
      expect(res.body).toEqual({ ok: false, error: 'Укажите имя и телефон.' })
    }
    expect(notify).not.toHaveBeenCalled()
  })

  it('400 на битый JSON', async () => {
    const res = await request(app()).post('/api/lead').set('Content-Type', 'application/json').send('{"name":')
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ ok: false, error: 'Ошибка запроса. Попробуйте ещё раз.' })
  })

  it('413 на тело больше 32 КБ', async () => {
    const res = await request(app())
      .post('/api/lead')
      .send({ ...valid, name: 'x'.repeat(33 * 1024) })
    expect(res.status).toBe(413)
    expect(res.body.ok).toBe(false)
  })

  it('honeypot: 200 без уведомлений', async () => {
    const res = await request(app()).post('/api/lead').send({ ...valid, _hp: 'x' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
    expect(notify).not.toHaveBeenCalled()
  })

  it('429 на 6-й запрос за минуту с одного IP', async () => {
    const a = app(5)
    for (let i = 0; i < 5; i++) expect((await request(a).post('/api/lead').send(valid)).status).toBe(200)
    const res = await request(a).post('/api/lead').send(valid)
    expect(res.status).toBe(429)
    expect(res.body).toEqual({ ok: false, error: 'Слишком много запросов. Попробуйте через минуту.' })
    // Другой клиент за прокси не затронут
    expect((await request(a).post('/api/lead').set('X-Forwarded-For', '10.0.0.2').send(valid)).status).toBe(200)
  })

  it('form-POST без JS — HTML-страница результата', async () => {
    const res = await request(app())
      .post('/api/lead')
      .type('form')
      .set('Accept', 'text/html,application/xhtml+xml')
      .send({ ...valid, name: '<b>Анна</b>' })
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/text\/html/)
    expect(res.text).toContain('Заявка принята!')
    expect(res.text).toContain('href="/"')
    expect(res.text).toContain('<link rel="stylesheet" href="/assets/site-ABC.css">')
    expect(res.text).toContain('noindex')
    expect(notify.mock.calls[0]![0].telegram).toContain('&lt;b&gt;Анна&lt;/b&gt;')
  })

  it('form-POST с ошибкой — HTML со статусом 422', async () => {
    const res = await request(app()).post('/api/lead').type('form').set('Accept', 'text/html').send({ name: 'Анна', phone: '1' })
    expect(res.status).toBe(422)
    expect(res.text).toContain('Укажите имя и телефон.')
    expect(res.text).toContain('href="/"')
  })
})

describe('parseLead', () => {
  it('обрезает строки по длине из спеки', () => {
    const lead = parseLead({ name: 'a'.repeat(200), phone: '1'.repeat(50), service: 's'.repeat(200), utm_campaign: 'c'.repeat(200) })
    expect(lead.name).toHaveLength(100)
    expect(lead.phone).toHaveLength(30)
    expect(lead.service).toHaveLength(100)
    expect(lead.utm_campaign).toHaveLength(100)
    expect(lead.promo).toBeUndefined()
  })
})

describe('копия заявки в CRM', () => {
  function appWith(sendToCrm: (l: unknown) => Promise<boolean>) {
    return createApp({ distDir: dist, api: [leadRouter({ notify, distDir: dist, sendToCrm, rateLimiter: createRateLimiter({ limit: 100, windowMs: 60_000, cleanupMs: 0 }) })] })
  }

  it('заявка уходит в CRM с нормализованным телефоном и UTM', async () => {
    const send = vi.fn(async () => true)
    const res = await request(appWith(send)).post('/api/lead').send({ ...valid, utm_source: 'yandex', holdToken: 'hold_x' })
    expect(res.status).toBe(200)
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ name: 'Анна', phone: '+7 (977) 016-97-75', utm_source: 'yandex', holdToken: 'hold_x' }))
  })

  it('CRM упала — клиент всё равно получает 200, персонал — уведомление', async () => {
    const res = await request(appWith(async () => Promise.reject(new Error('ECONNREFUSED')))).post('/api/lead').send(valid)
    expect(res.status).toBe(200)
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('crmSender: таймаут и ошибки не бросают исключение', async () => {
    const { crmSender } = await import('../../server/lib/crm.ts')
    const slow = crmSender({ url: 'http://crm.test', token: 't', timeoutMs: 10, fetch: (async (_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted'))))) as never })
    await expect(slow({ ...parseLead(valid) })).resolves.toBe(false)
    const calls: unknown[] = []
    const ok = crmSender({ url: 'http://crm.test', token: 'secret', fetch: (async (u: string, init: RequestInit) => (calls.push([u, init.headers]), new Response('{}', { status: 201 }))) as never })
    await expect(ok({ ...parseLead(valid) })).resolves.toBe(true)
    expect(calls[0]).toEqual(['http://crm.test/api/public/leads', { 'Content-Type': 'application/json', Authorization: 'Bearer secret' }])
    expect(await crmSender(null)(parseLead(valid))).toBe(false)
  })
})
