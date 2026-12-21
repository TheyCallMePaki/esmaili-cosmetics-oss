import { authenticate, defineMiddlewares } from "@medusajs/framework/http"
import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import multer from "multer"
import { requireOperatorMfa } from "../lib/admin/operator-auth"
import { MAX_IMPORT_BYTES } from "../lib/catalog-import/validate-file"
import { MAX_MEDIA_UPLOAD_BYTES } from "../lib/catalog-media/image-inspection"
import { parseCatalogFilterInput } from "../lib/catalog/filter-input"
import { catalogPublicRateLimit } from "../lib/catalog/rate-limit"
import type { CatalogRequest } from "./store/catalog/request"

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMPORT_BYTES,
    files: 1,
    fields: 1,
    parts: 2,
  },
})

const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_MEDIA_UPLOAD_BYTES,
    files: 1,
    fields: 1,
    fieldSize: 16 * 1024,
    parts: 2,
  },
})

const parseCatalogImportUpload = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) =>
  upload.single("file")(req, res, (error) => {
    if (error) {
      next(
        new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Catalog import upload was rejected: ${error.message}`,
        ),
      )
      return
    }
    next()
  })

const parseCatalogMediaUpload = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) =>
  mediaUpload.single("file")(req, res, (error) => {
    if (error) {
      next(
        new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Catalog media upload was rejected: ${error.message}`,
        ),
      )
      return
    }
    next()
  })

const validatePublicCatalogQuery = (
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) => {
  const catalogRequest = req as CatalogRequest
  catalogRequest.catalogFilters = parseCatalogFilterInput(
    req.query as Record<string, unknown>,
  )
  if (
    req.path === "/store/catalog/search" &&
    !catalogRequest.catalogFilters.query
  ) {
    next(
      new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog search requires a query",
      ),
    )
    return
  }
  next()
}

export default defineMiddlewares([
  {
    matcher: "/store/catalog*",
    methods: ["GET"],
    middlewares: [catalogPublicRateLimit, validatePublicCatalogQuery],
  },
  {
    matcher: "/admin/hesabfa-imports*",
    middlewares: [
      authenticate("user", ["session", "bearer", "api-key"], {
        requireMfa: true,
      }),
      requireOperatorMfa,
    ],
  },
  {
    matcher: "/admin/hesabfa-imports",
    methods: ["POST"],
    bodyParser: false,
    middlewares: [parseCatalogImportUpload],
  },
  {
    matcher: "/admin/catalog-media*",
    middlewares: [
      authenticate("user", ["session", "bearer", "api-key"], {
        requireMfa: true,
      }),
      requireOperatorMfa,
    ],
  },
  {
    matcher: "/admin/catalog-media",
    methods: ["POST"],
    bodyParser: false,
    middlewares: [parseCatalogMediaUpload],
  },
  {
    matcher: "/admin/product-reviews*",
    middlewares: [
      authenticate("user", ["session", "bearer", "api-key"], {
        requireMfa: true,
      }),
      requireOperatorMfa,
    ],
  },
  {
    matcher: "/admin/pricing-rules*",
    middlewares: [
      authenticate("user", ["session", "bearer", "api-key"], {
        requireMfa: true,
      }),
      requireOperatorMfa,
    ],
  },
])
