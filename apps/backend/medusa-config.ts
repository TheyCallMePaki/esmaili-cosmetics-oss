import {
  defineConfig,
  loadEnv,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  assertMediaStorageEnvironment,
  readMediaStorageEnvironment,
} from "./src/lib/catalog-media/filesystem-storage"

loadEnv(process.env.NODE_ENV || "development", process.cwd())
assertMediaStorageEnvironment(readMediaStorageEnvironment())

const requireEnv = (name: string): string => {
  const value = process.env[name]
  if (!value) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Missing required environment variable: ${name}`,
    )
  }
  return value
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: requireEnv("DATABASE_URL"),
    http: {
      storeCors: requireEnv("STORE_CORS"),
      adminCors: requireEnv("ADMIN_CORS"),
      authCors: requireEnv("AUTH_CORS"),
      jwtSecret: requireEnv("JWT_SECRET"),
      cookieSecret: requireEnv("COOKIE_SECRET"),
    },
  },
  admin: {
    backendUrl: requireEnv("MEDUSA_BACKEND_URL"),
  },
  modules: [
    {
      resolve: "./src/modules/catalog",
    },
    {
      resolve: "./src/modules/catalog-pricing",
    },
    {
      resolve: "./src/modules/catalog-import",
    },
    {
      resolve: "./src/modules/operations",
    },
    {
      resolve: "./src/modules/catalog-media",
    },
    {
      resolve: "./src/modules/product-review",
    },
  ],
})
