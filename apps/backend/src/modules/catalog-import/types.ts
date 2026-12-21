export type CatalogImportConfirmationSummary = {
  runId: string
  digestSha256: string
  previewVersion: number
  createdCount: number
  updatedCount: number
  unchangedCount: number
  rejectedCount: number
  missingCount: number
}

export type ImportRunConfirmationSnapshot = {
  status: "preview" | "confirming" | "confirmed" | "invalidated"
  confirmed_by: string | null
  confirmed_at: Date | null
  confirmation_summary: CatalogImportConfirmationSummary | null
  invalidated_reason: string | null
}
