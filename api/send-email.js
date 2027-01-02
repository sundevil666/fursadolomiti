import rentals from '../php/rental-emails.json' with { type: 'json' }
import nodemailer from 'nodemailer'
import { randomUUID } from 'node:crypto'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const readRentalText = (value) => (typeof value === 'string' ? value.trim() : '')

export const availableRentalLocations = ['ortisei', 'santaCristina', 'selva'].filter(
  (location) => rentals[location].links['{booking}'][1].startsWith('https://'),
)

export function validateSkiRental(body) {
  const fieldErrors = {}
  const email = readRentalText(body.email)
  if (!readRentalText(body.firstName)) fieldErrors.firstName = 'required'
  if (!email) fieldErrors.email = 'required'
  else if (!emailPattern.test(email)) fieldErrors.email = 'email'
  if (!availableRentalLocations.includes(body.location)) {
    fieldErrors.location = 'required'
  }
  if (body.privacyConsent !== true) fieldErrors.privacyConsent = 'consent'
  return Object.keys(fieldErrors).length
    ? { status: 400, body: { error: 'Validation failed', fieldErrors } }
    : { status: 200, body: { ok: true } }
}

const getHeader = (request, name) => {
  const value = request.headers?.[name] ?? request.headers?.[name.toLowerCase()]
  return Array.isArray(value) ? value[0] : value
}

