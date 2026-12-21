import { CatalogListing } from "@/components/catalog/catalog-listing"
import { type ListingPageProps, listingMetadata } from "@/lib/catalog/page-helpers"
import { loadListing } from "@/lib/catalog/queries"

const BASE_PATH = "/shop/sale"

// Stays empty until real data backs it; nothing is invented to fill it (design map M8).
export async function generateMetadata({ searchParams }: ListingPageProps) {
  return listingMetadata({
    title: "حراج",
    description: "محصولاتی که قیمت قبلی ثبت‌شده و معتبر دارند.",
    basePath: BASE_PATH,
    raw: await searchParams,
    mode: "listing",
    indexable: false,
  })
}

export default async function SalePage({ searchParams }: ListingPageProps) {
  const { state, page } = await loadListing({
    raw: await searchParams,
    mode: "listing",
    basePath: BASE_PATH,
    endpoint: "sale",
  })
  return (
    <CatalogListing
      title="حراج"
      breadcrumbs={[{ href: "/", label: "خانه" }, { href: "/shop", label: "فروشگاه" }, { label: "حراج" }]}
      basePath={BASE_PATH}
      mode="listing"
      state={state}
      page={page}
      parent={{ href: "/shop", label: "همه محصولات" }}
      emptyMessage="در حال حاضر محصول حراجی نداریم."
      showFilters={page.total > 0}
      showSort={page.total > 0}
    />
  )
}
