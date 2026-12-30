export type HeroSlide = {
  id: number
  titleKey: string
  textKey: string
  image: string
}

export type HotelPreview = {
  id: string
  publicationStatus?: 'preview' | 'published' | 'hidden'
  visible?: boolean
  bookingRequest?: boolean
  category: HotelCategory
  images: string[]
  promoCode: string
  bookingUrl:
    | string
    | {
        default: string
        en?: string
        it?: string
        ru?: string
        de?: string
      }
  bookingParams: {
    firstName?: string
    lastName?: string
    email?: string
    promoCode: string
  }
  bookingHiddenParams?: Record<string, string>
  nameKey: string
  locationKey: string
  descriptionKey: string
  featuresKey: string
  featuresLabelKey?: string
  statsKey?: string
  bookingModalLowerMaxHeight?: string
  bookingSuedtirol?: {
    id: string
    propertyId: number
    promotion?: [string, string, string]
  }
  bookingKross?: boolean
  bookingExpert?: {
    searchbox: string
    hotel: number
    layout: number
    guests: 'none' | 'list' | 'types' | 'ages' | 'typesandages'
    endpoint?: string
    calendar?: 'none' | 'nights'
    coupon?: boolean
    agency?: boolean
    reservations?: boolean
    rooms?: boolean
    locations?: boolean
    hotels?: boolean
    room?: number
  }
}

export type HotelCategory = 'fiveStar' | 'fourStar' | 'chalet'

export type HowItWorksStep = {
  id: number
  title: string
  text: string
}

export type WhyMeReason = {
  id: number
  title: string
  text: string
}

export type InstructorFeature = {
  id: number
  text: string
}

export const heroSlides: HeroSlide[] = [
  {
    id: 1,
    titleKey: 'home.slide1.title',
    textKey: 'home.slide1.text',
    image: '/main-slider/slide1.jpg',
  },
  {
    id: 2,
    titleKey: 'home.slide2.title',
    textKey: 'home.slide2.text',
    image: '/main-slider/slide2.jpg',
  },
  {
    id: 3,
    titleKey: 'home.slide3.title',
    textKey: 'home.slide3.text',
    image: '/main-slider/slide3.jpg',
  },
  {
    id: 4,
    titleKey: 'home.slide4.title',
    textKey: 'home.slide4.text',
    image: '/main-slider/slide4.jpg',
  },
  {
    id: 5,
    titleKey: 'home.slide5.title',
    textKey: 'home.slide5.text',
    image: '/main-slider/slide5.jpg',
  },
  {
    id: 6,
    titleKey: 'home.slide6.title',
    textKey: 'home.slide6.text',
    image: '/main-slider/slide6.jpg',
  },
]

