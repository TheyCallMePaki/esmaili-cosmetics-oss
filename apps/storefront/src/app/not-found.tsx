import Link from "next/link"
import { SearchForm } from "@/components/catalog/search-form"
import { Container } from "@/components/primitives/container"
import styles from "./status-page.module.css"

// Design map S16: a plain Persian title, one line, the search field, and two ways on.
export default function NotFound() {
  return (
    <Container className={styles.page}>
      <h1>این صفحه پیدا نشد</h1>
      <p>ممکن است نشانی اشتباه باشد یا این صفحه دیگر در دسترس نباشد.</p>
      <SearchForm id="not-found-search" className={styles.search} />
      <div className={styles.actions}>
        <Link className={styles.link} href="/">صفحه اصلی</Link>
        <Link className={styles.link} href="/shop">فروشگاه</Link>
      </div>
    </Container>
  )
}
