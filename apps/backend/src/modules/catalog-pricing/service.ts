import {
  asToman,
  normalizeSku,
} from "@esmaili/catalog-domain"
import type { Context } from "@medusajs/framework/types"
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"
import { PricingOverride } from "./models/pricing-override"
import { PricingRuleVersion } from "./models/pricing-rule-version"
import { VariantPriceSource } from "./models/variant-price-source"

const CatalogPricingServiceBase = MedusaService({
  PricingRuleVersion,
  PricingOverride,
  VariantPriceSource,
})

type RuleStatus = "draft" | "active" | "superseded" | "discarded"

// Only the transition service writes these; create and update refuse them.
const RULE_STATE_FIELDS = [
  "status",
  "revision",
  "activated_by",
  "activated_at",
  "superseded_at",
  "discarded_by",
  "discarded_at",
] as const

type DraftOverrideInput = {
  scope: "product" | "category"
  target_id: string
  margin_basis_points: number
}

type ReviseDraftRuleVersionInput = {
  id: string
  expected_revision: number
  global_margin_basis_points: number
  rounding_direction: "up" | "down" | "nearest"
  rounding_quantum_toman: number
  overrides: DraftOverrideInput[]
}

export type DraftRuleVersionSnapshot = Omit<
  ReviseDraftRuleVersionInput,
  "expected_revision"
> & { revision: number }

