import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { DetailWidgetProps, HttpTypes } from "@medusajs/framework/types"
import {
  Button,
  Container,
  Heading,
  Input,
  Label,
  Switch,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Field } from "../components/fields"
import ImageUpload from "../components/image-upload"
import { sdk } from "../lib/client"
import {
  MAX_PARTNERS,
  HomePartnersForm,
  PartnerForm,
  checkHomePartners,
  checkPartner,
  emptyPartner,
  normalizeHomePartners,
  readHomePartners,
  sameHomePartners,
  withHomePartners,
} from "../lib/home-partners"

const ErrorText = ({ children }: { children: React.ReactNode }) => (
  <Text size="small" leading="compact" className="text-ui-fg-error">
    {children}
  </Text>
)

const PartnerRow = ({
  index,
  count,
  partner,
  onChange,
  onMove,
  onRemove,
}: {
  index: number
  count: number
  partner: PartnerForm
  onChange: (partner: PartnerForm) => void
  onMove: (to: number) => void
  onRemove: () => void
}) => {
  const error = checkPartner(partner)
  const set = (field: keyof PartnerForm) => (value: string) =>
    onChange({ ...partner, [field]: value })

  return (
    <div className="flex flex-col gap-y-4 rounded-lg border border-ui-border-base p-4">
      <div className="flex items-center justify-between gap-x-2">
        <Text size="small" leading="compact" weight="plus">
          {index + 1}. {partner.name.trim() || "New partner"}
        </Text>
        <div className="flex items-center gap-x-1">
          <Button
            size="small"
            variant="transparent"
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
          >
            Move up
          </Button>
          <Button
            size="small"
            variant="transparent"
            type="button"
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
          >
            Move down
          </Button>
          <Button size="small" variant="secondary" type="button" onClick={onRemove}>
            Remove
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Name" hint="The hotel, restaurant, showroom or company.">
          <Input
            value={partner.name}
            placeholder="Hotel Example"
            onChange={(event) => set("name")(event.target.value)}
          />
        </Field>
        <Field label="Place (optional)" hint="City, or the kind of place. Shown under the name.">
          <Input
            value={partner.place}
            placeholder="Vienna · Hotel lobby"
            onChange={(event) => set("place")(event.target.value)}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          label="Photo of the place"
          hint="Our trees in the partner's space. Landscape works best; it is shown 4:3 and its edges may be trimmed."
        >
          <ImageUpload kind="image" value={partner.photo} onChange={set("photo")} />
        </Field>
        <Field
          label="Logo (optional)"
          hint="Shown on a white label over the photo, or on its own when there is no photo. A PNG or SVG with a transparent background looks best."
        >
          <ImageUpload kind="image" value={partner.logo} onChange={set("logo")} />
        </Field>
      </div>

      <Field label="Website (optional)" hint="The card links here, in a new tab.">
        <Input
          value={partner.url}
          placeholder="https://"
          onChange={(event) => set("url")(event.target.value)}
        />
      </Field>

      {error && <ErrorText>{error}</ErrorText>}
    </div>
  )
}

/** A row in the editor: the partner plus an id that follows it when rows move. */
type Row = PartnerForm & { rowId: number }

let nextRowId = 1
const withRowIds = (form: HomePartnersForm) => ({
  ...form,
  partners: form.partners.map((partner) => ({ ...partner, rowId: nextRowId++ })),
})
const withoutRowIds = (form: { partners: Row[]; hidden: boolean }): HomePartnersForm => ({
  ...form,
  partners: form.partners.map(({ rowId: _rowId, ...partner }) => partner),
})

