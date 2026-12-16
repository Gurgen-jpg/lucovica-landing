import { ARTICLES } from '../content/articles/index.ts'
import { articleDetailPage, articlesIndexPage } from '../layout/article-page.ts'
import type { Page } from '../lib/page.ts'

export const pages: readonly Page[] = [
  articlesIndexPage(),
  ...ARTICLES.map((item) => articleDetailPage(item)),
]
