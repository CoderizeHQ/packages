import { canonicalUrl } from './canonical.js'

// Generic Schema.org JSON-LD builders. They return plain nodes without `@context`; <JsonLd>
// (or serializeJsonLd) adds it, and wraps an array of nodes in one `@graph`. Business data
// (names, NAP, hours, offers) stays in each site: these only give the shape.

const CONTEXT = 'https://schema.org'

/**
 * JSON-LD as a string that is safe inside `<script type="application/ld+json">`. Every `<`
 * becomes `<`, so a value holding `</script>` or `<!--` cannot end or confuse the tag.
 * An array of nodes becomes one `@graph`.
 *
 * @param {object | object[]} data
 * @returns {string}
 */
export function serializeJsonLd(data) {
  if (!data || typeof data !== 'object') throw new TypeError('serializeJsonLd needs an object or an array of nodes')
  return JSON.stringify(withContext(data)).replace(/</g, '\\u003c')
}

function withContext(data) {
  if (Array.isArray(data)) {
    return {
      '@context': CONTEXT,
      '@graph': data.map((node) => {
        const rest = { ...node }
        delete rest['@context']
        return rest
      }),
    }
  }
  return data['@context'] ? data : { '@context': CONTEXT, ...data }
}

/**
 * A NAP address as a PostalAddress. An object that already has `@type` passes through.
 *
 * @param {{ street?: string, city?: string, region?: string, postalCode?: string, country?: string }} address
 */
export function postalAddress(address) {
  if (!address || address['@type']) return address
  const { street, city, region, postalCode, country = 'US' } = address
  return compact({
    '@type': 'PostalAddress',
    streetAddress: street,
    addressLocality: city,
    addressRegion: region,
    postalCode,
    addressCountry: country,
  })
}

/**
 * @param {{ name: string, url: string, id?: string, logo?: string, sameAs?: string[] } & Record<string, unknown>} options
 *   any other property passes through as Schema.org
 */
export function organization({ name, url, id, logo, sameAs, ...rest }) {
  required('organization', { name, url })
  return compact({
    '@type': 'Organization',
    '@id': id ?? nodeId(url, 'organization'),
    name,
    url: absolute('organization', 'url', url),
    logo: logo && absolute('organization', 'logo', logo),
    sameAs: nonEmpty(sameAs),
    ...rest,
  })
}

/**
 * @param {{
 *   name: string, url: string, type?: string | string[], id?: string,
 *   address?: object, telephone?: string, email?: string, image?: string, priceRange?: string,
 *   geo?: { latitude: number | string, longitude: number | string },
 *   hours?: Array<{ days: string[], opens: string, closes: string }>,
 *   sameAs?: string[]
 * } & Record<string, unknown>} options `type` is the subtype (`Dentist`, `InsuranceAgency`);
 *   any other property passes through as Schema.org
 */
export function localBusiness({
  name,
  url,
  type = 'LocalBusiness',
  id,
  address,
  telephone,
  email,
  image,
  priceRange,
  geo,
  hours,
  sameAs,
  ...rest
}) {
  required('localBusiness', { name, url })
  return compact({
    '@type': type,
    '@id': id ?? nodeId(url, 'localbusiness'),
    name,
    url: absolute('localBusiness', 'url', url),
    image: image && absolute('localBusiness', 'image', image),
    telephone,
    email,
    priceRange,
    address: postalAddress(address),
    geo: geo && { '@type': 'GeoCoordinates', latitude: geo.latitude, longitude: geo.longitude },
    openingHoursSpecification: nonEmpty(
      hours?.map(({ days, opens, closes }) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: days,
        opens,
        closes,
      })),
    ),
    sameAs: nonEmpty(sameAs),
    ...rest,
  })
}

/**
 * Breadcrumbs with absolute, no-trailing-slash item URLs and 1-based positions.
 *
 * @param {{ site: string | URL, items: Array<{ name: string, path: string }> }} options `path` is a
 *   path on the site or an absolute URL
 */