const PartnersBox = ({ store }: { store: HttpTypes.AdminStore }) => {
  const queryClient = useQueryClient()
  const saved = readHomePartners(store.metadata)
  const [rows, setForm] = useState<{ partners: Row[]; hidden: boolean }>(() =>
    withRowIds(saved)
  )
  const form = withoutRowIds(rows)

  const rowErrors = form.partners.some((partner) => checkPartner(partner))
  const listError = checkHomePartners(form)
  const dirty = !sameHomePartners(form, saved)

  // By row id, not position: an upload that finishes after its row moved or
  // was removed must not land on another partner.
  const updatePartner = (rowId: number, partner: PartnerForm) =>
    setForm((current) => ({
      ...current,
      partners: current.partners.map((p) =>
        p.rowId === rowId ? { ...partner, rowId } : p
      ),
    }))

  const movePartner = (from: number, to: number) =>
    setForm((current) => {
      const partners = [...current.partners]
      const [moved] = partners.splice(from, 1)
      partners.splice(to, 0, moved)
      return { ...current, partners }
    })

  const removePartner = (rowId: number) =>
    setForm((current) => ({
      ...current,
      partners: current.partners.filter((p) => p.rowId !== rowId),
    }))

  const save = useMutation({
    // The store's metadata is replaced as a whole when saved, so the keys that
    // are not the partners' (the video banner's among them) go back with it.
    // The metadata is read fresh just before saving, so a save made a moment
    // ago in the video banner box is not written back over.
    mutationFn: async () => {
      const { store: latest } = await sdk.admin.store.retrieve(store.id)
      return sdk.admin.store.update(store.id, {
        metadata: withHomePartners(latest.metadata, form),
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["store"] })
      setForm(withRowIds(normalizeHomePartners(form)))
      toast.success("Homepage partners saved")
    },
    onError: (error: Error) => {
      toast.error("Could not save the homepage partners", {
        description: error.message,
      })
    },
  })

  return (
    <Container className="flex flex-col gap-y-4 p-6">
      <div className="flex flex-col gap-y-1">
        <Heading level="h2">Homepage partners</Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          Places where our trees already stand, shown on the homepage right under
          the video banner as "Our partners". Each partner needs a name and a
          photo or logo. They appear in this order; the band is hidden while the
          list is empty.
        </Text>
      </div>

      {rows.partners.map(({ rowId, ...partner }, index) => (
        <PartnerRow
          key={rowId}
          index={index}
          count={rows.partners.length}
          partner={partner}
          onChange={(next) => updatePartner(rowId, next)}
          onMove={(to) => movePartner(index, to)}
          onRemove={() => removePartner(rowId)}
        />
      ))}

      <div>
        <Button
          size="small"
          variant="secondary"
          type="button"
          disabled={form.partners.length >= MAX_PARTNERS}
          onClick={() =>
            setForm((current) => ({
              ...current,
              partners: [...current.partners, { ...emptyPartner(), rowId: nextRowId++ }],
            }))
          }
        >
          Add partner
        </Button>
      </div>

      {listError && <ErrorText>{listError}</ErrorText>}

      <div className="flex items-center gap-x-3">
        <Switch
          id="home-partners-visible"
          checked={!form.hidden}
          onCheckedChange={(visible) =>
            setForm((current) => ({ ...current, hidden: !visible }))
          }
        />
        <Label htmlFor="home-partners-visible" size="small" weight="plus">
          Show the partners on the homepage
        </Label>
      </div>

      <div className="flex items-center gap-x-2">
        <Button
          size="small"
          type="button"
          onClick={() => save.mutate()}
          disabled={!dirty || rowErrors || !!listError || save.isPending}
          isLoading={save.isPending}
        >
          Save
        </Button>
        {dirty && (
          <Button
            size="small"
            variant="secondary"
            type="button"
            onClick={() => setForm(withRowIds(saved))}
            disabled={save.isPending}
          >
            Discard changes
          </Button>
        )}
      </div>
    </Container>
  )
}

/**
 * The homepage partners, saved in the store's metadata next to the video
 * banner. Saving goes through the ordinary store update, after which
 * `src/api/admin/stores/middlewares.ts` asks the storefront to refresh, so the
 * band changes on the site at once.
 */
const HomePartnersWidget = ({
  data: store,
}: DetailWidgetProps<HttpTypes.AdminStore>) => (
  <PartnersBox key={store.id} store={store} />
)

export const config = defineWidgetConfig({
  zone: "store.details.after",
})

export default HomePartnersWidget
