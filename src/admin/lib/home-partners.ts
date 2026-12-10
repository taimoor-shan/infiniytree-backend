/**
 * The partners band on the storefront's home page: places where InfinYtree
 * trees stand, shown right under the video banner. It lives in the store's
 * metadata, where the storefront reads it (`src/lib/util/home-partners.ts`
 * there reads the same keys):
 *   home_partners         a JSON list, saved as text, of
 *                         `{ name, place?, photo?, logo?, url? }`
 *   home_partners_hidden  "true" keeps the band off and the list saved
 *
 * The storefront shows a partner only with a name and a picture (photo or
 * logo), and at most `MAX_PARTNERS`.
 */
export const HOME_PARTNER_KEYS = {
  list: "home_partners",
  hidden: "home_partners_hidden",
} as const

/** Keep in step with the storefront's `src/lib/util/home-partners.ts`. */
export const MAX_PARTNERS = 24

export type PartnerForm = {
  name: string
  place: string
  photo: string
  logo: string
  url: string
}

export type HomePartnersForm = {
  partners: PartnerForm[]
  hidden: boolean
}

export const emptyPartner = (): PartnerForm => ({
  name: "",
  place: "",
  photo: "",
  logo: "",
  url: "",
})

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")

const isOn = (value: unknown) =>
  value === true ||
  (typeof value === "string" && /^(true|1|yes|on)$/i.test(value.trim()))

const asList = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value
  if (typeof value !== "string" || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export const readHomePartners = (
  metadata?: Record<string, unknown> | null
): HomePartnersForm => ({
  partners: asList(metadata?.[HOME_PARTNER_KEYS.list])
    .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object")
    .map((entry) => ({
      name: text(entry.name),
      place: text(entry.place),
      photo: text(entry.photo),
      logo: text(entry.logo),
      url: text(entry.url),
    })),
  hidden: isOn(metadata?.[HOME_PARTNER_KEYS.hidden]),
})

const trimPartner = (partner: PartnerForm): PartnerForm => ({
  name: partner.name.replace(/\s+/g, " ").trim(),
  place: partner.place.replace(/\s+/g, " ").trim(),
  photo: partner.photo.trim(),
  logo: partner.logo.trim(),
  url: partner.url.trim(),
})

const isBlank = (partner: PartnerForm) =>
  !partner.name && !partner.place && !partner.photo && !partner.logo && !partner.url

/** Trimmed, with rows nobody filled in dropped. The form is compared and saved in this shape. */
export const normalizeHomePartners = (form: HomePartnersForm): HomePartnersForm => ({
  partners: form.partners.map(trimPartner).filter((partner) => !isBlank(partner)),
  hidden: form.hidden,
})

export const sameHomePartners = (a: HomePartnersForm, b: HomePartnersForm) =>
  JSON.stringify(normalizeHomePartners(a)) === JSON.stringify(normalizeHomePartners(b))

/** The storefront's rule: a web address, or a path on its own origin. */
const LOADABLE = /^(https?:\/\/\S|\/(?!\/)\S)/i
const WEBSITE = /^https?:\/\/[^\s/]+\.[^\s]*$/i

/** What is wrong with one partner, in words for the editor, or null. A blank row is fine. */
export const checkPartner = (partner: PartnerForm): string | null => {
  const p = trimPartner(partner)
  if (isBlank(p)) return null
  if (!p.name) return "Give the partner a name."
  if (!p.photo && !p.logo) return "Add a photo of the place or the partner's logo."
  if (p.photo && !LOADABLE.test(p.photo)) {
    return "The photo must be a file uploaded here or an address starting with https://."
  }
  if (p.logo && !LOADABLE.test(p.logo)) {
    return "The logo must be a file uploaded here or an address starting with https://."
  }
  if (p.url && !WEBSITE.test(p.url)) {
    return "The website must be a full address starting with https://, or left empty."
  }
  return null
}

/** What is wrong with the list as a whole, or null. */
export const checkHomePartners = (form: HomePartnersForm): string | null => {
  const count = normalizeHomePartners(form).partners.length
  return count > MAX_PARTNERS
    ? `The homepage shows at most ${MAX_PARTNERS} partners. Remove ${count - MAX_PARTNERS}.`
    : null
}

const PARTNER_KEY_NAMES: string[] = Object.values(HOME_PARTNER_KEYS)

/**
 * The store's metadata to save, with the partners taken from the form.
 *
 * A store's metadata is **replaced** by what is saved (see `withHomeBanner` in
 * `home-banner.ts`), so every other key is sent back with it, and an empty list
 * or a shown band is left out instead of being sent as `""`. Only the fields a
 * partner has are stored. The `metadata` passed in is not changed.
 */
export const withHomePartners = (
  metadata: Record<string, unknown> | null | undefined,
  form: HomePartnersForm
): Record<string, unknown> => {
  const { partners, hidden } = normalizeHomePartners(form)

  const saved: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(metadata ?? {})) {
    if (!PARTNER_KEY_NAMES.includes(key)) {
      saved[key] = value
    }
  }

  if (partners.length) {
    saved[HOME_PARTNER_KEYS.list] = JSON.stringify(
      partners.map((partner) =>
        Object.fromEntries(Object.entries(partner).filter(([, value]) => value))
      )
    )
  }
  if (hidden) {
    saved[HOME_PARTNER_KEYS.hidden] = "true"
  }
  return saved
}
