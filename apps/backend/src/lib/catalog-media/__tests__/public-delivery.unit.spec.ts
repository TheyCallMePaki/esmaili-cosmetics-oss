import { createHash } from "node:crypto"
import {
  createPublicMediaHandler,
  parsePublicMediaKey,
  type PublicDerivative,
} from "../public-delivery"

const DIGEST = "a".repeat(64)
const KEY = `catalog-media/media_01ABC/${DIGEST}/640.webp`
const BYTES = Buffer.from("derivative-bytes")
const derivative: PublicDerivative = {
  mimeType: "image/webp",
  byteSize: BYTES.length,
  digestSha256: createHash("sha256").update(BYTES).digest("hex"),
}

const response = () => {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code
      return res
    },
    setHeader(name: string, value: string) {
      res.headers[name.toLowerCase()] = value
      return res
    },
    send(body: unknown) {
      res.body = body
      return res
    },
    end() {
      return res
    },
  }
  return res
}

const request = (params: Record<string, string>) => ({ params }) as any

const handler = (overrides: Partial<Parameters<typeof createPublicMediaHandler>[0]> = {}) =>
  createPublicMediaHandler({
    environment: { NODE_ENV: "development", MEDIA_SERVING_ENABLED: "true" },
    findApprovedDerivative: jest.fn(async () => derivative),
    read: jest.fn(async () => BYTES),
    ...overrides,
  })

const params = { asset: "media_01ABC", digest: DIGEST, file: "640.webp" }

describe("public catalog media delivery", () => {
  it("accepts only approved derivative keys, never the master or other files", () => {
    expect(parsePublicMediaKey(params)).toBe(KEY)
    for (const file of ["master.webp", "641.webp", "640.png", "640.webp.map", "..", "640.WEBP"]) {
      expect(parsePublicMediaKey({ ...params, file })).toBeNull()
    }
    expect(parsePublicMediaKey({ ...params, digest: "A".repeat(64) })).toBeNull()
    expect(parsePublicMediaKey({ ...params, digest: "a".repeat(63) })).toBeNull()
    expect(parsePublicMediaKey({ ...params, asset: "../media" })).toBeNull()
    expect(parsePublicMediaKey({ ...params, asset: "prod_01" })).toBeNull()
  })

  it("serves verified bytes with a fixed type, no sniffing, and a short cache", async () => {
    const res = response()
    await handler()(request(params), res as any)

    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual(BYTES)
    expect(res.headers).toMatchObject({
      "content-type": "image/webp",
      "content-length": String(BYTES.length),
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=300",
      "content-security-policy": "default-src 'none'; sandbox",
      "cross-origin-resource-policy": "cross-origin",
    })
  })

  it.each([
    ["serving is disabled", { environment: { NODE_ENV: "development", MEDIA_SERVING_ENABLED: "false" } }],
    ["serving is unset", { environment: { NODE_ENV: "development" } }],
    ["it runs in production", { environment: { NODE_ENV: "production", MEDIA_SERVING_ENABLED: "true" } }],
    ["the derivative is not approved and current", { findApprovedDerivative: jest.fn(async () => null) }],
    ["the stored bytes changed", { read: jest.fn(async () => Buffer.from("tampered-bytes!!")) }],
    ["the file is missing", { read: jest.fn(async () => { throw Object.assign(new Error("gone"), { code: "ENOENT" }) }) }],
  ])("answers a bare 404 when %s", async (_label, overrides) => {
    const res = response()
    await handler(overrides as any)(request(params), res as any)
    expect(res.statusCode).toBe(404)
    expect(res.body).toBeUndefined()
    expect(res.headers["content-type"]).toBeUndefined()
  })

  it("never looks up or reads a malformed key", async () => {
    const findApprovedDerivative = jest.fn(async () => derivative)
    const read = jest.fn(async () => BYTES)
    const res = response()
    await handler({ findApprovedDerivative, read })(request({ ...params, file: "master.webp" }), res as any)

    expect(res.statusCode).toBe(404)
    expect(findApprovedDerivative).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
  })
})
