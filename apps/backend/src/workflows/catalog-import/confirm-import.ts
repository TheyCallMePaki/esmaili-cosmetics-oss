import { normalizeSku } from "@esmaili/catalog-domain"
import {
  acquireLockStep,
  createInventoryLevelsWorkflow,
  createProductsWorkflow,
  deleteInventoryLevelsWorkflow,
  deleteProductsWorkflow,
  releaseLockStep,
  updateInventoryLevelsWorkflow,
  updateProductsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import type { MedusaContainer, ProductTypes } from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { CATALOG_IMPORT_MODULE } from "../../modules/catalog-import"
import type CatalogImportModuleService from "../../modules/catalog-import/service"
import type {
  CatalogImportConfirmationSummary,
  ImportRunConfirmationSnapshot,
} from "../../modules/catalog-import/types"
import { CATALOG_PRICING_MODULE } from "../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../modules/catalog-pricing/service"
import { OPERATIONS_MODULE } from "../../modules/operations"
import type OperationsModuleService from "../../modules/operations/service"

export type ConfirmCatalogImportInput = {
  run_id: string
  digest_sha256: string
  preview_version: number
  actor_id: string
  occurred_at: Date | string
  audit_event: {
    action: "catalog.import.confirm"
    target_type: "import_run"
    target_id: string
  }
}

type ProductSnapshot = {
  id: string
  title: string
  status: ProductTypes.ProductDTO["status"]
}

type VariantSnapshot = {
  id: string
  title: string
  manage_inventory: boolean
}

type InventoryLevelSnapshot = {
  id: string
  inventory_item_id: string
  location_id: string
  stocked_quantity: number
}

type PriceSourceSnapshot = {
  id: string
  imported_value_toman: number
  selling_price_toman: number | null
  source_import_row_id: string
  pricing_rule_version_id: string | null
}

type MutationCompensation = {
  runId: string
  runSnapshot: ImportRunConfirmationSnapshot
  createdProductIds: string[]
  productSnapshots: ProductSnapshot[]
  variantSnapshots: VariantSnapshot[]
  createdInventoryLevelIds: string[]
  inventoryLevelSnapshots: InventoryLevelSnapshot[]
  createdPriceSourceIds: string[]
  priceSourceSnapshots: PriceSourceSnapshot[]
}

type MutationResult = {
  mode: "apply" | "replay"
  summary: CatalogImportConfirmationSummary
}

type CurrentRecord = {
  sku: string
  productId: string
  productTitle: string
  productStatus: string
  variantId: string
  variantTitle: string
  manageInventory: boolean
  inventoryItemId: string
  inventoryLevelId: string | null
  stock: number
  priceSourceId: string
  importedValueToman: number
}

type AcceptedRow = {
  id: string
  row_number: number
  state: "new" | "changed" | "unchanged" | "warning"
  stable_sku: string
  source_title: string
  source_imported_value_toman: number
  source_stock: number
  differences: Array<{
    field: "title" | "imported_value_toman" | "stock"
    before: string | number | null
    after: string | number
  }>
}

type PlannedChange = {
  row: AcceptedRow
  current: CurrentRecord | null
  action: "create" | "update" | "unchanged"
}

class StaleCatalogImportPreviewError extends Error {}

const numberValue = (value: unknown) => Number(value)

const expectedBefore = (row: AcceptedRow) => {
  const source = {
    title: row.source_title,
    imported_value_toman: row.source_imported_value_toman,
    stock: row.source_stock,
  }
  const before = { ...source }
  for (const difference of row.differences) {
    if (difference.before !== null) {
      if (difference.field === "title") before.title = String(difference.before)
      if (difference.field === "imported_value_toman") {
        before.imported_value_toman = numberValue(difference.before)
      }
      if (difference.field === "stock") before.stock = numberValue(difference.before)
    }
  }
  return before
}

const factsEqual = (
  current: CurrentRecord,
  facts: {
    title: string
    imported_value_toman: number
    stock: number
  },
) =>
  current.productTitle === facts.title &&
  current.importedValueToman === facts.imported_value_toman &&
  current.stock === facts.stock

const rollbackMutation = async (
  container: MedusaContainer,
  snapshot: MutationCompensation,
) => {
  const pricingService =
    container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
  const importService =
    container.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)

  if (snapshot.createdPriceSourceIds.length) {
    await pricingService.deleteVariantPriceSources(snapshot.createdPriceSourceIds)
  }
  if (snapshot.priceSourceSnapshots.length) {
    await pricingService.updateVariantPriceSources(snapshot.priceSourceSnapshots)
  }
  if (snapshot.createdInventoryLevelIds.length) {
    await deleteInventoryLevelsWorkflow(container).run({
      input: { id: snapshot.createdInventoryLevelIds, force: true },
    })
  }
  if (snapshot.inventoryLevelSnapshots.length) {
    await updateInventoryLevelsWorkflow(container).run({
      input: { updates: snapshot.inventoryLevelSnapshots },
    })
  }
  if (snapshot.variantSnapshots.length) {
    await updateProductVariantsWorkflow(container).run({
      input: { product_variants: snapshot.variantSnapshots },
    })
  }
  if (snapshot.productSnapshots.length) {
    await updateProductsWorkflow(container).run({
      input: { products: snapshot.productSnapshots },
    })
  }
  if (snapshot.createdProductIds.length) {
    await deleteProductsWorkflow(container).run({
      input: { ids: snapshot.createdProductIds },
    })
  }
  await importService.restoreConfirmationState({
    id: snapshot.runId,
    snapshot: snapshot.runSnapshot,
  })
}

