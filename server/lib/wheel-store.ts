// Хранилище розыгрышей Колеса фортуны (1 номер телефона = 1 игра в рамках campaignId).
// Интерфейс WheelStore изолирован от файловой системы — позже легко переключить на PostgreSQL или CRM.
import { accessSync, constants, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { WheelCategoryId } from '../../src/shared/wheel.ts'

export interface WheelSpinRecord {
  campaignId: string
  /** Канонический номер «7XXXXXXXXXX» — ключ уникальности */
  phoneNormalized: string
  /** Форматированный номер «+7 (977) 016-97-75» */
  phoneDisplay: string
  name: string
  /** Выбранная категория («electro» | «laser» | «sugaring») */
  categoryId: WheelCategoryId
  categoryLabel: string
  code: string
  prizeId: string
  shortLabel: string
  title: string
  description: string
  /** ISO UTC */
  spunAt: string
  /** ISO UTC */
  expiresAt: string
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
}

export type ReserveResult = 'ok' | 'exists' | 'busy'

export interface WheelStore {
  find(campaignId: string, phoneNormalized: string): WheelSpinRecord | null
  countPrize(campaignId: string, categoryId: WheelCategoryId, prizeId: string): number
  hasCode(code: string): boolean
  /** Синхронная резервация до await — исключает гонку двух параллельных запросов с одним номером */
  reserve(campaignId: string, phoneNormalized: string): ReserveResult
  release(campaignId: string, phoneNormalized: string): void
  save(record: WheelSpinRecord): Promise<void>
  list(campaignId?: string): WheelSpinRecord[]
}

interface PersistedFile {
  version: 1
  spins: WheelSpinRecord[]
}

const keyOf = (campaignId: string, phoneNormalized: string) => `${campaignId}:${phoneNormalized}`
const prizeKeyOf = (campaignId: string, categoryId: string, prizeId: string) => `${campaignId}:${categoryId}:${prizeId}`

function createStoreCore(initial: WheelSpinRecord[], persist?: (records: WheelSpinRecord[]) => Promise<void>): WheelStore {
  const byKey = new Map<string, WheelSpinRecord>()
  const prizeCounts = new Map<string, number>()
  const codes = new Set<string>()
  const inFlight = new Set<string>()
  const all: WheelSpinRecord[] = []

  const indexRecord = (r: WheelSpinRecord) => {
    const k = keyOf(r.campaignId, r.phoneNormalized)
    if (byKey.has(k)) return
    byKey.set(k, r)
    all.push(r)
    const pk = prizeKeyOf(r.campaignId, r.categoryId ?? '', r.prizeId)
    prizeCounts.set(pk, (prizeCounts.get(pk) ?? 0) + 1)
    codes.add(r.code)
  }

  for (const r of initial) indexRecord(r)

  let writeQueue: Promise<void> = Promise.resolve()

  return {
    find(campaignId, phoneNormalized) {
      return byKey.get(keyOf(campaignId, phoneNormalized)) ?? null
    },
    countPrize(campaignId, categoryId, prizeId) {
      return prizeCounts.get(prizeKeyOf(campaignId, categoryId, prizeId)) ?? 0
    },
    hasCode(code) {
      return codes.has(code)
    },
    reserve(campaignId, phoneNormalized) {
      const k = keyOf(campaignId, phoneNormalized)
      if (byKey.has(k)) return 'exists'
      if (inFlight.has(k)) return 'busy'
      inFlight.add(k)
      return 'ok'
    },
    release(campaignId, phoneNormalized) {
      inFlight.delete(keyOf(campaignId, phoneNormalized))
    },
    async save(record) {
      const k = keyOf(record.campaignId, record.phoneNormalized)
      try {
        if (byKey.has(k)) return
        if (persist) {
          const snapshot = [...all, record]
          const next = writeQueue.then(() => persist(snapshot))
          // Очередь не должна залипать в rejected после единичной ошибки диска
          writeQueue = next.catch(() => {})
          await next
        }
        indexRecord(record)
      } finally {
        inFlight.delete(k)
      }
    },
    list(campaignId) {
      return campaignId ? all.filter((r) => r.campaignId === campaignId) : [...all]
    },
  }
}

/** Проверяет, можно ли создать каталог и писать в него. */
function isWritableDir(dir: string): boolean {
  try {
    mkdirSync(dir, { recursive: true })
    accessSync(dir, constants.W_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Подбирает доступный для записи путь к файлу хранилища:
 * 1) если задан `WHEEL_DATA_FILE` — использует его;
 * 2) иначе пробует `data/wheel-spins.json` в рабочем каталоге;
 * 3) если рабочий каталог только для чтения (например `/app` на Timeweb) — переходит в `$HOME/.lucovica/` или `/tmp`.
 */
export function resolveWritableWheelStorePath(preferred?: string): string {
  if (preferred?.trim()) return resolve(preferred.trim())
  const candidates = [
    resolve('data/wheel-spins.json'),
    join(homedir(), '.lucovica', 'wheel-spins.json'),
    join(tmpdir(), 'lucovica-wheel-spins.json'),
  ]
  for (const file of candidates) {
    if (isWritableDir(dirname(file))) return file
  }
  return candidates[candidates.length - 1]!
}

/** Хранилище в памяти (для unit- и API-тестов). */
export function createMemoryWheelStore(initial: WheelSpinRecord[] = []): WheelStore {
  return createStoreCore(initial)
}

/** Файловое хранилище с атомарной записью (temp-файл + rename). */
export function createFileWheelStore(filePath: string): WheelStore {
  const abs = resolve(filePath)
  let initial: WheelSpinRecord[] = []
  if (existsSync(abs)) {
    try {
      const parsed = JSON.parse(readFileSync(abs, 'utf8')) as {
        spins?: WheelSpinRecord[]
        accounts?: Array<{ spins?: WheelSpinRecord[] }>
      }
      if (Array.isArray(parsed.spins)) {
        initial = parsed.spins
      } else if (Array.isArray(parsed.accounts)) {
        initial = parsed.accounts.flatMap((a) => (Array.isArray(a.spins) ? a.spins : []))
      }
    } catch (err) {
      console.error(`[wheel-store] не удалось прочитать ${abs}: ${(err as Error).message}`)
    }
  }

  let seq = 0
  const persist = async (spins: WheelSpinRecord[]) => {
    await mkdir(dirname(abs), { recursive: true })
    const tmp = `${abs}.${process.pid}.${++seq}.tmp`
    const payload: PersistedFile = { version: 1, spins }
    await writeFile(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    await rename(tmp, abs)
  }

  return createStoreCore(initial, persist)
}