const decodeHeader = (value) => {
  if (!value) return 'Not available'

  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const escapeHtml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')

export default async function handler(request, response) {
  const smtpHost = process.env.SMTP_HOST
  const smtpPort = Number(process.env.SMTP_PORT || 465)
  const smtpEncryption = (process.env.SMTP_ENCRYPTION || 'ssl').toLowerCase()
  const smtpUsername = process.env.SMTP_USERNAME
  const smtpPassword = process.env.SMTP_PASSWORD
  const smtpFromEmail = process.env.SMTP_FROM_EMAIL || smtpUsername
  const recipientsValue = process.env.EMAIL_RECIPIENTS || 'sundevildi@gmail.com'
  const isSkiRentalRequest = request.body?.eventType === 'ski_rental_request'
  const recipients = isSkiRentalRequest
    ? ['booking@fursadolomiti.com', 'sundevildi@gmail.com']
    : [
        ...new Set(
          [...recipientsValue.split(','), 'booking@fursadolomiti.com', 'sundevildi@gmail.com']
            .map((recipient) => recipient.trim().toLowerCase())
            .filter(Boolean),
        ),
      ]

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    return response.status(405).json({ error: 'Method not allowed' })
  }

  const validationOnly = request.body?.eventType === 'ski_rental_validation'
  if (isSkiRentalRequest || validationOnly) {
    const result = validateSkiRental(request.body)
    if (result.status !== 200 || validationOnly) {
      return response.status(result.status).json(result.body)
    }
  }

  if (
    !smtpHost ||
    !smtpUsername ||
    !smtpPassword ||
    !smtpFromEmail ||
    !Number.isInteger(smtpPort) ||
    smtpPort < 1 ||
    !['ssl', 'tls', 'none'].includes(smtpEncryption) ||
    !emailPattern.test(smtpFromEmail) ||
    recipients.length === 0 ||
    recipients.some((recipient) => !emailPattern.test(recipient))
  ) {
    return response.status(500).json({ error: 'Email service is not configured' })
  }

  const createTransport = () =>
    nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpEncryption === 'ssl',
      requireTLS: smtpEncryption === 'tls',
      auth: { user: smtpUsername, pass: smtpPassword },
    })

  if (isSkiRentalRequest) {
    const email = readRentalText(request.body.email)
    const rental = rentals[request.body.location]
    const details = (fields) => {
      const lines = []
      for (const key of ['firstName', 'lastName', 'email', 'location', 'arrival', 'quantity']) {
        let value = key === 'location' ? fields[request.body.location] : readRentalText(request.body[key])
        if (key === 'arrival') value = value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3.$2.$1')
        if (value) lines.push(`${fields[key]}: ${value}`)
      }
      return [...lines, fields.consent].join('\n')
    }
    const text = details(rentals.fields.ru)

    try {
      const delivery = await createTransport().sendMail({
        from: `FursaDolomiti <${smtpFromEmail}>`,
        to: recipients,
        replyTo: email,
        subject: '[Vercel] Администратору · Заявка на прокат лыж и сноубордов',
        text,
        html: `<p>${escapeHtml(text).replaceAll('\n', '<br>')}</p>`,
      })
      if (delivery.accepted?.length !== recipients.length || delivery.rejected?.length) {
        return response.status(502).json({ error: 'Rental email was not accepted by every recipient' })
      }
      const locale = ['ru', 'it'].includes(request.body.locale) ? request.body.locale : 'en'
      const copy = rental[locale]
      const message = copy.paragraphs.join('\n\n')
      let guestText = message.replaceAll('**', '')
      let html = escapeHtml(message).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replaceAll('\n', '<br>')
      for (const [key, [label, url]] of Object.entries(rental.links)) {
        guestText = guestText.replace(key, url.startsWith('mailto:') ? label : label + ': ' + url)
        html = html.replace(key, '<a href="' + escapeHtml(url) + '">' + escapeHtml(label) + '</a>')
      }
      const fields = rentals.fields[locale]
      const summary = details(fields)
      const guestLabel = { ru: 'Гостю', en: 'For our guest', it: 'Al nostro ospite' }[locale]
      const guestMail = {
        from: `FursaDolomiti <${smtpFromEmail}>`,
        subject: `[Vercel] ${guestLabel} · ${copy.subject}`,
        text: `${guestText}\n\n${fields.title}\n${summary}`,
        html: `${html}<hr><strong>${escapeHtml(fields.title)}</strong><br>${escapeHtml(summary).replaceAll('\n', '<br>')}`,
      }
      const copyRecipients = recipients.filter((recipient) => recipient !== email.toLowerCase())
      const transporter = createTransport()
      const guest = await transporter.sendMail({ ...guestMail, to: email })
      if (guest.accepted?.length !== 1 || guest.rejected?.length) {
        return response.status(502).json({ error: 'Rental guest email delivery failed' })
      }
      if (copyRecipients.length) {
        // A preview failure should not prompt the guest to submit a second request.
        try {
          const preview = await transporter.sendMail({
            ...guestMail,
            to: copyRecipients,
            subject: `[Vercel] Гостю · ${copy.subject}`,
          })
          if (preview.accepted?.length !== copyRecipients.length || preview.rejected?.length) {
            console.error('Rental guest copy was not accepted by every administrator')
          }
        } catch {
          console.error('Rental guest copy delivery failed')
        }
      }
      return response.status(200).json({ ok: true })
    } catch {
      return response.status(502).json({ error: 'Rental email delivery failed' })
    }
  }

  const {
    eventType,
    widgetProvider,
    widgetAction,
    widgetSelection,
    redirectUrl,
    firstName,
    lastName,
    email,
    hotelId,
    hotel,
    promoCode,
    hotelImage,
    locale,
    localDateTime,
    timezone,
    submittedAt,
  } = request.body || {}
  const normalizedEventType = String(eventType || '').trim()
  const normalizedWidgetProvider = String(widgetProvider || '').trim()
  const normalizedWidgetAction = String(widgetAction || '').trim()
  const normalizedWidgetSelection = Array.isArray(widgetSelection) ? widgetSelection : []
  const normalizedRedirectUrl = String(redirectUrl || '').trim()
  const normalizedFirstName = String(firstName || '').trim()
  const normalizedLastName = String(lastName || '').trim()
  const normalizedEmail = String(email || '').trim()
  const normalizedHotelId = String(hotelId || '').trim()
  const normalizedHotel = String(hotel || '').trim()
  const normalizedPromoCode = String(promoCode || '').trim()
  const emailImages = new Map([
    ['chalet-zenit', 'https://fursadolomiti.com/chalet-zenit/chalet-zenit1.png'],
    ['chalet-ski', 'https://fursadolomiti.com/chalet-ski/chalet-ski-1.jpg'],
    ['villa-carolina', 'https://fursadolomiti.com/villa-carolina/villa-carolina1.jpg'],
    ['somont', 'https://fursadolomiti.com/somont/somont-2.webp'],
    ['diamant', 'https://fursadolomiti.com/diamant/diamant-gallery-1.webp'],
  ])
  const normalizedHotelImage = emailImages.get(normalizedHotelId) || String(hotelImage || '').trim()
  const normalizedLocale = String(locale || '').trim() || 'Not available'
  const normalizedLocalDateTime = String(localDateTime || '').trim() || 'Not available'
  const normalizedTimezone = String(timezone || '').trim() || 'Not available'
  const normalizedSubmittedAt = String(submittedAt || '').trim() || new Date().toISOString()

  const isWidgetTrackingEvent = normalizedEventType === 'widget_redirect'
  const hotelRecipients = new Map([
    ['chalet-zenit', 'info@chaletzenit.it'],
    ['chalet-lum-dor', 'info@lumdor.it'],
    ['chalet-invictus', 'info@chaletinvictus.it'],
    ['chalet-ski', 'info@chaletski.it'],
    ['villa-carolina', 'info@villa-carolina.com'],
    ['somont', 'info@hotelsomont.com'],
    ['diamant', 'info@diamantsparesort.it'],
  ])
  const bookingMode = String(request.body?.bookingMode || '').trim()
  const hotelRecipient = !isWidgetTrackingEvent && !['widget', 'redirect'].includes(bookingMode) && hotelRecipients.get(normalizedHotelId)
  const isEmailOnlyRequest = !isWidgetTrackingEvent && !['widget', 'redirect'].includes(bookingMode) && Boolean(hotelRecipient)
  const subjectPrefix = '[Vercel] '
  const preferredDates = String(request.body?.preferredDates || '').trim()
  const submittedGuests = request.body?.guests
  const guests = Number(submittedGuests)
  const isBookingRequest = !isWidgetTrackingEvent && (bookingMode === 'request' || Boolean(hotelRecipient))
  // Return every invalid field in one response; the client only renders these codes.
  const fieldErrors = {}
  if (request.body?.privacyConsent !== true) fieldErrors.privacyConsent = 'consent'
  if (!normalizedFirstName) fieldErrors.firstName = 'required'
  if (!normalizedLastName) fieldErrors.lastName = 'required'
  if (!normalizedEmail) fieldErrors.email = 'required'
  else if (!emailPattern.test(normalizedEmail)) fieldErrors.email = 'email'
  if (isBookingRequest) {
    if (!preferredDates) fieldErrors.preferredDates = 'required'
    else if ([...preferredDates].length > 2000) fieldErrors.preferredDates = 'datesTooLong'
    if (submittedGuests == null || (typeof submittedGuests === 'string' && !submittedGuests.trim())) fieldErrors.guests = 'required'
    else if (!Number.isInteger(guests) || guests < 1 || guests > 100) fieldErrors.guests = 'guests'
  }
  if (Object.keys(fieldErrors).length) {
    return response.status(400).json({ error: 'Validation failed', fieldErrors })
  }
  if (!normalizedHotelId || !normalizedHotel || (isWidgetTrackingEvent && !normalizedWidgetProvider)) {
    return response.status(400).json({ error: 'Booking context is incomplete' })
  }

  const emailLocale = normalizedLocale.toLowerCase().split('-')[0]
  const adminCopies = {
    ru: {
      title: 'Новая заявка на бронирование',
      tracking: 'Пользователь ушел в бронирование',
      hotel: 'Отель',
      provider: 'Провайдер',
      action: 'Действие',
      date: 'Дата заявки',
      url: 'URL перехода',
      selectionTitle: 'Что выбрал пользователь',
      selection: 'Выбор',
      locale: 'Язык сайта',
      timezone: 'Часовой пояс пользователя',
      utc: 'Время UTC',
      country: 'Страна',
      city: 'Город',
      interest: 'заинтересован(а) в',
      promo: 'Промокод',
      main: 'Главная информация',
      firstName: 'Имя',
      lastName: 'Фамилия',
      fullName: 'Имя и фамилия',
      reply: 'Ответить клиенту',
      context: 'Контекст заявки',
      location: 'Примерное местоположение',
      region: 'Регион',
      locationTimezone: 'Часовой пояс локации',
      notice: 'Служебное уведомление',
      dates: 'Желаемые даты и пожелания',
      guests: 'Количество гостей',
      unknown: 'Нет данных',
      bookingMethod: 'Способ бронирования',
      emailRequest: 'Заявка по email',
      widgetBooking: 'Бронирование через виджет',
      linkBooking: 'Переход по ссылке',
      hotelEmail: 'Email отеля',
      missingHotelEmail: 'Email отеля не предоставлен. Заявка отправляется только администрации.',
      geoNote:
        'Местоположение определяется приблизительно по данным инфраструктуры и может отличаться от фактического.',
    },
    en: {
      title: 'New booking request',
      tracking: 'User proceeded to booking',
      hotel: 'Hotel',
      provider: 'Provider',
      action: 'Action',
      date: 'Request date',
      url: 'Redirect URL',
      selectionTitle: 'User selection',
      selection: 'Selection',
      locale: 'Website language',
      timezone: 'User timezone',
      utc: 'Submitted at (UTC)',
      country: 'Country',
      city: 'City',
      interest: 'is interested in',
      promo: 'Promo code',
      main: 'Main information',
      firstName: 'First name',
      lastName: 'Last name',
      fullName: 'Full name',
      reply: 'Reply to guest',
      context: 'Request context',
      location: 'Approximate location',
      region: 'Region',
      locationTimezone: 'Location timezone',
      notice: 'Service notification',
      dates: 'Preferred dates and requests',
      guests: 'Number of guests',
      unknown: 'Not available',
      bookingMethod: 'Booking method',
      emailRequest: 'Email request',
      widgetBooking: 'Booking through a widget',
      linkBooking: 'Redirect to booking website',
      hotelEmail: 'Hotel email',
      missingHotelEmail: 'No hotel email provided. The request is sent to the administrators only.',
      geoNote:
        'Location is estimated from infrastructure data and may differ from the actual location.',
    },
    it: {
      title: 'Nuova richiesta di prenotazione',
      tracking: 'L’utente è passato alla prenotazione',
      hotel: 'Hotel',
      provider: 'Fornitore',
      action: 'Azione',
      date: 'Data della richiesta',
      url: 'URL di destinazione',
      selectionTitle: 'Selezione dell’utente',
      selection: 'Selezione',
      locale: 'Lingua del sito',
      timezone: 'Fuso orario dell’utente',
      utc: 'Invio (UTC)',
      country: 'Paese',
      city: 'Città',
      interest: 'è interessato/a a',
      promo: 'Codice promozionale',
      main: 'Informazioni principali',
      firstName: 'Nome',
      lastName: 'Cognome',
      fullName: 'Nome e cognome',
      reply: 'Rispondi al cliente',
      context: 'Contesto della richiesta',
      location: 'Posizione approssimativa',
      region: 'Regione',
      locationTimezone: 'Fuso orario della posizione',
      notice: 'Notifica di servizio',
      dates: 'Date desiderate e richieste',
      guests: 'Numero di ospiti',
      unknown: 'Non disponibile',
      bookingMethod: 'Modalità di prenotazione',
      emailRequest: 'Richiesta via email',
      widgetBooking: 'Prenotazione tramite widget',
      linkBooking: 'Reindirizzamento al sito di prenotazione',
      hotelEmail: 'Email della struttura',
      missingHotelEmail: 'Email della struttura non fornita. La richiesta viene inviata solo agli amministratori.',
      geoNote:
        'La posizione è stimata dai dati dell’infrastruttura e può differire da quella effettiva.',
    },
  }
  const adminCopy = adminCopies[emailLocale] || adminCopies.en
  const roleSubjects = {
    ru: {
      admin: 'Администратору · Новая заявка',
      guest: 'Гостю · Спасибо за интерес к отелю',
      hotel: 'Отелю · Запрос на бронирование',
    },
    en: {
      admin: 'For the administrator · New request',
      guest: 'For our guest · Thank you for your interest in',
      hotel: 'For the hotel · Booking request',
    },
    it: {
      admin: 'All’amministratore · Nuova richiesta',
      guest: 'Al nostro ospite · Grazie per il vostro interesse per',
      hotel: 'All’hotel · Richiesta di prenotazione',
    },
  }
  const roleSubject = roleSubjects[emailLocale] || roleSubjects.en
  const fullName = `${normalizedFirstName} ${normalizedLastName}`
  const country = getHeader(request, 'x-vercel-ip-country') || adminCopy.unknown
  const region = getHeader(request, 'x-vercel-ip-country-region') || adminCopy.unknown
  const city = decodeHeader(getHeader(request, 'x-vercel-ip-city'))
  const locationTimezone = getHeader(request, 'x-vercel-ip-timezone') || adminCopy.unknown
  const subjectDate = normalizedSubmittedAt.slice(0, 10)
  const safe = {
    fullName: escapeHtml(fullName),
    firstName: escapeHtml(normalizedFirstName),
    lastName: escapeHtml(normalizedLastName),
    email: escapeHtml(normalizedEmail),
    hotel: escapeHtml(normalizedHotel),
    promoCode: escapeHtml(normalizedPromoCode),
    hotelImage: escapeHtml(normalizedHotelImage),
    locale: escapeHtml(normalizedLocale),
    localDateTime: escapeHtml(normalizedLocalDateTime),
    timezone: escapeHtml(normalizedTimezone),
    submittedAt: escapeHtml(normalizedSubmittedAt),
    country: escapeHtml(country),
    region: escapeHtml(region),
    city: escapeHtml(city),
    locationTimezone: escapeHtml(locationTimezone),
  }
  const widgetSelectionText = normalizedWidgetSelection
    .map((entry) => {
      const label = String(entry?.label || '').trim()
      const value = String(entry?.value || '').trim()
      return label && value ? `${label}: ${value}` : ''
    })
    .filter(Boolean)
  const safeWidgetSelection = widgetSelectionText.map((entry) => escapeHtml(entry))
  const row = (label, value, highlighted = false) => `
    <tr>
      <td width="38%" valign="top" style="padding:13px 16px;border-bottom:1px solid #e8dfcc;color:#756b5c;font-size:12px;line-height:18px;text-transform:uppercase;letter-spacing:.4px;">${label}</td>
      <td valign="top" style="padding:13px 16px;border-bottom:1px solid #e8dfcc;color:#08211f;font-size:14px;line-height:20px;font-weight:${highlighted ? '700' : '500'};">${value}</td>
    </tr>`
  const bookingMethod = isWidgetTrackingEvent || bookingMode === 'widget'
    ? adminCopy.widgetBooking
    : bookingMode === 'redirect' ? adminCopy.linkBooking : adminCopy.emailRequest
  const adminTitle = `${roleSubject.admin.split(' · ')[0]} · ${isWidgetTrackingEvent ? adminCopy.tracking : adminCopy.title} · ${bookingMethod}`
  const subject = `${subjectPrefix}FursaDolomiti — ${adminTitle} — ${normalizedHotel} — ${fullName} — ${subjectDate}`
  const modeNotes = {"ru": ["Статус заявки", "Получены контакты гостя для бронирования через виджет. Дальнейшее оформление проходит в виджете.", "Получены контакты гостя для бронирования на внешнем сайте по ссылке ниже.", "Получена заявка по email. Администратору или отелю нужно связаться с гостем для дальнейшего оформления."], "en": ["Request status", "Guest contact details received for booking through a widget. The guest completes the booking in the widget.", "Guest contact details received for booking on the external website linked below.", "Email request received. The administrator or hotel needs to contact the guest to arrange the booking."], "it": ["Stato della richiesta", "Ricevuti i recapiti dell’ospite per la prenotazione tramite widget. L’ospite prosegue nel widget.", "Ricevuti i recapiti dell’ospite per la prenotazione sul sito esterno indicato sotto.", "Richiesta ricevuta via email. L’amministratore o la struttura deve contattare l’ospite per proseguire."]}
  const modeNote = modeNotes[emailLocale] || modeNotes.en
  const bookingDetails = [[adminCopy.bookingMethod, bookingMethod]]
  bookingDetails.push([modeNote[0], modeNote[isWidgetTrackingEvent || bookingMode === 'widget' ? 1 : bookingMode === 'redirect' ? 2 : 3]])
  if (isWidgetTrackingEvent || bookingMode === 'widget') {
    bookingDetails.push([adminCopy.provider, normalizedWidgetProvider || adminCopy.unknown])
  } else if (bookingMode === 'redirect') {
    bookingDetails.push([adminCopy.url, normalizedRedirectUrl || adminCopy.unknown])
  } else {
    bookingDetails.push([adminCopy.hotelEmail, hotelRecipient || adminCopy.missingHotelEmail])
  }
  // Headers and client context are diagnostic hints, not proof of a human or site origin.
  const diagnosticValue = (value) => typeof value === 'string'
    ? value.replace(/[\r\n\t]/g, ' ').slice(0, 512) || adminCopy.unknown
    : adminCopy.unknown
  const sourceUrl = (value) => {
    try {
      const url = new URL(value)
      return ['http:', 'https:'].includes(url.protocol) ? `${url.origin}${url.pathname}` : adminCopy.unknown
    } catch { return adminCopy.unknown }
  }
  const diagnosticLabels = {
    ru: ['Тип события', 'Контактные данные', 'ID запроса', 'Получено сервером (UTC)', 'Браузер (User-Agent)', 'Origin (сообщён клиентом)', 'Referer (без параметров)', 'IP соединения', 'IP через прокси (не проверен)', 'Страница (сообщена клиентом)', 'Язык браузера', 'Источник Fetch'],
    en: ['Event type', 'Contact details', 'Request ID', 'Server received at (UTC)', 'Browser (User-Agent)', 'Origin (client supplied)', 'Referer (without query)', 'Connection IP', 'Proxy IP (unverified)', 'Page (client supplied)', 'Browser language', 'Fetch source'],
    it: ['Tipo di evento', 'Dati di contatto', 'ID richiesta', 'Ricevuto dal server (UTC)', 'Browser (User-Agent)', 'Origin (dal client)', 'Referer (senza parametri)', 'IP connessione', 'IP proxy (non verificato)', 'Pagina (dal client)', 'Lingua del browser', 'Origine Fetch'],
  }[emailLocale] || ['Event type', 'Contact details', 'Request ID', 'Server received at (UTC)', 'Browser (User-Agent)', 'Origin (client supplied)', 'Referer (without query)', 'Connection IP', 'Proxy IP (unverified)', 'Page (client supplied)', 'Browser language', 'Fetch source']
  const contactStatus = ({ ru: 'Имя, фамилия и email проверены сервером', en: 'First name, last name and email validated by server', it: 'Nome, cognome ed email verificati dal server' }[emailLocale] || 'First name, last name and email validated by server')
  if (isWidgetTrackingEvent) {
    bookingDetails.push([adminCopy.firstName, normalizedFirstName], [adminCopy.lastName, normalizedLastName], ['Email', normalizedEmail])
  }
  const diagnosticValues = [
    isWidgetTrackingEvent ? 'widget_redirect' : 'booking_form', contactStatus,
    randomUUID(), new Date().toISOString(), getHeader(request, 'user-agent'),
    getHeader(request, 'origin'), sourceUrl(getHeader(request, 'referer')),
    request.socket?.remoteAddress, getHeader(request, 'x-forwarded-for'),
    sourceUrl(request.body?.pageUrl), getHeader(request, 'accept-language'),
    getHeader(request, 'sec-fetch-site'),
  ]
  bookingDetails.push(...diagnosticLabels.map((label, index) => [label, diagnosticValue(diagnosticValues[index])]))
  const bookingDetailsHtml = bookingDetails.map(([label, value]) => row(label, escapeHtml(value), true)).join('')
  const bookingDetailsText = bookingDetails.map(([label, value]) => `${label}: ${value}`)
  const htmlMessage = isWidgetTrackingEvent
    ? `
    <div style="margin:0;padding:32px 12px;background-color:#f1eadb;font-family:Arial,Helvetica,sans-serif;color:#08211f;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:680px;margin:0 auto;border-collapse:separate;background-color:#fffaf0;border:1px solid #e5dbc6;border-radius:16px;box-shadow:0 14px 40px rgba(48,38,16,.12);overflow:hidden;">
        <tr>
          <td style="padding:28px 32px 30px;background-color:#175445;color:#fffaf0;">
            <div style="color:#d7e3d9;font-size:11px;line-height:16px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">FursaDolomiti · Widget Tracking</div>
            <div style="margin-top:13px;color:#fffaf0;font-size:27px;line-height:34px;font-weight:700;">${escapeHtml(adminTitle)}</div>
            <div style="margin-top:12px;color:#f5eedf;font-size:15px;line-height:22px;"><strong style="color:#ffffff;">${safe.hotel}</strong> · ${escapeHtml(normalizedWidgetProvider)}</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 32px 8px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background-color:#ffffff;border:1px solid #e8dfcc;border-radius:10px;">
              ${row(adminCopy.hotel, safe.hotel, true)}
              ${bookingDetailsHtml}
              ${isBookingRequest ? row(adminCopy.dates, escapeHtml(preferredDates), true) + row(adminCopy.guests, String(guests), true) : ''}
              ${row(adminCopy.provider, escapeHtml(normalizedWidgetProvider), true)}
              ${row(adminCopy.action, escapeHtml(normalizedWidgetAction || adminCopy.unknown))}
              ${row(adminCopy.date, safe.localDateTime, true)}
              ${row(adminCopy.url, escapeHtml(normalizedRedirectUrl || adminCopy.unknown))}
            </table>
          </td>
        </tr>
        ${
          safeWidgetSelection.length
            ? `<tr><td style="padding:18px 32px 8px;"><div style="margin-bottom:13px;color:#175445;font-size:18px;line-height:24px;font-weight:700;">${adminCopy.selectionTitle}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background-color:#ffffff;border:1px solid #e8dfcc;border-radius:10px;">${safeWidgetSelection
                .map((entry) => row(adminCopy.selection, entry))
                .join('')}</table></td></tr>`
            : ''
        }
        <tr>
          <td style="padding:18px 32px 32px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background-color:#ffffff;border:1px solid #e8dfcc;border-radius:10px;">
              ${row(adminCopy.locale, safe.locale)}
              ${row(adminCopy.timezone, safe.timezone)}
              ${row(adminCopy.utc, safe.submittedAt)}
              ${row(adminCopy.country, safe.country)}
              ${row(adminCopy.city, safe.city)}
            </table>
          </td>
        </tr>
      </table>
    </div>`
    : `
    <div style="margin:0;padding:32px 12px;background-color:#f1eadb;font-family:Arial,Helvetica,sans-serif;color:#08211f;">
      <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safe.fullName} — ${safe.hotel} — ${safe.localDateTime}</div>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:680px;margin:0 auto;border-collapse:separate;background-color:#fffaf0;border:1px solid #e5dbc6;border-radius:16px;box-shadow:0 14px 40px rgba(48,38,16,.12);overflow:hidden;">
        <tr>
          <td style="padding:28px 32px 30px;background-color:#175445;color:#fffaf0;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
              <tr>
                <td style="color:#d7e3d9;font-size:11px;line-height:16px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">FursaDolomiti · Booking Desk</td>
                <td align="right" style="color:#d7e3d9;font-size:11px;line-height:16px;">${safe.locale.toUpperCase()}</td>
              </tr>
            </table>
            <div style="margin-top:13px;color:#fffaf0;font-size:27px;line-height:34px;font-weight:700;">${escapeHtml(adminTitle)}</div>
            <div style="margin-top:12px;color:#f5eedf;font-size:15px;line-height:22px;"><strong style="color:#ffffff;">${safe.fullName}</strong> ${adminCopy.interest} <strong style="color:#ffffff;">${safe.hotel}</strong></div>
            ${normalizedPromoCode ? `<div style="margin-top:18px;display:inline-block;padding:8px 12px;background-color:#fffaf0;border-radius:999px;color:#175445;font-size:12px;line-height:16px;font-weight:700;">${adminCopy.promo}: ${safe.promoCode}</div>` : ''}
          </td>
        </tr>
        ${
          safe.hotelImage
            ? `<tr><td style="background-color:#e8dfcc;"><img src="${safe.hotelImage}" width="680" alt="${safe.hotel}" style="display:block;width:100%;max-width:680px;height:auto;max-height:300px;object-fit:cover;border:0;"></td></tr>`
            : ''
        }
        <tr>
          <td style="padding:28px 32px 8px;">
            <div style="margin-bottom:13px;color:#175445;font-size:18px;line-height:24px;font-weight:700;">${adminCopy.main}</div>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background-color:#ffffff;border:1px solid #e8dfcc;border-radius:10px;">
              ${row(adminCopy.firstName, safe.firstName)}
              ${row(adminCopy.lastName, safe.lastName)}
              ${row('Email', `<span style="color:#08211f;text-decoration:none;">${safe.email}</span>`, true)}
              ${row(adminCopy.hotel, safe.hotel, true)}
              ${bookingDetailsHtml}
              ${isBookingRequest ? row(adminCopy.dates, escapeHtml(preferredDates), true) + row(adminCopy.guests, String(guests), true) : ''}
              ${normalizedPromoCode ? row(adminCopy.promo, safe.promoCode, true) : ''}
              ${row(adminCopy.date, safe.localDateTime, true)}
            </table>
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:16px;">
              <tr>
                <td bgcolor="#175445" style="border-radius:999px;">
                  <a href="mailto:${safe.email}?subject=${encodeURIComponent(`FursaDolomiti — ${normalizedHotel}`)}" style="display:inline-block;padding:12px 20px;color:#ffffff;text-decoration:none;font-size:14px;line-height:18px;font-weight:700;">${adminCopy.reply}</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 32px 8px;">
            <div style="margin-bottom:13px;color:#175445;font-size:18px;line-height:24px;font-weight:700;">${adminCopy.context}</div>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background-color:#ffffff;border:1px solid #e8dfcc;border-radius:10px;">
              ${row(adminCopy.locale, safe.locale)}
              ${row(adminCopy.timezone, safe.timezone)}
              ${row(adminCopy.utc, safe.submittedAt)}
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 32px 32px;">
            <div style="margin-bottom:13px;color:#175445;font-size:18px;line-height:24px;font-weight:700;">${adminCopy.location}</div>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background-color:#ffffff;border:1px solid #e8dfcc;border-radius:10px;">
              ${row(adminCopy.country, safe.country)}
              ${row(adminCopy.region, safe.region)}
              ${row(adminCopy.city, safe.city)}
              ${row(adminCopy.locationTimezone, safe.locationTimezone)}
            </table>
            <div style="margin-top:14px;padding:12px 14px;background-color:#f4edde;border-left:3px solid #c6a86a;color:#796e5f;font-size:11px;line-height:17px;">${adminCopy.geoNote}</div>
            <div style="margin-top:24px;padding-top:18px;border-top:1px solid #e8dfcc;color:#998d7b;font-size:11px;line-height:17px;text-align:center;">${adminCopy.notice} · fursadolomiti.com</div>
          </td>
        </tr>
      </table>
    </div>`
  const message = isWidgetTrackingEvent
    ? [
        adminTitle,
        '',
        `${adminCopy.hotel}: ${normalizedHotel}`,
        ...bookingDetailsText,
        `${adminCopy.provider}: ${normalizedWidgetProvider || adminCopy.unknown}`,
        `${adminCopy.action}: ${normalizedWidgetAction || adminCopy.unknown}`,
        `${adminCopy.url}: ${normalizedRedirectUrl || adminCopy.unknown}`,
        '',
        ...(widgetSelectionText.length
          ? [adminCopy.selectionTitle, ...widgetSelectionText, '']
          : []),
        `${adminCopy.locale}: ${normalizedLocale}`,
        `${adminCopy.timezone}: ${normalizedTimezone}`,
        `${adminCopy.utc}: ${normalizedSubmittedAt}`,
        `${adminCopy.country}: ${country}`,
        `${adminCopy.region}: ${region}`,
        `${adminCopy.city}: ${city}`,
        `${adminCopy.locationTimezone}: ${locationTimezone}`,
      ].join('\n')
    : [
        adminTitle,
        '',
        `${adminCopy.firstName}: ${normalizedFirstName}`,
        `${adminCopy.lastName}: ${normalizedLastName}`,
        `${adminCopy.fullName}: ${fullName}`,
        `Email: ${normalizedEmail}`,
        `${adminCopy.hotel}: ${normalizedHotel}`,
        ...bookingDetailsText,
        ...(isBookingRequest
          ? [`${adminCopy.dates}: ${preferredDates}`, `${adminCopy.guests}: ${guests}`]
          : []),
        ...(normalizedPromoCode ? [`${adminCopy.promo}: ${normalizedPromoCode}`] : []),
        '',
        `${adminCopy.locale}: ${normalizedLocale}`,
        `${adminCopy.date}: ${normalizedLocalDateTime}`,
        `${adminCopy.timezone}: ${normalizedTimezone}`,
        `${adminCopy.utc}: ${normalizedSubmittedAt}`,
        '',
        adminCopy.location,
        `${adminCopy.country}: ${country}`,
        `${adminCopy.region}: ${region}`,
        `${adminCopy.city}: ${city}`,
        `${adminCopy.locationTimezone}: ${locationTimezone}`,
      ].join('\n')
  const customerLocale = ['ru', 'en', 'it'].includes(normalizedLocale.toLowerCase().split('-')[0])
    ? normalizedLocale.toLowerCase().split('-')[0]
    : 'en'
  const copies = {
    ru: {
      subject: 'Ваша заявка получена',
      title: 'Заявка на бронирование',
      guestTitle: 'Вы выбрали',
      thanks: 'Спасибо, что воспользовались сайтом FursaDolomiti!',
      requestThanks: 'Спасибо за Ваш запрос! Отель или шале свяжется с Вами в ближайшее время.',
      note: 'Это письмо не является подтверждением бронирования.\nДля оформления бронирования необходимо завершить процесс непосредственно на сайте отеля.',
      hotel: 'Отель',
      name: 'Имя и фамилия',
      email: 'Email',
      dates: 'Желаемые даты и пожелания',
      guests: 'Количество гостей',
    },
    en: {
      subject: 'Your request has been received',
      title: 'Booking request',
      guestTitle: 'You chose',
      thanks: 'Thank you for using the FursaDolomiti website!',
      requestThanks: 'Thank you for your inquiry! The hotel or chalet will contact you shortly.',
      note: 'This email is not a booking confirmation.\nTo make a booking, you must complete the process directly on the hotel’s website.',
      hotel: 'Hotel',
      name: 'Full name',
      email: 'Email',
      dates: 'Preferred dates and requests',
      guests: 'Number of guests',
    },
    it: {
      subject: 'La vostra richiesta è stata ricevuta',
      title: 'Richiesta di soggiorno',
      guestTitle: 'Avete scelto',
      thanks: 'Grazie per aver utilizzato il sito FursaDolomiti!',
      requestThanks: 'Grazie per la Sua richiesta! L’hotel o lo chalet vi contatterà a breve.',
      note: 'Questa email non costituisce una conferma di prenotazione.\nPer prenotare è necessario completare la procedura direttamente sul sito della struttura.',
      hotel: 'Hotel',
      name: 'Nome e cognome',
      email: 'Email',
      dates: 'Date desiderate e richieste',
      guests: 'Numero di ospiti',
    },
  }
  const bookingEmail = (language, customer) => {
    const copy = copies[language] || copies.en
    const redirectNotes = {
  "ru": "Спасибо за интерес к отелю «{hotel}»!\nЭто письмо не является подтверждением бронирования.\nЕсли вы уже завершили оформление на сайте отеля, повторно отправлять заявку или оформлять бронирование по ссылке из этого письма не нужно. Дальнейший ответ вы получите от отеля.\nЕсли вы ещё не завершили оформление, необходимо завершить процесс непосредственно на сайте отеля.",
  "en": "Thank you for your interest in {hotel}!\nThis email is not a booking confirmation.\nIf you have already completed the process on the hotel’s website, you do not need to submit another request or book again using the link in this email. The hotel will respond to you directly.\nIf you have not finished yet, you must complete the process directly on the hotel’s website.",
  "it": "Grazie per il vostro interesse per {hotel}!\nQuesta email non costituisce una conferma di prenotazione.\nSe avete già completato la procedura sul sito della struttura, non dovete inviare un’altra richiesta né prenotare di nuovo tramite il link in questa email. Riceverete la risposta direttamente dalla struttura.\nSe non avete ancora terminato, è necessario completare la procedura direttamente sul sito della struttura."
}
    const redirectLabels = {"ru": "Перейти на сайт отеля", "en": "Go to the hotel’s website", "it": "Vai al sito della struttura"}
    const isWidgetBooking = bookingMode === 'widget'
    const usesInquiryCopy = !isWidgetBooking && (hotelRecipients.has(normalizedHotelId) || normalizedHotelId === 'luna-mondschein')
    const thanks = usesInquiryCopy ? copy.requestThanks : copy.thanks
    const note = bookingMode === 'redirect'
      ? (redirectNotes[language] || redirectNotes.en).replace('{hotel}', normalizedHotel)
      : copy.note
    const intro = usesInquiryCopy ? [thanks, ''] : [thanks, '', note, '']
    let bookingUrl = ''
    if (customer && bookingMode === 'redirect') {
      try {
        const url = new URL(normalizedRedirectUrl)
        if (['https:', 'http:'].includes(url.protocol)) bookingUrl = url.href
      } catch { /* No booking link when the destination is missing or invalid. */ }
    }
    const linkLabel = redirectLabels[language] || redirectLabels.en
    const bookingLinkHtml = bookingUrl
      ? `<p style="margin:0 0 24px;"><a href="${escapeHtml(bookingUrl)}" style="display:inline-block;padding:12px 20px;background-color:#175445;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(linkLabel)}</a></p>`
      : ''
    const title = `${(roleSubjects[language] || roleSubjects.en)[customer ? 'guest' : 'hotel'].split(' · ')[0]} · ${customer ? copy.guestTitle : copy.title}`
    const fields = [
      [copy.hotel, normalizedHotel],
      [copy.name, fullName],
      ...(!customer ? [[copy.email, normalizedEmail]] : []),
      ...(isBookingRequest
        ? [
            [copy.dates, preferredDates],
            [copy.guests, String(guests)],
          ]
        : []),
    ]
    const detailRows = fields
      .map(([label, value]) =>
        row(escapeHtml(label), escapeHtml(value).replaceAll('\n', '<br>'), true),
      )
      .join('')
    const imageHtml = safe.hotelImage
      ? `<tr><td style="background-color:#e8dfcc;"><img src="${safe.hotelImage}" width="680" alt="${safe.hotel}" style="display:block;width:100%;max-width:680px;height:auto;max-height:300px;object-fit:cover;border:0;"></td></tr>`
      : ''
    const noteHtml = usesInquiryCopy ? '' : `<p style="margin:0 0 24px;color:#756b5c;font-size:14px;line-height:22px;${isWidgetBooking ? 'font-weight:700;' : ''}">${escapeHtml(note).replaceAll('\n', '<br>')}</p>`
    const thanksHtml = customer
      ? `<p style="margin:0 0 14px;color:#175445;font-size:18px;line-height:26px;font-weight:700;">${escapeHtml(thanks)}</p>${noteHtml}`
      : ''
    const lines = [
      title, '',
      ...(customer ? [...intro, ...(bookingUrl ? [`${linkLabel}: ${bookingUrl}`, ''] : [])] : []),
      `${copy.hotel}: ${normalizedHotel}`,
      `${copy.name}: ${fullName}`,
      ...(!customer ? [`${copy.email}: ${normalizedEmail}`] : []),
      ...(isBookingRequest ? [`${copy.dates}: ${preferredDates}`, `${copy.guests}: ${guests}`] : []),
    ]
    return {
      subject: `${subjectPrefix}FursaDolomiti — ${(roleSubjects[language] || roleSubjects.en)[customer ? 'guest' : 'hotel']} — ${normalizedHotel}`,
      text: lines.join('\n'),
      html: `<div style="margin:0;padding:32px 12px;background-color:#f1eadb;font-family:Arial,Helvetica,sans-serif;color:#08211f;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:680px;margin:0 auto;border-collapse:separate;background-color:#fffaf0;border:1px solid #e5dbc6;border-radius:16px;box-shadow:0 14px 40px rgba(48,38,16,.12);overflow:hidden;">
    <tr><td style="padding:28px 32px 30px;background-color:#175445;color:#fffaf0;">
      <div style="color:#d7e3d9;font-size:11px;line-height:16px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">FursaDolomiti · Booking Desk</div>
      <div style="margin-top:13px;color:#fffaf0;font-size:27px;line-height:34px;font-weight:700;">${escapeHtml(title)}</div>
      <div style="margin-top:12px;color:#f5eedf;font-size:15px;line-height:22px;font-weight:700;">${safe.hotel}</div>
    </td></tr>
    ${imageHtml}
    <tr><td style="padding:28px 32px 32px;">
      ${thanksHtml}
      ${bookingLinkHtml}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background-color:#ffffff;border:1px solid #e8dfcc;border-radius:10px;">${detailRows}</table>
      <div style="margin-top:24px;padding-top:18px;border-top:1px solid #e8dfcc;color:#998d7b;font-size:11px;line-height:17px;text-align:center;">fursadolomiti.com</div>
    </td></tr>
  </table>
</div>`,
    }
  }
  const customerMail = bookingEmail(customerLocale, true)
  const hotelMail = bookingEmail(customerLocale === 'it' ? 'it' : 'en', false)

  try {
    const transporter = createTransport()

    await transporter.sendMail({
      from: `FursaDolomiti <${smtpFromEmail}>`,
      to: recipients,
      replyTo: normalizedEmail,
      subject,
      text: message,
      html: htmlMessage,
    })

    if (isWidgetTrackingEvent) {
      return response.status(200).json({ ok: true })
    }

    // Send independently: a hotel failure must not prevent the customer copy.
    const deliver = async (to, replyTo, mail, label) => {
      try {
        const result = await transporter.sendMail({
          from: `FursaDolomiti <${smtpFromEmail}>`,
          to,
          replyTo,
          ...mail,
        })
        if (!result.accepted?.length || result.rejected?.length)
          throw new Error('SMTP recipient was not accepted')
        return true
      } catch (error) {
        console.error(`${label} SMTP error:`, error)
        return false
      }
    }
    const [customerEmailSent, hotelEmailSent] = await Promise.all([
      deliver(normalizedEmail, hotelRecipient || smtpFromEmail, customerMail, 'Customer'),
      hotelRecipient
        ? deliver(
            isEmailOnlyRequest ? recipients : [...new Set([hotelRecipient, ...recipients])],
            normalizedEmail,
            hotelMail,
            'Hotel',
          )
        : Promise.resolve(null),
    ])
    if (isEmailOnlyRequest) {
      const guestCopyRecipients = recipients.filter((recipient) => recipient !== normalizedEmail.toLowerCase())
      if (guestCopyRecipients.length) {
        await deliver(guestCopyRecipients, hotelRecipient || smtpFromEmail, customerMail, 'Admin guest copy')
      }
    }
    return response
      .status(200)
      .json({ ok: true, promoCode: normalizedPromoCode, customerEmailSent, hotelEmailSent })
  } catch (error) {
    console.error('Email request failed:', error)
    return response.status(502).json({ error: 'Email delivery failed' })
  }
}