const loadCurrentRecords = async (
  container: MedusaContainer,
  skus: string[],
  locationId: string,
  requirePriceSource = true,
) => {
  if (!skus.length) return new Map<string, CurrentRecord>()
  const productService = container.resolve(Modules.PRODUCT) as any
  const inventoryService = container.resolve(Modules.INVENTORY) as any
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const pricingService =
    container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)

  const variants = await productService.listProductVariants(
    { sku: skus },
    { relations: ["product"] },
  )
  const sources = await pricingService.listVariantPriceSources({
    stable_sku: skus,
  })
  const sourceBySku = new Map(
    sources.map((source: any) => [normalizeSku(source.stable_sku), source]),
  )
  const { data: links } = await query.graph({
    entity: "product_variant_inventory_item",
    fields: ["variant_id", "inventory_item_id"],
    filters: { variant_id: variants.map((variant: any) => variant.id) },
  })
  const linksByVariant = new Map<string, any[]>()
  for (const link of links) {
    const values = linksByVariant.get(link.variant_id) ?? []
    values.push(link)
    linksByVariant.set(link.variant_id, values)
  }
  const inventoryItemIds = links.map((link: any) => link.inventory_item_id)
  const levels = inventoryItemIds.length
    ? await inventoryService.listInventoryLevels({
        inventory_item_id: inventoryItemIds,
        location_id: locationId,
      })
    : []
  const levelByItem = new Map(
    levels.map((level: any) => [level.inventory_item_id, level]),
  )
  const current = new Map<string, CurrentRecord>()

  for (const variant of variants) {
    const sku = normalizeSku(variant.sku ?? "")
    if (!sku || current.has(sku)) {
      throw new StaleCatalogImportPreviewError(
        `Current catalog has a duplicate or invalid stable SKU ${sku || "<empty>"}`,
      )
    }
    const source = sourceBySku.get(sku) as any
    const variantLinks = linksByVariant.get(variant.id) ?? []
    if (
      (requirePriceSource && !source) ||
      variantLinks.length !== 1 ||
      !variant.product
    ) {
      throw new StaleCatalogImportPreviewError(
        `Current SKU ${sku} is not a complete managed import record`,
      )
    }
    if (variant.product.status !== "draft" || !variant.manage_inventory) {
      throw new StaleCatalogImportPreviewError(
        `Current SKU ${sku} is no longer a draft inventory-managed import`,
      )
    }
    const inventoryItemId = variantLinks[0].inventory_item_id
    const level = levelByItem.get(inventoryItemId) as any
    current.set(sku, {
      sku,
      productId: variant.product_id,
      productTitle: variant.product.title,
      productStatus: variant.product.status,
      variantId: variant.id,
      variantTitle: variant.title,
      manageInventory: variant.manage_inventory,
      inventoryItemId,
      inventoryLevelId: level?.id ?? null,
      stock: level ? numberValue(level.stocked_quantity) : 0,
      priceSourceId: source?.id ?? "",
      importedValueToman: source
        ? numberValue(source.imported_value_toman)
        : 0,
    })
  }

  return current
}

