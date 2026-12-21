import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { confirmCatalogImportWorkflow } from "../../../../../workflows/catalog-import/confirm-import"

type ConfirmBody = {
  digestSha256?: unknown
  previewVersion?: unknown
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const body = req.body as ConfirmBody
  const actorId = req.auth_context?.actor_id
  if (
    typeof body.digestSha256 !== "string" ||
    !/^[a-f0-9]{64}$/u.test(body.digestSha256) ||
    body.previewVersion !== 1
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Confirmation requires the reviewed SHA-256 digest and preview version 1",
    )
  }
  if (!actorId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Catalog import confirmation requires an authenticated actor",
    )
  }

  const { result } = await confirmCatalogImportWorkflow(req.scope).run({
    input: {
      run_id: req.params.id,
      digest_sha256: body.digestSha256,
      preview_version: body.previewVersion,
      actor_id: actorId,
      occurred_at: new Date(),
      audit_event: {
        action: "catalog.import.confirm",
        target_type: "import_run",
        target_id: req.params.id,
      },
    },
  })
  res.json({ import: result })
}
