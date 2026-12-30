// Секция и SVG Колеса фортуны (/wheel) в дизайн-системе LUCOVICA «Plaster & Onyx».
// Сценарий:
// 1. Выбор направления (Электро / Лазер / Шугаринг) над колесом — сектора обновляются сразу.
// 2. Ввод номера телефона и имени в тёмном стиле колеса сразу под категорией.
// 3. Клик по анимированному кругу в центре колеса (или кнопке «Крутить колесо») — плавное вращение с замедлением.
// 4. Все сектора равноправны по цвету до остановки; подсветка шампань зажигается только у выпавшего сектора под стрелкой.
import { links, site } from '../../content/site.ts'
import { publicCategories, wheelConfig, type PublicWheelCategory, type PublicWheelPrize } from '../../content/wheel.ts'
import { button } from '../../ds/primitives/button/button.ts'
import { checkbox } from '../../ds/primitives/choice/choice.ts'
import { textField } from '../../ds/primitives/field/field.ts'
import { titleWithAccent } from '../../ds/primitives/section-header/section-header.ts'
import { html, type SafeHtml } from '../../lib/html.ts'
import type { WheelCategoryId } from '../../shared/wheel.ts'

const CX = 250
const CY = 250
const OUTER_R = 242
const WHEEL_R = 224
const LABEL_R = 148

const round = (n: number): string => n.toFixed(2)

function polar(r: number, deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180
  return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) }
}

function sectorPath(startDeg: number, endDeg: number): string {
  const p1 = polar(WHEEL_R, startDeg)
  const p2 = polar(WHEEL_R, endDeg)
  const largeArc = endDeg - startDeg > 180 ? 1 : 0
  return `M ${CX} ${CY} L ${round(p1.x)} ${round(p1.y)} A ${WHEEL_R} ${WHEEL_R} 0 ${largeArc} 1 ${round(p2.x)} ${round(p2.y)} Z`
}

/** Тонкие часовые засечки по внешнему ободу. */
function rimTicks(count = 32): SafeHtml[] {
  const ticks: SafeHtml[] = []
  for (let i = 0; i < count; i++) {
    const deg = -90 + (360 / count) * i
    const major = i % 4 === 0
    const p1 = polar(OUTER_R - (major ? 10 : 6), deg)
    const p2 = polar(OUTER_R - 2, deg)
    ticks.push(
      html`<line class="wheel-svg__tick${major ? ' wheel-svg__tick--major' : ''}" x1="${round(p1.x)}" y1="${round(p1.y)}" x2="${round(p2.x)}" y2="${round(p2.y)}"/>`,
    )
  }
  return ticks
}

function sectorMarkup(prize: PublicWheelPrize, index: number, total: number): SafeHtml {
  const step = 360 / total
  const startDeg = -90 + index * step
  const endDeg = startDeg + step
  const midFromTop = (index + 0.5) * step
  const lines = prize.shortLabel.split('\n').filter(Boolean)
  const baseY = CY - LABEL_R
  const lineGap = 19
  const firstY = lines.length > 1 ? baseY - ((lines.length - 1) * lineGap) / 2 : baseY + 4

  return html`<g class="wheel-sector" data-tone="${prize.tone}" data-sector="${index}">
<path class="wheel-sector__wedge" d="${sectorPath(startDeg, endDeg)}"/>
<g transform="rotate(${round(midFromTop)} ${CX} ${CY})">
<text class="wheel-sector__label" x="${CX}" y="${round(firstY)}" text-anchor="middle">${lines.map(
    (line, li) => html`<tspan x="${CX}" dy="${li === 0 ? '0' : String(lineGap)}">${line}</tspan>`,
  )}</text>
</g>
</g>`
}

function sectorPins(total: number): SafeHtml[] {
  const pins: SafeHtml[] = []
  const step = 360 / total
  for (let i = 0; i < total; i++) {
    const p = polar(WHEEL_R - 4, -90 + i * step)
    pins.push(html`<circle class="wheel-svg__pin" cx="${round(p.x)}" cy="${round(p.y)}" r="4"/>`)
  }
  return pins
}

