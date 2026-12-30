// Отправка заявки в CRM (booking-engine 6.1). Параллельно с уведомлениями персоналу:
// таймаут 5 с, любая ошибка только логируется и не влияет на ответ клиенту.

import type { Lead } from './notify/format-lead.ts'

export const CRM_TIMEOUT_MS = 5000

export interface CrmConfig {
  /** https://crm.lucovica.ru — без завершающего слэша */
  url: string
  /** Сервисный токен сайта в CRM с операцией leads.create */
  token: string
  timeoutMs?: number
  fetch?: typeof fetch
}

export type SendToCrm = (lead: Lead & { holdToken?: string }) => Promise<boolean>

export function crmFromEnv(env: NodeJS.ProcessEnv = process.env): CrmConfig | null {
  const url = env.CRM_URL?.trim()
  const token = env.CRM_SITE_TOKEN?.trim()
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null
}

export function crmSender(cfg: CrmConfig | null): SendToCrm {
  return async (lead) => {
    if (!cfg) return false
    const doFetch = cfg.fetch ?? fetch
    try {
      const res = await doFetch(`${cfg.url}/api/public/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.token}` },
        body: JSON.stringify(lead),
        signal: AbortSignal.timeout(cfg.timeoutMs ?? CRM_TIMEOUT_MS),
      })
      if (!res.ok) console.error(`[lead] CRM ответила ${res.status}`)
      return res.ok
    } catch (err) {
      console.error(`[lead] CRM недоступна: ${(err as Error).message}`)
      return false
    }
  }
}
