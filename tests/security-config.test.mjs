import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { join, sep } from "node:path"
import test from "node:test"

const nextConfig = readFileSync("apps/storefront/next.config.ts", "utf8")
const securityHeaders = readFileSync("apps/storefront/src/lib/security-headers.ts", "utf8")
const medusaConfig = readFileSync("apps/backend/medusa-config.ts", "utf8")
const medusaMiddlewares = readFileSync("apps/backend/src/api/middlewares.ts", "utf8")

const filesBelow = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? filesBelow(path) : [path]
  })

test("the storefront defines the baseline browser headers", () => {
  for (const header of [
    "Content-Security-Policy-Report-Only",
    "X-Frame-Options",
    "X-Content-Type-Options",
    "Referrer-Policy",
    "Permissions-Policy",
  ]) {
    assert.match(securityHeaders, new RegExp(header))
  }
  assert.match(nextConfig, /getSecurityHeaders/)
  assert.match(nextConfig, /source: "\/:path\*"/)
  assert.doesNotMatch(`${nextConfig}\n${securityHeaders}`, /includeSubDomains|preload/)
})

test("Medusa CORS remains environment-owned and exact", () => {
  assert.match(medusaConfig, /storeCors: requireEnv\("STORE_CORS"\)/)
  assert.doesNotMatch(medusaConfig, /allowOrigin|\*\.example|CORS:\s*["']\*["']/)
})

test("catalog media keeps production storage fail-closed and admin routes authenticated", () => {
  assert.match(medusaConfig, /assertMediaStorageEnvironment\(readMediaStorageEnvironment\(\)\)/)
  assert.match(medusaMiddlewares, /matcher: "\/admin\/catalog-media\*"/)
  assert.match(medusaMiddlewares, /requireMfa: true/)
  assert.match(medusaMiddlewares, /bodyParser: false/)

  const routes = filesBelow("apps/backend/src/api/admin/catalog-media")
    .filter((path) => path.endsWith("route.ts"))
    .map((path) => readFileSync(path, "utf8"))
    .join("\n")
  assert.doesNotMatch(routes, /AUTHENTICATE\s*=\s*false/)
})

test("review moderation requires MFA and public review access stays read-only", () => {
  assert.match(medusaMiddlewares, /matcher: "\/admin\/product-reviews\*"/)
  assert.match(medusaMiddlewares, /requireMfa: true/)

  const adminRoutes = filesBelow("apps/backend/src/api/admin/product-reviews")
    .filter((path) => path.endsWith("route.ts"))
    .map((path) => readFileSync(path, "utf8"))
    .join("\n")
  assert.doesNotMatch(adminRoutes, /AUTHENTICATE\s*=\s*false/)

  const storeReviewRoute = readFileSync(
    "apps/backend/src/api/store/products/[id]/reviews/route.ts",
    "utf8",
  )
  assert.match(storeReviewRoute, /export const GET/)
  assert.doesNotMatch(storeReviewRoute, /export const POST/)
})

test("catalog operator screens use the session only and every operator route needs operator MFA", () => {
  for (const matcher of [
    "hesabfa-imports",
    "catalog-media",
    "product-reviews",
    "pricing-rules",
  ]) {
    assert.match(
      medusaMiddlewares,
      new RegExp(
        `matcher: "\\/admin\\/${matcher}\\*",\\s*middlewares: \\[\\s*authenticate\\([^)]*requireMfa: true[^)]*\\),\\s*requireOperatorMfa,`,
      ),
    )
  }

  const adminFiles = filesBelow("apps/backend/src/admin").filter(
    (path) => /\.tsx?$/.test(path) && !path.includes("__tests__"),
  )
  const source = adminFiles.map((path) => readFileSync(path, "utf8")).join("\n")
  assert.doesNotMatch(
    source,
    /\b(?:sk|pk)_[A-Za-z0-9]|x-publishable-api-key|authorization|process\.env|import\.meta\.env|localhost|https?:\/\/[a-z0-9]/i,
  )

  const fetchers = adminFiles.filter((path) => /\bfetch\(/.test(readFileSync(path, "utf8")))
  assert.deepEqual(fetchers.map((path) => path.split(sep).join("/")), ["apps/backend/src/admin/lib/sdk.ts"])
  assert.match(readFileSync("apps/backend/src/admin/lib/sdk.ts", "utf8"), /credentials: "include"/)
})