const planChanges = (
  rows: AcceptedRow[],
  current: Map<string, CurrentRecord>,
): PlannedChange[] =>
  rows.map((row) => {
    const sku = normalizeSku(row.stable_sku)
    const existing = current.get(sku) ?? null
    const source = {
      title: row.source_title,
      imported_value_toman: row.source_imported_value_toman,
      stock: row.source_stock,
    }
    if (existing && factsEqual(existing, source)) {
      return { row, current: existing, action: "unchanged" }
    }
    if (row.state === "new") {
      if (existing) {
        throw new StaleCatalogImportPreviewError(
          `Stable SKU ${sku} was created after this preview`,
        )
      }
      return { row, current: null, action: "create" }
    }
    if (!existing || row.state === "unchanged") {
      throw new StaleCatalogImportPreviewError(
        `Stable SKU ${sku} no longer matches this preview`,
      )
    }
    if (!factsEqual(existing, expectedBefore(row))) {
      throw new StaleCatalogImportPreviewError(
        `Stable SKU ${sku} changed after this preview`,
      )
    }
    return { row, current: existing, action: "update" }
  })

const applyCatalogImportStep = createStep<
  ConfirmCatalogImportInput,
  MutationResult,
  MutationCompensation | null
>(
  "apply-catalog-import",
  async (input: ConfirmCatalogImportInput, { container }) => {
    const importService =
      container.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    const fulfillmentService = container.resolve(Modules.FULFILLMENT) as any
    const stockLocationService = container.resolve(Modules.STOCK_LOCATION) as any
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const compensation: MutationCompensation = {
      runId: input.run_id,
      runSnapshot: {
        status: "preview",
        confirmed_by: null,
        confirmed_at: null,
        confirmation_summary: null,
        invalidated_reason: null,
      },
      createdProductIds: [],
      productSnapshots: [],
      variantSnapshots: [],
      createdInventoryLevelIds: [],
      inventoryLevelSnapshots: [],
      createdPriceSourceIds: [],
      priceSourceSnapshots: [],
    }
    let commerceMutationStarted = false

    const begun = await importService.beginConfirmation({
      id: input.run_id,
      digest_sha256: input.digest_sha256,
      preview_version: input.preview_version,
      actor_id: input.actor_id,
      occurred_at: input.occurred_at,
    })
    if (begun.mode === "replay") {
      return new StepResponse<MutationResult, MutationCompensation | null>(
        {
          mode: "replay",
          summary: begun.summary,
        },
        null,
      )
    }
    compensation.runSnapshot = begun.snapshot

    try {
      const run = await importService.retrieveImportRun(input.run_id, {
        relations: ["rows"],
      })
      const acceptedRows = run.rows
        .filter((candidate: any) => candidate.state !== "rejected")
        .map(
          (candidate: any): AcceptedRow => ({
            id: candidate.id,
            row_number: candidate.row_number,
            state: candidate.state,
            stable_sku: normalizeSku(candidate.stable_sku),
            source_title: candidate.source_title,
            source_imported_value_toman: numberValue(
              candidate.source_imported_value_toman,
            ),
            source_stock: numberValue(candidate.source_stock),
            differences: candidate.differences,
          }),
        )
      if (
        acceptedRows.some(
          (row: AcceptedRow) =>
            !row.stable_sku ||
            !row.source_title ||
            !Number.isSafeInteger(row.source_imported_value_toman) ||
            row.source_imported_value_toman < 0 ||
            !Number.isSafeInteger(row.source_stock) ||
            row.source_stock < 0,
        )
      ) {
        throw new StaleCatalogImportPreviewError(
          "Reviewed import rows no longer contain valid normalized facts",
        )
      }

      const locations = await stockLocationService.listStockLocations(
        {},
        { order: { created_at: "ASC" }, take: 1 },
      )
      const profiles = await fulfillmentService.listShippingProfiles(
        {},
        { order: { created_at: "ASC" }, take: 1 },
      )
      if (!locations.length || !profiles.length) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          "Catalog import requires a stock location and shipping profile",
        )
      }
      const locationId = locations[0].id
      const current = await loadCurrentRecords(
        container,
        acceptedRows.map((row: AcceptedRow) => row.stable_sku),
        locationId,
      )
      const plan = planChanges(acceptedRows, current)
      const creates = plan.filter((change) => change.action === "create")
      const updates = plan.filter((change) => change.action === "update")

      if (creates.length) {
        commerceMutationStarted = true
        const { result: products } = await createProductsWorkflow(container).run({
          input: {
            products: creates.map(({ row }) => ({
              title: row.source_title,
              handle: `imported-${row.stable_sku
                .toLocaleLowerCase("en-US")
                .replace(/[^a-z0-9]+/gu, "-")}`,
              status: "draft" as const,
              shipping_profile_id: profiles[0].id,
              options: [{ title: "Imported", values: ["Default"] }],
              variants: [
                {
                  title: row.source_title,
                  sku: row.stable_sku,
                  manage_inventory: true,
                  options: { Imported: "Default" },
                },
              ],
            })),
          },
        })
        compensation.createdProductIds.push(...products.map((product) => product.id))
      }

      if (updates.length) {
        commerceMutationStarted = true
        compensation.productSnapshots.push(
          ...updates.map(({ current: existing }) => ({
            id: existing!.productId,
            title: existing!.productTitle,
            status: existing!.productStatus as ProductTypes.ProductDTO["status"],
          })),
        )
        compensation.variantSnapshots.push(
          ...updates.map(({ current: existing }) => ({
            id: existing!.variantId,
            title: existing!.variantTitle,
            manage_inventory: existing!.manageInventory,
          })),
        )
        await updateProductsWorkflow(container).run({
          input: {
            products: updates.map(({ row, current: existing }) => ({
              id: existing!.productId,
              title: row.source_title,
              status: "draft" as const,
            })),
          },
        })
        await updateProductVariantsWorkflow(container).run({
          input: {
            product_variants: updates.map(({ row, current: existing }) => ({
              id: existing!.variantId,
              title: row.source_title,
              manage_inventory: true,
            })),
          },
        })
      }

      const mutatingSkus = [...creates, ...updates].map(
        ({ row }) => row.stable_sku,
      )
      const mutated = await loadCurrentRecords(
        container,
        mutatingSkus,
        locationId,
        false,
      )
      const levelsToCreate: any[] = []
      const levelsToUpdate: any[] = []
      for (const change of [...creates, ...updates]) {
        const record = mutated.get(change.row.stable_sku)!
        if (record.inventoryLevelId) {
          compensation.inventoryLevelSnapshots.push({
            id: record.inventoryLevelId,
            inventory_item_id: record.inventoryItemId,
            location_id: locationId,
            stocked_quantity: record.stock,
          })
          levelsToUpdate.push({
            id: record.inventoryLevelId,
            inventory_item_id: record.inventoryItemId,
            location_id: locationId,
            stocked_quantity: change.row.source_stock,
          })
        } else {
          levelsToCreate.push({
            inventory_item_id: record.inventoryItemId,
            location_id: locationId,
            stocked_quantity: change.row.source_stock,
          })
        }
      }
      if (levelsToCreate.length) {
        const { result } = await createInventoryLevelsWorkflow(container).run({
          input: { inventory_levels: levelsToCreate },
        })
        compensation.createdInventoryLevelIds.push(...result.map((level) => level.id))
      }
      if (levelsToUpdate.length) {
        await updateInventoryLevelsWorkflow(container).run({
          input: { updates: levelsToUpdate },
        })
      }

      if (updates.length) {
        const sources = await pricingService.listVariantPriceSources({
          stable_sku: updates.map(({ row }) => row.stable_sku),
        })
        compensation.priceSourceSnapshots.push(
          ...sources.map((source: any) => ({
            id: source.id,
            imported_value_toman: numberValue(source.imported_value_toman),
            selling_price_toman:
              source.selling_price_toman === null
                ? null
                : numberValue(source.selling_price_toman),
            source_import_row_id: source.source_import_row_id,
            pricing_rule_version_id: source.pricing_rule_version_id ?? null,
          })),
        )
        const updateBySku = new Map(
          updates.map((change) => [change.row.stable_sku, change]),
        )
        await pricingService.updateVariantPriceSources(
          sources.map((source: any) => {
            const change = updateBySku.get(normalizeSku(source.stable_sku))!
            return {
              id: source.id,
              imported_value_toman: change.row.source_imported_value_toman,
              source_import_row_id: change.row.id,
            }
          }),
        )
      }

      if (creates.length) {
        const { data: createdVariants } = await query.graph({
          entity: "product_variant",
          fields: ["id", "sku", "product_id"],
          filters: { sku: creates.map(({ row }) => row.stable_sku) },
        })
        const rowBySku = new Map(
          creates.map((change) => [change.row.stable_sku, change.row]),
        )
        const createdSources = await pricingService.createVariantPriceSources(
          createdVariants.map((variant: any) => {
            const createdRow = rowBySku.get(normalizeSku(variant.sku))!
            return {
              stable_sku: createdRow.stable_sku,
              product_id: variant.product_id,
              product_variant_id: variant.id,
              imported_value_toman: createdRow.source_imported_value_toman,
              selling_price_toman: null,
              source_import_row_id: createdRow.id,
            }
          }),
        )
        compensation.createdPriceSourceIds.push(
          ...(Array.isArray(createdSources) ? createdSources : [createdSources]).map(
            (source: any) => source.id,
          ),
        )
      }

      if (
        input.audit_event.action !== "catalog.import.confirm" ||
        input.audit_event.target_type !== "import_run" ||
        input.audit_event.target_id !== input.run_id
      ) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Catalog import audit target must match the confirmed run",
        )
      }

      const summary: CatalogImportConfirmationSummary = {
        runId: run.id,
        digestSha256: run.source_digest_sha256,
        previewVersion: run.preview_version,
        createdCount: creates.length,
        updatedCount: updates.length,
        unchangedCount: plan.filter((change) => change.action === "unchanged").length,
        rejectedCount: run.rejected_count,
        missingCount: run.summary_warnings.filter(
          (warning: any) => warning.code === "MISSING_CURRENT_SKU",
        ).length,
      }

      return new StepResponse<MutationResult, MutationCompensation | null>(
        { mode: "apply", summary },
        compensation,
      )
    } catch (error) {
      if (error instanceof StaleCatalogImportPreviewError) {
        if (commerceMutationStarted) {
          await rollbackMutation(container, compensation)
        }
        await importService.invalidatePreview({
          id: input.run_id,
          reason: error.message,
        })
      } else {
        await rollbackMutation(container, compensation)
      }
      throw error
    }
  },
  async (snapshot: MutationCompensation | null, { container }) => {
    if (snapshot) await rollbackMutation(container, snapshot)
  },
)

