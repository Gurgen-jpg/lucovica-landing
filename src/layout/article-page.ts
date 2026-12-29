// Шаблоны раздела статей: индекс /article и отдельные страницы /article/{id}.
import {
  ARTICLE_CATEGORIES,
  ARTICLE_CATEGORY_ORDER,
  ARTICLES,
  ARTICLES_BY_CATEGORY,
  ARTICLES_BY_ID,
  ARTICLES_PUBLISHED,
  articlePath,
  type Article,
} from '../content/articles/index.ts'
import { MASTERS } from '../content/masters.ts'
import { electroMinSessionMinutes, minPrice } from '../content/services.ts'
import { links, site } from '../content/site.ts'
import { badge } from '../ds/primitives/badge/badge.ts'
import { photo } from '../ds/primitives/photo/photo.ts'
import { titleWithAccent } from '../ds/primitives/section-header/section-header.ts'
import { tabs } from '../ds/primitives/tabs/tabs.ts'
import { formatPrice } from '../lib/format.ts'
import { html, type SafeHtml } from '../lib/html.ts'
import type { Page } from '../lib/page.ts'
import { article as articleSchema, beautySalon, breadcrumbs, faqPage } from '../lib/schema.ts'
import { yearsLabel } from '../sections/home/masters.ts'
import { bookingButton } from './booking.ts'
import { sitePage } from './site.ts'

export function articleCard(item: Article, index?: number): SafeHtml {
  const cat = ARTICLE_CATEGORIES[item.category]
  const num = index !== undefined ? String(index + 1).padStart(2, '0') : null
  return html`<li class="art-card">
<a class="art-card__link" href="${articlePath(item.id)}">
<span class="art-card__meta">
${num ? html`<span class="art-card__num" aria-hidden="true">${num}</span>` : html`<span class="art-card__cat">${cat.shortLabel}</span>`}
<span class="art-card__time">~${item.readMinutes} мин</span>
</span>
<span class="art-card__title">${item.title}</span>
<span class="art-card__excerpt">${item.shortAnswer}</span>
<span class="art-card__more" aria-hidden="true">Читать ответ →</span>
</a>
</li>`
}

export function articlesIndexPage(): Page {
  const title = 'Вопросы и статьи об эпиляции — LUCOVICA'
  const description = `${ARTICLES.length} подробных ответов мастеров студии LUCOVICA на популярные вопросы о лазерной эпиляции, шугаринге и электроэпиляции: подготовка, уход, противопоказания и курс.`

  return {
    path: '/article',
    meta: {
      title,
      description,
      og: { title, description, type: 'website' },
      jsonLd: [
        beautySalon(),
        breadcrumbs([
          { name: 'Главная', path: '/' },
          { name: 'Статьи', path: '/article' },
        ]),
      ],
    },
    sitemap: { priority: 0.8, changefreq: 'weekly' },
    render: () =>
      sitePage(html`<div class="svc-crumbs ds-container">
<nav aria-label="Хлебные крошки"><ol role="list"><li><a href="/">Главная</a></li><li aria-current="page">Статьи</li></ol></nav>
<a class="svc-crumbs__back" href="/">← На главную</a>
</div>
<section class="art-index-hero ds-container" aria-labelledby="art-index-title">
<p class="ds-overline">База знаний · ${ARTICLES.length} статей</p>
<h1 class="ds-h1 art-index-hero__title" id="art-index-title">${titleWithAccent('Вопросы и статьи об эпиляции', 'статьи')}</h1>
<p class="ds-lead">Собрали самые частые вопросы гостей о диодном лазере, шугаринге и электроэпиляции — спокойно, честно и без мифов. На каждый вопрос есть отдельная подробная статья.</p>
</section>
<section class="art-index-list ds-container" aria-labelledby="art-index-list-title">
<h2 class="ds-sr-only" id="art-index-list-title">Статьи по направлениям</h2>
${tabs({
  id: 'articles',
  label: 'Направления эпиляции',
  tabs: ARTICLE_CATEGORY_ORDER.map((key) => {
    const cat = ARTICLE_CATEGORIES[key]
    const list = ARTICLES_BY_CATEGORY[key]
    return {
      key,
      label: `${cat.shortLabel} · ${list.length}`,
      hash: key,
      panel: html`<div class="art-group-head">
<p class="ds-body">${cat.description}</p>
<a class="art-group-head__service" href="${cat.serviceHref}">Страница услуги: ${cat.serviceName} →</a>
</div>
<ol class="art-grid" role="list">${list.map((item, i) => articleCard(item, i))}</ol>`,
    }
  }),
})}
</section>
<section class="svc-section ds-inverse" aria-labelledby="art-index-cta-title">
<div class="ds-container svc-section__inner art-cta-banner">
<div class="art-cta-banner__text">
<p class="ds-overline">Бесплатная консультация</p>
<h2 class="ds-h2" id="art-index-cta-title">${titleWithAccent('Не нашли свой вопрос?', 'вопрос?')}</h2>
<p class="ds-lead">Напишите нам или запишитесь на бесплатную консультацию в студии — мастер оценит тип кожи и волос и поможет выбрать подходящий метод.</p>
</div>
<div class="art-cta-banner__actions">
${bookingButton({ label: 'Записаться онлайн', variant: 'inverse', goal: 'article_index_cta_click' })}
<a class="ds-button" data-variant="champagne" data-size="3" href="${links.telegram}" target="_blank" rel="noopener noreferrer" data-goal="article_telegram_click">Написать в Telegram</a>
</div>
</div>
</section>`),
  }
}

