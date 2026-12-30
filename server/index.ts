import { leadRouter } from './api/lead.ts'
import { crmFromEnv, crmSender } from './lib/crm.ts'
import { welcomeRouter } from './api/welcome.ts'
import { wheelRouter } from './api/wheel.ts'
import { createApp } from './app.ts'
import type { Notify } from './lib/notify/index.ts'

const port = Number(process.env.PORT) || 3000

// Только для e2e: уведомления не отправляются, заявка считается доставленной
const dryRunNotify: Notify = async (msg) => {
  console.log(`[dry-run] уведомление: ${msg.subject}`)
  return { email: true, telegram: true }
}

const dryRun = process.env.NOTIFY_DRY_RUN === '1'
const sendToCrm = crmSender(crmFromEnv())

const app = createApp({
  // Стенд (технический домен) не должен попасть в поиск дублем lucovica.ru
  noindex: process.env.NOINDEX === '1',
  api: [
    leadRouter({ distDir: 'dist', notify: dryRun ? dryRunNotify : undefined, sendToCrm }),
    welcomeRouter({ distDir: 'dist', notify: dryRun ? dryRunNotify : undefined }),
    wheelRouter({ distDir: 'dist', notify: dryRun ? dryRunNotify : undefined, sendToCrm }),
  ],
})

const server = app.listen(port, () => {
  console.log(`LUCOVICA: http://localhost:${port}`)
})

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)))
}
