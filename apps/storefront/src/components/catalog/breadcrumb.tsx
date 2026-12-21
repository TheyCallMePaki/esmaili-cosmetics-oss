import Link from "next/link"
import styles from "./listing.module.css"

export type BreadcrumbItem = Readonly<{ label: string; href?: string }>

export function Breadcrumb({ items }: Readonly<{ items: readonly BreadcrumbItem[] }>) {
  return (
    <nav className={styles.breadcrumb} aria-label="مسیر صفحه">
      <ol>
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`}>
            {index === items.length - 1 || !item.href ? (
              <span aria-current="page">{item.label}</span>
            ) : (
              <Link href={item.href}>{item.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
