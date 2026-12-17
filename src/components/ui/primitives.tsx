'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react"
import { Check, ChevronDown, Search } from "lucide-react"
import { AGENCY_META, BRAND_FILTER_META, BRAND_META, type AgencyKey, type BrandKey } from "../../core"
import {
  agencyBrandTheme,
  BRAND_PRISM_COLORS,
  brandCssVars,
  getBrandPalette,
  type AgencyThemeKey,
  type BrandThemeKey,
} from "../brand-theme"

/** 5px 6-color brand prism bar (DESIGN.md §2.2) */
export function BrandPrismBar({ className = "h-[5px]" }: { className?: string }) {
  return (
    <div className={`grid w-full grid-cols-6 ${className}`} aria-hidden="true">
      {BRAND_PRISM_COLORS.map(color => (
        <span key={color} style={{ backgroundColor: color }} />
      ))}
    </div>
  )
}

/**
 * Compact solid brand color-block deck for the Discography overview (DESIGN.md §5.1).
 * Wide desktop: sleek single-row 10-column spectrum (lg:grid-cols-10) so album covers sit high above the fold.
 * Tablet: 5×2 symmetrical grid. Mobile: horizontal scroll strip.
 */
export function BrandTileDeck<K extends BrandKey | "other" = BrandKey | "other">({
  brands,
  value,
  onChange,
  totalCount,
  renderCount,
}: {
  brands: K[]
  value: BrandThemeKey
  onChange: (brand: K | "all") => void
  totalCount?: ReactNode
  renderCount?: (brand: K) => ReactNode
}) {
  const items: Array<{ key: K | "all"; label: string; count?: ReactNode }> = [
    { key: "all", label: "全部", count: totalCount },
    ...brands.map(key => ({
      key,
      label: key === "other" ? BRAND_FILTER_META.other.shortLabel : BRAND_META[key as BrandKey].shortLabel,
      count: renderCount?.(key),
    })),
  ]
  const gridCols = items.length === 8 ? "sm:grid-cols-4 lg:grid-cols-8" : "sm:grid-cols-5 lg:grid-cols-10"

  return (
    <div
      role="group"
      aria-label="企划筛选"
      className={`-mx-3 flex flex-nowrap gap-2 overflow-x-auto px-3 py-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden ${gridCols}`}
    >
      {items.map(item => {
        const p = getBrandPalette(item.key)
        const active = value === item.key
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.key)}
            style={{
              backgroundColor: p.solid,
              color: p.onSolid,
              boxShadow: active
                ? `0 0 0 2px ${getBrandPalette(value).canvas}, 0 0 0 4.5px ${p.solid}, 0 8px 16px -10px rgba(27,33,48,0.28)`
                : undefined,
            }}
            className={`ds-spring flex min-h-[50px] min-w-[88px] shrink-0 flex-col justify-between rounded-[14px] px-3 py-2 text-left transition duration-200 active:scale-[0.98] sm:min-w-0 ${
              active ? "" : "hover:-translate-y-0.5 hover:brightness-[0.96]"
            }`}
          >
            <span className="font-display truncate text-[13.5px] font-black leading-tight tracking-tight">
              {item.label}
            </span>
            {item.count != null && (
              <span className="font-mono-data mt-0.5 text-[11px] font-bold leading-none opacity-82">
                {item.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Compact brand pill bar for Songs / People / Detail filters (DESIGN.md §5.1).
 * Replaces generic native <select> brand dropdowns with real calibrated brand colors.
 */
export function BrandPillBar<K extends BrandKey | "other" = BrandKey | "other">({
  brands,
  value,
  onChange,
  totalCount,
  counts,
  allLabel = "全部",
}: {
  brands: K[]
  value: BrandThemeKey
  onChange: (brand: K | "all") => void
  totalCount?: number
  counts?: Partial<Record<K, number>>
  allLabel?: string
}) {
  const items: Array<{ key: K | "all"; label: string; count?: number }> = [
    { key: "all", label: allLabel, count: totalCount },
    ...brands.map(key => ({
      key,
      label: key === "other" ? BRAND_FILTER_META.other.shortLabel : BRAND_META[key as BrandKey].shortLabel,
      count: counts?.[key],
    })),
  ]

  return (
    <div
      role="group"
      aria-label="企划筛选"
      className="-mx-3 flex flex-nowrap gap-1.5 overflow-x-auto px-3 py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {items.map(item => {
        const p = getBrandPalette(item.key)
        const active = value === item.key
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.key)}
            style={
              (active
                ? { backgroundColor: p.solid, color: p.onSolid, borderColor: p.solid, "--hover-b": p.solid }
                : { backgroundColor: "#ffffff", color: "#1b2130", borderColor: "#d7dfee", "--hover-b": p.solid }) as CSSProperties
            }
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-1.5 text-xs font-bold transition duration-150 hover:border-[var(--hover-b)] active:scale-[0.98] sm:text-[13px]"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: active ? p.onSolid : p.solid }}
              aria-hidden="true"
            />
            <span>{item.label}</span>
            {item.count != null && (
              <span className="font-mono-data text-[11px] font-bold opacity-80">{item.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Compact agency pill bar for People directory affiliation filter (765PRO / 346PRO / 315PRO / 283PRO / 初星学園 / 876PRO / 961PRO).
 */
export function AgencyPillBar({
  agencies,
  value,
  onChange,
  totalCount,
  counts,
  allLabel = "全部事务所",
}: {
  agencies: AgencyKey[]
  value: AgencyThemeKey
  onChange: (agency: AgencyThemeKey) => void
  totalCount?: number
  counts?: Partial<Record<AgencyKey, number>>
  allLabel?: string
}) {
  const items: Array<{ key: AgencyThemeKey; label: string; count?: number }> = [
    { key: "all", label: allLabel, count: totalCount },
    ...agencies.map(key => ({
      key,
      label: AGENCY_META[key].shortLabel,
      count: counts?.[key],
    })),
  ]

  return (
    <div
      role="group"
      aria-label="事务所筛选"
      className="-mx-3 flex flex-nowrap gap-1.5 overflow-x-auto px-3 py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {items.map(item => {
        const p = getBrandPalette(agencyBrandTheme(item.key))
        const active = value === item.key
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.key)}
            style={
              (active
                ? { backgroundColor: p.solid, color: p.onSolid, borderColor: p.solid, "--hover-b": p.solid }
                : { backgroundColor: "#ffffff", color: "#1b2130", borderColor: "#d7dfee", "--hover-b": p.solid }) as CSSProperties
            }
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-1.5 text-xs font-bold transition duration-150 hover:border-[var(--hover-b)] active:scale-[0.98] sm:text-[13px]"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: active ? p.onSolid : p.solid }}
              aria-hidden="true"
            />
            <span>{item.label}</span>
            {item.count != null && (
              <span className="font-mono-data text-[11px] font-bold opacity-80">{item.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Single-layer full-width solid brand stage banner (DESIGN.md §5.2).
 * NEVER wrap this inside an outer card container.
 */
export function StageBanner({
  brand = "all",
  compact = false,
  children,
  className = "",
}: {
  brand?: BrandThemeKey
  compact?: boolean
  children: ReactNode
  className?: string
}) {
  const p = getBrandPalette(brand)
  return (
    <section
      data-brand={brand}
      style={{
        ...brandCssVars(brand),
        backgroundColor: p.solid,
        color: p.onSolid,
      }}
      className={`relative overflow-hidden rounded-[16px] transition-colors duration-200 sm:rounded-[22px] ${
        compact ? "p-2.5 sm:px-4 sm:py-3" : "px-4 py-3.5 sm:px-7 sm:py-5"
      } ${className}`}
    >
      <div
        aria-hidden="true"
        style={{ backgroundColor: p.deco }}
        className="pointer-events-none absolute -top-16 -right-12 h-52 w-52 rounded-full"
      />
      <div className="relative z-10">{children}</div>
    </section>
  )
}

const SURFACE_PADDING = {
  default: "p-3.5 sm:p-6",
  compact: "p-3 sm:p-5",
  none: "",
} as const

/**
 * Single-layer white surface panel directly on canvas (DESIGN.md §4 Anti-Nesting Rule).
 * Max container depth = 1: never place another SurfacePanel or bordered card inside this.
 * Use `padding="none"` for full-bleed divided lists so Tailwind utility ordering never re-adds padding.
 */
export function SurfacePanel({
  children,
  padding = "default",
  className = "",
}: {
  children: ReactNode
  padding?: keyof typeof SURFACE_PADDING
  className?: string
}) {
  return (
    <section
      className={`rounded-[16px] border border-[#e6ecf6] bg-white sm:rounded-[20px] ${SURFACE_PADDING[padding]} ${className}`}
    >
      {children}
    </section>
  )
}

export interface ActionButtonProps extends ComponentProps<"button"> {
  variant?: "primary" | "secondary" | "ghost" | "bili" | "bili-compact"
  brand?: BrandThemeKey
}

export function ActionButton({
  variant = "secondary",
  brand,
  className = "",
  style,
  type = "button",
  ...rest
}: ActionButtonProps) {
  const p = brand ? getBrandPalette(brand) : null

  if (variant === "primary") {
    return (
      <button
        type={type}
        style={{
          backgroundColor: p ? p.solid : "var(--brand-solid, #1b2130)",
          color: p ? p.onSolid : "var(--brand-on-solid, #ffffff)",
          ...style,
        }}
        className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold transition duration-150 hover:brightness-95 active:scale-[0.98] disabled:opacity-50 sm:text-[13px] ${className}`}
        {...rest}
      />
    )
  }

  if (variant === "bili") {
    return (
      <button
        type={type}
        style={style}
        className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#fb7299] px-4 py-1.5 text-xs font-extrabold text-white transition duration-150 hover:bg-[#ea5b86] active:scale-[0.98] disabled:opacity-50 sm:text-[13px] ${className}`}
        {...rest}
      />
    )
  }

  if (variant === "bili-compact") {
    return (
      <button
        type={type}
        style={style}
        className={`inline-flex min-h-[30px] shrink-0 items-center justify-center gap-1 rounded-full border border-[#f9b8cb] bg-[#fff0f5] px-2.5 py-1 text-xs font-bold text-[#c83a65] transition duration-150 hover:bg-[#ffe1eb] active:scale-[0.98] disabled:opacity-50 ${className}`}
        {...rest}
      />
    )
  }

  if (variant === "ghost") {
    return (
      <button
        type={type}
        style={style}
        className={`inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-[#55607a] transition duration-150 hover:bg-[#eef2f9] hover:text-[#1b2130] active:scale-[0.98] disabled:opacity-50 sm:text-[13px] ${className}`}
        {...rest}
      />
    )
  }

  return (
    <button
      type={type}
      style={style}
      className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[#d7dfee] bg-white px-3.5 py-1.5 text-xs font-bold text-[#1b2130] transition duration-150 hover:border-[var(--brand-solid,#1b2130)] active:scale-[0.98] disabled:opacity-50 sm:text-[13px] ${className}`}
      {...rest}
    />
  )
}

/** Unified 44px search input with brand focus ring (DESIGN.md §5.5) */
export function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel = "搜索",
  variant = "canvas",
  className = "",
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  ariaLabel?: string
  variant?: "canvas" | "banner"
  className?: string
}) {
  const isBanner = variant === "banner"
  return (
    <label
      className={`flex h-11 min-w-0 items-center gap-2.5 bg-white px-4 text-[#1b2130] transition focus-within:ring-2 focus-within:ring-[var(--brand-solid,#1b2130)] ${
        isBanner
          ? "rounded-full shadow-sm"
          : "rounded-[14px] border-[1.5px] border-[#d7dfee] focus-within:border-[var(--brand-solid,#1b2130)]"
      } ${className}`}
    >
      <Search size={16} className="shrink-0 text-[#7a86a1]" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        aria-label={ariaLabel}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-sm font-medium text-[#1b2130] outline-none placeholder:text-[#7a86a1]"
      />
    </label>
  )
}

export interface FilterSelectOption<T extends string = string> {
  value: T
  label: string
  disabled?: boolean
}

export interface FilterSelectProps<T extends string = string> {
  value: T
  options: ReadonlyArray<FilterSelectOption<T>>
  onValueChange: (value: T) => void
  ariaLabel: string
  brand?: BrandThemeKey
  prefixLabel?: string
  disabled?: boolean
  highlightNonDefault?: boolean
  className?: string
}

/**
 * Accessible Pop Stage Flat popover listbox (DESIGN.md §5.5).
 * Full WAI-ARIA keyboard model: ArrowUp/ArrowDown/Home/End navigation, Enter/Space selection,
 * Escape & Tab dismissal, and automatic focus restoration to the trigger button.
 */
export function FilterSelect<T extends string = string>({
  value,
  options,
  onValueChange,
  ariaLabel,
  brand,
  prefixLabel,
  disabled = false,
  highlightNonDefault = true,
  className = "",
}: FilterSelectProps<T>) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLLIElement | null>>([])
  const listboxId = useId()

  const selectedIndex = Math.max(
    0,
    options.findIndex(o => o.value === value),
  )
  const activeOption = options[selectedIndex] ?? options[0]
  const isFiltered = highlightNonDefault && options.length > 0 && value !== options[0].value

  const p = brand ? getBrandPalette(brand) : null
  const solid = p ? p.solid : "var(--brand-solid, #1b2130)"
  const tint = p ? p.tint : "var(--brand-tint, #eef2f9)"
  const onTint = p ? p.onTint : "var(--brand-on-tint, #1b2130)"

  function findNextEnabled(start: number, step: 1 | -1): number {
    if (!options.length) return -1
    for (let i = 0; i < options.length; i++) {
      const idx = (start + step * i + options.length) % options.length
      if (!options[idx].disabled) return idx
    }
    return -1
  }

  function closeMenu(restoreFocus: boolean) {
    setOpen(false)
    setActiveIndex(-1)
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus())
    }
  }

  function openMenu(initialIndex?: number) {
    if (disabled || !options.length) return
    const target =
      initialIndex != null
        ? findNextEnabled(initialIndex, 1)
        : options[selectedIndex]?.disabled
          ? findNextEnabled(0, 1)
          : selectedIndex
    setOpen(true)
    setActiveIndex(target)
  }

  useEffect(() => {
    if (!open || activeIndex < 0) return
    optionRefs.current[activeIndex]?.focus()
  }, [open, activeIndex])

  useEffect(() => {
    if (!open) return
    function onDocPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closeMenu(false)
      }
    }
    document.addEventListener("mousedown", onDocPointerDown)
    return () => document.removeEventListener("mousedown", onDocPointerDown)
  }, [open])

  function commitOption(opt: FilterSelectOption<T>) {
    if (opt.disabled) return
    closeMenu(true)
    if (opt.value !== value) onValueChange(opt.value)
  }

  function onTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      openMenu(selectedIndex)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      openMenu(selectedIndex)
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      if (open) closeMenu(true)
      else openMenu()
    }
  }

  function onListKeyDown(e: ReactKeyboardEvent<HTMLUListElement>) {
    if (e.key === "Escape") {
      e.preventDefault()
      closeMenu(true)
    } else if (e.key === "Tab") {
      closeMenu(false)
    } else if (e.key === "ArrowDown") {
      e.preventDefault()
      const next = findNextEnabled((activeIndex < 0 ? selectedIndex : activeIndex) + 1, 1)
      if (next >= 0) setActiveIndex(next)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      const prev = findNextEnabled((activeIndex < 0 ? selectedIndex : activeIndex) - 1, -1)
      if (prev >= 0) setActiveIndex(prev)
    } else if (e.key === "Home") {
      e.preventDefault()
      const first = findNextEnabled(0, 1)
      if (first >= 0) setActiveIndex(first)
    } else if (e.key === "End") {
      e.preventDefault()
      const last = findNextEnabled(options.length - 1, -1)
      if (last >= 0) setActiveIndex(last)
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      const current = options[activeIndex]
      if (current && !current.disabled) commitOption(current)
    }
  }

  return (
    <div
      ref={containerRef}
      onBlur={e => {
        if (open && !containerRef.current?.contains(e.relatedTarget as Node | null)) {
          closeMenu(false)
        }
      }}
      className={`relative inline-flex ${className}`}
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={`${ariaLabel}：${activeOption?.label ?? ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => (open ? closeMenu(true) : openMenu())}
        onKeyDown={onTriggerKeyDown}
        style={
          open || isFiltered
            ? { backgroundColor: tint, color: onTint, borderColor: solid }
            : { backgroundColor: "#ffffff", color: "#1b2130", borderColor: "#d7dfee" }
        }
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border-[1.5px] pr-3 pl-3.5 text-xs font-bold transition duration-150 hover:border-[var(--brand-solid,#1b2130)] active:scale-[0.98] disabled:opacity-50 sm:h-[42px] sm:text-[13px]"
      >
        {prefixLabel && <span className="font-semibold opacity-65">{prefixLabel}</span>}
        <span className="whitespace-nowrap">{activeOption?.label}</span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`shrink-0 opacity-75 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          onKeyDown={onListKeyDown}
          className="absolute top-[calc(100%+6px)] left-0 z-50 min-w-[164px] rounded-[16px] border border-[#e6ecf6] bg-white p-1.5 shadow-[0_16px_32px_-12px_rgba(27,33,48,0.22)]"
        >
          {options.map((opt, idx) => {
            const selected = opt.value === value
            const focused = idx === activeIndex
            return (
              <li
                key={opt.value}
                ref={el => {
                  optionRefs.current[idx] = el
                }}
                role="option"
                aria-selected={selected}
                aria-disabled={opt.disabled || undefined}
                tabIndex={opt.disabled ? undefined : focused ? 0 : -1}
                onMouseEnter={() => {
                  if (!opt.disabled) setActiveIndex(idx)
                }}
                onClick={() => commitOption(opt)}
                style={selected ? { backgroundColor: tint, color: onTint } : undefined}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 py-2 text-left text-xs font-bold whitespace-nowrap outline-none transition sm:text-[13px] ${
                  opt.disabled
                    ? "cursor-not-allowed opacity-40"
                    : selected
                      ? "focus-visible:ring-2 focus-visible:ring-[var(--brand-solid,#1b2130)]"
                      : "text-[#1b2130] hover:bg-[#f4f6fb] focus-visible:bg-[#f4f6fb] focus-visible:ring-2 focus-visible:ring-[var(--brand-solid,#1b2130)]"
                }`}
              >
                <span>{opt.label}</span>
                {selected && <Check size={14} strokeWidth={2.75} className="shrink-0" aria-hidden="true" />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Clickable pill switch replacing raw browser checkboxes (DESIGN.md §5.5) */
export function FilterSwitchPill({
  checked,
  onChange,
  children,
  brand,
  compact = false,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  children: ReactNode
  brand?: BrandThemeKey
  compact?: boolean
}) {
  const p = brand ? getBrandPalette(brand) : null
  const solid = p ? p.solid : "var(--brand-solid, #1b2130)"
  const onSolid = p ? p.onSolid : "var(--brand-on-solid, #ffffff)"
  const tint = p ? p.tint : "var(--brand-tint, #eef2f9)"
  const onTint = p ? p.onTint : "var(--brand-on-tint, #1b2130)"

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      style={
        checked
          ? { backgroundColor: tint, color: onTint, borderColor: solid }
          : { backgroundColor: "#ffffff", color: "#55607a", borderColor: "#d7dfee" }
      }
      className={`inline-flex shrink-0 items-center gap-2 rounded-full border-[1.5px] font-bold transition duration-150 active:scale-[0.98] ${
        compact ? "min-h-[34px] px-3 text-xs" : "h-11 px-3.5 text-xs sm:h-[42px] sm:text-[13px]"
      }`}
    >
      <span
        aria-hidden="true"
        style={
          checked
            ? { backgroundColor: solid, borderColor: solid, color: onSolid }
            : { borderColor: "#d7dfee" }
        }
        className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2"
      >
        {checked && <Check size={11} strokeWidth={3} />}
      </span>
      <span className="whitespace-nowrap">{children}</span>
    </button>
  )
}

/** Single-layer segmented control (Shelf/List, Grouped/Timeline, etc.) */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  brand,
}: {
  value: T
  options: Array<{ value: T; label: ReactNode; ariaLabel?: string }>
  onChange: (value: T) => void
  brand?: BrandThemeKey
}) {
  const p = brand ? getBrandPalette(brand) : null
  const solid = p ? p.solid : "var(--brand-solid, #1b2130)"
  const onSolid = p ? p.onSolid : "var(--brand-on-solid, #ffffff)"

  return (
    <div className="inline-flex shrink-0 items-center gap-1 rounded-[14px] bg-[#eef2f9] p-1">
      {options.map(opt => {
        const active = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            aria-label={opt.ariaLabel}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            style={active ? { backgroundColor: solid, color: onSolid } : undefined}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[10px] px-3 text-xs font-bold whitespace-nowrap transition duration-150 sm:text-[13px] ${
              active ? "shadow-xs" : "text-[#55607a] hover:text-[#1b2130]"
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

/** Direct-on-canvas series header (DESIGN.md §4 & §5: zero card wrapper) */
export function SeriesSectionHeader({
  badge,
  title,
  count,
  brand,
}: {
  badge?: ReactNode
  title: string
  count: number
  brand?: BrandThemeKey
}) {
  const p = getBrandPalette(brand)
  return (
    <div className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 sm:mb-3.5 sm:flex-nowrap sm:gap-2.5">
      {badge ?? (
        <span
          style={{ backgroundColor: p.solid }}
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          aria-hidden="true"
        />
      )}
      <h3 className="font-display min-w-0 text-sm leading-snug font-black tracking-tight text-[#1b2130] sm:text-[15px]">
        {title}
      </h3>
      <span className="font-mono-data shrink-0 text-xs font-bold text-[#7a86a1]">{count}</span>
      <span className="hidden h-px flex-1 bg-[#e6ecf6] sm:block" aria-hidden="true" />
    </div>
  )
}

/** Creator / artist chip using active brand tint or clean inline typography */
export function CreditChip({
  children,
  leading,
  brand,
  muted = false,
  variant = "pill",
  href,
  onClick,
}: {
  children: ReactNode
  leading?: ReactNode
  brand?: BrandThemeKey
  muted?: boolean
  variant?: "pill" | "inline"
  href?: string
  onClick?: (e: React.MouseEvent<HTMLElement>) => void
}) {
  const p = brand ? getBrandPalette(brand) : null
  const tint = p ? p.tint : "var(--brand-tint, #eef2f9)"
  const onTint = p ? p.onTint : "var(--brand-on-tint, #1b2130)"

  const interactive = Boolean(href || onClick)
  let cls: string
  let style: CSSProperties | undefined

  if (variant === "inline") {
    const base = "inline-flex items-center gap-1 rounded-[6px] text-xs leading-snug transition duration-150"
    if (muted) {
      cls = `${base} font-medium text-[#55607a]`
    } else if (interactive) {
      cls = `${base} px-1 -mx-1 py-0.5 font-semibold hover:bg-[var(--chip-tint)] hover:underline`
      style = { color: onTint, "--chip-tint": tint } as CSSProperties
    } else {
      cls = `${base} font-semibold text-[#1b2130]`
    }
  } else {
    const padCls = leading ? "gap-1.5 py-0.5 pr-2.5 pl-1" : "px-2.5 py-1"
    cls = muted
      ? `inline-flex items-center rounded-full bg-[#eef2f9] text-xs font-semibold text-[#55607a] ${padCls}`
      : `inline-flex items-center rounded-full text-xs font-bold transition duration-150 hover:brightness-95 active:scale-[0.98] ${padCls}`
    style = muted ? undefined : { backgroundColor: tint, color: onTint }
  }

  const content = (
    <>
      {leading}
      <span>{children}</span>
    </>
  )

  if (href) {
    return (
      <a href={href} onClick={onClick} style={style} className={cls}>
        {content}
      </a>
    )
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} style={style} className={cls}>
        {content}
      </button>
    )
  }
  return (
    <span style={style} className={cls}>
      {content}
    </span>
  )
}

/** Structural skeleton matching Pop Stage Flat layout (DESIGN.md §5.8) */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="载入中" className="space-y-6">
      <div className="ds-skeleton h-28 w-full rounded-[24px]" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="ds-skeleton h-[72px] rounded-[16px]" />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="ds-skeleton aspect-square rounded-[12px]" />
        ))}
      </div>
    </div>
  )
}

/** Clean zero-emoji empty state (DESIGN.md §5.8) */
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-[20px] border border-dashed border-[#d7dfee] bg-white/80 px-6 py-12 text-center">
      <p className="font-display text-base font-extrabold text-[#1b2130]">{title}</p>
      {description && <p className="mt-1.5 text-sm text-[#55607a]">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

/** High-contrast inline error bar (DESIGN.md §5.8) */
export function ErrorNotice({
  message,
  onRetry,
  retryLabel = "重新加载",
}: {
  message: string
  onRetry?: () => void
  retryLabel?: string
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-r-[14px] border-l-4 border-[#d92d50] bg-[#fff0f3] px-4 py-3.5 text-sm font-bold text-[#9b1234]"
    >
      <span>{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-[34px] items-center rounded-full bg-[#d92d50] px-4 text-xs font-extrabold text-white transition hover:brightness-95 active:scale-[0.98]"
        >
          {retryLabel}
        </button>
      )}
    </div>
  )
}
