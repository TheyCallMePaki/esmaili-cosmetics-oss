"use client"

import Link from "next/link"
import { Button } from "@/components/primitives/button"
import { Container } from "@/components/primitives/container"
import styles from "./status-page.module.css"

type ErrorPageProps = Readonly<{
  error: Error & { digest?: string }
  reset: () => void
}>

// Design map S17: plain words, what happened, whether anything was saved, and a retry.
// The error object is never rendered; the server log keeps its digest.
export default function ErrorPage({ reset }: ErrorPageProps) {
  return (
    <Container className={styles.page}>
      <h1>مشکلی پیش آمد</h1>
      <p>این صفحه الان بارگذاری نشد. از طرف شما چیزی ثبت یا ذخیره نشده است؛ کمی بعد دوباره امتحان کنید.</p>
      <div className={styles.actions}>
        <Button onClick={reset}>تلاش دوباره</Button>
        <Link className={styles.link} href="/">صفحه اصلی</Link>
      </div>
    </Container>
  )
}
