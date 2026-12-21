import Link from "next/link"
import { Container } from "@/components/primitives/container"
import styles from "./page.module.css"

export default function HomePage() {
  return (
    <Container>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>فروشگاه بازار ۱۵ خرداد</p>
        <h1>مراقبت آگاهانه، خرید مطمئن</h1>
        <p className={styles.lead}>محصولات آرایشی و مراقبتی برای خرید خرده‌فروشی، با ارسال در تهران یا تحویل حضوری. سفارش پیش از پرداخت تأیید می‌شود.</p>
        <div className={styles.actions}>
          <Link className={styles.primary} href="/shop">دیدن فروشگاه</Link>
          <Link className={styles.secondary} href="/contact">خرید حضوری</Link>
        </div>
      </section>
    </Container>
  )
}