const recordCatalogImportAuditStep = createStep(
  "record-catalog-import-audit",
  async (
    input: { mutation: MutationResult; request: ConfirmCatalogImportInput },
    { container },
  ) => {
    if (input.mutation.mode === "replay") return new StepResponse(null, null)
    if (
      input.request.audit_event.action !== "catalog.import.confirm" ||
      input.request.audit_event.target_type !== "import_run" ||
      input.request.audit_event.target_id !== input.request.run_id
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import audit target must match the confirmed run",
      )
    }
    const operationsService =
      container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
    const idempotencyKey = `catalog.import.confirm:${input.request.run_id}`
    const [existing] = await operationsService.listAuditEvents({
      idempotency_key: idempotencyKey,
    })
    const event = await operationsService.recordAuditEvent({
      actor_id: input.request.actor_id,
      action: input.request.audit_event.action,
      target_type: input.request.audit_event.target_type,
      target_id: input.request.audit_event.target_id,
      occurred_at: input.request.occurred_at,
      import_run_id: input.request.run_id,
      digest_sha256: input.request.digest_sha256,
      before_identifiers: { status: "preview" },
      after_identifiers: {
        status: "confirmed",
        created: input.mutation.summary.createdCount,
        updated: input.mutation.summary.updatedCount,
        unchanged: input.mutation.summary.unchangedCount,
        rejected: input.mutation.summary.rejectedCount,
        missing: input.mutation.summary.missingCount,
      },
      idempotency_key: idempotencyKey,
    })
    return new StepResponse(event.id, existing ? null : { id: event.id, idempotencyKey })
  },
  async (
    event: { id: string; idempotencyKey: string } | null,
    { container },
  ) => {
    if (!event) return
    const operationsService =
      container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
    await operationsService.removeAuditEventForCompensation({
      id: event.id,
      idempotency_key: event.idempotencyKey,
    })
  },
)

