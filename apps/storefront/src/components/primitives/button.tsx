import clsx from "clsx"
import { forwardRef, type ButtonHTMLAttributes } from "react"
import styles from "./button.module.css"

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "quiet"
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, tone = "primary", type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} className={clsx(styles.button, styles[tone], className)} {...props} />
})
