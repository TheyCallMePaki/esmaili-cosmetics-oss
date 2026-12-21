import { storeConfig } from "@esmaili/store-config"
import Link from "next/link"
import styles from "./site-shell.module.css"

// The glyph is an abstract drop in a ring, so renaming the business never leaves
// stale initials behind (design map S1).
export function BrandMark() {
  return (
    <Link
      className={styles.brand}
      href="/"
      aria-label={`${storeConfig.identity.workingName}، صفحه اصلی`}
    >
      <svg className={styles.brandGlyph} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
        <circle cx="20" cy="20" r="18.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M20 9c4.6 6 7.5 10.2 7.5 13.6a7.5 7.5 0 0 1-15 0C12.5 19.2 15.4 15 20 9Z" fill="currentColor" />
      </svg>
      <span className={styles.brandName}>{storeConfig.identity.workingName}</span>
    </Link>
  )
}
