import { CatalogListing } from "@/components/catalog/catalog-listing"
import { type TaxonomyPageProps, listingMetadata, resolveTaxonomyEntry } from "@/lib/catalog/page-helpers"
import { loadListing } from "@/lib/catalog/queries"

export async function generateMetadata({ params, searchParams }: TaxonomyPageProps) {
  const brand = await resolveTaxonomyEntry("brands", params)
  return listingMetadata({
    title: brand.name,
    description: `محصولات موجود برند ${brand.name} با قیمت به تومان.`,
    basePath: `/brands/${brand.handle}`,
    raw: await searchParams,
    mode: "listing",
    locked: "brand",
  })
}

// Only the brand name sits above the results; verified brand facts, once supplied,
// belong below them (design map M8).
export default async function BrandPage({ params, searchParams }: TaxonomyPageProps) {
  const brand = await resolveTaxonomyEntry("brands", params)
  const basePath = `/brands/${brand.handle}`
  const { state, page } = await loadListing({
    raw: await searchParams,
    mode: "listing",
    basePath,
    endpoint: "products",
    locked: "brand",
    fixed: { brand: brand.handle },
  })
  return (
    <CatalogListing
      title={brand.name}
      breadcrumbs={[{ href: "/", label: "خانه" }, { href: "/brands", label: "برندها" }, { label: brand.name }]}
      basePath={basePath}
      mode="listing"
      state={state}
      page={page}
      parent={{ href: "/brands", label: "همه برندها" }}
      locked="brand"
    />
  )
}
