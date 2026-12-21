import { CatalogListing } from "@/components/catalog/catalog-listing"
import { type TaxonomyPageProps, listingMetadata, resolveTaxonomyEntry } from "@/lib/catalog/page-helpers"
import { loadListing } from "@/lib/catalog/queries"

export async function generateMetadata({ params, searchParams }: TaxonomyPageProps) {
  const category = await resolveTaxonomyEntry("categories", params)
  return listingMetadata({
    title: category.name,
    description: `محصولات دسته ${category.name} با قیمت به تومان و وضعیت موجودی.`,
    basePath: `/categories/${category.handle}`,
    raw: await searchParams,
    mode: "listing",
    locked: "category",
  })
}

export default async function CategoryPage({ params, searchParams }: TaxonomyPageProps) {
  const category = await resolveTaxonomyEntry("categories", params)
  const basePath = `/categories/${category.handle}`
  const { state, page } = await loadListing({
    raw: await searchParams,
    mode: "listing",
    basePath,
    endpoint: "products",
    locked: "category",
    fixed: { category: category.handle },
  })
  return (
    <CatalogListing
      title={category.name}
      breadcrumbs={[{ href: "/", label: "خانه" }, { href: "/shop", label: "فروشگاه" }, { label: category.name }]}
      basePath={basePath}
      mode="listing"
      state={state}
      page={page}
      parent={{ href: "/shop", label: "همه محصولات" }}
      locked="category"
      currentCategory={category.handle}
    />
  )
}
