import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

// Run after npm run build:ftp. Exercise the actual generated PHP handler with SMTP mocked.
function deliver(handlerPath, email, hotelId, eventType = '', overrides = {}, fullResponse = false) {
  let source = readFileSync(handlerPath, 'utf8')
  const start = source.indexOf('function sendSmtpEmail(')
  const end = source.indexOf("if (($_SERVER['REQUEST_METHOD']", start)
  assert.ok(start > 0 && end > start)
  source = source.slice(0, start) + `
function sendSmtpEmail(array $config, array $recipients, string $subject, string $text, string $html, ?string $replyTo = null): array {
    $GLOBALS['testMails'][] = compact('recipients', 'subject', 'text', 'html');
    return ['ok' => true];
}
$_SERVER['REQUEST_METHOD'] = 'POST';
` + source.slice(end)
  source = source.replace("file_get_contents('php://input')", "file_get_contents('php://stdin')")
  source = source.replace('echo json_encode($payload,', "echo json_encode(array_merge($payload, ['mails' => $GLOBALS['testMails'] ?? []]),")
  const directory = mkdtempSync(join(tmpdir(), 'ftp-email-test-'))
  try {
    const file = join(directory, 'send-email.php')
    writeFileSync(file, source)
    if (eventType === 'ski_rental_request') {
      writeFileSync(join(directory, 'rental-emails.json'), readFileSync(join(dirname(handlerPath), 'rental-emails.json')))
    }
    const result = JSON.parse(execFileSync('php', [file], {
      encoding: 'utf8',
      input: JSON.stringify({ privacyConsent: true, email, hotelId, hotel: hotelId, eventType, widgetProvider: 'Test provider', firstName: 'Test', lastName: 'Guest', promoCode: 'TEST', preferredDates: 'Flexible dates', guests: 2, locale: 'en', ...overrides }),
      env: { ...process.env, SMTP_HOST: 'test.invalid', SMTP_USERNAME: 'sender@example.com', SMTP_FROM_EMAIL: 'sender@example.com', SMTP_PASSWORD: 'mock', SMTP_PORT: '465', SMTP_ENCRYPTION: 'ssl', EMAIL_RECIPIENTS: ' SUNDEVILDI@GMAIL.COM ,extra-admin@example.com' },
    }))
    return fullResponse ? result : result.mails
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

test('FTP artifact excludes Sundevil from admin and hotel copies but preserves guest delivery', () => {
  for (const [id, hotel] of [['chalet-lum-dor', 'info@lumdor.it'], ['chalet-zenit', 'info@chaletzenit.it'], ['chalet-ski', 'info@chaletski.it'], ['villa-carolina', 'info@villa-carolina.com'], ['somont', 'info@hotelsomont.com'], ['diamant', 'info@diamantsparesort.it']]) {
    for (const email of ['guest@example.com', 'sundevildi@gmail.com']) {
      const mails = deliver('dist-ftp/fursa-release/php/send-email.php', email, id)
      assert.equal(mails.length, 3)
      assert.deepEqual(mails[0].recipients, ['extra-admin@example.com', 'booking@fursadolomiti.com'])
      assert.deepEqual(mails[1].recipients, [email])
      assert.deepEqual(mails[2].recipients, [hotel])
      assert.equal(mails.filter(mail => mail.recipients.includes('sundevildi@gmail.com')).length, email === 'sundevildi@gmail.com' ? 1 : 0)
    }
  }
  const tracking = deliver('dist-ftp/fursa-release/php/send-email.php', 'guest@example.com', 'test-hotel', 'widget_redirect')
  assert.equal(tracking.length, 1)
  assert.ok(!tracking[0].recipients.includes('sundevildi@gmail.com'))
})

test('FTP build leaves the PHP source policy unchanged', () => {
  const mails = deliver('php/send-email.php', 'guest@example.com', 'chalet-zenit')
  assert.ok(mails[0].recipients.includes('sundevildi@gmail.com'))
  assert.deepEqual(mails[2].recipients, ['info@chaletzenit.it'])
})


test('PHP and FTP apply locale and delivery rules to all three booking modes', () => {
  for (const path of ['php/send-email.php', 'dist-ftp/fursa-release/php/send-email.php']) {
    for (const locale of ['ru', 'en', 'it']) {
      const labels = { ru: ['Администратору', 'Гостю'], en: ['For the administrator', 'For our guest'], it: ['All’amministratore', 'Al nostro ospite'] }[locale]
      for (const bookingMode of ['request', 'redirect', 'widget']) {
        const hotelId = { request: 'chalet-zenit', redirect: 'luna-mondschein', widget: 'luxury-chalet-p' }[bookingMode]
        const mails = deliver(path, 'guest@example.com', hotelId, '', { locale, bookingMode, promoCode: '', ...(bookingMode !== 'request' ? { preferredDates: '', guests: 0 } : {}) })
        assert.equal(mails.length, bookingMode === 'request' ? 3 : 2)
        const method = { ru: { request: 'Заявка по email', widget: 'Бронирование через виджет', redirect: 'Переход по ссылке' }, en: { request: 'Email request', widget: 'Booking through a widget', redirect: 'Redirect to booking website' }, it: { request: 'Richiesta via email', widget: 'Prenotazione tramite widget', redirect: 'Reindirizzamento al sito di prenotazione' } }[locale][bookingMode]
        assert.ok(mails[0].subject.includes(method))
        assert.ok(mails[0].html.includes(method))
        assert.ok(mails[0].text.includes(method))
        assert.ok(mails[0].subject.includes(labels[0]))
        assert.ok(mails[0].html.includes(labels[0]))
        assert.ok(mails[0].text.includes(labels[0]))
        assert.ok(mails.every(mail => !mail.subject.includes('Vercel')))
        assert.ok(!mails[1].subject.includes(labels[1]))
        const guestCopy = { ru: ['Спасибо за интерес к отелю', 'необходимо завершить процесс непосредственно на сайте отеля.'], en: ['Thank you for your interest in', 'complete the process directly on the hotel’s website.'], it: ['Grazie per il vostro interesse per', 'completare la procedura direttamente sul sito della struttura.'] }[locale]
        assert.ok(mails[1].subject.includes(guestCopy[0]))
        const inquiry = { ru: 'Спасибо за Ваш запрос! Отель или шале свяжется с Вами в ближайшее время.', en: 'Thank you for your inquiry! The hotel or chalet will contact you shortly.', it: 'Grazie per la Sua richiesta! L’hotel o lo chalet vi contatterà a breve.' }[locale]
        for (const content of [mails[1].text, mails[1].html]) {
          assert.equal(content.includes(guestCopy[1]), bookingMode === 'widget')
          assert.equal(content.includes(inquiry), bookingMode !== 'widget')
        }
        assert.ok(!mails[1].html.includes(labels[1]))
        assert.ok(!mails[1].text.includes(labels[1]))
        if (bookingMode === 'request') {
          assert.ok(mails[2].subject.includes(locale === 'it' ? 'All’hotel' : 'For the hotel'))
          assert.ok(mails[2].text.includes(locale === 'it' ? 'Date desiderate e richieste' : 'Preferred dates and requests'))
        }
        for (const mail of mails) {
          assert.equal(mail.text.includes('Flexible dates'), bookingMode === 'request')
        }
      }
    }
  }
})

test('FTP admin, guest and hotel emails use the same intact hotel image URL', () => {
  const images = [
    ['chalet-lum-dor', 'chalet-lum-dor/lum-dor-1.jpg'],
    ['chalet-invictus', 'chalet-invictus/invictus-1.jpg'],
    ['chalet-zenit', 'chalet-zenit/chalet-zenit1.png'],
    ['chalet-ski', 'chalet-ski/chalet-ski-1.jpg'],
    ['villa-carolina', 'villa-carolina/villa-carolina1.jpg'],
    ['somont', 'somont/somont-2.webp'],
    ['diamant', 'diamant/diamant-gallery-1.webp'],
  ]
  for (const [hotelId, imagePath] of images) {
    const imageUrl = `https://fursadolomiti.com/${imagePath}`
    for (const locale of ['ru', 'en', 'it']) {
      const mails = deliver('dist-ftp/fursa-release/php/send-email.php', 'guest@example.com', hotelId, '', {
        locale, bookingMode: 'request', hotelImage: imageUrl,
      })
      assert.equal(mails.length, 3)
      for (const [role, mail] of mails.entries()) {
        const sources = [...mail.html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1])
        assert.deepEqual(sources, [imageUrl], `${hotelId}, ${locale}, role ${role}`)
        assert.ok(readFileSync(`public/${imagePath}`).length > 0)
      }
    }
  }
})


test('Luna redirect admin and guest emails include the correct photo', () => {
  const imageUrl = 'https://fursadolomiti.com/hotel-luna/luna1.jpg'
  for (const locale of ['ru', 'en', 'it']) {
    const mails = deliver('dist-ftp/fursa-release/php/send-email.php', 'guest@example.com', 'luna-mondschein', '', {
      locale, bookingMode: 'redirect', hotelImage: imageUrl,
    })
    assert.equal(mails.length, 2)
    for (const mail of mails) {
      const sources = [...mail.html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1])
      assert.deepEqual(sources, [imageUrl])
    }
  }
})


