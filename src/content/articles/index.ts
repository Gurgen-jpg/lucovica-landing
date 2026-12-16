import { ELECTRO_ARTICLES } from './electro.ts'
import { LASER_ARTICLES } from './laser.ts'
import { SUGARING_ARTICLES } from './sugaring.ts'
import { ARTICLE_CATEGORIES, ARTICLE_CATEGORY_ORDER, ARTICLES_PUBLISHED, type Article, type ArticleCategory } from './types.ts'

export { ARTICLE_CATEGORIES, ARTICLE_CATEGORY_ORDER, ARTICLES_PUBLISHED }
export type { Article, ArticleCategory, ArticleCategoryMeta, ArticleSection } from './types.ts'

export const ARTICLES: readonly Article[] = [...LASER_ARTICLES, ...SUGARING_ARTICLES, ...ELECTRO_ARTICLES]

export const ARTICLES_BY_ID: ReadonlyMap<string, Article> = new Map(ARTICLES.map((a) => [a.id, a]))

export const ARTICLES_BY_CATEGORY: Record<ArticleCategory, readonly Article[]> = {
  laser: LASER_ARTICLES,
  sugaring: SUGARING_ARTICLES,
  electro: ELECTRO_ARTICLES,
}

export function articlePath(id: string): string {
  return `/article/${id}`
}