function wheelSvg(categories: readonly PublicWheelCategory[], defaultCategory: WheelCategoryId): SafeHtml {
  const active = categories.find((c) => c.id === defaultCategory) ?? categories[0]!
  return html`<div class="wheel-dial" data-wheel-dial data-sectors="${active.prizes.length}">
<div class="wheel-pointer" data-wheel-pointer aria-hidden="true">
<svg viewBox="0 0 42 52" width="42" height="52" focusable="false">
<path class="wheel-pointer__body" d="M21 50L4 14L21 2L38 14Z"/>
<circle class="wheel-pointer__pin" cx="21" cy="16" r="3.5"/>
</svg>
</div>
<div class="wheel-dial__canvas">
<svg class="wheel-svg" data-wheel-svg viewBox="0 0 500 500" role="img" aria-label="Колесо фортуны LUCOVICA — ${active.label}, ${active.prizes.length} секторов со скидками">
<circle class="wheel-svg__bezel" cx="${CX}" cy="${CY}" r="${OUTER_R}"/>
${rimTicks()}
<g class="wheel-rotor" data-wheel-rotor>
${categories.map(
  (cat) => html`<g class="wheel-sector-set" data-wheel-sectors="${cat.id}" data-count="${cat.prizes.length}"${cat.id === active.id ? null : html` hidden`}>
${cat.prizes.map((p, i) => sectorMarkup(p, i, cat.prizes.length))}
${sectorPins(cat.prizes.length)}
</g>`,
)}
<circle class="wheel-svg__inner-ring" cx="${CX}" cy="${CY}" r="${WHEEL_R}"/>
<circle class="wheel-svg__accent-ring" cx="${CX}" cy="${CY}" r="60"/>
</g>
<circle class="wheel-hub__bg" cx="${CX}" cy="${CY}" r="48"/>
<circle class="wheel-hub__ring" cx="${CX}" cy="${CY}" r="43"/>
</svg>
<button class="wheel-hub__btn" type="button" data-wheel-hub-spin aria-label="Крутить колесо" title="Нажмите, чтобы крутить колесо">
<span class="wheel-hub__pulse" aria-hidden="true"></span>
<span class="wheel-hub__content">
<img class="wheel-hub__logo" src="/brand/symbol-white-72.png" alt="" width="24" height="24">
<span class="wheel-hub__cta" aria-hidden="true">Крутить</span>
</span>
</button>
</div>
</div>`
}

const privacyLink = html`<a href="/privacy" target="_blank" rel="noopener noreferrer">политикой конфиденциальности</a>`

