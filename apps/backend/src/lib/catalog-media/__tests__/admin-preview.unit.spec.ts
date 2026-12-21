import { createHash } from "node:crypto"
import { createAdminPreviewHandler } from "../admin-preview"

const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex")

const response = () => {
  const result = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: undefined as Buffer | undefined,
    ended: false,
    status(code: number) {
      this.statusCode = code
      return this
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value
    },
    send(body: Buffer) {
      this.body = body
    },
    end() {
      this.ended = true
    },
  }
  return result
}

const bytes = Buffer.from("webp-preview-bytes")
const masterDigest = "b".repeat(64)
const asset = {
  id: "media_01",
  master_digest_sha256: masterDigest,
  derivatives: [
    {
      id: "mder_current",
      mime_type: "image/webp",
      byte_size: bytes.length,
      digest_sha256: digest(bytes),
      storage_key: `catalog-media/media_01/${masterDigest}/640.webp`,
      master_digest_sha256: masterDigest,
    },
    {
      id: "mder_stale",
      mime_type: "image/webp",
      byte_size: bytes.length,
      digest_sha256: digest(bytes),
      storage_key: `catalog-media/media_01/${"c".repeat(64)}/640.webp`,
      master_digest_sha256: "c".repeat(64),
    },
  ],
}

const handler = (overrides: Partial<Parameters<typeof createAdminPreviewHandler>[0]> = {}) => {
  const read = jest.fn(async () => bytes)
  const retrieveAsset = jest.fn(async (id: string) => (id === asset.id ? asset : null))
  return {
    read,
    retrieveAsset,
    handle: createAdminPreviewHandler({ retrieveAsset, read, ...overrides }),
  }
}

describe("admin media derivative preview", () => {
  it("serves a current derivative privately with verified bytes", async () => {
    const { handle, read } = handler()
    const res = response()

    await handle({ params: { id: "media_01", derivativeId: "mder_current" } }, res)

    expect(read).toHaveBeenCalledWith(asset.derivatives[0].storage_key)
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual(bytes)
    expect(res.headers).toEqual({
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    })
  })

  it("refuses a derivative made from an older master", async () => {
    const { handle, read } = handler()
    const res = response()

    await handle({ params: { id: "media_01", derivativeId: "mder_stale" } }, res)

    expect(res.statusCode).toBe(404)
    expect(res.ended).toBe(true)
    expect(read).not.toHaveBeenCalled()
  })

  it("refuses unknown assets, foreign derivatives and malformed ids", async () => {
    const { handle, read } = handler()
    for (const params of [
      { id: "media_missing", derivativeId: "mder_current" },
      { id: "media_01", derivativeId: "mder_other_asset" },
      { id: "../media_01", derivativeId: "mder_current" },
      { id: "media_01", derivativeId: "mder_current/../../original" },
      { id: "media_01" },
    ]) {
      const res = response()
      await handle({ params }, res)
      expect(res.statusCode).toBe(404)
    }
    expect(read).not.toHaveBeenCalled()
  })

  it("refuses bytes that no longer match the recorded digest", async () => {
    const { handle } = handler({ read: async () => Buffer.from("tampered") })
    const res = response()
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined)

    await handle({ params: { id: "media_01", derivativeId: "mder_current" } }, res)

    expect(res.statusCode).toBe(404)
    expect(res.body).toBeUndefined()
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("do not match the recorded digest"),
    )
    error.mockRestore()
  })

  it("answers 404 when storage cannot read the file", async () => {
    const { handle } = handler({
      read: async () => {
        throw Object.assign(new Error("missing"), { code: "ENOENT" })
      },
    })
    const res = response()

    await handle({ params: { id: "media_01", derivativeId: "mder_current" } }, res)

    expect(res.statusCode).toBe(404)
  })
})