const completeCatalogImportStep = createStep(
  "complete-catalog-import",
  async (
    input: { mutation: MutationResult; request: ConfirmCatalogImportInput },
    { container },
  ) => {
    if (input.mutation.mode === "replay") {
      return new StepResponse(input.mutation.summary, null)
    }
    const importService =
      container.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)
    const before = await importService.retrieveImportRun(input.request.run_id)
    await importService.completeConfirmation({
      id: input.request.run_id,
      actor_id: input.request.actor_id,
      occurred_at: input.request.occurred_at,
      summary: input.mutation.summary,
    })
    return new StepResponse(input.mutation.summary, {
      id: before.id,
      snapshot: {
        status: before.status,
        confirmed_by: before.confirmed_by ?? null,
        confirmed_at: before.confirmed_at ?? null,
        confirmation_summary: before.confirmation_summary ?? null,
        invalidated_reason: before.invalidated_reason ?? null,
      },
    })
  },
  async (
    state:
      | { id: string; snapshot: ImportRunConfirmationSnapshot }
      | null,
    { container },
  ) => {
    if (!state) return
    const importService =
      container.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)
    await importService.restoreConfirmationState(state)
  },
)

export const confirmCatalogImportWorkflow = createWorkflow(
  "confirm-catalog-import",
  (input: ConfirmCatalogImportInput) => {
    const lockInput = transform({ input }, ({ input: request }) => ({
      key: `catalog-import:${request.run_id}:${request.digest_sha256}`,
      timeout: 30,
      ttl: 120,
    }))
    acquireLockStep(lockInput)
    const mutation = applyCatalogImportStep(input)
    recordCatalogImportAuditStep({ mutation, request: input })
    const summary = completeCatalogImportStep({ mutation, request: input })
    const releaseInput = transform({ input }, ({ input: request }) => ({
      key: `catalog-import:${request.run_id}:${request.digest_sha256}`,
    }))
    releaseLockStep(releaseInput)

    return new WorkflowResponse(summary)
  },
)
