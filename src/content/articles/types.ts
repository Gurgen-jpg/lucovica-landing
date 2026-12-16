import type { BookingService, PriceGroup } from '../services.ts'

export type ArticleCategory = 'laser' | 'sugaring' | 'electro'

export interface ArticleCategoryMeta {
  key: ArticleCategory
  label: string
  shortLabel: string
  description: string
  priceGroup: PriceGroup
  serviceHref: string
  serviceName: string
  bookingService: BookingService
  goalPrefix: string
  /** Имя мастера из src/content/masters.ts, проверившего статьи раздела */
  authorName: string
  /** Уточнённая специализация мастера для подписи и Person.jobTitle */
  authorJobTitle: string
}

export const ARTICLE_CATEGORIES: Record<ArticleCategory, ArticleCategoryMeta> = {
  laser: {
    key: 'laser',
    label: 'Лазерная эпиляция',
    shortLabel: 'Лазер',
    description: 'Курс, подготовка, ощущения, противопоказания, загар и уход после диодного лазера.',
    priceGroup: 'laser',
    serviceHref: '/laser-epil',
    serviceName: 'Лазерная эпиляция',
    bookingService: 'Лазерная эпиляция — Девушки',
    goalPrefix: 'laser_epil',
    authorName: 'Татьяна',
    authorJobTitle: 'Ведущий мастер лазерной эпиляции',
  },
  sugaring: {
    key: 'sugaring',
    label: 'Шугаринг',
    shortLabel: 'Шугаринг',
    description: 'Длина волос, подготовка, вросшие волосы, первый визит и деликатные зоны.',
    priceGroup: 'sugaring',
    serviceHref: '/sugaring',
    serviceName: 'Шугаринг',
    bookingService: 'Шугаринг — Девушки',
    goalPrefix: 'sugaring',
    authorName: 'Екатерина',
    authorJobTitle: 'Основатель студии LUCOVICA, мастер шугаринга, лазера и электроэпиляции',
  },
  electro: {
    key: 'electro',
    label: 'Электроэпиляция',
    shortLabel: 'Электро',
    description: 'Принцип работы, сроки курса, светлые и седые волосы, заживление кожи и уход.',
    priceGroup: 'electro',
    serviceHref: '/electro-epil',
    serviceName: 'Электроэпиляция',
    bookingService: 'Электроэпиляция',
    goalPrefix: 'electro_epil',
    authorName: 'Екатерина',
    authorJobTitle: 'Основатель студии LUCOVICA, мастер электроэпиляции, лазера и шугаринга',
  },
}

export const ARTICLE_CATEGORY_ORDER: readonly ArticleCategory[] = ['laser', 'sugaring', 'electro']

export interface ArticleSection {
  heading: string
  paragraphs: readonly string[]
  list?: readonly string[]
  note?: string
}

export interface Article {
  /** Уникальный слаг маршрута /article/{id} */
  id: string
  category: ArticleCategory
  /** Вопрос-заголовок (H1 статьи) */
  title: string
  /** SEO meta description (130–170 символов) */
  description: string
  /** Короткий прямой ответ (показывается вверху статьи и в JSON-LD FAQPage) */
  shortAnswer: string
  /** Оценка времени чтения в минутах */
  readMinutes: number
  /** Структурированное содержание статьи */
  sections: readonly ArticleSection[]
  /** Ссылки на 3–4 связанные статьи по их id */
  relatedIds: readonly string[]
}

export const ARTICLES_PUBLISHED = '2026-12-17'
