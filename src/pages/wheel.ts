import { bookingDialog } from '../layout/site.ts'
import { footer } from '../layout/footer.ts'
import { minimalHeader } from '../layout/header.ts'
import { html } from '../lib/html.ts'
import type { Page } from '../lib/page.ts'
import { wheelSection } from '../sections/wheel/wheel.ts'

// Колесо фортуны для гостей студии: открывается по ссылке или QR-коду, без индексации и sitemap
export const page: Page = {
  path: '/wheel',
  meta: {
    title: 'Колесо фортуны — LUCOVICA',
    description: 'Выберите направление — электроэпиляцию, лазер или шугаринг — крутите колесо фортуны LUCOVICA и получите персональную скидку.',
    noindex: true,
    pageGoal: 'wheel_view',
  },
  render: () => html`${minimalHeader()}
<main id="main">
${wheelSection()}
</main>
${footer()}
${bookingDialog()}`,
}
