"use client"

import { primaryNavigation } from "@esmaili/store-config"
import Link from "next/link"
import { Dialog, useDialogClose } from "@/components/primitives/dialog"
import styles from "./site-shell.module.css"

export function MobileNav() {
  return (
    <Dialog
      label="منوی اصلی"
      presentation="drawer"
      trigger="منو"
      triggerAriaLabel="باز کردن منو"
      triggerClassName={styles.mobileTrigger}
      closeLabel="بستن منو"
    >
      <MobileLinks />
    </Dialog>
  )
}

function MobileLinks() {
  const close = useDialogClose()
  return (
    <nav className={styles.mobileLinks} aria-label="منوی اصلی موبایل">
      {primaryNavigation.map((item) => (
        <Link key={item.href} href={item.href} onClick={close}>{item.label}</Link>
      ))}
    </nav>
  )
}
