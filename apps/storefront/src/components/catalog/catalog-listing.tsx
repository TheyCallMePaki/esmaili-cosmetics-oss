import type { CatalogDiscoveryPageDto } from "@esmaili/catalog-domain"
import type { ReactNode } from "react"
import { Container } from "@/components/primitives/container"
import { facetNamesFrom } from "@/lib/catalog/active-filters"
import { formatNumber } from "@/lib/catalog/format"
import {
  type CatalogFacetKey,
  type CatalogUrlMode,
  type CatalogUrlState,
  activeFilterCount,
  serializeCatalogUrl,
} from "@/lib/catalog/filter-url"
import { Breadcrumb, type BreadcrumbItem } from "./breadcrumb"
import { EmptyResults } from "./empty-results"
import { FilterSheet } from "./filter-sheet"
import { FilterForm } from "./filters"
import styles from "./listing.module.css"
import { Pagination } from "./pagination"
import { ProductResults } from "./product-grid"
import { QueryLine } from "./query-line"

type CatalogListingProps = Readonly<{
  title: ReactNode
  breadcrumbs: readonly BreadcrumbItem[]
  basePath: string
  mode: CatalogUrlMode
  state: CatalogUrlState
  page: CatalogDiscoveryPageDto
  parent: Readonly<{ href: string; label: string }>
  locked?: CatalogFacetKey
  currentCategory?: string
  note?: ReactNode
  aboveResults?: ReactNode
  belowResults?: ReactNode
  emptyMessage?: string
  showFilters?: boolean
  showSort?: boolean
}>

// The chosen composition, "lab index with a query line": head, then filters and
// results. Nothing but the head and a one-line note sits before the products (M8).
export function CatalogListing({
  title,
  breadcrumbs,
  basePath,
  mode,
  state,
  page,
  parent,
  locked,
  currentCategory,
  note,
  aboveResults,
  belowResults,
  emptyMessage,
  showFilters = true,
  showSort = true,
}: CatalogListingProps) {
  const names = facetNamesFrom(page)
  // Remount stateful controls when the URL changes, so ticks and open menus follow it.
  const stateKey = serializeCatalogUrl(state, mode)
  const filterProps = { basePath, mode, state, facets: page.facets, locked, currentCategory }
  // An empty, unfiltered page has nothing to count, switch, or sort; a filtered one
  // keeps its chips so the shopper can undo the filter.
  const showQueryLine = page.total > 0 || activeFilterCount(state) > 0

  return (
    <Container className={styles.page}>
      <Breadcrumb items={breadcrumbs} />
      <div className={styles.head}>
        <h1>{title}</h1>
        <p className={styles.headCount}>{formatNumber(page.total)} محصول</p>
      </div>
      {note ? <div className={styles.note}>{note}</div> : null}
      <div className={showFilters ? styles.layout : undefined}>
        {showFilters ? (
          <aside className={styles.filterColumn} aria-label="فیلترها">
            <FilterForm key={stateKey} id="catalog-filters-column" autoSubmit {...filterProps} />
          </aside>
        ) : null}
        <section className={styles.results} aria-label="نتایج">
          {aboveResults}
          {showQueryLine ? (
            <QueryLine
              key={stateKey}
              basePath={basePath}
              mode={mode}
              state={state}
              total={page.total}
              names={names}
              showSort={showSort}
              filterTrigger={showFilters ? <FilterSheet {...filterProps} /> : null}
            />
          ) : null}
          {page.products.length ? (
            <ProductResults products={page.products} view={state.view} />
          ) : (
            <EmptyResults basePath={basePath} mode={mode} state={state} names={names} parent={parent} message={emptyMessage} />
          )}
          <Pagination basePath={basePath} mode={mode} state={state} pageCount={page.pageCount} />
          {belowResults}
        </section>
      </div>
    </Container>
  )
}
