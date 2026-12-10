import {
  HOME_PARTNER_KEYS,
  MAX_PARTNERS,
  checkHomePartners,
  checkPartner,
  emptyPartner,
  readHomePartners,
  sameHomePartners,
  withHomePartners,
  type HomePartnersForm,
} from "../../admin/lib/home-partners"

const partner = (fields: Partial<ReturnType<typeof emptyPartner>>) => ({
  ...emptyPartner(),
  ...fields,
})

describe("homepage partners (store metadata)", () => {
  it("uses the keys the storefront reads", () => {
    expect(HOME_PARTNER_KEYS).toEqual({
      list: "home_partners",
      hidden: "home_partners_hidden",
    })
    expect(MAX_PARTNERS).toBe(24)
  })

  it("reads nothing as an empty, shown list", () => {
    expect(readHomePartners(undefined)).toEqual({ partners: [], hidden: false })
    expect(readHomePartners({ home_partners: "broken" })).toEqual({ partners: [], hidden: false })
  })

  it("reads a saved list back into the form", () => {
    const form = readHomePartners({
      home_partners: JSON.stringify([{ name: "Hotel A", photo: "/static/1-a.jpg" }]),
      home_partners_hidden: "true",
    })
    expect(form).toEqual({
      partners: [partner({ name: "Hotel A", photo: "/static/1-a.jpg" })],
      hidden: true,
    })
  })

  it("keeps every other key of the store's metadata, the video banner's too", () => {
    const metadata = { home_banner_video: "/static/1-v.mp4", other: 1, home_partners: "[]" }
    const form: HomePartnersForm = {
      partners: [partner({ name: " Hotel  A ", photo: "/static/1-a.jpg", place: "" })],
      hidden: false,
    }
    const saved = withHomePartners(metadata, form)
    expect(saved).toEqual({
      home_banner_video: "/static/1-v.mp4",
      other: 1,
      home_partners: JSON.stringify([{ name: "Hotel A", photo: "/static/1-a.jpg" }]),
    })
    expect(metadata.home_partners).toBe("[]")
  })

  it("leaves the keys out for an empty list and a shown band, never \"\"", () => {
    const saved = withHomePartners(
      { home_partners: "[…]", home_partners_hidden: "true" },
      { partners: [emptyPartner()], hidden: false }
    )
    expect(saved).toEqual({})
  })

  it("explains what a partner lacks", () => {
    expect(checkPartner(emptyPartner())).toBeNull()
    expect(checkPartner(partner({ photo: "/static/1-a.jpg" }))).toMatch(/name/)
    expect(checkPartner(partner({ name: "A" }))).toMatch(/photo/)
    expect(checkPartner(partner({ name: "A", photo: "javascript:x" }))).toMatch(/photo/)
    expect(checkPartner(partner({ name: "A", logo: "/static/1-l.png", url: "example.com" }))).toMatch(/website/)
    expect(checkPartner(partner({ name: "A", logo: "/static/1-l.png", url: "https://example.com" }))).toBeNull()
  })

  it("limits the list and compares forms after trimming", () => {
    const many = Array.from({ length: MAX_PARTNERS + 1 }, (_, i) =>
      partner({ name: `P${i}`, photo: "/static/1-a.jpg" })
    )
    expect(checkHomePartners({ partners: many, hidden: false })).toMatch(/at most/)
    expect(
      sameHomePartners(
        { partners: [partner({ name: "A " }), emptyPartner()], hidden: false },
        { partners: [partner({ name: "A" })], hidden: false }
      )
    ).toBe(true)
  })
})
