import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

type Bucket = {
  count: number
  resetAt: number
}

type RateLimitOptions = Readonly<{
  limit: number
  windowMs: number
  now?: () => number
}>

export const createCatalogPublicRateLimiter = ({
  limit,
  windowMs,
  now = Date.now,
}: RateLimitOptions) => {
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Catalog rate limit must be a positive integer",
    )
  }
  if (!Number.isSafeInteger(windowMs) || windowMs <= 0) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Catalog rate-limit window must be a positive integer",
    )
  }

  const buckets = new Map<string, Bucket>()
  setInterval(() => {
    const timestamp = now()
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= timestamp) buckets.delete(key)
    }
  }, Math.min(windowMs, 60_000)).unref()

  return (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction,
  ) => {
    const key =
      (typeof req.ip === "string" && req.ip) ||
      req.socket?.remoteAddress ||
      "unknown"
    const timestamp = now()
    const current = buckets.get(key)
    if (!current || current.resetAt <= timestamp) {
      buckets.set(key, { count: 1, resetAt: timestamp + windowMs })
      next()
      return
    }
    if (current.count < limit) {
      current.count += 1
      next()
      return
    }

    res.setHeader(
      "Retry-After",
      String(Math.max(1, Math.ceil((current.resetAt - timestamp) / 1_000))),
    )
    res.status(429).json({
      code: "rate_limit_exceeded",
      message: "Too many catalog requests. Please try again later.",
    })
  }
}

export const catalogPublicRateLimit = createCatalogPublicRateLimiter({
  limit: 300,
  windowMs: 60_000,
})
