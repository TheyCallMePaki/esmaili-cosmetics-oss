"use client"

import type { CatalogFacetsDto, CatalogFacetValueDto } from "@esmaili/catalog-domain"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { type FormEvent, type ReactNode, useState } from "react"
import { AVAILABLE_ONLY_LABEL, FACET_LABELS } from "@/lib/catalog/active-filters"
import { formatNumber } from "@/lib/catalog/format"
import {
  type CatalogFacetKey,
  type CatalogUrlMode,
  type CatalogUrlState,
  catalogHref,
  defaultSort,
  parseCatalogUrl,
} from "@/lib/catalog/filter-url"
import styles from "./filters.module.css"

type FilterFormProps = Readonly<{
  id: string
  basePath: string
  mode: CatalogUrlMode
  state: CatalogUrlState
  facets: CatalogFacetsDto
  locked?: CatalogFacetKey
  currentCategory?: string
  autoSubmit?: boolean
  showApply?: boolean
  onApplied?: () => void
  footer?: ReactNode
}>

const BRAND_SEARCH_THRESHOLD = 8
const GROUP_LEGENDS: Readonly<Record<CatalogFacetKey, string>> = {
  category: "دسته‌بندی",
  brand: FACET_LABELS.brand,
  concern: FACET_LABELS.concern,
}

// Selected handles stay listed even when the current results no longer report them,
// so a shopper can always untick what they chose.
const optionsFor = (values: readonly CatalogFacetValueDto[], selected: readonly string[]) => [
  ...values.map((value) => ({ handle: value.handle, label: `${value.name} (${formatNumber(value.count)})`, name: value.name })),
  ...selected
    .filter((handle) => !values.some((value) => value.handle === handle))
    .map((handle) => ({ handle, label: handle, name: handle })),
]

export function FilterForm({
  id,
  basePath,
  mode,
  state,
  facets,
  locked,
  currentCategory,
  autoSubmit = false,
  showApply = true,
  onApplied,
  footer,
}: FilterFormProps) {
  const router = useRouter()
  const [brandQuery, setBrandQuery] = useState("")

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const raw: Record<string, string[]> = {}
    for (const [key, value] of new FormData(event.currentTarget).entries()) {
      if (typeof value === "string") (raw[key] ??= []).push(value)
    }
    router.push(catalogHref(basePath, parseCatalogUrl(raw, mode, locked), mode), { scroll: false })
    onApplied?.()
  }

  const submitOnToggle = (event: FormEvent<HTMLFormElement>) => {
    if (autoSubmit && (event.target as HTMLInputElement).type === "checkbox") event.currentTarget.requestSubmit()
  }

  const checkboxGroup = (key: CatalogFacetKey, values: readonly CatalogFacetValueDto[]) => {
    const options = optionsFor(values, state[key])
    if (!options.length) return null
    const searchable = key === "brand" && options.length > BRAND_SEARCH_THRESHOLD
    const needle = brandQuery.trim().toLocaleLowerCase("fa")
    return (
      <fieldset className={styles.group} key={key}>
        <legend className={styles.legend}>{GROUP_LEGENDS[key]}</legend>
        {searchable ? (
          <input
            className={styles.search}
            type="search"
            aria-label="جست‌وجوی برند"
            placeholder="نام برند"
            value={brandQuery}
            onChange={(event) => setBrandQuery(event.target.value)}
          />
        ) : null}
        {options.map((option) => {
          const checked = state[key].includes(option.handle)
          const visible =
            !searchable || !needle || checked || `${option.name} ${option.handle}`.toLocaleLowerCase("fa").includes(needle)
          return (
            <label className={styles.option} key={option.handle} hidden={!visible}>
              <input type="checkbox" name={key} value={option.handle} defaultChecked={checked} />
              <span dir="auto">{option.label}</span>
            </label>
          )
        })}
      </fieldset>
    )
  }

  const categoryLinks = facets.categories.filter((category) => category.handle !== currentCategory)

  return (
    <form id={id} className={styles.form} method="get" action={basePath} onSubmit={apply} onChange={submitOnToggle}>
      {mode === "search" && state.q ? <input type="hidden" name="q" value={state.q} /> : null}
      {state.sort !== defaultSort(mode) ? <input type="hidden" name="sort" value={state.sort} /> : null}
      {state.view === "grid" ? <input type="hidden" name="view" value="grid" /> : null}

      {locked === "category" ? (
        categoryLinks.length ? (
          <nav className={styles.group} aria-label={GROUP_LEGENDS.category}>
            <p className={styles.legend}>{GROUP_LEGENDS.category}</p>
            <ul className={styles.links}>
              {categoryLinks.map((category) => (
                <li key={category.handle}>
                  <Link href={`/categories/${category.handle}`}>
                    {category.name} ({formatNumber(category.count)})
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null
      ) : (
        checkboxGroup("category", facets.categories)
      )}
      {locked === "brand" ? null : checkboxGroup("brand", facets.brands)}
      {locked === "concern" ? null : checkboxGroup("concern", facets.concerns)}

      <fieldset className={styles.group}>
        <legend className={styles.legend}>قیمت (تومان)</legend>
        <div className={styles.priceRow}>
          {(["min_price", "max_price"] as const).map((name) => (
            <div className={styles.priceField} key={name}>
              <label htmlFor={`${id}-${name}`}>{name === "min_price" ? "از" : "تا"}</label>
              <span className={styles.priceInput}>
                <input
                  id={`${id}-${name}`}
                  name={name}
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  autoComplete="off"
                  defaultValue={(name === "min_price" ? state.minPrice : state.maxPrice) ?? ""}
                />
                <span aria-hidden="true">تومان</span>
              </span>
            </div>
          ))}
        </div>
        <button className={styles.apply} type="submit">اعمال قیمت</button>
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={styles.legend}>موجودی</legend>
        <label className={styles.switch}>
          <input type="checkbox" role="switch" name="availability" value="available" defaultChecked={state.available} />
          <span>{AVAILABLE_ONLY_LABEL}</span>
        </label>
      </fieldset>

      {showApply ? (
        <button className={styles.applyAll} type="submit">اعمال فیلترها</button>
      ) : null}
      {footer}
    </form>
  )
}
