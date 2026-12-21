import { CatalogListing } from "@/components/catalog/catalog-listing"
import { ProfessionalCareNote } from "@/components/catalog/professional-care-note"
import { type TaxonomyPageProps, listingMetadata, resolveTaxonomyEntry } from "@/lib/catalog/page-helpers"
import { loadListing } from "@/lib/catalog/queries"

export async function generateMetadata({ params, searchParams }: TaxonomyPageProps) {
  const concern = await resolveTaxonomyEntry("concerns", params)
  return listingMetadata({
    title: concern.name,
    description: `محصولات مرتبط با ${concern.name}؛ راهنمای خرید، نه تشخیص پزشکی.`,
    basePath: `/concerns/${concern.handle}`,
    raw: await searchParams,
    mode: "listing",
    locked: "concern",
  })
}

// A shopping aid, not a diagnosis: one compact professional-care line under the title,
// and any reviewed explanation below the results (design map M8).
export default async function ConcernPage({ params, searchParams }: TaxonomyPageProps) {
  const concern = await resolveTaxonomyEntry("concerns", params)
  const basePath = `/concerns/${concern.handle}`
  const { state, page } = await loadListing({
    raw: await searchParams,
    mode: "listing",
    basePath,
    endpoint: "products",
    locked: "concern",
    fixed: { concern: concern.handle },
  })
  return (
    <CatalogListing
      title={concern.name}
      breadcrumbs={[{ href: "/", label: "خانه" }, { href: "/concerns", label: "خرید بر اساس نیاز" }, { label: concern.name }]}
      basePath={basePath}
      mode="listing"
      state={state}
      page={page}
      parent={{ href: "/concerns", label: "همه نیازها" }}
      locked="concern"
      note={<ProfessionalCareNote />}
    />
  )
}
