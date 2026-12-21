import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
import nodemailer from 'nodemailer'
import handler from '../api/send-email.js'

Object.assign(process.env, { SMTP_HOST: 'test.invalid', SMTP_USERNAME: 'sender@example.com', SMTP_PASSWORD: 'mock' })
nodemailer.createTransport = () => ({ sendMail: async () => ({ accepted: ['test@example.com'], rejected: [] }) })

const component = readFileSync('src/components/sections/HotelsPreviewSection.vue', 'utf8')
const source = component.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
const transpile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const data = { exports: {}, URL }
vm.runInNewContext(transpile(readFileSync('src/data/homeSections.ts', 'utf8').replaceAll('import.meta.env', '({})')), data)
const hotels = data.exports.bookableHotelPreviews
const code = transpile(source.replaceAll('import.meta.env', '({})') + `
;globalThis.subject = { openBookingModal, closeBookingModal, submitBookingRequest, bookingStep,
 firstName, lastName, email, preferredDates, guests, privacyConsent, formStatus, formError, fieldErrors, clearFieldError, showWidget, isRequestHotel, bookingRedirectUrl };
`)
function setup(ok = true, allowTabs = true) {
  const requests = [], redirects = [], tabs = []
  const context = {
    exports: {}, defineProps: () => ({}), console, URL, Intl, Date,
    window: {
      location: { hostname: 'localhost', origin: 'http://localhost', pathname: '/' },
      open(url, target) {
        assert.equal(url, 'about:blank')
        assert.equal(target, '_blank')
        assert.equal(requests.length, 0)
        if (!allowTabs) return null
        const tab = {
          closed: false,
          close() { this.closed = true },
          location: { replace: url => redirects.push(url) },
        }
        tabs.push(tab)
        return tab
      },
    },
    fetch: async (_url, options) => {
      requests.push(JSON.parse(options.body))
      if (!ok) return { ok: false, status: 500, json: async () => ({ error: 'Simulated failure' }) }
      let status, payload
      await handler({ method: 'POST', headers: {}, body: requests.at(-1) }, {
        status(code) { status = code; return this }, json(value) { payload = value },
      })
      return { ok: status === 200, status, json: async () => payload }
    },
    require: name => name === 'vue' ? {
      ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
      nextTick: async () => {}, onMounted() {}, onBeforeUnmount() {}, watch() {},
    } : name === 'vue-i18n' ? { useI18n: () => ({ locale: { value: 'ru' }, t: key => key, tm: () => [] }) }
      : name.includes('homeSections') ? { bookableHotelPreviews: hotels } : {},
  }
  vm.runInNewContext(code, context)
  const s = context.subject
  const fill = () => { s.firstName.value = 'Test'; s.lastName.value = 'Guest'; s.email.value = 'guest@example.com'; s.privacyConsent.value = true }
  return { s, requests, redirects, tabs, fill }
}

test('every configured widget begins with personal details and opens only after successful submission', async () => {
  for (const hotel of hotels.filter(h => h.bookingSuedtirol || h.bookingExpert || h.bookingKross)) {
    const { s, requests, redirects, fill } = setup()
    s.openBookingModal(hotel.id)
    assert.equal(s.showWidget.value, false)
    assert.equal(s.isRequestHotel.value, false)
    await s.submitBookingRequest()
    assert.equal(requests.length, 1)
    fill(); await s.submitBookingRequest()
    assert.equal(requests.length, 2)
    assert.equal(requests[1].bookingMode, 'widget')
    assert.equal(requests[1].locale, 'ru')
    assert.equal(s.showWidget.value, true)
    assert.equal(redirects.length, 0)
    s.closeBookingModal(); s.openBookingModal(hotel.id)
    assert.equal(s.showWidget.value, false)
    assert.equal(s.email.value, '')
  }
})

test('Somont is published with request booking', () => {
  const hotel = hotels.find(h => h.id === 'somont')
  assert.equal(hotel.publicationStatus, 'published')
  assert.equal(hotel.bookingRequest, true)
})

test('all accommodation cards use the same localized bonus booking label', () => {
  const [, expression] = component.match(/@click.stop="openBookingModal\(hotel.id\)"\s*>\s*<AnimatedText :text="([^"]+)"/)
  for (const [locale, expected] of Object.entries({
    ru: 'Бронировать с бонусом',
    en: 'Booking with bonus',
    it: 'Prenotare con bonus',
  })) {
    const messages = JSON.parse(readFileSync(`src/i18n/locales/${locale}.json`, 'utf8'))
    const t = key => key.split('.').reduce((value, part) => value[part], messages)
    for (const hotel of hotels) {
      assert.equal(vm.runInNewContext(expression, { hotel, t }), expected, `${locale}: ${hotel.id}`)
    }
  }
})