export function breadcrumbList({ site, items }) {
  if (!Array.isArray(items) || items.length === 0) throw new TypeError('breadcrumbList needs at least one item')
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(({ name, path }, index) => {
      required('breadcrumbList item', { name, path })
      return { '@type': 'ListItem', position: index + 1, name, item: canonicalUrl(path, site) }
    }),
  }
}

/**
 * FAQPage. Google shows no FAQ rich result for any site since 2026-05-07; the markup is kept
 * because it still helps AI answers and entity resolution (seo-schema).
 *
 * @param {{ items: Array<{ question: string, answer: string }> }} options
 */
export function faqPage({ items }) {
  if (!Array.isArray(items) || items.length === 0) throw new TypeError('faqPage needs at least one item')
  return {
    '@type': 'FAQPage',
    mainEntity: items.map(({ question, answer }) => {
      required('faqPage item', { question, answer })
      return { '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } }
    }),
  }
}

/**
 * @param {{
 *   name: string, startDate: string | Date, endDate?: string | Date, url?: string,
 *   description?: string, image?: string | string[],
 *   location?: { name?: string, address?: object } | object,
 *   organizer?: string | object, eventStatus?: string, attendanceMode?: string, offers?: object
 * } & Record<string, unknown>} options `eventStatus` and `attendanceMode` take the short name
 *   (`EventScheduled`, `OfflineEventAttendanceMode`) or the full schema.org URL
 */
export function event({
  name,
  startDate,
  endDate,
  url,
  description,
  image,
  location,
  organizer,
  eventStatus,
  attendanceMode,
  offers,
  ...rest
}) {
  required('event', { name, startDate })
  return compact({
    '@type': 'Event',
    name,
    startDate: isoDate(startDate),
    endDate: endDate && isoDate(endDate),
    url: url && absolute('event', 'url', url),
    description,
    image: Array.isArray(image)
      ? image.map((src) => absolute('event', 'image', src))
      : image && absolute('event', 'image', image),
    location:
      location &&
      (location['@type']
        ? location
        : compact({ '@type': 'Place', name: location.name, address: postalAddress(location.address) })),
    organizer: typeof organizer === 'string' ? { '@type': 'Organization', name: organizer } : organizer,
    eventStatus: eventStatus && schemaEnum(eventStatus),
    eventAttendanceMode: attendanceMode && schemaEnum(attendanceMode),
    offers,
    ...rest,
  })
}

/**
 * @param {{ name: string, url: string, id?: string, publisher?: string | object } & Record<string, unknown>} options
 *   `publisher` as a string is an `@id` reference (`https://example.com/#organization`)
 */
export function website({ name, url, id, publisher, ...rest }) {
  required('website', { name, url })
  return compact({
    '@type': 'WebSite',
    '@id': id ?? nodeId(url, 'website'),
    name,
    url: absolute('website', 'url', url),
    publisher: typeof publisher === 'string' ? { '@id': publisher } : publisher,
    ...rest,
  })
}

/**
 * WebPage (or a subtype: `AboutPage`, `ContactPage`, `CollectionPage`) with the page's real dates.
 * The dates come from the content, never the build: a missing date is left out, never filled
 * from the current time. `url` is written in the canonical form (no trailing slash, root exempt).
 *
 * @param {{
 *   url: string, name: string, type?: string | string[], id?: string, description?: string,
 *   datePublished?: string | Date, dateModified?: string | Date, isPartOf?: string | object
 * } & Record<string, unknown>} options dates as `YYYY-MM-DD`, an ISO 8601 date-time with `Z` or an
 *   offset, or a `Date`; `isPartOf` as a string is an `@id` reference (`https://example.com/#website`);
 *   any other property passes through as Schema.org
 */
export function webPage({
  url,
  name,
  type = 'WebPage',
  id,
  description,
  datePublished,
  dateModified,
  isPartOf,
  ...rest
}) {
  required('webPage', { url, name })
  const pageUrl = canonicalUrl(absolute('webPage', 'url', url))
  const published = optionalPageDate(datePublished, 'webPage datePublished')
  const modified = optionalPageDate(dateModified, 'webPage dateModified')
  assertDateOrder('webPage', published, modified)
  return compact({
    '@type': type,
    '@id': id ?? `${pageUrl}#webpage`,
    name,
    url: pageUrl,
    description,
    datePublished: published?.iso,
    dateModified: modified?.iso,
    isPartOf: typeof isPartOf === 'string' ? { '@id': isPartOf } : isPartOf,
    ...rest,
  })
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

/**
 * A page date, checked. Shared by webPage() and <UpdatedDate>, and not in the main entry. It
 * never reads the clock.
 *
 * - `YYYY-MM-DD` stays date-only, and is shown in UTC so it never moves a day.
 * - An ISO 8601 date-time needs `Z` or an offset, and is shown in that offset.
 * - A `Date` becomes its ISO string (UTC). An unquoted YAML date is one, at UTC midnight.
 *
 * Anything else throws, as does an impossible calendar date (`2026-02-30`).
 *
 * @param {string | Date} value
 * @param {string} [field] names the value in the error
 * @returns {{ iso: string, time: number, day: string, timeZone: string, dateOnly: boolean }}
 */
export function parsePageDate(value, field = 'date') {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new TypeError(`${field} is an invalid Date`)
    const iso = value.toISOString()
    return { iso, time: value.getTime(), day: iso.slice(0, 10), timeZone: 'UTC', dateOnly: false }
  }
  const text = typeof value === 'string' ? value : ''
  const dateOnly = DATE_ONLY.exec(text)
  const dateTime = dateOnly ? null : DATE_TIME.exec(text)
  const parts = dateOnly ?? dateTime
  const time = parts ? Date.parse(dateOnly ? `${text}T00:00:00Z` : text) : NaN
  if (!parts || Number.isNaN(time) || !realCalendarDay(parts[1], parts[2], parts[3])) {
    throw new TypeError(
      `${field} must be YYYY-MM-DD, an ISO 8601 date-time with Z or an offset, or a Date (got ${JSON.stringify(value)})`,
    )
  }
  const offset = dateTime?.[4]
  return {
    iso: text,
    time,
    day: text.slice(0, 10),
    timeZone: !offset || offset === 'Z' ? 'UTC' : offset,
    dateOnly: Boolean(dateOnly),
  }
}

/**
 * Throws when the modified date is before the published one. Two date-times compare as instants;
 * when either is date-only they compare by calendar day, so a same-day pair always passes.
 *
 * @param {string} owner names the builder or component in the error
 * @param {ReturnType<typeof parsePageDate> | undefined} published
 * @param {ReturnType<typeof parsePageDate> | undefined} modified
 */
export function assertDateOrder(owner, published, modified) {
  if (!published || !modified) return
  const before = published.dateOnly || modified.dateOnly ? modified.day < published.day : modified.time < published.time
  if (before) {
    throw new RangeError(`${owner}: the modified date ${modified.iso} is before the published date ${published.iso}`)
  }
}

function optionalPageDate(value, field) {
  return value === undefined || value === null ? undefined : parsePageDate(value, field)
}

function realCalendarDay(year, month, day) {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return (
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day)
  )
}

function required(builder, fields) {
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') throw new TypeError(`${builder} needs ${key}`)
  }
}

function absolute(builder, field, value) {
  if (!/^https?:\/\//i.test(String(value))) {
    throw new TypeError(`${builder}: ${field} must be an absolute URL (got ${JSON.stringify(value)})`)
  }
  return String(value)
}

function nodeId(url, name) {
  return `${new URL(absolute(name, 'url', url)).origin}/#${name}`
}

function isoDate(value) {
  return value instanceof Date ? value.toISOString() : value
}

function schemaEnum(value) {
  return /^https?:\/\//.test(value) ? value : `https://schema.org/${value}`
}

function nonEmpty(list) {
  return Array.isArray(list) && list.length ? list : undefined
}

function compact(node) {
  return Object.fromEntries(
    Object.entries(node).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  )
}
