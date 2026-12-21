import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { createProductCategoriesWorkflow } from "@medusajs/medusa/core-flows"
import { Modules } from "@medusajs/framework/utils"
import { CATALOG_PRICING_MODULE } from "../../src/modules/catalog-pricing"
import type CatalogPricingModuleService from "../../src/modules/catalog-pricing/service"
import { OPERATIONS_MODULE } from "../../src/modules/operations"
import type OperationsModuleService from "../../src/modules/operations/service"
import { operatorBearer } from "../operator-bearer"

// The pricing screen drafts a rule, previews the affected products and
// activates it. Actor and audit are route-owned, and a stale or finished rule
// is refused with 409 so the screen can stop instead of retrying.
medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    const refusal = (request: Promise<any>) =>
      request.catch((error: any) => error.response)

    const createCategory = async (name: string, handle: string) => {
      const {
        result: [category],
      } = await createProductCategoriesWorkflow(getContainer()).run({
        input: { product_categories: [{ name, handle, is_active: true }] },
      })
      return category
    }

    const createPricedVariant = async (input: {
      suffix: string
      title: string
      categoryIds: string[]
      importedValueToman: number
      sellingPriceToman: number | null
    }) => {
      const container = getContainer()
      const productService = container.resolve(Modules.PRODUCT)
      const product = await productService.createProducts({
        title: input.title,
        handle: `operator-pricing-${input.suffix}`,
        status: "draft",
        category_ids: input.categoryIds,
      })
      const variant = await productService.createProductVariants({
        product_id: product.id,
        title: `${input.title} 50ml`,
        sku: `PRICE-OP-${input.suffix.toUpperCase()}`,
        manage_inventory: false,
      })
      await container
        .resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
        .createVariantPriceSources({
          stable_sku: `PRICE-OP-${input.suffix.toUpperCase()}`,
          product_id: product.id,
          product_variant_id: variant.id,
          imported_value_toman: input.importedValueToman,
          selling_price_toman: input.sellingPriceToman,
          source_import_row_id: `improw_${input.suffix}`,
        })
      return { product, variant }
    }

    const draft = (body: Record<string, unknown> = {}) =>
      api.post(
        "/admin/pricing-rules",
        {
          globalMarginBasisPoints: 2_000,
          roundingDirection: "nearest",
          roundingQuantumToman: 1_000,
          ...body,
        },
        operatorBearer(),
      )

    const edit = (ruleId: string, body: Record<string, unknown>) =>
      api.post(
        `/admin/pricing-rules/${ruleId}`,
        {
          globalMarginBasisPoints: 3_000,
          roundingDirection: "up",
          roundingQuantumToman: 500,
          ...body,
        },
        operatorBearer(),
      )

    const discard = (ruleId: string, body: Record<string, unknown>) =>
      api.post(`/admin/pricing-rules/${ruleId}/discard`, body, operatorBearer())

    const auditEvents = () =>
      getContainer()
        .resolve<OperationsModuleService>(OPERATIONS_MODULE)
        .listAuditEvents({ action: "catalog.pricing.activate" })

    it("drafts, previews and activates a rule as the signed-in operator, with one audit event", async () => {
      const category = await createCategory("مراقبت پوست", "operator-pricing-skin")
      const cream = await createPricedVariant({
        suffix: "a",
        title: "کرم آبرسان",
        categoryIds: [category.id],
        importedValueToman: 100_000,
        sellingPriceToman: null,
      })
      const serum = await createPricedVariant({
        suffix: "b",
        title: "سرم",
        categoryIds: [],
        importedValueToman: 200_000,
        sellingPriceToman: 240_000,
      })

      const created = await draft({
        overrides: [
          { scope: "category", targetId: category.id, marginBasisPoints: 2_500 },
        ],
      })
      expect(created.status).toBe(200)
      const rule = created.data.pricing_rule
      expect(rule).toMatchObject({
        version: 1,
        revision: 1,
        status: "draft",
        created_by: "user_operator",
        global_margin_basis_points: 2_000,
        rounding_quantum_toman: 1_000,
        overrides: [
          {
            scope: "category",
            target_id: category.id,
            target_title: "مراقبت پوست",
            margin_basis_points: 2_500,
          },
        ],
      })

      const history = await api.get("/admin/pricing-rules?limit=1", operatorBearer())
      expect(history.data).toMatchObject({
        count: 1,
        pricing_rules: [{ id: rule.id, status: "draft", overrides: rule.overrides }],
      })

      const preview = await api.get(
        `/admin/pricing-rules/${rule.id}/preview?expectedRevision=${rule.revision}`,
        operatorBearer(),
      )
      expect(preview.data.preview).toEqual({
        rule_version_id: rule.id,
        rule_revision: rule.revision,
        affected_count: 2,
        changed_count: 1,
        lines: [
          {
            stable_sku: "PRICE-OP-A",
            product_id: cream.product.id,
            product_title: "کرم آبرسان",
            variant_id: cream.variant.id,
            variant_title: "کرم آبرسان 50ml",
            imported_value_toman: 100_000,
            old_selling_price_toman: null,
            new_selling_price_toman: 125_000,
            rule_source: {
              scope: "category",
              target_id: category.id,
              margin_basis_points: 2_500,
            },
          },
          {
            stable_sku: "PRICE-OP-B",
            product_id: serum.product.id,
            product_title: "سرم",
            variant_id: serum.variant.id,
            variant_title: "سرم 50ml",
            imported_value_toman: 200_000,
            old_selling_price_toman: 240_000,
            new_selling_price_toman: 240_000,
            rule_source: {
              scope: "global",
              target_id: null,
              margin_basis_points: 2_000,
            },
          },
        ],
      })
      expect(await auditEvents()).toEqual([])

      const activated = await api.post(
        `/admin/pricing-rules/${rule.id}/activate`,
        { expectedRevision: rule.revision },
        operatorBearer(),
      )
      expect(activated.status).toBe(200)
      expect(activated.data.activation).toEqual({
        rule_version_id: rule.id,
        rule_revision: rule.revision,
        affected_count: 2,
        changed_count: 1,
        audit_event_id: expect.any(String),
      })
      expect(await auditEvents()).toEqual([
        expect.objectContaining({
          id: activated.data.activation.audit_event_id,
          actor_id: "user_operator",
          target_type: "pricing_rule_version",
          target_id: rule.id,
        }),
      ])

      const detail = await api.get(`/admin/pricing-rules/${rule.id}`, operatorBearer())
      expect(detail.data.pricing_rule).toMatchObject({
        status: "active",
        activated_by: "user_operator",
      })
      expect(
        await getContainer()
          .resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
          .listVariantPriceSources({ stable_sku: "PRICE-OP-A" }),
      ).toEqual([
        expect.objectContaining({
          selling_price_toman: 125_000,
          pricing_rule_version_id: rule.id,
        }),
      ])

      const again = await refusal(
        api.post(
          `/admin/pricing-rules/${rule.id}/activate`,
          { expectedRevision: rule.revision },
          operatorBearer(),
        ),
      )
      expect(again.status).toBe(409)
      const previewActive = await refusal(
        api.get(
          `/admin/pricing-rules/${rule.id}/preview?expectedRevision=${rule.revision}`,
          operatorBearer(),
        ),
      )
      expect(previewActive.status).toBe(409)

      const next = (await draft({ globalMarginBasisPoints: 3_000 })).data
        .pricing_rule
      expect(next).toMatchObject({ version: 2, status: "draft" })
      await api.post(
        `/admin/pricing-rules/${next.id}/activate`,
        { expectedRevision: next.revision },
        operatorBearer(),
      )
      const versions = await api.get("/admin/pricing-rules", operatorBearer())
      expect(versions.data.count).toBe(2)
      const secondPage = await api.get(
        "/admin/pricing-rules?limit=1&offset=1",
        operatorBearer(),
      )
      expect(secondPage.data.pricing_rules).toEqual([
        expect.objectContaining({ id: rule.id, overrides: rule.overrides }),
      ])
      expect(
        versions.data.pricing_rules.map(({ version, status }: any) => ({
          version,
          status,
        })),
      ).toEqual([
        { version: 2, status: "active" },
        { version: 1, status: "superseded" },
      ])
      expect(await auditEvents()).toHaveLength(2)
    })

    it("edits a draft until it is activated and refuses a stale or finished rule with 409", async () => {
      const category = await createCategory("آرایشی", "operator-pricing-edit")
      const lipstick = await createPricedVariant({
        suffix: "edit",
        title: "رژ لب",
        categoryIds: [category.id],
        importedValueToman: 80_000,
        sellingPriceToman: null,
      })
      const rule = (
        await draft({
          overrides: [
            { scope: "category", targetId: category.id, marginBasisPoints: 1_000 },
          ],
        })
      ).data.pricing_rule

      const edited = await edit(rule.id, {
        expectedRevision: rule.revision,
        overrides: [
          {
            scope: "product",
            targetId: lipstick.product.id,
            marginBasisPoints: 1_500,
          },
        ],
      })
      expect(edited.status).toBe(200)
      const revised = edited.data.pricing_rule
      expect(revised).toMatchObject({
        id: rule.id,
        version: rule.version,
        status: "draft",
        revision: rule.revision + 1,
        global_margin_basis_points: 3_000,
        rounding_direction: "up",
        rounding_quantum_toman: 500,
        created_by: "user_operator",
      })
      expect(revised.overrides).toEqual([
        {
          id: expect.any(String),
          scope: "product",
          target_id: lipstick.product.id,
          target_title: "رژ لب",
          margin_basis_points: 1_500,
        },
      ])

      const oldPreview = await refusal(
        api.get(
          `/admin/pricing-rules/${rule.id}/preview?expectedRevision=${rule.revision}`,
          operatorBearer(),
        ),
      )
      expect(oldPreview.status).toBe(409)
      const preview = await api.get(
        `/admin/pricing-rules/${rule.id}/preview?expectedRevision=${revised.revision}`,
        operatorBearer(),
      )
      expect(preview.data.preview.lines).toEqual([
        expect.objectContaining({
          stable_sku: "PRICE-OP-EDIT",
          imported_value_toman: 80_000,
          new_selling_price_toman: 92_000,
          rule_source: {
            scope: "product",
            target_id: lipstick.product.id,
            margin_basis_points: 1_500,
          },
        }),
      ])

      const stale = await refusal(
        edit(rule.id, { expectedRevision: rule.revision, globalMarginBasisPoints: 9_000 }),
      )
      expect(stale.status).toBe(409)
      for (const body of [
        {
          expectedRevision: revised.revision,
          overrides: [
            { scope: "product", targetId: "prod_01MISSING", marginBasisPoints: 1 },
          ],
        },
        { expectedRevision: revised.revision, createdBy: "user_forged" },
        { globalMarginBasisPoints: 9_000 },
      ]) {
        expect((await refusal(edit(rule.id, body))).status).toBe(400)
      }
      expect(
        (await api.get(`/admin/pricing-rules/${rule.id}`, operatorBearer())).data
          .pricing_rule,
      ).toEqual(revised)
      expect(
        (await refusal(edit("prule_01MISSING", { expectedRevision: 1 }))).status,
      ).toBe(404)

      await api.post(
        `/admin/pricing-rules/${rule.id}/activate`,
        { expectedRevision: revised.revision },
        operatorBearer(),
      )
      const afterActivation = await refusal(
        edit(rule.id, { expectedRevision: revised.revision }),
      )
      expect(afterActivation.status).toBe(409)
      expect(
        (await api.get(`/admin/pricing-rules/${rule.id}`, operatorBearer())).data
          .pricing_rule,
      ).toMatchObject({
        status: "active",
        revision: revised.revision,
        global_margin_basis_points: 3_000,
      })
    })

    it("discards a draft: it leaves the history, keeps its version number and can no longer be used", async () => {
      const first = (await draft()).data.pricing_rule

      const stale = await refusal(
        discard(first.id, { expectedRevision: first.revision + 1 }),
      )
      expect(stale.status).toBe(409)
      const forged = await refusal(
        discard(first.id, { expectedRevision: first.revision, actorId: "user_forged" }),
      )
      expect(forged.status).toBe(400)

      const discarded = await discard(first.id, { expectedRevision: first.revision })
      expect(discarded.status).toBe(200)
      expect(discarded.data.pricing_rule).toMatchObject({
        id: first.id,
        version: 1,
        revision: first.revision,
        status: "discarded",
        discarded_by: "user_operator",
        discarded_at: expect.any(String),
        activated_by: null,
      })
      expect((await api.get("/admin/pricing-rules", operatorBearer())).data).toEqual({
        pricing_rules: [],
        count: 0,
      })
      expect(
        (await api.get(`/admin/pricing-rules/${first.id}`, operatorBearer())).data
          .pricing_rule,
      ).toEqual(discarded.data.pricing_rule)

      // One request at a time: a rejection nobody awaits yet kills the worker.
      for (const request of [
        () =>
          api.get(
            `/admin/pricing-rules/${first.id}/preview?expectedRevision=${first.revision}`,
            operatorBearer(),
          ),
        () =>
          api.post(
            `/admin/pricing-rules/${first.id}/activate`,
            { expectedRevision: first.revision },
            operatorBearer(),
          ),
        () => edit(first.id, { expectedRevision: first.revision }),
        () => discard(first.id, { expectedRevision: first.revision }),
      ]) {
        expect((await refusal(request())).status).toBe(409)
      }

      const next = (await draft()).data.pricing_rule
      expect(next.version).toBe(2)
      await api.post(
        `/admin/pricing-rules/${next.id}/activate`,
        { expectedRevision: next.revision },
        operatorBearer(),
      )
      expect(
        (await refusal(discard(next.id, { expectedRevision: next.revision }))).status,
      ).toBe(409)
      expect(
        (await refusal(discard("prule_01MISSING", { expectedRevision: 1 }))).status,
      ).toBe(404)
      expect((await api.get("/admin/pricing-rules", operatorBearer())).data).toMatchObject({
        count: 1,
        pricing_rules: [{ id: next.id, status: "active" }],
      })
      expect(await auditEvents()).toHaveLength(1)
    })

    it("refuses a stale revision with 409 and changes nothing", async () => {
      await createPricedVariant({
        suffix: "stale",
        title: "Stale product",
        categoryIds: [],
        importedValueToman: 100_000,
        sellingPriceToman: 110_000,
      })
      const rule = (await draft()).data.pricing_rule

      const stalePreview = await refusal(
        api.get(
          `/admin/pricing-rules/${rule.id}/preview?expectedRevision=${rule.revision + 1}`,
          operatorBearer(),
        ),
      )
      expect(stalePreview.status).toBe(409)
      const staleActivation = await refusal(
        api.post(
          `/admin/pricing-rules/${rule.id}/activate`,
          { expectedRevision: rule.revision + 1 },
          operatorBearer(),
        ),
      )
      expect(staleActivation.status).toBe(409)

      const detail = await api.get(`/admin/pricing-rules/${rule.id}`, operatorBearer())
      expect(detail.data.pricing_rule).toMatchObject({
        status: "draft",
        revision: rule.revision,
        activated_by: null,
      })
      expect(
        await getContainer()
          .resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
          .listVariantPriceSources({ stable_sku: "PRICE-OP-STALE" }),
      ).toEqual([
        expect.objectContaining({
          selling_price_toman: 110_000,
          pricing_rule_version_id: null,
        }),
      ])
      expect(await auditEvents()).toEqual([])
    })

    it("answers invalid input with 400 and an unknown rule with 404", async () => {
      for (const body of [
        { globalMarginBasisPoints: -1 },
        { createdBy: "user_forged" },
        {
          overrides: [
            { scope: "product", targetId: "prod_01MISSING", marginBasisPoints: 1 },
          ],
        },
      ]) {
        const response = await refusal(draft(body))
        expect(response.status).toBe(400)
      }
      expect((await api.get("/admin/pricing-rules", operatorBearer())).data).toEqual({
        pricing_rules: [],
        count: 0,
      })

      const rule = (await draft()).data.pricing_rule
      const forged = await refusal(
        api.post(
          `/admin/pricing-rules/${rule.id}/activate`,
          { expectedRevision: rule.revision, actorId: "user_forged" },
          operatorBearer(),
        ),
      )
      expect(forged.status).toBe(400)

      // One request at a time: a rejection nobody awaits yet kills the worker.
      for (const request of [
        () => api.get("/admin/pricing-rules/prule_01MISSING", operatorBearer()),
        () =>
          api.get(
            "/admin/pricing-rules/prule_01MISSING/preview?expectedRevision=1",
            operatorBearer(),
          ),
        () =>
          api.post(
            "/admin/pricing-rules/prule_01MISSING/activate",
            { expectedRevision: 1 },
            operatorBearer(),
          ),
      ]) {
        expect((await refusal(request())).status).toBe(404)
      }
    })

    it("answers a product under two overridden categories with 400, not a server fault", async () => {
      const face = await createCategory("صورت", "operator-pricing-face")
      const body = await createCategory("بدن", "operator-pricing-body")
      await createPricedVariant({
        suffix: "both",
        title: "Both categories",
        categoryIds: [face.id, body.id],
        importedValueToman: 100_000,
        sellingPriceToman: null,
      })
      const rule = (
        await draft({
          overrides: [
            { scope: "category", targetId: face.id, marginBasisPoints: 1_000 },
            { scope: "category", targetId: body.id, marginBasisPoints: 3_000 },
          ],
        })
      ).data.pricing_rule

      const preview = await refusal(
        api.get(
          `/admin/pricing-rules/${rule.id}/preview?expectedRevision=${rule.revision}`,
          operatorBearer(),
        ),
      )
      expect(preview.status).toBe(400)
      expect(preview.data.message).toMatch(/PRICE-OP-BOTH/)
    })
  },
})

jest.setTimeout(300_000)
