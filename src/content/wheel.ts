// Конфигурация Колеса фортуны (/wheel) с отдельными скидками по категориям:
// электроэпиляция, лазерная эпиляция и шугаринг.
//
// Как обновить призы:
// 1. Отредактируйте массив `prizes` внутри нужной категории в `categories` ниже
//    (оптимально 6–8 секторов, чтобы подписи хорошо читались на телефоне).
// 2. `weight` — относительный вес выпадения (не обязан суммироваться к 100; 0 = сектор виден, но не выпадает).
// 3. `limit` — максимум выдач этого приза в текущей кампании (не указывать — без лимита).
// 4. `campaignId` — идентификатор кампании. Внутри одной кампании действует правило «1 номер телефона = 1 игра»
//    (вне зависимости от выбранной категории). Для новой сезонной акции смените `campaignId` (например, `'2027-spring'`).
// 5. На клиент (`GET /api/wheel/config` и HTML) попадают только публичные поля — `weight` и `limit` остаются на сервере.
import type { BookingService } from './services.ts'
import type { WheelCategoryId } from '../shared/wheel.ts'

export type WheelSectorTone = 'onyx' | 'graphite'

export interface WheelPrize {
  /** Стабильный идентификатор приза (латиница, цифры, дефис) */
  id: string
  /** Короткая подпись на секторе колеса (1–2 короткие строки через \n) */
  shortLabel: string
  /** Полное название скидки/приза на карточке выигрыша и в Telegram */
  title: string
  /** Условия использования приза под названием */
  description: string
  /** Относительный вес вероятности выпадения (целое >= 0). На клиент не передаётся. */
  weight: number
  /** Максимум выдач приза за кампанию (undefined — без лимита). На клиент не передаётся. */
  limit?: number
  /** Срок действия в днях (если не указан — берётся `wheelConfig.validDays`) */
  validDays?: number
  /** Чередование тёмных тонов сектора; шампань зажигается только у выпавшего сектора после остановки */
  tone?: WheelSectorTone
  /** Отметить как главный приз в списке ниже колеса */
  featured?: boolean
}

export interface PublicWheelPrize {
  id: string
  shortLabel: string
  title: string
  description: string
  tone: WheelSectorTone
  featured: boolean
}

export interface WheelCategory {
  id: WheelCategoryId
  /** Короткое название для переключателя категорий */
  shortLabel: string
  /** Полное название направления */
  label: string
  /** Краткое пояснение под переключателем */
  note: string
  /** Услуга для предвыбора в форме записи */
  bookingService: BookingService
  prizes: readonly WheelPrize[]
}

export interface PublicWheelCategory {
  id: WheelCategoryId
  shortLabel: string
  label: string
  note: string
  bookingService: BookingService
  prizes: PublicWheelPrize[]
}

export interface WheelConfig {
  /** Идентификатор кампании: 1 номер = 1 игра в рамках campaignId */
  campaignId: string
  /** Включена ли игра (false — новые игроки получают сообщение, что розыгрыш приостановлен) */
  enabled: boolean
  /** Срок действия скидки по умолчанию, в днях */
  validDays: number
  /** Префикс промокода (формат: LV-XXXX) */
  codePrefix: string
  /** Категория, выбранная по умолчанию при открытии страницы */
  defaultCategory: WheelCategoryId
  /** Надзаголовок и тексты страницы */
  copy: {
    eyebrow: string
    title: string
    titleAccent: string
    lead: string
    rulesNote: string
    prizesHeading: string
    rules: readonly string[]
  }
  categories: readonly WheelCategory[]
}

