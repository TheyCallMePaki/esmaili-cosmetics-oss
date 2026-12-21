import { storeConfig } from "@esmaili/store-config"
import Link from "next/link"
import { Container } from "@/components/primitives/container"
import styles from "./site-shell.module.css"

// Unset contact facts and trust seals are omitted, never shown as placeholders (S5).
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <Container className={styles.footerGrid}>
        <section aria-labelledby="footer-brand">
          <h2 id="footer-brand" className={styles.footerTitle}>{storeConfig.identity.workingName}</h2>
          <p>فروشگاه حضوری بازار ۱۵ خرداد؛ خرید آنلاین برای مشتریان خرده‌فروشی.</p>
        </section>
        <nav aria-labelledby="footer-shop">
          <h2 id="footer-shop" className={styles.footerTitle}>خرید</h2>
          <Link href="/shop">همه محصولات</Link>
          <Link href="/shop/new-arrivals">محصولات تازه</Link>
          <Link href="/brands">برندها</Link>
          <Link href="/concerns">خرید بر اساس نیاز</Link>
        </nav>
        <nav aria-label="پیوندهای پایین صفحه">
          <h2 className={styles.footerTitle}>راهنمای فروشگاه</h2>
          <Link href="/faq">پرسش‌های متداول</Link>
          <Link href="/policies">قوانین و سیاست‌ها</Link>
          <Link href="/contact">خرید حضوری</Link>
        </nav>
      </Container>
    </footer>
  )
}