export const hotelPreviews: HotelPreview[] = [
  {
    id: 'edenselva',
    publicationStatus: 'published',
    visible: true,
    category: 'fourStar',
    images: [
      '/edenselva/edenselva1.jpg',
      '/edenselva/edenselva2.jpg',
      '/edenselva/edenselva3.jpg',
      '/edenselva/edenselva4.jpg',
    ],
    promoCode: 'REPLACE_EDENSELVA',
    bookingUrl: 'https://example.com/edenselva/booking',
    bookingParams: {
      firstName: 'first_name',
      lastName: 'last_name',
      email: 'guest_email',
      promoCode: 'promo_code',
    },
    nameKey: 'home.hotels.edenselva.name',
    locationKey: 'home.hotels.edenselva.location',
    descriptionKey: 'home.hotels.edenselva.description',
    featuresKey: 'home.hotels.edenselva.features',
    bookingExpert: {
      searchbox: 'FursaDolomiti',
      hotel: 41512,
      layout: 20020600,
      guests: 'types',
    },
    bookingModalLowerMaxHeight: '280px',
  },
  {
    id: 'alpenroyal',
    publicationStatus: 'published',
    category: 'fiveStar',
    images: [
      '/alpenroyal/alpenroyal-summer-exterior-pool.jpg',
      '/alpenroyal/alpenroyal-winter-exterior-aerial.jpg',
      '/alpenroyal/alpenroyal-suite-bedroom.jpg',
      '/alpenroyal/alpenroyal-restaurant-dining-room.jpg',
      '/alpenroyal/alpenroyal-spa-relaxation-room.jpg',
      '/alpenroyal/alpenroyal-spa-lounge.jpg',
    ],
    promoCode: 'REPLACE_ALPENROYAL',
    bookingUrl: 'https://example.com/alpenroyal/booking',
    bookingParams: {
      firstName: 'name',
      lastName: 'surname',
      email: 'email',
      promoCode: 'coupon',
    },
    nameKey: 'home.hotels.alpenroyal.name',
    locationKey: 'home.hotels.alpenroyal.location',
    descriptionKey: 'home.hotels.alpenroyal.description',
    featuresKey: 'home.hotels.alpenroyal.features',
    bookingSuedtirol: {
      id: '23b144fc-3c5e-45cb-b8d3-50137461646a',
      propertyId: 9772,
      promotion: ['affiliate', 'fursadolomiti.com', 'alpenroyal_9772'],
    },
  },
  {
    id: 'posta',
    publicationStatus: 'published',
    category: 'fourStar',
    images: ['/posta_4/Posta4 (1).jpg', '/posta_4/posta1.jpg', '/posta_4/FamilyHotel(3) (3).jpg'],
    promoCode: 'REPLACE_POSTA',
    bookingUrl: 'https://example.com/posta/booking',
    bookingParams: {
      firstName: 'guestName',
      lastName: 'guestSurname',
      email: 'guestEmail',
      promoCode: 'promotionCode',
    },
    nameKey: 'home.hotels.posta.name',
    locationKey: 'home.hotels.posta.location',
    descriptionKey: 'home.hotels.posta.description',
    featuresKey: 'home.hotels.posta.features',
    bookingSuedtirol: {
      id: 'cb10173a-7255-4e60-99c5-6cfb42c2f5b4',
      propertyId: 10957,
      promotion: ['affiliate', 'fursadolomiti.com', 'posta_10957'],
    },
  },
  {
    id: 'portillo-dolomites',
    publicationStatus: 'published',
    category: 'fourStar',
    images: [
      '/portillo-dolomites/portillo-dolomites1.jpg',
      '/portillo-dolomites/portillo-dolomites2.jpg',
      '/portillo-dolomites/portillo-dolomites3.jpg',
      '/portillo-dolomites/portillo-dolomites4.jpg',
    ],
    promoCode: '',
    bookingUrl: '',
    bookingParams: {
      promoCode: 'promo_code',
    },
    nameKey: 'home.hotels.portilloDolomites.name',
    locationKey: 'home.hotels.portilloDolomites.location',
    descriptionKey: 'home.hotels.portilloDolomites.description',
    featuresKey: 'home.hotels.portilloDolomites.features',
    bookingSuedtirol: {
      id: '6003b01f-8706-4842-a461-041e640a6592',
      propertyId: 10482,
      promotion: ['affiliate', 'fursadolomiti.com', 'portillo_dolomites_10482'],
    },
  },
  {
    id: 'somont',
    publicationStatus: 'published',
    bookingRequest: true,
    category: 'fourStar',
    images: ['/somont/somont-2.webp', '/somont/somont-3.webp', '/somont/somont-4.webp', '/somont/somont-1.webp'],
    promoCode: '',
    bookingUrl: '',
    bookingParams: {
      promoCode: 'promo_code',
    },
    nameKey: 'home.hotels.somont.name',
    locationKey: 'home.hotels.somont.location',
    descriptionKey: 'home.hotels.somont.description',
    featuresKey: 'home.hotels.somont.features',
  },
  {
    id: 'continental',
    publicationStatus: 'published',
    category: 'fourStar',
    images: [
      'hotel-continental/continental1.jpg',
      'hotel-continental/continental2.jpg',
      'hotel-continental/continental3.jpg',
      'hotel-continental/continental4.png',
    ],
    promoCode: 'REPLACE_CONTINENTAL',
    bookingUrl: 'https://example.com/continental/booking',
    bookingParams: {
      firstName: 'firstName',
      lastName: 'lastName',
      email: 'emailAddress',
      promoCode: 'promo',
    },
    nameKey: 'home.hotels.continental.name',
    locationKey: 'home.hotels.continental.location',
    descriptionKey: 'home.hotels.continental.description',
    featuresKey: 'home.hotels.continental.features',
    bookingSuedtirol: {
      id: '55ed9565-19f5-439a-8d8e-77cffe44444c',
      propertyId: 11034,
      promotion: ['affiliate', 'fursadolomiti.com', 'continental_11034'],
    },
  },
  {
    id: 'luna-mondschein',
    publicationStatus: 'published',
    category: 'fourStar',
    images: [
      '/hotel-luna/luna1.jpg',
      '/hotel-luna/luna2.jpg',
      '/hotel-luna/luna3.jpg',
      '/hotel-luna/luna4.jpg',
    ],
    promoCode: 'FURSADOLOMITI',
    bookingUrl: {
      default: 'https://booking.hotel-luna.com/be/en/luna-mondschein-ortisei/',
      en: 'https://booking.hotel-luna.com/be/en/luna-mondschein-ortisei/',
      it: 'https://booking.hotel-luna.com/be/it/luna-mondschein-ortisei/',
      de: 'https://booking.hotel-luna.com/be/de/luna-mondschein-ortisei/',
    },
    bookingParams: {
      promoCode: 'canale',
    },
    nameKey: 'home.hotels.lunaMondschein.name',
    locationKey: 'home.hotels.lunaMondschein.location',
    descriptionKey: 'home.hotels.lunaMondschein.description',
    featuresKey: 'home.hotels.lunaMondschein.features',
  },
  {
    id: 'diamant',
    publicationStatus: 'published',
    bookingRequest: true,
    category: 'fourStar',
    images: [
      '/diamant/diamant-gallery-1.webp',
      '/diamant/diamant-gallery-2.webp',
      '/diamant/diamant-gallery-3.webp',
      '/diamant/diamant-gallery-4.webp',
    ],
    promoCode: '',
    bookingUrl: '',
    bookingParams: {
      promoCode: 'promo_code',
    },
    nameKey: 'home.hotels.diamant.name',
    locationKey: 'home.hotels.diamant.location',
    descriptionKey: 'home.hotels.diamant.description',
    featuresKey: 'home.hotels.diamant.features',
  },
  {
    id: 'luxury-chalet-p',
    publicationStatus: 'published',
    category: 'chalet',
    images: [
      '/luxury-chalet-p/luxury-chalet-p1.jpg',
      '/luxury-chalet-p/luxury-chalet-p2.jpeg',
      '/luxury-chalet-p/luxury-chalet-p3.jpeg',
      '/luxury-chalet-p/luxury-chalet-p4.jpeg',
    ],
    promoCode: 'REPLACE_LUXURY_CHALET_P',
    bookingUrl: 'https://example.com/luxury-chalet-p/booking',
    bookingParams: {
      firstName: 'contact_first_name',
      lastName: 'contact_last_name',
      email: 'contact_email',
      promoCode: 'referral_code',
    },
    nameKey: 'home.hotels.luxuryChaletP.name',
    locationKey: 'home.hotels.luxuryChaletP.location',
    descriptionKey: 'home.hotels.luxuryChaletP.description',
    featuresKey: 'home.hotels.luxuryChaletP.features',
    featuresLabelKey: 'home.hotels.luxuryChaletP.featuresLabel',
    bookingSuedtirol: {
      id: '1840bd82-bfd7-40fc-8914-5c2f4a732c42',
      propertyId: 13493,
      promotion: ['affiliate', 'fursadolomiti.com', 'luxury_chalet_p_13493'],
    },
  },
  {
    id: 'villa-sofia',
    publicationStatus: 'published',
    category: 'chalet',
    images: [
      '/villa-sofia/villa-sofia-gallery-1.webp',
      '/villa-sofia/villa-sofia-gallery-2.webp',
      '/villa-sofia/villa-sofia-gallery-3.webp',
      '/villa-sofia/villa-sofia-gallery-4.webp',
    ],
    promoCode: '',
    bookingUrl: '',
    bookingParams: {
      promoCode: 'referral_code',
    },
    nameKey: 'home.hotels.villaSofia.name',
    locationKey: 'home.hotels.villaSofia.location',
    descriptionKey: 'home.hotels.villaSofia.description',
    featuresKey: 'home.hotels.villaSofia.features',
    bookingSuedtirol: {
      id: '11792bb6-091b-4ef8-a5f6-c7ae20e0386d',
      propertyId: 13582,
      promotion: ['affiliate', 'FursaDolomiti', 'villa_sofia_13582'],
    },
  },
  {
    id: 'chalet-ski',
    publicationStatus: 'published',
    bookingRequest: true,
    category: 'chalet',
    images: [
      'chalet-ski/chalet-ski-1.jpg',
      'chalet-ski/chalet-ski-2.jpg',
      'chalet-ski/chalet-ski-3.jpg',
    ],
    promoCode: 'FURSADOLOMITI',
    bookingUrl: '',
    bookingParams: {
      firstName: 'contact_first_name',
      lastName: 'contact_last_name',
      email: 'contact_email',
      promoCode: 'referral_code',
    },
    nameKey: 'home.hotels.chaletSki.name',
    locationKey: 'home.hotels.chaletSki.location',
    descriptionKey: 'home.hotels.chaletSki.description',
    featuresKey: 'home.hotels.chaletSki.features',
    featuresLabelKey: 'home.hotels.chaletSki.featuresLabel',
    statsKey: 'home.hotels.chaletSki.stats',
  },
  {
    id: 'villa-carolina',
    publicationStatus: 'published',
    bookingRequest: true,
    category: 'chalet',
    images: [
      'villa-carolina/villa-carolina1.jpg',
      'villa-carolina/villa-carolina2.jpg',
      'villa-carolina/villa-carolina5.jpg',
      'villa-carolina/villa-carolina6.jpg',
      'villa-carolina/villa-carolina7.jpg',
    ],
    promoCode: 'FURSADOLOMITI',
    bookingUrl: '',
    bookingParams: {
      firstName: 'contact_first_name',
      lastName: 'contact_last_name',
      email: 'contact_email',
      promoCode: 'referral_code',
    },
    nameKey: 'home.hotels.villaCarolina.name',
    locationKey: 'home.hotels.villaCarolina.location',
    descriptionKey: 'home.hotels.villaCarolina.description',
    featuresKey: 'home.hotels.villaCarolina.features',
    featuresLabelKey: 'home.hotels.villaCarolina.featuresLabel',
    statsKey: 'home.hotels.villaCarolina.stats',
  },
  {
    id: 'chalet-lum-dor',
    publicationStatus: 'published',
    bookingRequest: true,
    category: 'chalet',
    images: [
      '/chalet-lum-dor/lum-dor-1.jpg',
      '/chalet-lum-dor/lum-dor-2.jpg',
      '/chalet-lum-dor/lum-dor-3.jpg',
      '/chalet-lum-dor/lum-dor-4.jpg',
      '/chalet-lum-dor/lum-dor-5.jpg',
    ],
    promoCode: 'FURSADOLOMITI',
    bookingUrl: '',
    bookingParams: {
      firstName: 'contact_first_name',
      lastName: 'contact_last_name',
      email: 'contact_email',
      promoCode: 'referral_code',
    },
    nameKey: 'home.hotels.chaletLumDor.name',
    locationKey: 'home.hotels.chaletLumDor.location',
    descriptionKey: 'home.hotels.chaletLumDor.description',
    featuresKey: 'home.hotels.chaletLumDor.features',
    featuresLabelKey: 'home.hotels.chaletLumDor.featuresLabel',
    statsKey: 'home.hotels.chaletLumDor.stats',
  },
  {
    id: 'chalet-invictus',
    publicationStatus: 'published',
    bookingRequest: true,
    category: 'chalet',
    images: [
      '/chalet-invictus/invictus-1.jpg',
      '/chalet-invictus/invictus-2.jpg',
      '/chalet-invictus/invictus-3.jpg',
      '/chalet-invictus/invictus-4.jpg',
      '/chalet-invictus/invictus-5.jpg',
      '/chalet-invictus/invictus-6.jpg',
    ],
    promoCode: 'FURSADOLOMITI',
    bookingUrl: '',
    bookingParams: {
      firstName: 'contact_first_name',
      lastName: 'contact_last_name',
      email: 'contact_email',
      promoCode: 'referral_code',
    },
    nameKey: 'home.hotels.chaletInvictus.name',
    locationKey: 'home.hotels.chaletInvictus.location',
    descriptionKey: 'home.hotels.chaletInvictus.description',
    featuresKey: 'home.hotels.chaletInvictus.features',
    featuresLabelKey: 'home.hotels.chaletInvictus.featuresLabel',
    statsKey: 'home.hotels.chaletInvictus.stats',
  },
  {
    id: 'chalet-zenit',
    publicationStatus: 'published',
    bookingRequest: true,
    category: 'chalet',
    images: [
      '/chalet-zenit/chalet-zenit1.png',
      '/chalet-zenit/chalet-zenit2.png',
      '/chalet-zenit/chalet-zenit3.png',
      '/chalet-zenit/chalet-zenit5.jpg',
      '/chalet-zenit/chalet-zenit6.png',
    ],
    promoCode: 'FURSADOLOMITI',
    bookingUrl: '',
    bookingParams: {
      firstName: 'contact_first_name',
      lastName: 'contact_last_name',
      email: 'contact_email',
      promoCode: 'referral_code',
    },
    nameKey: 'home.hotels.chaletZenit.name',
    locationKey: 'home.hotels.chaletZenit.location',
    descriptionKey: 'home.hotels.chaletZenit.description',
    featuresKey: 'home.hotels.chaletZenit.features',
    featuresLabelKey: 'home.hotels.chaletZenit.featuresLabel',
    statsKey: 'home.hotels.chaletZenit.stats',
  },
]

const getDefaultBookingUrl = (hotel: HotelPreview) =>
  typeof hotel.bookingUrl === 'string' ? hotel.bookingUrl : hotel.bookingUrl.default

const hasConfiguredBookingUrl = (hotel: HotelPreview) => {
  try {
    return new URL(getDefaultBookingUrl(hotel)).hostname !== 'example.com'
  } catch {
    return false
  }
}

export const bookableHotelPreviews = hotelPreviews.filter(
  (hotel) =>
    hotel.visible !== false &&
    hotel.publicationStatus !== 'hidden' &&
    !(import.meta.env.VITE_DEPLOY_TARGET === 'ftp' && hotel.publicationStatus === 'preview') &&
    (hotel.publicationStatus === 'preview' || hotel.bookingRequest || hotel.bookingSuedtirol || hotel.bookingExpert || hotel.bookingKross || hasConfiguredBookingUrl(hotel)),
)
