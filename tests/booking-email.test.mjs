import assert from 'node:assert/strict'
import test from 'node:test'
import nodemailer from 'nodemailer'
import handler from '../api/send-email.js'
Object.assign(process.env, {
  SMTP_HOST: 'test.invalid',
  SMTP_USERNAME: 'sender@example.com',
  SMTP_PASSWORD: 'mock',
  EMAIL_RECIPIENTS: 'fursa@example.com,sundevil@example.com',
})
const body = {
  privacyConsent: true,
  hotelId: 'chalet-zenit',
  hotel: 'Chalet Zenit',
  firstName: 'Test',
  lastName: 'Guest',
  email: 'guest@example.com',
  preferredDates: 'January <flexible>',
  guests: 2,
  promoCode: 'FURSADOLOMITI',
  hotelImage: 'http://127.0.0.1:5180/chalet-zenit/chalet-zenit1.png',
}
async function run(locale, failCustomer = false, overrides = {}, headers = {}) {
  const sent = []
  nodemailer.createTransport = () => ({
    sendMail: async (mail) => {
      sent.push(mail)
      if (failCustomer && mail.to === body.email) throw new Error('Simulated SMTP rejection')
      return { accepted: Array.isArray(mail.to) ? mail.to : [mail.to], rejected: [] }
    },
  })
  let result, status
  await handler(
    { method: 'POST', headers, body: { ...body, locale, ...overrides } },
    {
      status(code) {
        status = code
        return this
      },
      json(value) {
        result = value
      },
    },
  )
  return { sent, result, status }
}
test('separate admin, simple hotel and localized customer emails', async () => {
  for (const [locale, thanks, adminTitle] of [
    ['ru', 'Спасибо за Ваш запрос! Отель или шале свяжется с Вами в ближайшее время.', 'Новая заявка на бронирование'],
    ['en', 'Thank you for your inquiry! The hotel or chalet will contact you shortly.', 'New booking request'],
    ['it', 'Grazie per la Sua richiesta! L’hotel o lo chalet vi contatterà a breve.', 'Nuova richiesta di prenotazione'],
  ]) {
    const { sent, result } = await run(locale)
    assert.deepEqual(sent[0].to, [
      'fursa@example.com',
      'sundevil@example.com',
      'booking@fursadolomiti.com',
      'sundevildi@gmail.com',
    ])
    const hotel = sent.find(
      (mail) => Array.isArray(mail.to) && /For the hotel|All’hotel/.test(mail.subject),
    )
    const customer = sent.find((mail) => mail.to === body.email)
    assert.match(sent[0].html, new RegExp(adminTitle))
    assert.match(sent[0].text, new RegExp(adminTitle))
    assert.match(hotel.html, locale === 'it' ? /Richiesta di soggiorno/ : /Booking request/)
    assert.match(hotel.text, locale === 'it' ? /Date desiderate e richieste/ : /Preferred dates and requests/)
    assert.doesNotMatch(hotel.text, /Спасибо|Thank you|Grazie/)
    assert.deepEqual(hotel.to, sent[0].to)
    assert.ok(sent.every(mail => mail.subject.startsWith('[Vercel] ')))
    assert.ok(sent.every(mail => !(Array.isArray(mail.to) ? mail.to : [mail.to]).includes('info@chaletzenit.it')))
    assert.deepEqual(sent[3].to, sent[0].to)
    assert.equal(sent[3].html, customer.html)
    assert.ok(hotel)
    assert.ok(customer)
    assert.ok(!customer.html.includes(body.email))
    assert.ok(!customer.text.includes(body.email))
    assert.ok(hotel.html.includes(body.email))
    assert.ok(sent[0].html.includes(body.email))
    for (const mail of sent) {
      assert.match(mail.html, /https:\/\/fursadolomiti.com\/chalet-zenit\/chalet-zenit1.png/)
      assert.doesNotMatch(mail.html, /127\.0\.0\.1/)
    }
    const roleLabels = {
      ru: ['Администратору', 'Гостю'],
      en: ['For the administrator', 'For our guest'],
      it: ['All’amministratore', 'Al nostro ospite'],
    }[locale]
    assert.ok(sent[0].subject.includes(roleLabels[0]))
    assert.ok(customer.subject.includes(roleLabels[1]))
    const guestCopy = { ru: 'Спасибо за интерес к отелю', en: 'Thank you for your interest in', it: 'Grazie per il vostro interesse per' }[locale]
    assert.ok(customer.subject.includes(guestCopy))
    assert.ok(customer.text.includes(thanks))
    assert.ok(customer.html.includes(thanks))
    assert.ok(sent[0].html.includes(roleLabels[0]))
    assert.ok(customer.html.includes(roleLabels[1]))
    assert.ok(customer.text.includes(roleLabels[1]))
    assert.match(hotel.subject, locale === 'it' ? /All’hotel · Richiesta di prenotazione/ : /For the hotel/)
    assert.equal(new Set([sent[0].subject, customer.subject, hotel.subject]).size, 3)
    for (const mail of [hotel, customer]) {
      assert.match(mail.text, /January <flexible>/)
      assert.doesNotMatch(mail.text, /timezone|geolocation|IP address/i)
      assert.match(mail.html, /&lt;flexible&gt;/)
    }
    assert.equal(result.customerEmailSent, true)
  }
})
test('customer failure is reported without losing the accepted request', async () => {
  const { result, status } = await run('en', true)
  assert.equal(status, 200)
  assert.equal(result.customerEmailSent, false)
})

