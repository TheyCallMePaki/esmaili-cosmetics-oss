"use client"

import clsx from "clsx"
import { type MouseEvent, type ReactNode, createContext, useContext, useRef } from "react"
import styles from "./dialog.module.css"

type DialogProps = Readonly<{
  label: string
  presentation: "drawer" | "sheet"
  trigger: ReactNode
  triggerAriaLabel?: string
  triggerClassName?: string
  closeLabel: string
  children: ReactNode
}>

const DialogCloseContext = createContext<() => void>(() => undefined)

// Content inside a Dialog closes it from an event handler with this hook.
export const useDialogClose = () => useContext(DialogCloseContext)

// One native-dialog primitive (design map S13): showModal() makes the page
// inert, Esc closes it, and the browser returns focus to the trigger.
export function Dialog({
  label,
  presentation,
  trigger,
  triggerAriaLabel,
  triggerClassName,
  closeLabel,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const close = () => dialogRef.current?.close()
  const closeOnBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) close()
  }

  return (
    <>
      <button
        className={clsx(styles.trigger, triggerClassName)}
        type="button"
        aria-label={triggerAriaLabel}
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        {trigger}
      </button>
      <dialog
        ref={dialogRef}
        className={clsx(styles.dialog, styles[presentation])}
        aria-label={label}
        onClick={closeOnBackdrop}
      >
        <div className={styles.panel}>
          <div className={styles.header}>
            <p className={styles.title} aria-hidden="true">{label}</p>
            <button className={styles.close} type="button" aria-label={closeLabel} onClick={close}>
              بستن
            </button>
          </div>
          <DialogCloseContext value={close}>{children}</DialogCloseContext>
        </div>
      </dialog>
    </>
  )
}
