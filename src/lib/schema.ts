// Хелперы JSON-LD (schema.org). Данные — только из src/content, чтобы совпадать с видимыми на странице.
import { absoluteUrl, config } from '../config.ts'
import { links, site } from '../content/site.ts'

const BUSINESS_ID = () => `${config.siteUrl}/#business`

const city = () => ({
  '@type': 'City',
  name: site.address.city,
  containedInPlace: { '@type': 'State', name: site.address.region },
})

export function beautySalon(): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BeautySalon',
    '@id': BUSINESS_ID(),
    name: site.name,
    description: 'Студия лазерной эпиляции и шугаринга в центре Ростова-на-Дону',
    url: absoluteUrl('/'),
    telephone: site.phone.e164,
    image: absoluteUrl('/og-image.jpg'),
    logo: absoluteUrl('/icon-512.png'),
    priceRange: '₽₽',
    currenciesAccepted: 'RUB',
    paymentAccepted: 'Cash, Credit Card',
    foundingDate: String(site.foundedYear),
    address: {
      '@type': 'PostalAddress',
      streetAddress: site.address.street,
      addressLocality: site.address.city,
      addressRegion: site.address.region,
      postalCode: site.address.postalCode,
      addressCountry: site.address.country,
    },
    geo: { '@type': 'GeoCoordinates', latitude: site.geo.lat, longitude: site.geo.lon },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        opens: site.hours.opens,
        closes: site.hours.closes,
      },
    ],
    // Привязка к городу: студия в центре Ростова-на-Дону
    containedInPlace: {
      '@type': 'Place',
      name: `Центр ${site.address.cityGenitive}`,
      containedInPlace: city(),
    },
    areaServed: city(),
    hasMap: links.yandexOrg,
    // Рейтинг без числа отзывов в разметку не выводится: AggregateRating без reviewCount/ratingCount невалиден.
    // На странице рейтинг показан текстом («5 звёзд по отзывам клиентов»).
    sameAs: [links.yandexOrg, links.telegram],
  }
}

export interface Offer {
  name: string
  price: number
}

export function service(opts: { name: string; description: string; path: string; offers: Offer[] }): object {
  const prices = opts.offers.map((o) => o.price)
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: opts.name,
    serviceType: opts.name,
    description: opts.description,
    url: absoluteUrl(opts.path),
    areaServed: city(),
    provider: { '@id': BUSINESS_ID() },
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'RUB',
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: prices.length,
    },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: opts.name,
      itemListElement: opts.offers.map((o) => ({
        '@type': 'Offer',
        name: o.name,
        price: o.price,
        priceCurrency: 'RUB',
      })),
    },
  }
}

export interface FaqItem {
  q: string
  a: string
}

export function faqPage(items: readonly FaqItem[]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({
      '@type': 'Question',
      name: i.q,
      acceptedAnswer: { '@type': 'Answer', text: i.a },
    })),
  }
}

export function breadcrumbs(items: readonly { name: string; path: string }[]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  }
}

export interface ArticleAuthor {
  name: string
  jobTitle: string
  description?: string
}

export function article(opts: {
  headline: string
  description: string
  path: string
  section: string
  datePublished: string
  dateModified?: string
  author?: ArticleAuthor
}): object {
  const url = absoluteUrl(opts.path)
  const author = opts.author
    ? {
        '@type': 'Person',
        name: opts.author.name,
        jobTitle: opts.author.jobTitle,
        ...(opts.author.description ? { description: opts.author.description } : {}),
        url: absoluteUrl('/#masters'),
        worksFor: { '@id': BUSINESS_ID() },
      }
    : { '@id': BUSINESS_ID() }

  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: opts.headline,
    description: opts.description,
    articleSection: opts.section,
    inLanguage: 'ru-RU',
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    image: absoluteUrl('/og-image.jpg'),
    datePublished: opts.datePublished,
    dateModified: opts.dateModified ?? opts.datePublished,
    author,
    publisher: { '@id': BUSINESS_ID() },
  }
}