test('Vercel administrators receive all three roles and guest copies are deduplicated', async () => {
  const savedRecipients = process.env.EMAIL_RECIPIENTS
  try {
    process.env.EMAIL_RECIPIENTS = 'sundevildi@gmail.com, BOOKING@FURSADOLOMITI.COM'
    for (const email of [
      'booking@fursadolomiti.com',
      'sundevildi@gmail.com',
      'guest@example.com',
    ]) {
      const { sent } = await run('ru', false, { email })
      assert.equal(sent.length, 4)
      for (const admin of ['booking@fursadolomiti.com', 'sundevildi@gmail.com']) {
        const received = sent.filter((mail) =>
          (Array.isArray(mail.to) ? mail.to : [mail.to]).includes(admin),
        )
        assert.equal(received.length, 3)
        for (const mail of sent) {
          if (Array.isArray(mail.to)) assert.ok(mail.to.filter((to) => to === admin).length <= 1)
        }
      }
    }
  } finally {
    process.env.EMAIL_RECIPIENTS = savedRecipients
  }
})

test('widget and link submissions send only admin and guest mail in the selected language', async () => {
  for (const bookingMode of ['widget', 'redirect']) {
    for (const locale of ['ru', 'en', 'it']) {
      const { sent, status, result } = await run(locale, false, {
        bookingMode, promoCode: '',
        preferredDates: '', guests: null,
      })
      assert.equal(status, 200)
      assert.equal(sent.length, 2)
      assert.equal(result.hotelEmailSent, null)
      assert.equal(result.customerEmailSent, true)
      assert.ok(sent.every(mail => !(Array.isArray(mail.to) && /For the hotel|All’hotel/.test(mail.subject))))
      assert.ok(sent.every(mail => !mail.text.includes(body.preferredDates)))
    }
  }
})

test('email requests validate dates and guest count even without a hotel recipient', async () => {
  for (const fields of [{ preferredDates: '' }, { guests: 0 }, { guests: 1.5 }, { guests: 101 }]) {
    const { status, sent } = await run('en', false, { hotelId: 'no-recipient', bookingMode: 'request', ...fields })
    assert.equal(status, 400)
    assert.equal(sent.length, 0)
  }
})

