"use client"

import clsx from "clsx"
import { useRouter } from "next/navigation"
import { type ChangeEvent, type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { isCatalogHandle } from "@/lib/catalog/filter-url"
import { formatNumber } from "@/lib/catalog/format"
import {
  MAX_SUGGESTIONS_PER_KIND,
  SUGGESTION_KINDS,
  type SearchSuggestions,
  type SuggestionEntry,
  type SuggestionKind,
  suggestionQuery,
} from "@/lib/catalog/suggestions"
import styles from "./search-form.module.css"

type SearchFormProps = Readonly<{
  id: string
  defaultValue?: string
  className?: string
}>

type SuggestionOption = Readonly<{ id: string; kind: SuggestionKind; name: string; href: string }>

const DEBOUNCE_MS = 250

const GROUP_LABELS: Readonly<Record<SuggestionKind, string>> = {
  products: "محصولات",
  brands: "برندها",
  categories: "دسته‌بندی‌ها",
  concerns: "کاربردها",
}

const PATHS: Readonly<Record<SuggestionKind, string>> = {
  products: "/products",
  brands: "/brands",
  categories: "/categories",
  concerns: "/concerns",
}

const noSubscription = () => () => undefined

// The route is ours, but its answer is still input: keep only entries with a
// real catalog handle and a name, at most eight of each kind.
const readSuggestions = (body: unknown): SearchSuggestions | null => {
  if (body === null || typeof body !== "object") return null
  const record = body as Record<string, unknown>
  const entries = (value: unknown): SuggestionEntry[] =>
    (Array.isArray(value) ? value : [])
      .filter(
        (entry): entry is SuggestionEntry =>
          entry !== null &&
          typeof entry === "object" &&
          typeof entry.handle === "string" &&
          isCatalogHandle(entry.handle) &&
          typeof entry.name === "string" &&
          entry.name.trim() !== "",
      )
      .slice(0, MAX_SUGGESTIONS_PER_KIND)
      .map(({ handle, name }) => ({ handle, name }))
  return {
    products: entries(record.products),
    brands: entries(record.brands),
    categories: entries(record.categories),
    concerns: entries(record.concerns),
  }
}

// Design map S4. Without JavaScript this is a plain GET form, so Enter opens
// /search?q= either way. Once hydrated the field becomes an ARIA 1.2 combobox
// whose grouped suggestions come only from the server's suggestion route.
export function SearchForm({ id, defaultValue, className }: SearchFormProps) {
  const router = useRouter()
  const enhanced = useSyncExternalStore(noSubscription, () => true, () => false)
  const [suggestions, setSuggestions] = useState<SearchSuggestions | null>(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [status, setStatus] = useState("")
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pending = useRef<AbortController | null>(null)

  const listboxId = `${id}-suggestions`
  const options: SuggestionOption[] = suggestions
    ? SUGGESTION_KINDS.flatMap((kind) =>
        suggestions[kind].map((entry) => ({
          id: `${id}-${kind}-${entry.handle}`,
          kind,
          name: entry.name,
          href: `${PATHS[kind]}/${entry.handle}`,
        })),
      )
    : []
  const expanded = open && options.length > 0
  const active = expanded && activeIndex >= 0 ? options[activeIndex] : undefined

  // The list is height-capped, so arrow keys must keep the active option visible.
  const activeId = active?.id
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" })
  }, [activeId])

  useEffect(
    () => () => {
      clearTimeout(timer.current)
      pending.current?.abort()
    },
    [],
  )

  const close = () => {
    setOpen(false)
    setActiveIndex(-1)
  }

  const reset = () => {
    clearTimeout(timer.current)
    pending.current?.abort()
    pending.current = null
    setSuggestions(null)
    setStatus("")
    close()
  }

  const fetchSuggestions = async (query: string) => {
    const controller = new AbortController()
    pending.current = controller
    try {
      const response = await fetch(`/search/suggestions?q=${encodeURIComponent(query)}`, {
        headers: { accept: "application/json" },
        signal: controller.signal,
      })
      const next = response.ok ? readSuggestions(await response.json()) : null
      if (controller.signal.aborted) return
      if (!next) {
        reset()
        return
      }
      const count = SUGGESTION_KINDS.reduce((total, kind) => total + next[kind].length, 0)
      setSuggestions(next)
      setActiveIndex(-1)
      setOpen(count > 0)
      setStatus(count > 0 ? `${formatNumber(count)} پیشنهاد` : "پیشنهادی پیدا نشد")
    } catch {
      if (!controller.signal.aborted) reset()
    }
  }

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    reset()
    const query = suggestionQuery(event.currentTarget.value)
    if (query === null) return
    timer.current = setTimeout(() => void fetchSuggestions(query), DEBOUNCE_MS)
  }

  const choose = (option: SuggestionOption) => {
    close()
    router.push(option.href)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = options.length
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count > 0) {
      event.preventDefault()
      const step = event.key === "ArrowDown" ? 1 : -1
      const start = event.key === "ArrowDown" ? 0 : count - 1
      setOpen(true)
      setActiveIndex(expanded && activeIndex >= 0 ? (activeIndex + step + count) % count : start)
    } else if (event.key === "Enter" && active) {
      event.preventDefault()
      choose(active)
    } else if (event.key === "Escape" && expanded) {
      event.preventDefault()
      close()
    }
  }

  return (
    <form className={clsx(styles.form, className)} role="search" action="/search" method="get">
      <label className="visuallyHidden" htmlFor={id}>جست‌وجو در فروشگاه</label>
      <input
        className={styles.input}
        id={id}
        name="q"
        type="search"
        placeholder="جست‌وجوی محصول، برند یا دسته"
        defaultValue={defaultValue}
        maxLength={120}
        autoComplete="off"
        enterKeyHint="search"
        {...(enhanced
          ? {
              role: "combobox",
              "aria-autocomplete": "list" as const,
              "aria-expanded": expanded,
              "aria-controls": listboxId,
              "aria-activedescendant": activeId,
              onChange,
              onKeyDown,
              onBlur: close,
            }
          : {})}
      />
      {enhanced ? (
        <div className={styles.listbox} id={listboxId} role="listbox" aria-label="پیشنهادهای جست‌وجو" hidden={!expanded}>
          {expanded
            ? SUGGESTION_KINDS.map((kind) => {
                const group = options.filter((option) => option.kind === kind)
                if (!group.length) return null
                const labelId = `${id}-${kind}-label`
                return (
                  <div className={styles.group} key={kind} role="group" aria-labelledby={labelId}>
                    <div className={styles.groupLabel} id={labelId} role="presentation">{GROUP_LABELS[kind]}</div>
                    {group.map((option) => (
                      <div
                        className={styles.option}
                        id={option.id}
                        key={option.id}
                        role="option"
                        aria-selected={option === active}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => choose(option)}
                      >
                        {option.name}
                      </div>
                    ))}
                  </div>
                )
              })
            : null}
        </div>
      ) : null}
      <button className={styles.submit} type="submit">جست‌وجو</button>
      {enhanced ? <p className="visuallyHidden" role="status">{status}</p> : null}
    </form>
  )
}
