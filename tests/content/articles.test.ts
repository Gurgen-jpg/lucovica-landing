import { existsSync } from 'node:fs'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { fileForPath, loadPages } from '../../scripts/build.ts'
import { createApp } from '../../server/app.ts'
import { ARTICLES, ARTICLES_BY_CATEGORY, ARTICLES_BY_ID, articlePath } from '../../src/content/articles/index.ts'
import { pages as articlePages } from '../../src/pages/articles.ts'

describe('статьи об эпиляции (20 × 3)', () => {
  it('содержит ровно 60 статей: по 20 для лазера, шугаринга и электроэпиляции', () => {
    expect(ARTICLES).toHaveLength(60)
    expect(ARTICLES_BY_CATEGORY.laser).toHaveLength(20)
    expect(ARTICLES_BY_CATEGORY.sugaring).toHaveLength(20)
    expect(ARTICLES_BY_CATEGORY.electro).toHaveLength(20)
  })

  it('все id уникальны, в формате латинских слагов и без коллизий путей', () => {
    expect(ARTICLES_BY_ID.size).toBe(ARTICLES.length)
    for (const a of ARTICLES) {
      expect(a.id).toMatch(/^[a-z0-9-]+$/)
      expect(fileForPath(articlePath(a.id))).toBe(`article/${a.id}.html`)
    }
    expect(fileForPath('/article')).toBe('article.html')
  })

  it('у каждой статьи заполнены обязательные поля и валидные relatedIds', () => {
    for (const a of ARTICLES) {
      expect(a.title.trim().length).toBeGreaterThan(15)
      expect(a.description.trim().length).toBeGreaterThan(50)
      expect(a.shortAnswer.trim().length).toBeGreaterThan(40)
      expect(a.readMinutes).toBeGreaterThanOrEqual(2)
      expect(a.sections.length).toBeGreaterThanOrEqual(2)
      for (const s of a.sections) {
        expect(s.heading.trim().length).toBeGreaterThan(3)
        expect(s.paragraphs.length).toBeGreaterThanOrEqual(1)
      }
      expect(a.relatedIds.length).toBeGreaterThanOrEqual(3)
      for (const rel of a.relatedIds) {
        expect(rel, `${a.id} не должна ссылаться сама на себя`).not.toBe(a.id)
        expect(ARTICLES_BY_ID.has(rel), `${a.id} → несуществующий relatedId ${rel}`).toBe(true)
      }
    }
  })

  it('модуль src/pages/articles.ts генерирует индекс /article и все 60 маршрутов /article/{id}', async () => {
    expect(articlePages).toHaveLength(61)
    expect(articlePages[0]?.path).toBe('/article')
    expect(articlePages[0]?.sitemap?.priority).toBe(0.8)

    const all = await loadPages()
    const paths = new Set(all.map((p) => p.path))
    expect(paths.has('/article')).toBe(true)
    for (const a of ARTICLES) {
      expect(paths.has(`/article/${a.id}`)).toBe(true)
    }

    // Проверяем рендер и JSON-LD на образце статьи
    const sample = articlePages[1]!
    const htmlOut = sample.render({ path: sample.path, assets: { css: [], js: [], preload: [] }, images: {} }).value
    expect(htmlOut).toContain('<h1')
    expect(htmlOut).toContain('Короткий ответ')
    expect(htmlOut).toContain('Похожие')
    const types = (sample.meta.jsonLd ?? []).map((d) => (d as { '@type'?: string })['@type'])
    expect(types).toEqual(['BeautySalon', 'Article', 'BreadcrumbList', 'FAQPage'])
    const artLd = (sample.meta.jsonLd ?? [])[1] as { author?: { '@type'?: string; name?: string } }
    expect(artLd.author?.['@type']).toBe('Person')
    expect(artLd.author?.name).toBe('Татьяна')
  })

  it('собранный dist/ отдаёт /article, все 60 /article/{id}, /llms.txt, 404 на неизвестный id и sitemap.xml', async () => {
    if (!existsSync('dist/routes.json')) return
    const app = createApp({ distDir: 'dist' })

    const idx = await request(app).get('/article')
    expect(idx.status).toBe(200)
    expect(idx.text).toContain('Вопросы и')

    for (const a of ARTICLES) {
      const res = await request(app).get(articlePath(a.id))
      expect(res.status, a.id).toBe(200)
      expect(res.text, a.id).toContain(a.title)
    }

    const redirect = await request(app).get('/article/laser-skolko-procedur/')
    expect(redirect.status).toBe(301)
    expect(redirect.headers.location).toBe('/article/laser-skolko-procedur')

    const missing = await request(app).get('/article/non-existent-id')
    expect(missing.status).toBe(404)

    const sitemap = await request(app).get('/sitemap.xml')
    expect(sitemap.status).toBe(200)
    expect(sitemap.text).toContain('https://lucovica.ru/article</loc>')
    expect(sitemap.text).toContain('https://lucovica.ru/article/electro-metody-i-igly</loc>')

    const llms = await request(app).get('/llms.txt')
    expect(llms.status).toBe(200)
    expect(llms.headers['content-type']).toMatch(/text\/plain.*utf-8/i)
    expect(llms.text).toContain('# LUCOVICA')
    expect(llms.text).toContain('Екатерина')
    expect(llms.text).toContain('Татьяна')
    for (const a of ARTICLES) {
      expect(llms.text, a.id).toContain(`https://lucovica.ru/article/${a.id}`)
    }
  })
})
