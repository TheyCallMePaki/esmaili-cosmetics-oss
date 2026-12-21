import Link from "next/link"
import { SearchForm } from "@/components/catalog/search-form"
import { Container } from "@/components/primitives/container"
import styles from "../../status-page.module.css"

// Design map S16, for a product that is not (or no longer) in the public catalog.
export default function ProductNotFound() {
  return (
    <Container className={styles.page}>
      <h1>این محصول پیدا نشد</h1>
      <p>ممکن است دیگر در فروشگاه نباشد یا نشانی آن تغییر کرده باشد.</p>
      <SearchForm id="product-not-found-search" className={styles.search} />
      <div className={styles.actions}>
        <Link className={styles.link} href="/">صفحه اصلی</Link>
        <Link className={styles.link} href="/shop">فروشگاه</Link>
      </div>
    </Container>
  )
}