export const wheelConfig: WheelConfig = {
  campaignId: '2026-main',
  enabled: true,
  validDays: 30,
  codePrefix: 'LV',
  defaultCategory: 'electro',
  copy: {
    eyebrow: 'Колесо фортуны · LUCOVICA',
    title: 'Ваша персональная скидка',
    titleAccent: 'персональная',
    lead: 'Выберите направление, укажите номер телефона и имя прямо над колесом — затем нажмите на круг в центре, чтобы испытать удачу.',
    rulesNote: 'Один гость — одна игра. Скидка закрепляется за выбранным направлением и вашим номером телефона.',
    prizesHeading: 'Что можно выиграть',
    rules: [
      'Выберите направление перед вращением: для электроэпиляции, лазера и шугаринга действуют свои скидки.',
      'Каждый гость может прокрутить колесо один раз — привязка идёт по номеру телефона.',
      'Промокод и скидка действуют 30 дней с момента розыгрыша на выбранное направление.',
      'Скидка не суммируется с другими акциями и специальными предложениями, если не указано иное.',
    ],
  },
  // СТАРТОВЫЙ НАБОР СКИДОК ПО КАТЕГОРИЯМ: при необходимости скорректируйте номиналы, описания, веса и лимиты.
  categories: [
    {
      id: 'electro',
      shortLabel: 'Электро',
      label: 'Электроэпиляция',
      note: 'Скидки и бонусные минуты на сеанс электроэпиляции лица или тела.',
      bookingService: 'Электроэпиляция',
      prizes: [
        {
          id: 'electro-discount-5',
          shortLabel: 'Скидка\n5%',
          title: 'Скидка 5% на электроэпиляцию',
          description: 'Действует на любой сеанс электроэпиляции лица или тела в течение 30 дней.',
          weight: 30,
          tone: 'onyx',
        },
        {
          id: 'electro-discount-10',
          shortLabel: 'Скидка\n10%',
          title: 'Скидка 10% на электроэпиляцию',
          description: 'Применяется к стоимости сеанса электроэпиляции от 30 минут.',
          weight: 28,
          tone: 'graphite',
        },
        {
          id: 'electro-bonus-10min',
          shortLabel: '+10 минут\nв подарок',
          title: '+10 минут электроэпиляции в подарок',
          description: 'Добавим 10 бесплатных минут работы мастера к сеансу электроэпиляции от 30 минут.',
          weight: 18,
          tone: 'onyx',
        },
        {
          id: 'electro-discount-15',
          shortLabel: 'Скидка\n15%',
          title: 'Скидка 15% на электроэпиляцию',
          description: 'Действует на один сеанс электроэпиляции любой зоны лица или тела.',
          weight: 14,
          tone: 'graphite',
        },
        {
          id: 'electro-cert-500',
          shortLabel: 'Скидка\n500 ₽',
          title: 'Скидка 500 ₽ на электроэпиляцию',
          description: 'Скидка 500 ₽ при записи на сеанс электроэпиляции от 45 минут.',
          weight: 8,
          limit: 15,
          tone: 'onyx',
        },
        {
          id: 'electro-discount-25',
          shortLabel: 'Скидка\n25%',
          title: 'Скидка 25% на электроэпиляцию',
          description: 'Главный приз: четверть стоимости сеанса электроэпиляции любой зоны.',
          weight: 2,
          limit: 5,
          tone: 'graphite',
          featured: true,
        },
      ],
    },
    {
      id: 'laser',
      shortLabel: 'Лазер',
      label: 'Лазерная эпиляция',
      note: 'Скидки на отдельные зоны и комплексы диодной лазерной эпиляции.',
      bookingService: 'Лазерная эпиляция — Девушки',
      prizes: [
        {
          id: 'laser-discount-10',
          shortLabel: 'Скидка\n10%',
          title: 'Скидка 10% на лазерную эпиляцию',
          description: 'Действует на любую зону лазерной эпиляции для девушек или мужчин.',
          weight: 30,
          tone: 'onyx',
        },
        {
          id: 'laser-cert-500',
          shortLabel: 'Скидка\n500 ₽',
          title: 'Скидка 500 ₽ на лазерную эпиляцию',
          description: 'Скидка 500 ₽ на любую процедуру или комплекс лазерной эпиляции от 2 000 ₽.',
          weight: 24,
          tone: 'graphite',
        },
        {
          id: 'laser-discount-15',
          shortLabel: 'Скидка\n15%',
          title: 'Скидка 15% на лазерную эпиляцию',
          description: 'Действует на выбранную зону или комплекс лазерной эпиляции при записи в течение 30 дней.',
          weight: 20,
          tone: 'onyx',
        },
        {
          id: 'laser-mini-zone',
          shortLabel: 'Мини-зона\nв подарок',
          title: 'Мини-зона лазером в подарок',
          description: 'Бесплатная мини-зона (пальцы, межбровье, верхняя губа) к визиту на лазерную эпиляцию.',
          weight: 14,
          tone: 'graphite',
        },
        {
          id: 'laser-discount-20',
          shortLabel: 'Скидка\n20%',
          title: 'Скидка 20% на комплекс лазера',
          description: 'Распространяется на любой комплекс лазерной эпиляции для девушек или мужчин.',
          weight: 9,
          limit: 15,
          tone: 'onyx',
        },
        {
          id: 'laser-discount-30',
          shortLabel: 'Скидка\n30%',
          title: 'Скидка 30% на лазерную эпиляцию',
          description: 'Главный приз: скидка 30% на любую зону или комплекс лазерной эпиляции.',
          weight: 3,
          limit: 5,
          tone: 'graphite',
          featured: true,
        },
      ],
    },
    {
      id: 'sugaring',
      shortLabel: 'Шугаринг',
      label: 'Шугаринг',
      note: 'Скидки и подарки на деликатный шугаринг любых зон.',
      bookingService: 'Шугаринг — Девушки',
      prizes: [
        {
          id: 'sugaring-discount-10',
          shortLabel: 'Скидка\n10%',
          title: 'Скидка 10% на шугаринг',
          description: 'Действует на любую зону шугаринга при записи в течение 30 дней.',
          weight: 30,
          tone: 'onyx',
        },
        {
          id: 'sugaring-cert-300',
          shortLabel: 'Скидка\n300 ₽',
          title: 'Скидка 300 ₽ на шугаринг',
          description: 'Скидка 300 ₽ на визит шугаринга на сумму от 1 200 ₽.',
          weight: 24,
          tone: 'graphite',
        },
        {
          id: 'sugaring-discount-15',
          shortLabel: 'Скидка\n15%',
          title: 'Скидка 15% на шугаринг',
          description: 'Действует на одну или несколько зон шугаринга за один визит.',
          weight: 20,
          tone: 'onyx',
        },
        {
          id: 'sugaring-underarms',
          shortLabel: 'Подмышки\nв подарок',
          title: 'Шугаринг подмышек в подарок',
          description: 'Бесплатная зона подмышек при записи на любую другую зону шугаринга.',
          weight: 14,
          tone: 'graphite',
        },
        {
          id: 'sugaring-discount-20',
          shortLabel: 'Скидка\n20%',
          title: 'Скидка 20% на шугаринг',
          description: 'Действует на визит от двух зон шугаринга за одно посещение.',
          weight: 9,
          limit: 15,
          tone: 'onyx',
        },
        {
          id: 'sugaring-discount-25',
          shortLabel: 'Скидка\n25%',
          title: 'Скидка 25% на шугаринг',
          description: 'Главный приз: скидка 25% на любые зоны шугаринга за один визит.',
          weight: 3,
          limit: 5,
          tone: 'graphite',
          featured: true,
        },
      ],
    },
  ],
}

/** Найти категорию в конфигурации по id. */
export function findWheelCategory(config: WheelConfig, categoryId: WheelCategoryId): WheelCategory | undefined {
  return config.categories.find((c) => c.id === categoryId)
}

/** Публичное представление секторов для браузера и HTML (без весов и лимитов). */
export function publicPrizes(prizes: readonly WheelPrize[]): PublicWheelPrize[] {
  return prizes.map((p, i) => ({
    id: p.id,
    shortLabel: p.shortLabel,
    title: p.title,
    description: p.description,
    tone: p.tone ?? (i % 2 === 0 ? 'onyx' : 'graphite'),
    featured: Boolean(p.featured),
  }))
}

/** Публичное представление категорий и их секторов (без весов и лимитов). */
export function publicCategories(categories: readonly WheelCategory[] = wheelConfig.categories): PublicWheelCategory[] {
  return categories.map((c) => ({
    id: c.id,
    shortLabel: c.shortLabel,
    label: c.label,
    note: c.note,
    bookingService: c.bookingService,
    prizes: publicPrizes(c.prizes),
  }))
}
