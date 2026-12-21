import { CatalogListing } from "@/components/catalog/catalog-listing"
import { type ListingPageProps, listingMetadata } from "@/lib/catalog/page-helpers"
import { loadListing } from "@/lib/catalog/queries"

const BASE_PATH = "/shop/best-sellers"

// Stays empty until real data backs it; nothing is invented to fill it (design map M8).
export async function generateMetadata({ searchParams }: ListingPageProps) {
  return listingMetadata({
    title: "پرفروش‌ها",
    description: "پرفروش‌ترین محصولات بر اساس سفارش‌های واقعی.",
    basePath: BASE_PATH,
    raw: await searchParams,
    mode: "listing",
    indexable: false,
  })
}

export default async function BestSellersPage({ searchParams }: ListingPageProps) {
  const { state, page } = await loadListing({
    raw: await searchParams,
    mode: "listing",
    basePath: BASE_PATH,
    endpoint: "best-sellers",
  })
  return (
    <CatalogListing
      title="پرفروش‌ها"
      breadcrumbs={[{ href: "/", label: "خانه" }, { href: "/shop", label: "فروشگاه" }, { label: "پرفروش‌ها" }]}
      basePath={BASE_PATH}
      mode="listing"
      state={state}
      page={page}
      parent={{ href: "/shop", label: "همه محصولات" }}
      emptyMessage="فهرست پرفروش‌ها پس از ثبت سفارش‌های واقعی نمایش داده می‌شود."
      showFilters={page.total > 0}
      showSort={page.total > 0}
    />
  )
}
