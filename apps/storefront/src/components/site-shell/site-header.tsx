import { primaryNavigation } from "@esmaili/store-config"
import Link from "next/link"
import { SearchForm } from "@/components/catalog/search-form"
import { Container } from "@/components/primitives/container"
import { BrandMark } from "./brand-mark"
import { MobileNav } from "./mobile-nav"
import styles from "./site-shell.module.css"

export function SiteHeader() {
  return (
    <>
      <div className={styles.utility}>ارسال در تهران و تحویل حضوری از بازار ۱۵ خرداد</div>
      <header className={styles.header} data-sticky="true">
        <Container className={styles.headerRow}>
          <MobileNav />
          <BrandMark />
          <SearchForm id="site-search" className={styles.headerSearch} />
          <div className={styles.actions}>
            <Link className={styles.searchLink} href="/search">جست‌وجو</Link>
            <Link className={styles.accountAction} href="/account">حساب کاربری</Link>
            <Link href="/cart">سبد خرید</Link>
          </div>
        </Container>
        <Container className={styles.navRow}>
          <nav className={styles.desktopNav} aria-label="منوی اصلی">
            {primaryNavigation.map((item) => (
              <Link key={item.href} href={item.href}>{item.label}</Link>
            ))}
          </nav>
        </Container>
      </header>
    </>
  )
}
