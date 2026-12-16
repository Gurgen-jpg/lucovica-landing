// Генератор /llms.txt — структурированная справка о студии и статьях для AI-агентов и LLM-поиска.
// Все контакты, мастера, цены и статьи берутся из единых источников в src/content/.
import { absoluteUrl } from '../config.ts'
import { ARTICLE_CATEGORIES, ARTICLE_CATEGORY_ORDER, ARTICLES, ARTICLES_BY_CATEGORY, articlePath } from '../content/articles/index.ts'
import { HYGIENE_STANDARDS, MASTERS, MASTERS_STATEMENT } from '../content/masters.ts'
import { CERTIFICATES, ELECTRO_MIN_SESSION, ELECTRO_PRICES, minPrice } from '../content/services.ts'
import { links, site } from '../content/site.ts'
import { formatPrice } from './format.ts'
import { yearsLabel } from '../sections/home/masters.ts'

export function llmsTxt(): string {
  const lines: string[] = []

  lines.push(`# ${site.name} — ${site.legalTagline}`)
  lines.push('')
  lines.push(
    `> Камерная студия эпиляции в центре ${site.address.cityGenitive} (работаем с ${site.foundedYear} года). ` +
      'Направления: диодная лазерная эпиляция с охлаждением, шугаринг, электроэпиляция. ' +
      'Работаем с женщинами, мужчинами и подростками. Бесплатная консультация перед первым визитом.',
  )
  lines.push('')
  lines.push('## Контакты и режим работы')
  lines.push('')
  lines.push(`- Адрес: ${site.address.city}, ${site.address.street}`)
  lines.push(`- Часы работы: ${site.hours.label}`)
  lines.push(`- Телефон / WhatsApp: ${site.phone.display}`)
  lines.push(`- Telegram: @${site.telegram.username} (${links.telegram})`)
  lines.push(`- Сайт: ${absoluteUrl('/')}`)
  lines.push(`- Яндекс Карты: ${links.yandexOrg}`)
  if (site.promo) {
    lines.push(`- Действующая акция: ${site.promo} — ${absoluteUrl('/promo')}`)
  }
  lines.push('')
  lines.push('## Основные страницы и ориентиры цен')
  lines.push('')
  lines.push(
    `- [Лазерная эпиляция (диодный лазер)](${absoluteUrl('/laser-epil')}): от ${formatPrice(minPrice('laser'))} ₽ за процедуру. ` +
      'Курс обычно 6–10 сеансов с интервалом 4–8 недель.',
  )
  lines.push(
    `- [Комплексы лазерной эпиляции](${absoluteUrl('/complex')}): от ${formatPrice(minPrice('complex'))} ₽ (выгоднее отдельных зон до 30 %).`,
  )
  lines.push(
    `- [Шугаринг](${absoluteUrl('/sugaring')}): от ${formatPrice(minPrice('sugaring'))} ₽ (включая направления для девушек, мужчин и юных леди с 12 лет).`,
  )
  lines.push(
    `- [Электроэпиляция](${absoluteUrl('/electro-epil')}): от ${formatPrice(ELECTRO_MIN_SESSION)} ₽ за сеанс, поминутная оплата — ` +
      `тело 40 ₽/мин, лицо 45 ₽/мин (${ELECTRO_PRICES.length} тарифных шагов). Работает с любым цветом волос, включая светлые и седые.`,
  )
  lines.push(
    `- [Подарочные сертификаты](${absoluteUrl('/cert')}): номиналы ${CERTIFICATES.map((c) => `${formatPrice(c.amount)} ₽`).join(', ')}.`,
  )
  lines.push(`- [Полный прайс-лист](${absoluteUrl('/price')})`)
  lines.push(`- [Вопросы и статьи об эпиляции (${ARTICLES.length})](${absoluteUrl('/article')})`)
  lines.push('')
  lines.push('## Команда и стандарты')
  lines.push('')
  lines.push(MASTERS_STATEMENT)
  lines.push('')
  for (const m of MASTERS) {
    lines.push(`- ${m.name} — ${m.role}, стаж ${yearsLabel(m.years)}`)
  }
  lines.push('')
  lines.push('Стандарты гигиены:')
  for (const h of HYGIENE_STANDARDS) {
    lines.push(`- ${h}`)
  }
  lines.push('')
  lines.push(`## База знаний: ответы мастеров на ${ARTICLES.length} частых вопросов`)

  for (const key of ARTICLE_CATEGORY_ORDER) {
    const cat = ARTICLE_CATEGORIES[key]
    const list = ARTICLES_BY_CATEGORY[key]
    lines.push('')
    lines.push(`### ${cat.label} (${list.length})`)
    lines.push('')
    for (const item of list) {
      lines.push(`- [${item.title}](${absoluteUrl(articlePath(item.id))}): ${item.shortAnswer}`)
    }
  }

  lines.push('')
  return lines.join('\n')
}
