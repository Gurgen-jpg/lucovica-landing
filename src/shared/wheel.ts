// Общие типы ответа API и геометрии Колеса фортуны (используются на сервере и в браузере).

export const WHEEL_CATEGORY_IDS = ['electro', 'laser', 'sugaring'] as const
export type WheelCategoryId = (typeof WHEEL_CATEGORY_IDS)[number]

export function isWheelCategoryId(value: unknown): value is WheelCategoryId {
  return typeof value === 'string' && (WHEEL_CATEGORY_IDS as readonly string[]).includes(value)
}

export interface WheelSpinPublic {
  code: string
  categoryId: WheelCategoryId
  categoryLabel: string
  bookingService: string
  prizeId: string
  /** Индекс сектора в массиве призов выбранной категории (0..N-1) */
  sectorIndex: number
  shortLabel: string
  title: string
  description: string
  /** ISO-дата розыгрыша (UTC) */
  spunAt: string
  /** ISO-дата окончания срока действия (UTC) */
  expiresAt: string
  /** Отображаемая дата окончания (ДД.ММ.ГГГГ по Москве) */
  expiresLabel: string
}

export interface WheelSpinResponse {
  ok: true
  /** true — номер уже участвовал ранее, возвращается ранее выигранная скидка без нового розыгрыша */
  alreadyPlayed: boolean
  /** true — прокрутка по тестовому номеру (не сохраняется, можно крутить неограниченно) */
  testMode?: boolean
  spin: WheelSpinPublic
}

export interface WheelErrorResponse {
  ok: false
  error: string
}

/**
 * Угол поворота колеса (в градусах по часовой стрелке), чтобы центр сектора `sectorIndex`
 * оказался точно под верхним указателем (12 часов, -90° в стандартной системе SVG).
 *
 * В SVG сектор 0 начинается в -90° (12 часов) и идёт по часовой стрелке на `step = 360 / count`.
 * Центр сектора `i` находится на `i * step + step / 2` по часовой стрелке от 12 часов.
 * Чтобы повернуть его обратно к 12 часам, нужно повернуть колесо на `360 - (i * step + step / 2)`.
 */
export function targetRotationForSector(sectorIndex: number, totalSectors: number, fullTurns = 7, jitterRatio = 0): number {
  const step = 360 / totalSectors
  // Ограничиваем случайное смещение внутри сектора (±34% от ширины), чтобы стрелка не замирала на границе,
  // но остановка близко к штифту добавляла интригу
  const clampedJitter = Math.max(-0.34, Math.min(0.34, jitterRatio))
  const sectorCenter = (sectorIndex + 0.5 + clampedJitter) * step
  const align = ((360 - sectorCenter) % 360 + 360) % 360
  return fullTurns * 360 + align
}

/**
 * Кривая вращения колеса с плавным разгоном (0..10%) и длинным драматичным торможением (10..100%).
 * В последние 2 секунды стрелка заметно и напряжённо проходит ещё несколько секторов подряд,
 * замедляясь прямо перед остановкой.
 */
export function spinEase(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  const accelEnd = 0.1
  const decayPower = 1.45
  const accelArea = (2 * accelEnd) / Math.PI
  const decelArea = (1 - accelEnd) / (decayPower + 1)
  const totalArea = accelArea + decelArea

  if (t < accelEnd) {
    const a = ((2 * accelEnd) / Math.PI) * (1 - Math.cos((Math.PI / 2) * (t / accelEnd)))
    return a / totalArea
  }
  const rem = (1 - t) / (1 - accelEnd)
  const d = decelArea * (1 - rem ** (decayPower + 1))
  return (accelArea + d) / totalArea
}

/** Форматирование ISO-даты в «ДД.ММ.ГГГГ» в часовом поясе Москвы. */
export function formatMoscowDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}
