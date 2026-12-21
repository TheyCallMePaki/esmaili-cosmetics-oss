import { Alert, Button, Drawer, Heading, Hint, Prompt, Tabs, Text } from "@medusajs/ui"
import { type ReactNode, useState } from "react"
import { faDigits } from "../lib/persian"

// Shared pieces for the «عملیات کاتالوگ» screens. Everything is Persian and
// right to left. Drawers and prompts render in a portal outside the page root,
// so they carry `dir` and `lang` themselves.

export const RTL = { dir: "rtl", lang: "fa" } as const

export const OperatorPage = ({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description: string
  actions?: ReactNode
  children: ReactNode
}) => (
  <div {...RTL} className="flex flex-col gap-y-3">
    <div className="bg-ui-bg-base shadow-elevation-card-rest flex flex-wrap items-start justify-between gap-4 rounded-lg px-6 py-4">
      <div>
        <Heading level="h1">{title}</Heading>
        <Text size="small" className="text-ui-fg-subtle mt-1">
          {description}
        </Text>
      </div>
      {actions}
    </div>
    {children}
  </div>
)

// Tabs with a panel per state, so every tab's aria-controls points at a real
// element. Only the active panel holds the list.
export const StateTabs = <T extends string>({
  value,
  options,
  onChange,
  children,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  children: ReactNode
}) => (
  <Tabs dir="rtl" value={value} onValueChange={(next) => onChange(next as T)}>
    <div className="px-6 py-4">
      <Tabs.List>
        {options.map((option) => (
          <Tabs.Trigger key={option.value} value={option.value}>
            {option.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </div>
    {options.map((option) => (
      <Tabs.Content
        key={option.value}
        value={option.value}
        forceMount
        className="border-ui-border-base border-t data-[state=inactive]:hidden"
      >
        {option.value === value ? children : null}
      </Tabs.Content>
    ))}
  </Tabs>
)

export const Pager = ({
  page,
  pages,
  onChange,
}: {
  page: number
  pages: number
  onChange: (page: number) => void
}) =>
  pages > 1 ? (
    <nav
      aria-label="صفحه‌های فهرست"
      className="flex items-center justify-between gap-x-2 px-6 py-4"
    >
      <Button
        type="button"
        size="small"
        variant="secondary"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        صفحه‌ی قبل
      </Button>
      <Text size="small">{`صفحه‌ی ${faDigits(page + 1)} از ${faDigits(pages)}`}</Text>
      <Button
        type="button"
        size="small"
        variant="secondary"
        disabled={page + 1 >= pages}
        onClick={() => onChange(page + 1)}
      >
        صفحه‌ی بعد
      </Button>
    </nav>
  ) : null

export const LoadingStatus = ({ children }: { children: string }) => (
  <Text role="status" size="small" className="text-ui-fg-subtle px-6 py-4">
    {children}
  </Text>
)

export const ErrorAlert = ({
  children,
  action,
}: {
  children: string
  action?: ReactNode
}) => (
  <Alert role="alert" variant="error">
    <div className="flex flex-col items-start gap-y-2">
      <span>{children}</span>
      {action}
    </div>
  </Alert>
)

// Plain-word required text check shared by reasons, replies and facts.
export const textProblem = (
  value: string,
  maximum: number,
  missing: string,
  tooLong: string,
) => {
  const trimmed = value.trim()
  if (!trimmed) return missing
  if (trimmed.length > maximum) return tooLong
  return null
}

// A polite live region that always exists, so outcomes are announced.
export const OutcomeStatus = ({ message }: { message: string | null }) => (
  <div role="status" aria-live="polite">
    {message ? <Alert variant="success">{message}</Alert> : null}
  </div>
)

export const FieldError = ({ id, message }: { id: string; message: string | null }) =>
  message ? (
    <Hint id={id} variant="error">
      {message}
    </Hint>
  ) : null

export const OperatorDrawer = ({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  description: string
  children: ReactNode
}) => (
  <Drawer open={open} onOpenChange={(next) => !next && onClose()}>
    <Drawer.Content {...RTL}>
      <div className="border-ui-border-base flex items-start justify-between gap-x-4 border-b px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Drawer.Title asChild>
            <Heading level="h2">{title}</Heading>
          </Drawer.Title>
          <Drawer.Description className="text-ui-fg-subtle txt-compact-small">
            {description}
          </Drawer.Description>
        </div>
        <Drawer.Close asChild>
          <Button type="button" variant="secondary" size="small">
            بستن
          </Button>
        </Drawer.Close>
      </div>
      <Drawer.Body className="flex flex-col gap-y-4 overflow-y-auto">{children}</Drawer.Body>
    </Drawer.Content>
  </Drawer>
)

// A button that asks for explicit confirmation before an authoritative
// action. `check` runs first and can keep the prompt closed (validation).
export const ConfirmButton = ({
  label,
  pending,
  disabled,
  danger = false,
  title,
  description,
  confirmLabel,
  check,
  onConfirm,
}: {
  label: string
  pending: boolean
  disabled: boolean
  danger?: boolean
  title: string
  description: string
  confirmLabel: string
  check?: () => boolean
  onConfirm: () => void
}) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type="button"
        size="small"
        variant={danger ? "danger" : "primary"}
        disabled={disabled || pending}
        onClick={() => {
          if (check && !check()) return
          setOpen(true)
        }}
      >
        {pending ? "در حال ثبت…" : label}
      </Button>
      <Prompt open={open} onOpenChange={setOpen} variant={danger ? "danger" : "confirmation"}>
        <Prompt.Content {...RTL}>
          <Prompt.Header>
            <Prompt.Title>{title}</Prompt.Title>
            <Prompt.Description>{description}</Prompt.Description>
          </Prompt.Header>
          <Prompt.Footer>
            <Prompt.Cancel>انصراف</Prompt.Cancel>
            <Prompt.Action onClick={onConfirm}>{confirmLabel}</Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>
    </>
  )
}