export function articleDetailPage(item: Article): Page {
  const cat = ARTICLE_CATEGORIES[item.category]
  const path = articlePath(item.id)
  const title = `${item.title} — LUCOVICA`
  const fromPrice = formatPrice(minPrice(cat.priceGroup))
  const priceLine =
    item.category === 'electro'
      ? `Тестовый или короткий сеанс от ${fromPrice} ₽ (${electroMinSessionMinutes()}, далее 40–45 ₽/мин)`
      : `Процедуры от ${fromPrice} ₽`
  const author = MASTERS.find((m) => m.name === cat.authorName) ?? MASTERS[0]!
  const authorExp = yearsLabel(author.years)
  const related = item.relatedIds
    .map((id) => ARTICLES_BY_ID.get(id))
    .filter((a): a is Article => a !== undefined)

  const inlineCta = html`<aside class="art-inline-cta" aria-label="Запись в студию ${site.name}">
<div class="art-inline-cta__text">
<p class="ds-overline">${cat.label} в Ростове-на-Дону · ${site.name}</p>
<p class="ds-body">${priceLine} · ${site.address.short} · бесплатная консультация перед первым визитом.</p>
</div>
<div class="art-inline-cta__actions">
${bookingButton({ label: 'Записаться', service: cat.bookingService, goal: 'article_inline_cta_click', size: 2 })}
<a class="ds-button" data-variant="outline" data-size="2" href="${links.telegram}" target="_blank" rel="noopener noreferrer" data-goal="article_telegram_click">Спросить в Telegram</a>
</div>
</aside>`

  return {
    path,
    meta: {
      title,
      description: item.description,
      og: { title, description: item.description, type: 'article' },
      jsonLd: [
        beautySalon(),
        articleSchema({
          headline: item.title,
          description: item.description,
          path,
          section: cat.label,
          datePublished: ARTICLES_PUBLISHED,
          author: {
            name: author.name,
            jobTitle: cat.authorJobTitle,
            description: `Стаж ${authorExp} в студии эпиляции ${site.name}`,
          },
        }),
        breadcrumbs([
          { name: 'Главная', path: '/' },
          { name: 'Статьи', path: '/article' },
          { name: cat.label, path: `/article#${cat.key}` },
          { name: item.title, path },
        ]),
        faqPage([{ q: item.title, a: item.shortAnswer }]),
      ],
    },
    sitemap: { priority: 0.7, changefreq: 'monthly' },
    render: ({ images }) =>
      sitePage(html`<div class="svc-crumbs ds-container">
<nav aria-label="Хлебные крошки"><ol role="list"><li><a href="/">Главная</a></li><li><a href="/article">Статьи</a></li><li><a href="/article#${cat.key}">${cat.label}</a></li><li aria-current="page">${item.title}</li></ol></nav>
<a class="svc-crumbs__back" href="/article#${cat.key}">← Все статьи: ${cat.shortLabel}</a>
</div>
<article class="art-page ds-container">
<header class="art-head">
<div class="art-head__meta">
<a class="art-head__badge" href="/article#${cat.key}">${badge(cat.label, 'soft')}</a>
<span class="ds-small">Проверила ${author.name} · стаж ${authorExp}</span>
<span class="ds-small">Время чтения: ~${item.readMinutes} мин</span>
</div>
<h1 class="ds-h1 art-head__title">${item.title}</h1>
<div class="art-summary" role="note" aria-label="Короткий ответ">
<p class="ds-overline">Короткий ответ</p>
<p class="ds-lead">${item.shortAnswer}</p>
</div>
</header>
<div class="art-body">
${item.sections.map(
  (s, idx) => html`<section class="art-section">
<h2 class="ds-h3 art-section__title">${s.heading}</h2>
${s.paragraphs.map((p) => html`<p class="ds-body">${p}</p>`)}
${s.list?.length ? html`<ul class="art-list">${s.list.map((li) => html`<li>${li}</li>`)}</ul>` : null}
${s.note ? html`<p class="art-note ds-small">${s.note}</p>` : null}
</section>${idx === 0 && item.sections.length >= 2 ? inlineCta : null}`,
)}
</div>
<aside class="art-author" aria-label="Автор и экспертная проверка">
${images[author.photo] ? html`<div class="art-author__photo">${photo(images, { name: author.photo, alt: author.alt, ratio: '1/1', sizes: '80px' })}</div>` : null}
<div class="art-author__info">
<p class="ds-overline">Ответ проверил мастер</p>
<p class="art-author__name">${author.name} <span class="art-author__exp">· стаж ${authorExp}</span></p>
<p class="ds-small">${cat.authorJobTitle}. Рекомендации носят информационный характер; параметры процедуры и противопоказания уточняются на очной консультации.</p>
<a class="art-author__link" href="/#masters">О мастерах студии →</a>
</div>
</aside>
<aside class="art-cta ds-inverse" aria-labelledby="art-cta-title">
<div class="art-cta__text">
<p class="ds-overline">${cat.label} в Ростове-на-Дону · ${site.name}</p>
<h2 class="ds-h2" id="art-cta-title">${titleWithAccent('Подберём метод и параметры на консультации', 'на консультации')}</h2>
<p class="ds-small">${priceLine} · бесплатная консультация · ${site.address.city}, ${site.address.short}, ${site.hours.label.toLowerCase()}.</p>
</div>
<div class="art-cta__actions">
${bookingButton({ label: 'Записаться онлайн', service: cat.bookingService, goal: 'article_cta_click', variant: 'inverse' })}
<a class="ds-button" data-variant="champagne" data-size="3" href="${links.telegram}" target="_blank" rel="noopener noreferrer" data-goal="article_telegram_click">Написать в Telegram</a>
</div>
<a class="art-cta__service" href="${cat.serviceHref}">Подробнее об услуге: ${cat.serviceName} →</a>
</aside>
</article>
${related.length
  ? html`<section class="art-related ds-container" aria-labelledby="art-related-title">
<div class="art-related__head">
<h2 class="ds-h2" id="art-related-title">${titleWithAccent('Похожие вопросы', 'вопросы')}</h2>
<a class="art-related__all" href="/article">Все ${ARTICLES.length} статей →</a>
</div>
<ul class="art-grid" role="list">${related.map((r) => articleCard(r))}</ul>
</section>`
  : null}`),
  }
}
