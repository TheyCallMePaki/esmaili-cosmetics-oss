import { createHash } from "node:crypto"

// Operator-only preview of processed derivatives, so a reviewer can see what
// they approve before anything is public. It sits behind the operator MFA
// middleware, serves only derivatives cut from the asset's current master, and
// never serves an original or a master.

type PreviewDerivative = {
  id: string
  mime_type: string
  byte_size: number | string
  digest_sha256: string
  storage_key: string
  master_digest_sha256: string
}

type PreviewAsset = {
  id: string
  master_digest_sha256: string | null
  derivatives?: PreviewDerivative[] | null
}

type PreviewResponse = {
  status(code: number): PreviewResponse
  setHeader(name: string, value: string): unknown
  send(body: Buffer): unknown
  end(): unknown
}

type AdminPreviewDependencies = Readonly<{
  retrieveAsset(id: string): Promise<PreviewAsset | null>
  read(storageKey: string): Promise<Buffer>
}>

const ASSET_ID_PATTERN = /^media_[A-Za-z0-9]{1,64}$/u
const DERIVATIVE_ID_PATTERN = /^mder_[A-Za-z0-9]{1,64}$/u
const PREVIEW_MIME_TYPES = new Set(["image/avif", "image/webp"])

const notFound = (res: PreviewResponse) => {
  res.status(404).end()
}

export const createAdminPreviewHandler =
  (dependencies: AdminPreviewDependencies) =>
  async (
    req: { params: Readonly<Record<string, string | undefined>> },
    res: PreviewResponse,
  ) => {
    const { id, derivativeId } = req.params
    if (
      !id ||
      !derivativeId ||
      !ASSET_ID_PATTERN.test(id) ||
      !DERIVATIVE_ID_PATTERN.test(derivativeId)
    ) {
      return notFound(res)
    }

    const asset = await dependencies.retrieveAsset(id)
    const derivative = asset?.derivatives?.find((item) => item.id === derivativeId)
    if (
      !asset?.master_digest_sha256 ||
      !derivative ||
      derivative.master_digest_sha256 !== asset.master_digest_sha256 ||
      !PREVIEW_MIME_TYPES.has(derivative.mime_type)
    ) {
      return notFound(res)
    }

    let bytes: Buffer
    try {
      bytes = await dependencies.read(derivative.storage_key)
    } catch {
      return notFound(res)
    }
    const digest = createHash("sha256").update(bytes).digest("hex")
    if (
      bytes.length !== Number(derivative.byte_size) ||
      digest !== derivative.digest_sha256
    ) {
      console.error(
        `[catalog-media] stored bytes do not match the recorded digest for ${derivative.storage_key}`,
      )
      return notFound(res)
    }

    res.setHeader("Content-Type", derivative.mime_type)
    res.setHeader("Content-Length", String(bytes.length))
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Cache-Control", "private, no-store")
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox")
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin")
    res.status(200).send(bytes)
  }