export function wheelSection(): SafeHtml {
  const categories = publicCategories(wheelConfig.categories)
  const active = categories.find((c) => c.id === wheelConfig.defaultCategory) ?? categories[0]!
  const { copy } = wheelConfig

  return html`<section class="wheel-page" data-wheel data-campaign="${wheelConfig.campaignId}" data-category="${active.id}" data-state="idle">
<div class="wheel-hero">
<div class="wheel-stage ds-inverse">
<div class="wheel-stage__inner">
<p class="wheel-eyebrow">${copy.eyebrow}</p>

<form id="wheel-form" class="wheel-stage-form" action="/api/wheel/spin" method="post" data-wheel-form novalidate>
<fieldset class="wheel-stage-cats" data-wheel-categories>
<legend class="wheel-stage-cats__legend">Выберите направление</legend>
<div class="wheel-stage-cats__grid">
${categories.map(
  (cat) => html`<label class="wheel-stage-cat" for="wheel-cat-${cat.id}">
<input class="wheel-stage-cat__input" type="radio" id="wheel-cat-${cat.id}" name="category" value="${cat.id}" data-label="${cat.label}" data-note="${cat.note}"${cat.id === active.id ? html` checked` : null}>
<span class="wheel-stage-cat__box">${cat.shortLabel}</span>
</label>`,
)}
</div>
<p class="wheel-stage-cats__note" data-wheel-category-note>${active.note}</p>
</fieldset>

<div class="wheel-stage-inputs">
${textField({
  id: 'wheel-phone',
  name: 'phone',
  label: 'Номер телефона',
  type: 'tel',
  placeholder: '+7 (___) ___-__-__',
  maxlength: 30,
  required: true,
  requiredMessage: 'Введите номер полностью',
})}
${textField({
  id: 'wheel-name',
  name: 'name',
  label: 'Ваше имя',
  placeholder: 'Например, Анна',
  autocomplete: 'given-name',
  maxlength: 100,
  required: true,
  requiredMessage: 'Укажите имя',
})}
</div>

<div class="wheel-stage-consent">
${checkbox({
  id: 'wheel-consent',
  name: 'privacy_consent',
  value: 'on',
  required: true,
  requiredMessage: 'Подтвердите согласие, чтобы сыграть',
  label: html`Соглашаюсь с ${privacyLink}`,
})}
</div>

<div class="wheel-hp" aria-hidden="true">
<label>Не заполняйте это поле <input type="text" name="_hp" tabindex="-1" autocomplete="off"></label>
</div>
<p class="wheel-stage-error" role="alert" data-wheel-error hidden></p>
<noscript>
<div class="wheel-noscript-submit">
${button({ type: 'submit', variant: 'champagne', label: 'Крутить колесо', className: 'wheel-submit' })}
</div>
</noscript>
</form>

${wheelSvg(categories, active.id)}
<p class="wheel-stage__caption" data-wheel-stage-caption>Скидку определяет верхняя стрелка — заполните форму и нажмите на центр</p>
</div>
</div>

<div class="wheel-panel">
<div class="wheel-panel__inner">
<p class="wheel-eyebrow wheel-panel__eyebrow">${copy.eyebrow}</p>
<h1 class="wheel-title">${titleWithAccent(copy.title, copy.titleAccent)}</h1>
<p class="wheel-lead">${copy.lead}</p>

<div class="wheel-guide" data-wheel-guide>
<ol class="wheel-steps" role="list">
<li class="wheel-steps__item"><span class="wheel-steps__num">01</span><span>Выберите направление — электро, лазер или шугаринг</span></li>
<li class="wheel-steps__item"><span class="wheel-steps__num">02</span><span>Введите номер телефона и имя в форме над колесом</span></li>
<li class="wheel-steps__item"><span class="wheel-steps__num">03</span><span>Нажмите на центр колеса — стрелка сверху покажет вашу скидку</span></li>
</ol>
${button({
  type: 'submit',
  variant: 'solid',
  className: 'wheel-submit',
  attrs: { form: 'wheel-form', 'data-wheel-submit': true },
  label: html`<span data-label-idle>Крутить колесо</span><span data-label-spinning>Крутим колесо…</span>`,
})}
<p class="wheel-note">${copy.rulesNote}</p>
</div>

<div class="wheel-result ds-inverse" data-wheel-result tabindex="-1" hidden aria-live="polite">
<p class="wheel-result__badge" data-wheel-badge>Ваша скидка</p>
<p class="wheel-result__category" data-wheel-category></p>
<h2 class="wheel-result__title" data-wheel-title></h2>
<p class="wheel-result__desc" data-wheel-desc></p>

<div class="wheel-code">
<div class="wheel-code__meta">
<span class="wheel-code__label">Персональный код</span>
<strong class="wheel-code__value" data-wheel-code></strong>
</div>
${button({
  type: 'button',
  variant: 'champagne',
  size: 2,
  label: 'Скопировать',
  className: 'wheel-code__copy',
  attrs: { 'data-wheel-copy': true },
})}
</div>
<p class="wheel-result__meta">
Действует до <strong data-wheel-expires></strong> · Привязан к номеру <span data-wheel-phone-echo></span>
</p>
<div class="wheel-result__actions">
${button({
  label: 'Записаться со скидкой',
  href: '/#contacts',
  variant: 'inverse',
  className: 'wheel-result__book',
  attrs: {
    'data-booking': true,
    'data-wheel-book': true,
    'data-goal': 'wheel_booking_click',
  },
})}
<a class="wheel-result__tg" href="${links.telegram}" target="_blank" rel="noopener noreferrer" data-goal="wheel_telegram_click">Написать в Telegram</a>
</div>
<button class="wheel-result__switch" type="button" data-wheel-switch>Проверить другой номер</button>
</div>
</div>
</div>
</div>

<div class="wheel-details ds-container">
<div class="wheel-details__grid">
<div class="wheel-details__col">
<p class="wheel-eyebrow">Скидки и подарки</p>
<h2 class="ds-h2 wheel-details__heading">${copy.prizesHeading}</h2>
${categories.map(
  (cat) => html`<div class="wheel-prize-group" data-wheel-prize-group="${cat.id}">
<h3 class="wheel-prize-group__title">${cat.label}</h3>
<ul class="wheel-prize-list" role="list">
${cat.prizes.map(
  (p) => html`<li class="wheel-prize-list__item${p.featured ? ' wheel-prize-list__item--featured' : ''}">
<div class="wheel-prize-list__head">
<span class="wheel-prize-list__title">${p.title}</span>
${p.featured ? html`<span class="wheel-prize-list__tag">Главный приз</span>` : null}
</div>
<p class="wheel-prize-list__desc">${p.description}</p>
</li>`,
)}
</ul>
</div>`,
)}
</div>

<div class="wheel-details__col">
<p class="wheel-eyebrow">Правила</p>
<h2 class="ds-h2 wheel-details__heading">Условия участия</h2>
<ol class="wheel-rules" role="list">
${copy.rules.map(
  (rule, idx) => html`<li class="wheel-rules__item">
<span class="wheel-rules__num">0${idx + 1}</span>
<span>${rule}</span>
</li>`,
)}
</ol>
<p class="wheel-details__contact">
Вопросы по акции — <a href="${links.tel}">${site.phone.display}</a> или <a href="${links.telegram}" target="_blank" rel="noopener noreferrer">Telegram</a>.
</p>
</div>
</div>
</div>
</section>`
}
