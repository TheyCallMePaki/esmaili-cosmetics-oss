import type { CatalogProductDto, CatalogVariantDto } from "@esmaili/catalog-domain"
import { storeConfig } from "@esmaili/store-config"
import clsx from "clsx"
import Link from "next/link"
import { Button } from "@/components/primitives/button"
import { sizeLabel, variantDimension } from "@/lib/catalog/format"
import { Price } from "./price"
import styles from "./product-detail.module.css"
import { StockLabel } from "./stock-label"
import { VariantPicker } from "./variant-picker"

const FULFILLMENT_LINES = [
  { enabled: storeConfig.fulfillment.pickup, text: "تحویل حضوری از فروشگاه در بازار ۱۵ خرداد" },
  { enabled: storeConfig.fulfillment.tehranDelivery, text: "ارسال در تهران" },
] as const

type BuyBoxProps = Readonly<{
  product: CatalogProductDto
  selected: CatalogVariantDto
  headClassName?: string
  className?: string
}>

// Design map M10: brand › name › size › server price › stock in words › variant ›
// add to cart shown as unavailable with its reason › the store's real fulfillment.
// The head and the purchase part are separate grid items, so a phone can show the
// price before the gallery and keep it inside the first viewport (M15).
export function BuyBox({ product, selected, headClassName, className }: BuyBoxProps) {
  const size = sizeLabel(selected)
  const soldOut = selected.availability === "out_of_stock"
  const unavailableSubject = product.variants.length > 1 ? `این ${variantDimension(product.variants)}` : "این محصول"

  return (
    <>
      <section className={clsx(styles.head, headClassName)} aria-labelledby="product-title">
        <p className={styles.buyBrand}>
          <Link href={`/brands/${product.brand.handle}`}><bdi>{product.brand.name}</bdi></Link>
        </p>
        <h1 className={styles.buyTitle} id="product-title">{product.title}</h1>
        {size ? <p className={styles.buySize}>{size}</p> : null}
        <div className={styles.buyPrice}>
          <Price price={selected.price} />
          <StockLabel state={selected.availability} />
        </div>
      </section>
      <div className={clsx(styles.buy, className)}>
        <VariantPicker product={product} selected={selected} />
        <div className={styles.purchase}>
          <Button className={styles.purchaseButton} disabled aria-describedby="purchase-note">افزودن به سبد</Button>
          <p className={styles.purchaseNote} id="purchase-note">
            {soldOut
              ? `${unavailableSubject} فعلاً ناموجود است.`
              : "سفارش آنلاین هنوز فعال نشده است. این محصول را می‌توانید حضوری از فروشگاه بخرید."}
          </p>
          <Link className={styles.purchaseLink} href="/contact">خرید حضوری</Link>
        </div>
        <ul className={styles.fulfillment} aria-label="روش‌های دریافت">
          {FULFILLMENT_LINES.filter((line) => line.enabled).map((line) => (
            <li key={line.text}>{line.text}</li>
          ))}
        </ul>
      </div>
    </>
  )
}
