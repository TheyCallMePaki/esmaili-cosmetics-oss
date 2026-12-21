import { storeConfig } from "@esmaili/store-config"
import { CatalogListing } from "@/components/catalog/catalog-listing"
import { type ListingPageProps, listingMetadata } from "@/lib/catalog/page-helpers"
import { loadListing } from "@/lib/catalog/queries"

const BASE_PATH = "/shop"

export async function generateMetadata({ searchParams }: ListingPageProps) {
  return listingMetadata({
    title: "همه محصولات",
    description: `فهرست محصولات آرایشی و مراقبتی ${storeConfig.identity.workingName} با قیمت به تومان و وضعیت موجودی.`,
    basePath: BASE_PATH,
    raw: await searchParams,
    mode: "listing",
  })
}

export default async function ShopPage({ searchParams }: ListingPageProps) {
  const { state, page } = await loadListing({
    raw: await searchParams,
    mode: "listing",
    basePath: BASE_PATH,
    endpoint: "products",
  })
  return (
    <CatalogListing
      title="همه محصولات"
      breadcrumbs={[{ href: "/", label: "خانه" }, { label: "همه محصولات" }]}
      basePath={BASE_PATH}
      mode="listing"
      state={state}
      page={page}
      parent={{ href: "/", label: "صفحه اصلی" }}
    />
  )
}
