import type { CatalogPriceDto } from "@esmaili/catalog-domain"
import { formatToman, legitimatePriorPrice } from "@/lib/catalog/format"
import styles from "./product.module.css"

export function Price({ price }: Readonly<{ price: CatalogPriceDto }>) {
  const prior = legitimatePriorPrice(price)
  return (
    <p className={styles.price}>
      <span className="visuallyHidden">قیمت: </span>
      <data value={price.sellingPriceToman}>{formatToman(price.sellingPriceToman)}</data>
      {prior === null ? null : (
        <s className={styles.prior}>
          <span className="visuallyHidden">قیمت قبلی: </span>
          {formatToman(prior)}
        </s>
      )}
    </p>
  )
}