type TransitionRuleVersionInput = {
  id: string
  expected_revision: number
  from_status: RuleStatus
  to_status: RuleStatus
  actor_id: string
  occurred_at: Date | string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

class CatalogPricingModuleService extends CatalogPricingServiceBase {
  private readonly unsafeCreatePricingRuleVersions: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeUpdatePricingRuleVersions: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeCreatePricingOverrides: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeUpdatePricingOverrides: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeDeletePricingOverrides: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeSoftDeletePricingOverrides: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeCreateVariantPriceSources: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeUpdateVariantPriceSources: (
    data: any,
    ...rest: any[]
  ) => Promise<any>

  constructor(...args: any[]) {
    super(...args)
    this.unsafeCreatePricingRuleVersions =
      this.createPricingRuleVersions.bind(this) as (
        data: any,
        ...rest: any[]
      ) => Promise<any>
    this.unsafeUpdatePricingRuleVersions =
      this.updatePricingRuleVersions.bind(this) as (
        data: any,
        ...rest: any[]
      ) => Promise<any>
    this.unsafeCreatePricingOverrides =
      this.createPricingOverrides.bind(this) as (
        data: any,
        ...rest: any[]
      ) => Promise<any>
    this.unsafeUpdatePricingOverrides =
      this.updatePricingOverrides.bind(this) as (
        data: any,
        ...rest: any[]
      ) => Promise<any>
    this.unsafeDeletePricingOverrides =
      this.deletePricingOverrides.bind(this) as (
        data: any,
        ...rest: any[]
      ) => Promise<any>
    this.unsafeSoftDeletePricingOverrides =
      this.softDeletePricingOverrides.bind(this) as (
        data: any,
        ...rest: any[]
      ) => Promise<any>
    this.unsafeCreateVariantPriceSources =
      this.createVariantPriceSources.bind(this) as (
        data: any,
        ...rest: any[]
      ) => Promise<any>
    this.unsafeUpdateVariantPriceSources =
      this.updateVariantPriceSources.bind(this) as (
        data: any,
        ...rest: any[]
      ) => Promise<any>
    Object.defineProperty(this, "createPricingRuleVersions", {
      configurable: true,
      value: (data: any, ...rest: any[]) =>
        this.createDraftPricingRuleVersions(data, ...rest),
    })
    Object.defineProperty(this, "updatePricingRuleVersions", {
      configurable: true,
      value: (data: any, ...rest: any[]) =>
        this.updateDraftPricingRuleVersions(data, ...rest),
    })
    Object.defineProperty(this, "createPricingOverrides", {
      configurable: true,
      value: (data: any, ...rest: any[]) =>
        this.createDraftPricingOverrides(data, ...rest),
    })
    Object.defineProperty(this, "updatePricingOverrides", {
      configurable: true,
      value: (data: any, ...rest: any[]) =>
        this.updateDraftPricingOverrides(data, ...rest),
    })
    Object.defineProperty(this, "deletePricingOverrides", {
      configurable: true,
      value: (data: any, ...rest: any[]) =>
        this.deleteDraftPricingOverrides(data, false, ...rest),
    })
    Object.defineProperty(this, "softDeletePricingOverrides", {
      configurable: true,
      value: (data: any, ...rest: any[]) =>
        this.deleteDraftPricingOverrides(data, true, ...rest),
    })
    Object.defineProperty(this, "createVariantPriceSources", {
      configurable: true,
      value: (data: any, ...rest: any[]) =>
        this.createNormalizedVariantPriceSources(data, ...rest),
    })
    Object.defineProperty(this, "updateVariantPriceSources", {
      configurable: true,
      value: (data: any, ...rest: any[]) =>
        this.updateNormalizedVariantPriceSources(data, ...rest),
    })
  }

  private async createDraftPricingRuleVersions(
    data: any,
    ...rest: any[]
  ): Promise<any> {
    const inputs = Array.isArray(data) ? data : [data]

    if (
      inputs.some(
        (input) =>
          !isRecord(input) || RULE_STATE_FIELDS.some((field) => field in input),
      )
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Pricing rule state fields are managed by the transition service",
      )
    }

    return this.unsafeCreatePricingRuleVersions(data, ...rest)
  }

  private normalizeVariantPriceSourceInput(input: any) {
    const normalized = { ...input }

    if ("stable_sku" in normalized) {
      normalized.stable_sku = normalizeSku(normalized.stable_sku)
    }
    if ("imported_value_toman" in normalized) {
      normalized.imported_value_toman = asToman(normalized.imported_value_toman)
    }
    if (
      "selling_price_toman" in normalized &&
      normalized.selling_price_toman !== null
    ) {
      normalized.selling_price_toman = asToman(normalized.selling_price_toman)
    }

    return normalized
  }

  private async createNormalizedVariantPriceSources(
    data: any,
    ...rest: any[]
  ) {
    const normalized = Array.isArray(data)
      ? data.map((input) => this.normalizeVariantPriceSourceInput(input))
      : this.normalizeVariantPriceSourceInput(data)
    return this.unsafeCreateVariantPriceSources(normalized, ...rest)
  }

  private async updateNormalizedVariantPriceSources(
    data: any,
    ...rest: any[]
  ) {
    const normalized = Array.isArray(data)
      ? data.map((input) => this.normalizeVariantPriceSourceInput(input))
      : this.normalizeVariantPriceSourceInput(data)
    return this.unsafeUpdateVariantPriceSources(normalized, ...rest)
  }

  private async requireDraftRules(ruleIds: string[]) {
    const rules = await Promise.all(
      [...new Set(ruleIds)].map((id) => this.retrievePricingRuleVersion(id)),
    )

    if (rules.some((rule) => rule.status !== "draft")) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Activated pricing rule versions and overrides are immutable",
      )
    }

    return rules
  }

  private async bumpDraftRuleRevisions(
    rules: Awaited<ReturnType<CatalogPricingModuleService["requireDraftRules"]>>,
  ) {
    if (!rules.length) return
    await this.unsafeUpdatePricingRuleVersions(
      rules.map((rule) => ({
        id: rule.id,
        revision: rule.revision + 1,
      })),
    )
  }

  private async createDraftPricingOverrides(
    data: any,
    ...rest: any[]
  ): Promise<any> {
    const inputs = Array.isArray(data) ? data : [data]
    const ruleIds = inputs.map((input) => input.pricing_rule_version_id)
    if (ruleIds.some((id) => typeof id !== "string")) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Pricing overrides require an explicit rule version ID",
      )
    }

    const rules = await this.requireDraftRules(ruleIds)
    const created = await this.unsafeCreatePricingOverrides(data, ...rest)
    await this.bumpDraftRuleRevisions(rules)
    return created
  }

  private async updateDraftPricingOverrides(
    data: any,
    ...rest: any[]
  ): Promise<any> {
    const inputs = Array.isArray(data) ? data : [data]
    if (inputs.some((input) => !isRecord(input) || typeof input.id !== "string")) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Pricing override updates require an explicit override ID",
      )
    }
    const overrides = await Promise.all(
      inputs.map((input) => this.retrievePricingOverride(input.id)),
    )
    const targetRuleIds = inputs.flatMap((input) => {
      if (!("pricing_rule_version_id" in input)) return []
      if (typeof input.pricing_rule_version_id !== "string") {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Pricing override updates require a valid rule version ID",
        )
      }
      return [input.pricing_rule_version_id]
    })
    const rules = await this.requireDraftRules(
      [
        ...overrides.map((override) => override.pricing_rule_version_id),
        ...targetRuleIds,
      ],
    )
    const updated = await this.unsafeUpdatePricingOverrides(data, ...rest)
    await this.bumpDraftRuleRevisions(rules)
    return updated
  }

  private async deleteDraftPricingOverrides(
    data: any,
    softDelete: boolean,
    ...rest: any[]
  ): Promise<any> {
    const inputs = Array.isArray(data) ? data : [data]
    const ids = inputs.map((input) =>
      typeof input === "string"
        ? input
        : isRecord(input) && typeof input.id === "string"
          ? input.id
          : null,
    )
    if (ids.some((id) => id === null)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Pricing override deletion requires explicit override IDs",
      )
    }
    const overrides = await Promise.all(
      (ids as string[]).map((id) => this.retrievePricingOverride(id)),
    )
    const rules = await this.requireDraftRules(
      overrides.map((override) => override.pricing_rule_version_id),
    )
    const deleted = softDelete
      ? await this.unsafeSoftDeletePricingOverrides(data, ...rest)
      : await this.unsafeDeletePricingOverrides(data, ...rest)
    await this.bumpDraftRuleRevisions(rules)
    return deleted
  }

  private async updateDraftPricingRuleVersions(
    data: any,
    ...rest: any[]
  ): Promise<any> {
    const updates = Array.isArray(data) ? data : [data]
    const revised: any[] = []

    for (const update of updates) {
      if (!isRecord(update) || typeof update.id !== "string") {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Pricing rule updates require an explicit version ID",
        )
      }
      if (RULE_STATE_FIELDS.some((field) => field in update)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Pricing rule state changes require the transition service",
        )
      }

      const current = await this.retrievePricingRuleVersion(update.id)
      if (current.status !== "draft") {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Activated pricing rule versions are immutable",
        )
      }

      const unsafeUpdate = this.unsafeUpdatePricingRuleVersions as any
      revised.push(
        await unsafeUpdate(
          {
            ...update,
            revision: current.revision + 1,
          },
          ...rest,
        ),
      )
    }

    return Array.isArray(data) ? revised : revised[0]
  }

  // A new draft's first overrides belong to revision 1: nobody has seen the
  // draft yet, so there is no preview to invalidate.
  async createInitialPricingOverrides(
    ruleVersionId: string,
    overrides: DraftOverrideInput[],
  ) {
    const rule = await this.retrievePricingRuleVersion(ruleVersionId, {
      relations: ["overrides"],
    })
    if (rule.status !== "draft" || rule.revision !== 1 || rule.overrides?.length) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Initial pricing overrides belong to a new draft only",
      )
    }
    return this.unsafeCreatePricingOverrides(
      overrides.map((override) => ({
        ...override,
        pricing_rule_version_id: ruleVersionId,
      })),
    )
  }

  private async retrieveDraftRuleVersion(
    id: string,
    expectedRevision: number,
    sharedContext?: Context,
  ) {
    const current = await this.retrievePricingRuleVersion(
      id,
      { relations: ["overrides"] },
      sharedContext,
    )
    if (current.status !== "draft") {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Pricing rule is no longer a draft",
      )
    }
    if (current.revision !== expectedRevision) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Pricing draft is stale; open the current revision again",
      )
    }
    return current
  }

  // The draft as it stands, for an edit's compensation to put back.
  async snapshotDraftRuleVersion(
    id: string,
    expectedRevision: number,
  ): Promise<DraftRuleVersionSnapshot> {
    const current = await this.retrieveDraftRuleVersion(id, expectedRevision)
    return {
      id: current.id,
      revision: current.revision,
      global_margin_basis_points: current.global_margin_basis_points,
      rounding_direction: current.rounding_direction,
      rounding_quantum_toman: Number(current.rounding_quantum_toman),
      overrides: (current.overrides ?? []).map((override) => ({
        scope: override.scope,
        target_id: override.target_id,
        margin_basis_points: override.margin_basis_points,
      })),
    }
  }

  // Replaces a draft's settings and overrides as one edit, in one transaction
  // and one revision step, so a preview of the old settings can no longer
  // activate and a failed edit leaves the draft as it was.
  @InjectTransactionManager()
  async reviseDraftRuleVersion(
    input: ReviseDraftRuleVersionInput,
    @MedusaContext() sharedContext: Context = {},
  ) {
    const current = await this.retrieveDraftRuleVersion(
      input.id,
      input.expected_revision,
      sharedContext,
    )
    return this.writeDraftRuleVersion(
      {
        id: input.id,
        revision: current.revision + 1,
        global_margin_basis_points: input.global_margin_basis_points,
        rounding_direction: input.rounding_direction,
        rounding_quantum_toman: input.rounding_quantum_toman,
        overrides: input.overrides,
      },
      sharedContext,
    )
  }

  // Compensation for reviseDraftRuleVersion: puts the snapshot back exactly.
  @InjectTransactionManager()
  async restoreDraftRuleVersion(
    snapshot: DraftRuleVersionSnapshot,
    @MedusaContext() sharedContext: Context = {},
  ) {
    const current = await this.retrievePricingRuleVersion(
      snapshot.id,
      {},
      sharedContext,
    )
    if (current.status !== "draft") return
    await this.writeDraftRuleVersion(snapshot, sharedContext)
  }

  private async writeDraftRuleVersion(
    input: DraftRuleVersionSnapshot,
    sharedContext: Context,
  ) {
    const existing = await this.listPricingOverrides(
      { pricing_rule_version_id: input.id },
      { select: ["id"] },
      sharedContext,
    )
    if (existing.length) {
      await this.unsafeDeletePricingOverrides(
        existing.map((override) => override.id),
        sharedContext,
      )
    }
    if (input.overrides.length) {
      await this.unsafeCreatePricingOverrides(
        input.overrides.map((override) => ({
          ...override,
          pricing_rule_version_id: input.id,
        })),
        sharedContext,
      )
    }
    return this.unsafeUpdatePricingRuleVersions(
      {
        id: input.id,
        revision: input.revision,
        global_margin_basis_points: input.global_margin_basis_points,
        rounding_direction: input.rounding_direction,
        rounding_quantum_toman: input.rounding_quantum_toman,
      },
      sharedContext,
    )
  }

  async transitionRuleVersion(input: TransitionRuleVersionInput) {
    const current = await this.retrievePricingRuleVersion(input.id)

    if (current.revision !== input.expected_revision) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Pricing preview is stale; preview the current rule revision again",
      )
    }
    if (current.status !== input.from_status) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        `Pricing rule must be ${input.from_status} before this transition`,
      )
    }
    const occurredAt = new Date(input.occurred_at)
    if (Number.isNaN(occurredAt.valueOf())) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Pricing rule transition requires a valid timestamp",
      )
    }

    const isActivation =
      input.from_status === "draft" && input.to_status === "active"
    const isSupersession =
      input.from_status === "active" && input.to_status === "superseded"
    const isDiscard =
      input.from_status === "draft" && input.to_status === "discarded"

    if (!isActivation && !isSupersession && !isDiscard) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Unsupported pricing rule state transition",
      )
    }

    return this.unsafeUpdatePricingRuleVersions({
      id: current.id,
      status: input.to_status,
      activated_by: isActivation ? input.actor_id : current.activated_by,
      activated_at: isActivation ? occurredAt : current.activated_at,
      superseded_at: isSupersession ? occurredAt : null,
      discarded_by: isDiscard ? input.actor_id : null,
      discarded_at: isDiscard ? occurredAt : null,
    })
  }

  async restoreRuleVersionState(input: {
    id: string
    status: RuleStatus
    activated_by: string | null
    activated_at: Date | null
    superseded_at: Date | null
    discarded_by?: string | null
    discarded_at?: Date | null
  }) {
    return this.unsafeUpdatePricingRuleVersions({
      discarded_by: null,
      discarded_at: null,
      ...input,
    })
  }
}

export default CatalogPricingModuleService
