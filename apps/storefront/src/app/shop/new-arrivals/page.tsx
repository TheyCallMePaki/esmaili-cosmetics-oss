import { CatalogListing } from "@/components/catalog/catalog-listing"
import { type ListingPageProps, listingMetadata } from "@/lib/catalog/page-helpers"
import { loadListing } from "@/lib/catalog/queries"

const BASE_PATH = "/shop/new-arrivals"

export async function generateMetadata({ searchParams }: ListingPageProps) {
  return listingMetadata({
    title: "محصولات تازه",
    description: "تازه‌ترین محصولاتی که به فروشگاه اضافه شده‌اند.",
    basePath: BASE_PATH,
    raw: await searchParams,
    mode: "listing",
  })
}

// The backend always orders this page by arrival date, so no sort menu is offered.
export default async function NewArrivalsPage({ searchParams }: ListingPageProps) {
  const { state, page } = await loadListing({
    raw: await searchParams,
    mode: "listing",
    basePath: BASE_PATH,
    endpoint: "new-arrivals",
  })
  return (
    <CatalogListing
      title="محصولات تازه"
      breadcrumbs={[{ href: "/", label: "خانه" }, { href: "/shop", label: "فروشگاه" }, { label: "محصولات تازه" }]}
      basePath={BASE_PATH}
      mode="listing"
      state={state}
      page={page}
      parent={{ href: "/shop", label: "همه محصولات" }}
      showSort={false}
    />
  )
}
