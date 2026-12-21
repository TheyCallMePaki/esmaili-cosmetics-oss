"use client"

import type { CatalogProductDto, CatalogVariantDto } from "@esmaili/catalog-domain"
import { useRouter } from "next/navigation"
import { useId } from "react"
import { variantDimension, variantLabel } from "@/lib/catalog/format"
import { productPath } from "@/lib/catalog/product-url"
import styles from "./product-detail.module.css"

type VariantPickerProps = Readonly<{ product: CatalogProductDto; selected: CatalogVariantDto }>

// Design map M11. A variant change is a navigation to that variant's canonical URL,
// so the server re-reads its price and stock; the browser never computes either.
export function VariantPicker({ product, selected }: VariantPickerProps) {
  const router = useRouter()
  const legendId = useId()
  if (product.variants.length < 2) return null
  const dimension = variantDimension(product.variants)

  return (
    <form className={styles.picker} method="get" action={`/products/${product.handle}`} key={selected.id}>
      <fieldset className={styles.pickerGroup} role="radiogroup" aria-labelledby={legendId}>
        <legend className={styles.pickerLegend} id={legendId}>
          {`${dimension}: ${variantLabel(selected)}`}
        </legend>
        {product.variants.map((variant) => {
          const soldOut = variant.availability === "out_of_stock"
          return (
            <label className={styles.pickerOption} key={variant.id} data-sold-out={soldOut || undefined}>
              <input
                type="radio"
                name="variant"
                value={variant.id}
                defaultChecked={variant.id === selected.id}
                disabled={soldOut}
                onChange={() => router.replace(productPath(product, variant), { scroll: false })}
              />
              <span>{variantLabel(variant)}</span>
              {soldOut ? (
                <>
                  {" "}
                  <span className={styles.pickerNote}>(ناموجود)</span>
                </>
              ) : null}
            </label>
          )
        })}
      </fieldset>
      <noscript>
        <button className={styles.pickerSubmit} type="submit">نمایش قیمت</button>
      </noscript>
    </form>
  )
}
