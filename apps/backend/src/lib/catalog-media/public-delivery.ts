import { createHash } from "node:crypto"
import { APPROVED_MEDIA_WIDTHS } from "./image-inspection"

// Development delivery boundary for approved catalog derivatives. Production
// never serves from the filesystem adapter; an object-storage adapter replaces
// this route before launch (Phase 7).

export type PublicDerivative = Readonly<{
  mimeType: "image/avif" | "image/webp"
  byteSize: number
  digestSha256: string
}>

type DeliveryResponse = {
  status(code: number): DeliveryResponse
  setHeader(name: string, value: string): unknown
  send(body: Buffer): unknown
  end(): unknown
}

type PublicMediaHandlerDependencies = Readonly<{
  environment: Readonly<Record<string, string | undefined>>
  findApprovedDerivative(storageKey: string): Promise<PublicDerivative | null>
  read(storageKey: string): Promise<Buffer>
}>

const ASSET_ID_PATTERN = /^media_[A-Za-z0-9]{1,64}$/u
const DIGEST_PATTERN = /^[a-f0-9]{64}$/u
const FILE_PATTERN = new RegExp(`^(?:${APPROVED_MEDIA_WIDTHS.join("|")})\\.(?:avif|webp)$`, "u")

// Only `<asset>/<master digest>/<approved width>.<avif|webp>` can be requested, so
// a master, an original, or any other stored file is unreachable by construction.
export const parsePublicMediaKey = (
  params: Readonly<Record<string, string | undefined>>,
): string | null => {
  const { asset, digest, file } = params
  if (
    !asset ||
    !digest ||
    !file ||
    !ASSET_ID_PATTERN.test(asset) ||
    !DIGEST_PATTERN.test(digest) ||
    !FILE_PATTERN.test(file)
  ) {
    return null
  }
  return `catalog-media/${asset}/${digest}/${file}`
}

const deliveryEnabled = (environment: PublicMediaHandlerDependencies["environment"]) =>
  environment.NODE_ENV !== "production" && environment.MEDIA_SERVING_ENABLED === "true"

// Every refusal is the same bare 404, so the route reveals nothing about which
// assets exist, are pending review, or were rejected.
const notFound = (res: DeliveryResponse) => {
  res.status(404).end()
}

export const createPublicMediaHandler =
  (dependencies: PublicMediaHandlerDependencies) =>
  async (req: { params: Readonly<Record<string, string | undefined>> }, res: DeliveryResponse) => {
    if (!deliveryEnabled(dependencies.environment)) return notFound(res)
    const key = parsePublicMediaKey(req.params)
    if (!key) return notFound(res)

    const derivative = await dependencies.findApprovedDerivative(key)
    if (!derivative) return notFound(res)

    let bytes: Buffer
    try {
      bytes = await dependencies.read(key)
    } catch {
      return notFound(res)
    }
    const digest = createHash("sha256").update(bytes).digest("hex")
    if (bytes.length !== derivative.byteSize || digest !== derivative.digestSha256) {
      console.error(`[catalog-media] stored bytes do not match the approved digest for ${key}`)
      return notFound(res)
    }

    res.setHeader("Content-Type", derivative.mimeType)
    res.setHeader("Content-Length", String(bytes.length))
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Cache-Control", "public, max-age=300")
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox")
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin")
    res.status(200).send(bytes)
  }