test('PHP diagnostics distinguish widget notices and stay out of guest and hotel copies', () => {
  for (const path of ['php/send-email.php', 'dist-ftp/fursa-release/php/send-email.php']) {
    const [notice] = deliver(path, 'guest@example.com', 'test-hotel', 'widget_redirect', {
      pageUrl: 'https://fursadolomiti.com/en?secret=hidden#private',
    })
    assert.match(notice.text, /Event type: widget_redirect/)
    assert.match(notice.text, /validated by server/)
    assert.match(notice.text, /First name: Test/)
    assert.match(notice.text, /Last name: Guest/)
    assert.match(notice.text, /Email: guest@example.com/)
    assert.match(notice.text, /Request ID: [a-f0-9]{32}/)
    assert.doesNotMatch(notice.html, /secret=hidden|#private/)
    const mails = deliver(path, 'guest@example.com', 'chalet-zenit')
    assert.match(mails[0].text, /validated by server/)
    for (const mail of mails.slice(1)) assert.doesNotMatch(mail.text + mail.html, /Request ID|Connection IP/)
    for (const fields of [{ firstName: '' }, { lastName: ' ' }, { email: '' }, { email: 'invalid' }]) {
      for (const eventType of ['', 'widget_redirect']) {
        assert.equal(deliver(path, 'guest@example.com', 'chalet-zenit', eventType, fields).length, 0)
      }
    }
  }
})


test('PHP returns the same structured field errors as JavaScript', () => {
  for (const path of ['php/send-email.php', 'dist-ftp/fursa-release/php/send-email.php']) {
    const result = deliver(path, 'invalid', 'chalet-zenit', '', {
      firstName: ' ', lastName: '', preferredDates: '', guests: 0,
    }, true)
    assert.deepEqual(result.fieldErrors, { firstName: 'required', lastName: 'required', email: 'email', preferredDates: 'required', guests: 'guests' })
    assert.equal(result.mails.length, 0)
  }
})

test('PHP and FTP redirect guest emails include only safe booking links and localized inquiry text', () => {
  for (const path of ['php/send-email.php', 'dist-ftp/fursa-release/php/send-email.php']) {
    for (const locale of ['ru', 'en', 'it']) {
      for (const redirectUrl of ['https://hotel.example/booking?a=1&b=2', 'javascript:alert(1)', '']) {
        const [, guest] = deliver(path, 'guest@example.com', 'luna-mondschein', '', { locale, bookingMode: 'redirect', redirectUrl })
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
  }
})

test('PHP rejects missing or unaccepted consent before sending email', () => {
  for (const privacyConsent of [undefined, false, 'true', 1]) {
    const result = deliver('dist-ftp/fursa-release/php/send-email.php', 'guest@example.com', 'chalet-zenit', '', { privacyConsent }, true)
    assert.equal(result.fieldErrors.privacyConsent, 'consent')
    assert.deepEqual(result.mails, [])
  }
})

test('production sends ski rental requests to Fursa and the guest', () => {
  const path = 'dist-ftp/fursa-release/php/send-email.php'
  const rental = { location: 'selva', arrival: '2026-12-13', quantity: '2' }
  const mails = deliver(path, 'guest@example.com', '', 'ski_rental_request', rental)
  assert.equal(mails.length, 2)
  assert.ok(mails.every(mail => !mail.subject.includes('[Vercel]')))
  assert.deepEqual(mails[0].recipients, ['booking@fursadolomiti.com'])
  for (const value of ['Сельва-ди-Валь-Гардена', 'guest@example.com', '2026-12-13', 'Количество человек: 2']) {
    assert.ok(mails[0].text.includes(value))
  }

  for (const [locale, greeting] of Object.entries({ en: 'Hello!', it: 'Buongiorno!', ru: 'Добрый день!' })) {
    const guest = deliver(path, 'guest@example.com', '', 'ski_rental_request', { ...rental, locale })[1]
    assert.deepEqual(guest.recipients, ['guest@example.com'])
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
    assert.deepEqual(deliver(path, 'guest@example.com', '', 'ski_rental_request', { ...rental, location }), [])
  }

  const invalid = deliver(path, 'guest@example.com', '', 'ski_rental_request', {
    ...rental,
    privacyConsent: false,
  }, true)
  assert.deepEqual(invalid.fieldErrors, { privacyConsent: 'consent' })
  assert.deepEqual(invalid.mails, [])
})

test('Ortisei rental emails include the partner booking link in all languages', () => {
  const path = 'dist-ftp/fursa-release/php/send-email.php'
  const url = 'https://www.sportgardena.com/en/c/ski-rental-booking/?promocode=fursaholiday27'
  for (const [locale, greeting] of Object.entries({ en: 'Hello!', it: 'Buongiorno!', ru: 'Добрый день!' })) {
    const rental = { location: 'ortisei', locale, eventType: 'ski_rental_request' }
    const mails = deliver(path, 'guest@example.com', '', rental.eventType, rental)
    assert.equal(mails.length, 2)
    assert.ok(mails[0].text.includes('Ортизей'))
    const guest = mails[1]
    assert.ok(guest.text.startsWith(greeting))
    assert.ok(guest.text.includes(url))
    assert.match(guest.text, /SPORT GARDENA.*SG EVERESTSKI.*SG ALPINE RENTAL.*12%.*10%/s)
    assert.equal(guest.html.match(/<a href=/g).length, 7)
    assert.doesNotMatch(guest.text, /Dolomiti Adventures|15%|\{booking\}/)
  }
})

test('Santa Cristina rental emails include Ski Armin instructions in all languages', () => {
  const path = 'dist-ftp/fursa-release/php/send-email.php'
  const url = 'https://www.skiarmin.com/en/online-booking/'
  for (const [locale, greeting] of Object.entries({ en: 'Hello!', it: 'Buongiorno!', ru: 'Добрый день!' })) {
    const rental = { location: 'santaCristina', locale, eventType: 'ski_rental_request' }
    const mails = deliver(path, 'guest@example.com', '', rental.eventType, rental)
    assert.equal(mails.length, 2)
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
