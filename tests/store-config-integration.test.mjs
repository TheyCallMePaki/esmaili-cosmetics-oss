import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const manifest = () => JSON.parse(readFileSync("apps/storefront/package.json", "utf8"))
const transpiled = () => {
  const nextConfig = readFileSync("apps/storefront/next.config.ts", "utf8")
  const match = nextConfig.match(/transpilePackages:\s*\[([^\]]*)\]/)
  assert.ok(match, "next.config.ts declares transpilePackages")
  return [...match[1].matchAll(/"([^"]+)"/g)].map((entry) => entry[1])
}

test("the storefront consumes the shared store configuration package", () => {
  assert.equal(manifest().dependencies["@esmaili/store-config"], "workspace:*")
  assert.ok(transpiled().includes("@esmaili/store-config"))
})

test("the storefront consumes the shared catalog contracts package", () => {
  assert.equal(manifest().dependencies["@esmaili/catalog-domain"], "workspace:*")
  assert.ok(transpiled().includes("@esmaili/catalog-domain"))
})

// Node and TypeScript's Node16 mode already treat an untyped package as CommonJS for
// the Medusa backend, while Turbopack refuses ESM syntax in a package that declares
// "type": "commonjs". Leaving the field out is the only setting both consumers accept.
test("the source-only catalog package leaves its module type to the consumer", () => {
  const catalog = JSON.parse(readFileSync("packages/catalog-domain/package.json", "utf8"))
  assert.equal(catalog.type, undefined)
})
