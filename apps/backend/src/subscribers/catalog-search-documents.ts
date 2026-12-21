import type {
  SubscriberArgs,
  SubscriberConfig,
} from "@medusajs/framework"
import { rebuildCatalogSearchDocumentsWorkflow } from "../workflows/catalog/rebuild-search-documents"

type WorkflowFactory = (
  container: SubscriberArgs<{ id: string }>["container"],
) => {
  run: (input: {
    input: {
      product_ids: string[]
      rebuilt_at: Date
    }
  }) => Promise<unknown>
}

export const rebuildCatalogSearchForProduct = async (input: {
  container: SubscriberArgs<{ id: string }>["container"]
  productId: string
  rebuiltAt: Date
  workflowFactory?: WorkflowFactory
}) => {
  const workflowFactory =
    input.workflowFactory ?? rebuildCatalogSearchDocumentsWorkflow
  await workflowFactory(input.container).run({
    input: {
      product_ids: [input.productId],
      rebuilt_at: input.rebuiltAt,
    },
  })
}

export default async function catalogSearchDocumentsHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await rebuildCatalogSearchForProduct({
    container,
    productId: data.id,
    rebuiltAt: new Date(),
  })
}

export const config: SubscriberConfig = {
  event: ["product.created", "product.updated", "product.deleted"],
}
