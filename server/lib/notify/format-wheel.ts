// Формат уведомления персоналу о выигрыше в Колесе фортуны (Telegram HTML + email).
import { formatMoscowDate } from '../../../src/shared/wheel.ts'
import { escapeHtml } from '../escape-html.ts'
import type { WheelSpinRecord } from '../wheel-store.ts'
import type { StaffMessage } from './types.ts'

function row(label: string, value: string | undefined): string {
  if (!value) return ''
  return `<tr><td style="padding:4px 12px 4px 0;color:#888;white-space:nowrap">${label}</td><td style="padding:4px 0"><b>${escapeHtml(value)}</b></td></tr>`
}

export function formatWheelSpin(spin: WheelSpinRecord): StaffMessage {
  const e = escapeHtml
  const expiresLabel = formatMoscowDate(spin.expiresAt)
  const utm = spin.utm_source ? [spin.utm_source, spin.utm_medium, spin.utm_campaign].filter(Boolean).join(' / ') : ''
  const subject = `🎡 Колесо фортуны (${spin.categoryLabel}): ${spin.title} — ${spin.name}`

  const rows = [
    row('Имя', spin.name),
    row('Телефон', spin.phoneDisplay),
    row('Направление', spin.categoryLabel),
    row('Скидка / приз', spin.title),
    row('Код', spin.code),
    row('Действует до', expiresLabel),
    row('Источник', utm),
  ].filter(Boolean)

  const html = `<div style="font-family:sans-serif;max-width:480px;margin:0 auto">
<h2 style="margin:0 0 16px;color:#1a1a1a">${e(subject)}</h2>
<table style="border-collapse:collapse;width:100%">
${rows.join('\n')}
</table>
</div>`

  const telegram =
    `🎡 <b>Колесо фортуны — LUCOVICA</b>\n` +
    `${'─'.repeat(28)}\n` +
    `👤 <b>Имя:</b> ${e(spin.name)}\n` +
    `📞 <b>Телефон:</b> <a href="tel:${e(spin.phoneDisplay.replace(/[^\d+]/g, ''))}">${e(spin.phoneDisplay)}</a>\n` +
    `✨ <b>Направление:</b> ${e(spin.categoryLabel)}\n` +
    `🎁 <b>Приз:</b> ${e(spin.title)}\n` +
    `🏷 <b>Код:</b> <code>${e(spin.code)}</code>\n` +
    `📅 <b>Действует до:</b> ${e(expiresLabel)}` +
    (utm ? `\n\n<blockquote>📊 Источник: ${e(utm)}</blockquote>` : '')

  return { subject, html, telegram, logName: spin.name }
}