test('Vercel Invictus requests route the hotel template to admins and retain the destination in admin notes', async () => {
  for (const [locale, note] of [
    ['ru', 'Email отеля: info@chaletinvictus.it'],
    ['en', 'Hotel email: info@chaletinvictus.it'],
    ['it', 'Email della struttura: info@chaletinvictus.it'],
  ]) {
    const { status, sent, result } = await run(locale, false, {
      hotelId: 'chalet-invictus',
      hotel: 'Chalet Invictus',
      bookingMode: 'request',
    })
    assert.equal(status, 200)
    assert.equal(sent.length, 4)
    assert.equal(result.hotelEmailSent, true)
    const hotel = sent.find((mail) => Array.isArray(mail.to) && /Отелю|For the hotel|All’hotel/.test(mail.subject))
    assert.ok(hotel)
    assert.equal(hotel.replyTo, body.email)
    assert.ok(!hotel.html.includes(note))
    assert.ok(!hotel.text.includes(note))
    assert.ok(sent[0].html.includes('info@chaletinvictus.it'))
    assert.ok(sent[0].text.includes(note))
    const guest = sent.find((mail) => mail.to === body.email)
    assert.ok(guest)
    assert.ok(!guest.html.includes(note))
    assert.ok(!guest.text.includes(note))
    const existing = await run(locale)
    assert.ok(!existing.sent[0].html.includes(note))
    assert.ok(!existing.sent[0].text.includes(note))
  }
})

test('admin mail identifies each configured email destination', async () => {
  for (const [hotelId, address] of [
    ['chalet-zenit', 'info@chaletzenit.it'],
    ['chalet-ski', 'info@chaletski.it'],
    ['villa-carolina', 'info@villa-carolina.com'],
    ['diamant', 'info@diamantsparesort.it'],
    ['chalet-invictus', 'info@chaletinvictus.it'],
  ]) {
    const { sent, status } = await run('en', false, { hotelId, bookingMode: 'request' })
    assert.equal(status, 200)
    assert.ok(sent[0].text.includes(`Hotel email: ${address}`))
    assert.ok(sent[0].html.includes(address))
    assert.ok(sent.every(mail => !(Array.isArray(mail.to) ? mail.to : [mail.to]).includes(address)))
  }
})

test('admin mail explains widget, redirect and missing email without leaking markup', async () => {
  for (const [overrides, expected] of [
    [{ bookingMode: 'widget', widgetProvider: 'Booking Südtirol', preferredDates: '', guests: 0 }, ['Booking through a widget', 'Booking Südtirol']],
    [{ bookingMode: 'redirect', redirectUrl: 'https://www.hoteldiamant.it/?test=<value>' }, ['Redirect to booking website', 'https://www.hoteldiamant.it/?test=<value>']],
    [{ eventType: 'widget_redirect', widgetProvider: 'BookingExpert', redirectUrl: 'https://example.com/booking' }, ['Booking through a widget', 'BookingExpert']],
    [{ bookingMode: 'request', hotelId: 'unknown-hotel' }, ['Email request', 'No hotel email provided.']],
  ]) {
    const { sent, status } = await run('en', false, overrides)
    assert.equal(status, 200)
    for (const value of expected) assert.ok(sent[0].text.includes(value))
    assert.ok(sent[0].subject.includes(expected[0]))
    assert.match(sent[0].text, /Request status:/)
    assert.ok(!sent[0].html.includes('<value>'))
    assert.ok(sent[0].html.includes('Booking method'))
  }
})


test('empty contact fields cannot send a booking in any mode', async () => {
  for (const bookingMode of ['request', 'redirect', 'widget', 'widget_redirect']) {
    for (const fields of [{ firstName: ' ' }, { lastName: '' }, { email: '' }, { email: 'invalid' }]) {
      const { status, sent } = await run('en', false, { bookingMode, ...(bookingMode === 'widget_redirect' ? { eventType: 'widget_redirect', widgetProvider: 'BookingExpert' } : {}), ...fields })
      assert.equal(status, 400)
      assert.equal(sent.length, 0)
    }
  }
})

