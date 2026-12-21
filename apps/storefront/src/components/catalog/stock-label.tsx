import type { AvailabilityState } from "@esmaili/catalog-domain"
import { availabilityLabel } from "@/lib/catalog/format"
import styles from "./product.module.css"

export function StockLabel({ state }: Readonly<{ state: AvailabilityState }>) {
  return (
    <p className={styles.stock} data-state={state}>
      <span className="visuallyHidden">وضعیت موجودی: </span>
      {availabilityLabel(state)}
    </p>
  )
}
