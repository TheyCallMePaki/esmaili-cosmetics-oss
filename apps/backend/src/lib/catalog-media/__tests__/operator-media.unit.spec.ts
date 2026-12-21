import { toOperatorMedia } from "../operator-media"

const MASTER = "b".repeat(64)
const OLD_MASTER = "c".repeat(64)

const derivative = (overrides: Record<string, unknown>) => ({
  id: "mder_1",
  format: "webp",
  width: 320,
  height: 240,
  mime_type: "image/webp",
  byte_size: "1234",
  digest_sha256: "d".repeat(64),
  storage_key: "derivatives/secret-key.webp",
  master_digest_sha256: MASTER,
  approved_by: null,
  approved_at: null,
  ...overrides,
})

const asset = {
  id: "media_1",
  product_id: "prod_1",
  product_variant_id: null,
  purpose: "primary",
  alt_text: "نمای بسته",
  sort_order: 0,
  state: "review",
  revision: 3,
  source_type: "manufacturer",
  source_url: "https://maker.example/p.jpg",
  store_owned_reference: null,
  permission_basis: "Retail use permitted",
  original_digest_sha256: "a".repeat(64),
  master_digest_sha256: MASTER,
  master_storage_key: "masters/secret-master.webp",
  master_width: 1280,
  master_height: 960,
  packaging_match_checklist: {
    brand: true,
    product_name: true,
    variant_or_size: true,
    packaging_version: false,
    notes: "Older box",
  },
  source_recorded_by: "user_1",
  source_recorded_at: new Date("2026-09-20T10:00:00.000Z"),
  processed_at: new Date("2026-09-20T10:01:00.000Z"),
  review_submitted_at: new Date("2026-09-20T11:00:00.000Z"),
  reviewed_at: null,
  rejection_reason: null,
  approved_at: null,
  created_at: new Date("2026-09-20T10:00:00.000Z"),
  derivatives: [
    derivative({ id: "mder_3", format: "webp", width: 640, height: 480 }),
    derivative({ id: "mder_2", format: "avif", width: 320, mime_type: "image/avif" }),
    derivative({ id: "mder_1" }),
    derivative({ id: "mder_old", master_digest_sha256: OLD_MASTER }),
  ],
}

describe("toOperatorMedia", () => {
  it("keeps what a reviewer needs and never a storage key", () => {
    const dto = toOperatorMedia(asset, { id: "prod_1", title: "کرم آبرسان" })

    expect(JSON.stringify(dto)).not.toMatch(/storage_key|secret-/)
    expect(dto).toMatchObject({
      id: "media_1",
      product: { id: "prod_1", title: "کرم آبرسان" },
      state: "review",
      revision: 3,
      master_digest_sha256: MASTER,
      master_width: 1280,
      source_type: "manufacturer",
      source_url: "https://maker.example/p.jpg",
      permission_basis: "Retail use permitted",
      packaging_match_checklist: {
        brand: true,
        product_name: true,
        variant_or_size: true,
        packaging_version: false,
        notes: "Older box",
      },
      review_submitted_at: "2026-09-20T11:00:00.000Z",
    })
  })

  it("lists only derivatives of the current master, by width then format", () => {
    const dto = toOperatorMedia(asset, null)

    expect(dto.product).toBeNull()
    expect(dto.derivatives).toEqual([
      { id: "mder_2", format: "avif", width: 320, height: 240, byte_size: 1234 },
      { id: "mder_1", format: "webp", width: 320, height: 240, byte_size: 1234 },
      { id: "mder_3", format: "webp", width: 640, height: 480, byte_size: 1234 },
    ])
  })
})