test('admin diagnostics retain widget contacts and escape client hints', async () => {
  const { status, sent } = await run('en', false, {
    eventType: 'widget_redirect', widgetProvider: 'BookingExpert',
    pageUrl: 'https://fursadolomiti.com/en?secret=hidden#private',
  }, { 'user-agent': 'TestBrowser <script>', origin: 'https://fursadolomiti.com', referer: 'https://fursadolomiti.com/?secret=hidden' })
  assert.equal(status, 200)
  assert.equal(sent.length, 1)
  assert.match(sent[0].text, /Event type: widget_redirect/)
  assert.match(sent[0].text, /validated by server/)
  assert.match(sent[0].text, /First name: Test/)
  assert.match(sent[0].text, /Last name: Guest/)
  assert.match(sent[0].text, /Email: guest@example.com/)
  assert.match(sent[0].text, /Browser \(User-Agent\): TestBrowser <script>/)
  assert.match(sent[0].html, /TestBrowser &lt;script&gt;/)
  assert.doesNotMatch(sent[0].html, /<script>|secret=hidden|#private/)
  assert.match(sent[0].text, /Request ID: [a-f0-9-]+/)
  const booking = await run('en', false, {}, { 'user-agent': 'AdminOnlyBrowser' })
  assert.match(booking.sent[0].text, /AdminOnlyBrowser/)
  for (const mail of booking.sent.slice(1)) assert.doesNotMatch(mail.text + mail.html, /AdminOnlyBrowser|Request ID|Connection IP/)
})


test('validation reports all invalid fields together without sending mail', async () => {
  const { status, result, sent } = await run('en', false, {
    firstName: ' ', lastName: '', email: 'invalid', preferredDates: '', guests: 0,
  })
  assert.equal(status, 400)
  assert.deepEqual(result.fieldErrors, { firstName: 'required', lastName: 'required', email: 'email', preferredDates: 'required', guests: 'guests' })
  assert.equal(sent.length, 0)
})

test('redirect guest email includes a safe booking link and localized inquiry text', async () => {
  for (const locale of ['ru', 'en', 'it']) {
    for (const redirectUrl of ['https://hotel.example/booking?a=1&b=2', 'javascript:alert(1)', '']) {
      const { sent } = await run(locale, false, { hotelId: 'luna-mondschein', bookingMode: 'redirect', redirectUrl })
      const guest = sent.find(mail => mail.to === body.email)
      const inquiry = { ru: 'Спасибо за Ваш запрос! Отель или шале свяжется с Вами в ближайшее время.', en: 'Thank you for your inquiry! The hotel or chalet will contact you shortly.', it: 'Grazie per la Sua richiesta! L’hotel o lo chalet vi contatterà a breve.' }[locale]
      assert.ok(guest.text.includes(inquiry))
      assert.ok(guest.html.includes(inquiry))
      if (redirectUrl.startsWith('https:')) {
        assert.ok(guest.text.includes(redirectUrl))
        assert.ok(guest.html.includes('href="https://hotel.example/booking?a=1&amp;b=2"'))
      } else {
        assert.doesNotMatch(guest.html, /href="(?:javascript:|https:\/\/hotel.example)/)
      }
    }
  }
})

test('consent must be explicitly granted before any email is sent', async () => {
  for (const privacyConsent of [undefined, false, 'true', 1]) {
    const { status, result, sent } = await run('en', false, { privacyConsent })
    assert.equal(status, 400)
    assert.equal(result.fieldErrors.privacyConsent, 'consent')
    assert.equal(sent.length, 0)
  }
})

test('Vercel sends a valid ski rental request to admins and the guest', async () => {
  const rental = {
    eventType: 'ski_rental_request',
    location: 'selva',
    arrival: '2026-12-13',
    quantity: '3',
  }
  const { status, sent } = await run('ru', false, rental)
  assert.equal(status, 200)
  assert.equal(sent.length, 3)
  assert.deepEqual(sent[0].to, ['booking@fursadolomiti.com', 'sundevildi@gmail.com'])
  for (const value of ['Сельва-ди-Валь-Гардена', body.email, '2026-12-13', 'Количество человек: 3']) {
    assert.ok(sent[0].text.includes(value))
  }

  for (const [locale, greeting] of Object.entries({ en: 'Hello!', it: 'Buongiorno!', ru: 'Добрый день!' })) {
    const [admin, guest, preview] = (await run(locale, false, rental)).sent
    assert.match(admin.subject, /^\[Vercel\] Администратору/)
    assert.match(preview.subject, /^\[Vercel\] Гостю/)
    assert.deepEqual(preview.to, admin.to)
    assert.equal(preview.text, guest.text)
    assert.equal(preview.html, guest.html)
    assert.equal(guest.to, body.email)
    const quantity = { en: 'Number of people', ru: 'Количество человек', it: 'Numero di persone' }[locale]
    for (const value of ['Test', 'Guest', 'guest@example.com', rental.arrival, `${quantity}: ${rental.quantity}`]) {
      assert.ok(guest.text.includes(value))
      assert.ok(guest.html.includes(value))
    }
    assert.ok(guest.text.startsWith(greeting))
    assert.ok(guest.text.includes('shopid=100040&discode=fursadolomiti'))
    assert.ok(guest.html.includes('shopid=100040&amp;discode=fursadolomiti'))
    assert.equal(guest.html.match(/<a href=/g).length, 3)
    assert.match(guest.html, /15%.*10%.*<strong>FursaDolomiti<\/strong>/)
  }
  for (const location of ['unknown', '']) {
    const blocked = await run('en', false, { ...rental, location })
    assert.equal(blocked.status, 400)
    assert.deepEqual(blocked.sent, [])
  }
  assert.equal((await run('en', true, rental)).status, 502)

  const sameAddress = await run('en', false, { ...rental, email: 'booking@fursadolomiti.com' })
  assert.deepEqual(sameAddress.sent[2].to, ['sundevildi@gmail.com'])

  const invalid = await run('ru', false, { ...rental, privacyConsent: false })
  assert.equal(invalid.status, 400)
  assert.deepEqual(invalid.result.fieldErrors, { privacyConsent: 'consent' })
  assert.deepEqual(invalid.sent, [])
})

test('Ortisei rental emails include the partner booking link in all languages', async () => {
  const url = 'https://www.sportgardena.com/en/c/ski-rental-booking/?promocode=fursaholiday27'
  for (const [locale, greeting] of Object.entries({ en: 'Hello!', it: 'Buongiorno!', ru: 'Добрый день!' })) {
    const rental = { location: 'ortisei', locale, eventType: 'ski_rental_request' }
    const { sent: mails } = await run(locale, false, rental)
    assert.equal(mails.length, 3)
    assert.ok(mails[0].text.includes('Ортизей'))
    const guest = mails[1]
    assert.ok(guest.text.startsWith(greeting))
    assert.ok(guest.text.includes(url))
    assert.match(guest.text, /SPORT GARDENA.*SG EVERESTSKI.*SG ALPINE RENTAL.*12%.*10%/s)
    assert.equal(guest.html.match(/<a href=/g).length, 7)
    assert.doesNotMatch(guest.text, /Dolomiti Adventures|15%|\{booking\}/)
  }
})

test('Santa Cristina rental emails include Ski Armin instructions in all languages', async () => {
  const url = 'https://www.skiarmin.com/en/online-booking/'
  for (const [locale, greeting] of Object.entries({ en: 'Hello!', it: 'Buongiorno!', ru: 'Добрый день!' })) {
    const rental = { location: 'santaCristina', locale, eventType: 'ski_rental_request' }
    const { sent: mails } = await run(locale, false, rental)
    assert.equal(mails.length, 3)
    assert.ok(mails[0].text.includes('Санта-Кристина-Вальгардена'))
    const guest = mails[1]
    assert.ok(guest.text.startsWith(greeting))
    assert.ok(guest.text.includes(url))
    assert.match(guest.text, /Ski Armin.*10%.*FursaDolomiti.*Remarks on the reservation.*FursaDolomiti/s)
    assert.ok(guest.html.includes(`href="https://www.skiarmin.com/${locale === 'it' ? 'it' : 'en'}/"`))
    assert.ok(guest.html.includes('href="mailto:info@skiarmin.com"'))
    assert.ok(guest.html.includes('Ski+Armin+Dursan+108+Santa+Cristina+Valgardena'))
    assert.ok(guest.html.includes('+39 0471 792199'))
    assert.doesNotMatch(guest.text, /mailto:|12%|15%|\{\w+\}/)
  }
})
