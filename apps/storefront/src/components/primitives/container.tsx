import clsx from "clsx"
import type { HTMLAttributes } from "react"
import styles from "./container.module.css"

export function Container({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx(styles.container, className)} data-layout="container" {...props} />
}
