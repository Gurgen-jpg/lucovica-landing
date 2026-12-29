import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const SAMPLES = [
  {
    id: 'laser-skolko-procedur',
    category: 'Лазерная эпиляция',
    author: 'Татьяна',
    service: 'Лазерная эпиляция — Девушки',
    serviceHref: '/laser-epil',
  },
  {
    id: 'sugaring-dlina-volos',
    category: 'Шугаринг',
    author: 'Екатерина',
    service: 'Шугаринг — Девушки',
    serviceHref: '/sugaring',
  },
  {
    id: 'electro-ili-lazer',
    category: 'Электроэпиляция',
    author: 'Екатерина',
    service: 'Электроэпиляция',
    serviceHref: '/electro-epil',
  },
] as const

test.describe('раздел статей /article и /article/{id}', () => {
  test('/article открывается, переключает вкладки по 20 статей и проходит axe', async ({ page, request }) => {
    const res = await page.goto('/article')
    expect(res?.status()).toBe(200)
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('#articles-panel-laser .art-card')).toHaveCount(20)

    await page.getByRole('tab', { name: /Шугаринг/ }).click()
    await expect(page.locator('#articles-panel-sugaring')).toBeVisible()
    await expect(page.locator('#articles-panel-sugaring .art-card')).toHaveCount(20)

    await page.getByRole('tab', { name: /Электро/ }).click()
    await expect(page.locator('#articles-panel-electro')).toBeVisible()
    await expect(page.locator('#articles-panel-electro .art-card')).toHaveCount(30)

    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])

    const sitemap = await (await request.get('/sitemap.xml')).text()
    expect(sitemap).toContain('https://lucovica.ru/article</loc>')
    for (const s of SAMPLES) {
      expect(sitemap).toContain(`https://lucovica.ru/article/${s.id}</loc>`)
    }
  })

  test('без JS на /article видны все 70 карточек', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false })
    const page = await ctx.newPage()
    await page.goto('/article')
    await expect(page.locator('.art-card:visible')).toHaveCount(70)
    await ctx.close()
  })

  for (const s of SAMPLES) {
    test(`/article/${s.id}: разметка, JSON-LD, запись и axe`, async ({ page }) => {
      const res = await page.goto(`/article/${s.id}`)
      expect(res?.status()).toBe(200)
      await expect(page.locator('h1')).toHaveCount(1)
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://lucovica.ru/article/${s.id}`)
      await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article')

      const ld = await page.$$eval('script[type="application/ld+json"]', (els) => els.map((e) => JSON.parse(e.textContent!)))
      expect(ld.map((d) => d['@type'])).toEqual(['BeautySalon', 'Article', 'BreadcrumbList', 'FAQPage'])
      expect(ld[1].author['@type']).toBe('Person')
      expect(ld[1].author.name).toBe(s.author)

      const authorBox = page.locator('.art-author')
      await expect(authorBox).toContainText(s.author)
      await expect(authorBox.locator('img')).toBeVisible()

      const inlineCta = page.locator('.art-inline-cta')
      await expect(inlineCta).toContainText('Ростове-на-Дону')
      await expect(inlineCta.locator('[data-booking]')).toHaveAttribute('data-goal', 'article_inline_cta_click')
      await expect(inlineCta.locator('[data-goal="article_telegram_click"]')).toBeVisible()

      const cta = page.locator('.art-cta')
      await expect(cta).toContainText('Ростов-на-Дону')
      await expect(cta.locator('[data-booking]')).toHaveAttribute('data-service', s.service)
      await expect(cta.locator('[data-booking]')).toHaveAttribute('data-goal', 'article_cta_click')
      await expect(cta.locator('[data-goal="article_telegram_click"]')).toBeVisible()
      await expect(cta.locator(`a[href="${s.serviceHref}"]`)).toBeVisible()
      await expect(page.locator('.art-related .art-card')).toHaveCount(4)

      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
    })
  }

  test('несуществующая статья /article/unknown возвращает 404', async ({ page }) => {
    const res = await page.goto('/article/unknown-slug-404')
    expect(res?.status()).toBe(404)
  })

  test('/llms.txt доступен в UTF-8 и содержит статьи', async ({ request }) => {
    const res = await request.get('/llms.txt')
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toMatch(/text\/plain.*utf-8/i)
    const body = await res.text()
    expect(body).toContain('# LUCOVICA')
    expect(body).toContain('https://lucovica.ru/article/laser-skolko-procedur')
    expect(body).toContain('https://lucovica.ru/article/electro-metody-i-igly')
  })

  test('страница /electro-epil ссылается на 6 популярных статей раздела', async ({ page }) => {
    await page.goto('/electro-epil')
    const block = page.locator('.art-related')
    await expect(block.locator('.art-card')).toHaveCount(6)
    await expect(block.locator('a[href="/article/electro-pochemu-rastut-volosy"]')).toBeVisible()
    await expect(block.locator('a[href="/article#electro"]')).toBeVisible()
  })

  test('нет горизонтальной прокрутки на 360px на /article и статье', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    for (const url of ['/article', '/article/laser-skolko-procedur']) {
      await page.goto(url)
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), url).toBe(false)
    }
  })
})
