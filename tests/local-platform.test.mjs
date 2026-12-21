import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import test from "node:test"

const read = (path) => readFileSync(path, "utf8")

test("local PostgreSQL is health checked and isolated", () => {
  const compose = read("compose.yaml")
  assert.match(compose, /postgres:17-alpine/)
  assert.match(compose, /pg_isready -U medusa -d esmaili/)
  assert.match(compose, /127\.0\.0\.1:5432:5432/)
})

test("examples name required backend values without wildcard CORS", () => {
  const env = read("apps/backend/.env.example")
  for (const key of [
    "DATABASE_URL",
    "STORE_CORS",
    "ADMIN_CORS",
    "AUTH_CORS",
    "JWT_SECRET",
    "COOKIE_SECRET",
    "AUTH_MFA_ENCRYPTION_KEY",
    "MEDIA_STORAGE_DRIVER",
    "MEDIA_FILESYSTEM_ROOT",
    "MEDIA_SERVING_ENABLED",
  ]) {
    assert.match(env, new RegExp(`^${key}=`, "m"))
  }
  assert.doesNotMatch(env, /CORS=.*\*/)
  for (const key of ["JWT_SECRET", "COOKIE_SECRET", "AUTH_MFA_ENCRYPTION_KEY"]) {
    assert.match(env, new RegExp(`^${key}=\\r?$`, "m"))
  }
})

test("secret-bearing environment files are ignored but examples are kept", () => {
  const ignore = read(".gitignore")
  assert.match(ignore, /^\.env\.\*$/m)
  assert.match(ignore, /^!\.env\.local\.example$/m)
  assert.match(ignore, /^!\.env\.example$/m)
})

test("Git ignores local secrets and keeps environment examples trackable", () => {
  for (const path of ["apps/backend/.env", "apps/storefront/.env.local"]) {
    assert.equal(spawnSync("git", ["check-ignore", "--quiet", path]).status, 0, `${path} must be ignored`)
  }

  for (const path of ["apps/backend/.env.example", "apps/storefront/.env.local.example"]) {
    assert.equal(spawnSync("git", ["check-ignore", "--quiet", path]).status, 1, `${path} must remain trackable`)
  }
})

test("backend integration setup derives database credentials from DATABASE_URL", async () => {
  const { createRequire } = await import("node:module")
  const require = createRequire(import.meta.url)
  const { integrationEnv } = require("../apps/backend/integration-tests/env.js")

  const ci = integrationEnv({ DATABASE_URL: "postgres://medusa:medusa_ci_only@127.0.0.2:6543/esmaili" })
  assert.equal(ci.DB_USERNAME, "medusa")
  assert.equal(ci.DB_PASSWORD, "medusa_ci_only")
  assert.equal(ci.DB_HOST, "127.0.0.2")
  assert.equal(ci.DB_PORT, "6543")

  const encoded = integrationEnv({ DATABASE_URL: "postgres://medusa:p%40ss%3Aword@localhost/esmaili" })
  assert.equal(encoded.DB_PASSWORD, "p@ss:word")
  assert.equal(encoded.DB_PORT, "5432")

  const explicit = integrationEnv({ DATABASE_URL: "postgres://medusa:from_url@localhost:5432/esmaili", DB_PASSWORD: "explicit" })
  assert.equal(explicit.DB_PASSWORD, "explicit")

  const local = integrationEnv({})
  assert.equal(local.DATABASE_URL, "postgres://medusa:medusa_local_only@localhost:5432/esmaili")
  assert.equal(local.DB_PASSWORD, "medusa_local_only")
  assert.equal(local.DB_USERNAME, "medusa")
})

test("HTTP integration files recycle their worker and keep failures reportable", async () => {
  const pkg = JSON.parse(read("apps/backend/package.json"))
  assert.match(pkg.scripts["test:integration:http"], /--maxWorkers=1/)
  assert.doesNotMatch(pkg.scripts["test:integration:http"], /--runInBand|--detectOpenHandles/)
  const jestConfig = read("apps/backend/jest.config.js")
  assert.match(jestConfig, /workerIdleMemoryLimit = "1GB"/)
  assert.match(jestConfig, /testEnvironment = "<rootDir>\/integration-tests\/http-environment\.js"/)

  const { createRequire } = await import("node:module")
  const require = createRequire(import.meta.url)
  const HttpTestEnvironment = require("../apps/backend/integration-tests/http-environment.js")

  // The shape Jest copies out of a test that failed on an axios error: plain
  // objects whose request and response point at each other.
  const request = { method: "GET" }
  const response = { status: 404, data: { message: "Pricing rule was not found" }, request }
  request.res = { req: request }
  const httpError = {
    name: "AxiosError",
    message: "Request failed with status code 404",
    stack: "AxiosError: Request failed with status code 404\n    at settle (axios.js:1:1)",
    isAxiosError: true,
    config: { method: "get", url: "/admin/pricing-rules/prule_1", transformRequest: [() => {}] },
    request,
    response,
  }
  const assertionError = Object.assign(new Error("expect(received).toBe(expected)"), {
    matcherResult: { pass: false, actual: 404, expected: 200 },
  })
  const asyncError = new Error("async")
  const event = {
    name: "test_done",
    test: { errors: [[httpError, asyncError], assertionError] },
  }
  assert.throws(() => JSON.stringify(event.test.errors), /circular/i)

  await HttpTestEnvironment.prototype.handleTestEvent.call({}, event, {})

  const [[reported, keptAsyncError], keptAssertion] = event.test.errors
  assert.doesNotThrow(() => JSON.stringify(event.test.errors))
  assert.equal(keptAsyncError, asyncError)
  assert.equal(keptAssertion, assertionError)
  assert.equal(reported.name, "AxiosError")
  assert.match(reported.message, /status code 404/)
  assert.match(reported.message, /GET \/admin\/pricing-rules\/prule_1/)
  assert.match(reported.message, /Pricing rule was not found/)
  assert.match(reported.stack, /^AxiosError: Request failed with status code 404/)
  assert.match(reported.stack, /at settle \(axios\.js:1:1\)/)
  assert.equal("request" in reported || "response" in reported || "config" in reported, false)
})
