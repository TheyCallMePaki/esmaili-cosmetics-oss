const localDefaults = {
  DATABASE_URL: "postgres://medusa:medusa_local_only@localhost:5432/esmaili",
  STORE_CORS: "http://localhost:3000",
  ADMIN_CORS: "http://localhost:9000",
  AUTH_CORS: "http://localhost:3000,http://localhost:9000",
  MEDUSA_BACKEND_URL: "http://localhost:9000",
  JWT_SECRET: "integration-test-placeholder-not-a-secret",
  COOKIE_SECRET: "integration-test-placeholder-not-a-secret",
}

// Medusa's test runner creates each test database from DB_*, not DATABASE_URL,
// so unset DB_* values come from whichever DATABASE_URL is in effect.
function integrationEnv(env) {
  const resolved = { ...env }
  for (const [key, value] of Object.entries(localDefaults)) {
    resolved[key] ??= value
  }

  const url = new URL(resolved.DATABASE_URL)
  resolved.DB_HOST ??= url.hostname
  resolved.DB_PORT ??= url.port || "5432"
  resolved.DB_USERNAME ??= decodeURIComponent(url.username)
  resolved.DB_PASSWORD ??= decodeURIComponent(url.password)
  return resolved
}

module.exports = { integrationEnv }