test('request-only hotels require dates and guests, then stay on confirmation', async () => {
  for (const id of ['chalet-zenit', 'chalet-lum-dor', 'chalet-invictus', 'villa-carolina', 'somont']) {
    const { s, requests, redirects, fill } = setup()
    s.openBookingModal(id); fill()
    assert.equal(s.isRequestHotel.value, true)
    await s.submitBookingRequest(); assert.equal(requests.length, 1)
    s.preferredDates.value = 'Flexible January dates'; s.guests.value = '2'
    await s.submitBookingRequest()
    assert.equal(requests[0].bookingMode, 'request')
    assert.equal(s.formStatus.value, 'redirecting')
    assert.equal(redirects.length, 0)
  }
})

test('Luna uses the same contact fields as Portillo before redirecting with attribution', async () => {
  const { s, requests, redirects, tabs, fill } = setup()
  s.openBookingModal('portillo-dolomites')
  assert.equal(s.isRequestHotel.value, false)
  s.closeBookingModal()
  s.openBookingModal('luna-mondschein'); fill()
  assert.equal(s.isRequestHotel.value, false)
  await s.submitBookingRequest()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].bookingMode, 'redirect')
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].opener, null)
  assert.equal(tabs[0].closed, false)
  const target = new URL(redirects[0])
  assert.equal(target.hostname, 'booking.hotel-luna.com')
  assert.equal(target.searchParams.get('canale'), 'FURSADOLOMITI')
})

test('Diamant uses the short form and redirects directly to online booking', async () => {
  const { s, requests, redirects, fill } = setup()
  s.openBookingModal('diamant'); fill()
  assert.equal(s.isRequestHotel.value, false)
  await s.submitBookingRequest()
  assert.equal(requests[0].bookingMode, 'redirect')
  assert.equal(new URL(redirects[0]).hostname, 'booking.hoteldiamant.it')
})

test('a blocked booking tab leaves a direct link on the confirmation', async () => {
  const { s, redirects, fill } = setup(true, false)
  s.openBookingModal('luna-mondschein'); fill()
  await s.submitBookingRequest()
  assert.equal(redirects.length, 0)
  assert.equal(s.formStatus.value, 'redirecting')
  assert.equal(new URL(s.bookingRedirectUrl.value).searchParams.get('canale'), 'FURSADOLOMITI')
})

test('invalid contact details close the reserved tab without navigating', async () => {
  const { s, redirects, tabs } = setup()
  s.openBookingModal('luna-mondschein')
  await s.submitBookingRequest()
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].closed, true)
  assert.equal(redirects.length, 0)
  assert.equal(s.formStatus.value, 'idle')
  assert.equal(s.fieldErrors.value.email, 'required')
})

test('mail failure keeps the personal form and does not open a widget', async () => {
  const { s, fill, redirects } = setup(false)
  s.openBookingModal('continental'); fill(); await s.submitBookingRequest()
  assert.equal(s.showWidget.value, false)
  assert.equal(s.formStatus.value, 'idle')
  assert.match(s.formError.value, /errors.send/)
  assert.equal(redirects.length, 0)
})


test('an empty form shows all server field errors together and stays open', async () => {
  const { s, requests, redirects } = setup()
  s.openBookingModal('chalet-zenit')
  await s.submitBookingRequest()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].privacyConsent, false)
  assert.deepEqual({ ...s.fieldErrors.value }, {
    firstName: 'required',
    lastName: 'required',
    email: 'required',
    preferredDates: 'required',
    guests: 'required',
    privacyConsent: 'consent',
  })
  assert.equal(s.showWidget.value, false)
  assert.equal(s.formStatus.value, 'idle')
  assert.equal(s.formError.value, '')
  s.firstName.value = 'Test'
  s.clearFieldError('firstName')
  assert.equal(s.fieldErrors.value.firstName, undefined)
  assert.equal(s.fieldErrors.value.email, 'required')
  assert.equal(redirects.length, 0)
  s.closeBookingModal(); s.openBookingModal('continental')
  assert.equal(Object.keys(s.fieldErrors.value).length, 0)
})


test('malformed email is highlighted from the server response', async () => {
  for (const email of ['invalid', 'guest@', 'guest@example', 'guest @example.com']) {
    const { s, requests, fill } = setup()
    s.openBookingModal('continental'); fill()
    s.email.value = email
    await s.submitBookingRequest()
    assert.equal(requests.length, 1)
    assert.equal(s.fieldErrors.value.email, 'email')
    assert.equal(s.formError.value, '')
    assert.equal(s.showWidget.value, false)
  }
})
