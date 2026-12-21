"use client"

import type { CatalogFacetsDto } from "@esmaili/catalog-domain"
import Link from "next/link"
import { Dialog, useDialogClose } from "@/components/primitives/dialog"
import { withoutFilters } from "@/lib/catalog/active-filters"
import { formatNumber } from "@/lib/catalog/format"
import {
  type CatalogFacetKey,
  type CatalogUrlMode,
  type CatalogUrlState,
  activeFilterCount,
  catalogHref,
} from "@/lib/catalog/filter-url"
import { FilterForm } from "./filters"
import styles from "./filters.module.css"

type FilterSheetProps = Readonly<{
  basePath: string
  mode: CatalogUrlMode
  state: CatalogUrlState
  facets: CatalogFacetsDto
  locked?: CatalogFacetKey
  currentCategory?: string
}>

// Phone filters (design map M4): the same groups as the desktop column in a bottom sheet.
export function FilterSheet({ basePath, mode, state, facets, locked, currentCategory }: FilterSheetProps) {
  const count = activeFilterCount(state)
  return (
    <Dialog
      label="فیلترها"
      presentation="sheet"
      trigger={count ? `فیلترها (${formatNumber(count)})` : "فیلترها"}
      triggerClassName={styles.sheetTrigger}
      closeLabel="بستن فیلترها"
    >
      <SheetForm basePath={basePath} mode={mode} state={state} facets={facets} locked={locked} currentCategory={currentCategory} />
    </Dialog>
  )
}

function SheetForm({ basePath, mode, state, facets, locked, currentCategory }: FilterSheetProps) {
  const close = useDialogClose()
  return (
    <FilterForm
      id="catalog-filters-sheet"
      basePath={basePath}
      mode={mode}
      state={state}
      facets={facets}
      locked={locked}
      currentCategory={currentCategory}
      showApply={false}
      onApplied={close}
      footer={
        <div className={styles.sheetFooter}>
          <button className={styles.applyAll} type="submit">نمایش نتایج</button>
          <Link className={styles.clear} href={catalogHref(basePath, withoutFilters(state), mode)} onClick={close}>
            پاک کردن همه
          </Link>
        </div>
      }
    />
  )
}
