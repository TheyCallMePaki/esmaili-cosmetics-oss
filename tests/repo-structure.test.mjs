import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import test from "node:test"

const requiredPaths = [
  "package.json",
  "pnpm-workspace.yaml",
  "apps/backend/medusa-config.ts",
  "apps/storefront/src/app/layout.tsx",
  "packages/catalog-domain/src/index.ts",
]

test("the commerce workspace has both applications", () => {
  for (const path of requiredPaths) {
    assert.equal(existsSync(path), true, `${path} must exist`)
  }
})

test("the root pins the supported package manager and runtime", () => {
  const manifest = JSON.parse(readFileSync("package.json", "utf8"))
  assert.equal(manifest.private, true)
  assert.equal(manifest.packageManager, "pnpm@11.19.0")
  assert.equal(manifest.engines.node, ">=24 <25")
})

test("the foundation documents its local verification commands", () => {
  const manifest = JSON.parse(readFileSync("package.json", "utf8"))
  const readme = readFileSync("README.md", "utf8")

  for (const command of [
    "pnpm lint",
    "pnpm typecheck",
    "pnpm test",
    "pnpm build",
  ]) {
    assert.match(manifest.scripts.verify, new RegExp(command.replaceAll(" ", "\\s+")))
  }

  assert.match(readme, /pnpm test:e2e/)
  assert.match(readme, /docker compose up -d postgres/)
  assert.match(readme, /pnpm dev:backend/)
  assert.match(readme, /pnpm dev:storefront/)
})
