import { CatalogListing } from "@/components/catalog/catalog-listing"
import { SearchForm } from "@/components/catalog/search-form"
import { SuggestionLine } from "@/components/catalog/suggestion-line"
import { Breadcrumb } from "@/components/catalog/breadcrumb"
import styles from "@/components/catalog/listing.module.css"
import { Container } from "@/components/primitives/container"
import { parseCatalogUrl } from "@/lib/catalog/filter-url"
import { type ListingPageProps, listingMetadata } from "@/lib/catalog/page-helpers"
import { canonicalListingState, loadListing } from "@/lib/catalog/queries"

const BASE_PATH = "/search"

export async function generateMetadata({ searchParams }: ListingPageProps) {
  return listingMetadata({
    title: "جست‌وجو",
    description: "جست‌وجوی محصول، برند، دسته و نیاز در فروشگاه.",
    basePath: BASE_PATH,
    raw: await searchParams,
    mode: "search",
    indexable: false,
  })
}

export default async function SearchPage({ searchParams }: ListingPageProps) {
  const raw = await searchParams
  if (!parseCatalogUrl(raw, "search").q) {
    canonicalListingState({ raw, mode: "search", basePath: BASE_PATH })
    return (
      <Container className={styles.page}>
        <Breadcrumb items={[{ href: "/", label: "خانه" }, { label: "جست‌وجو" }]} />
        <div className={styles.head}>
          <h1>جست‌وجو</h1>
        </div>
        <p className={styles.note}>نام محصول، برند، دسته یا نیاز پوست را بنویسید.</p>
        <SearchForm id="search-page-query" className={styles.searchPageForm} />
      </Container>
    )
  }

  const { state, page } = await loadListing({ raw, mode: "search", basePath: BASE_PATH, endpoint: "search" })
  return (
    <CatalogListing
      title={<>نتایج برای «<bdi>{state.q}</bdi>»</>}
      breadcrumbs={[{ href: "/", label: "خانه" }, { label: "جست‌وجو" }]}
      basePath={BASE_PATH}
      mode="search"
      state={state}
      page={page}
      parent={{ href: "/shop", label: "همه محصولات" }}
      emptyMessage={`برای «${state.q}» محصولی پیدا نشد.`}
      aboveResults={<SuggestionLine suggestions={page.suggestions} />}
    />
  )
}
