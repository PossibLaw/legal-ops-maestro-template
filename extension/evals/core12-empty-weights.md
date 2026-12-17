# E-CORE12-3 — Empty / malformed weights don't crash the tooltip

## Status: PENDING

## Given
- Onboarding completed
- A button row exists in `chrome.storage.local["lom:v1"]` with corrupted
  weights — manually set via DevTools:
  - Variant A: `cloc_weights = {}` (empty object)
  - Variant B: `cloc_weights = null`
  - Variant C: `cloc_weights = undefined` (key missing)

## When
- User opens the popup (with the corrupted button visible in `state.work_buttons`)

## Then
- Popup renders all buttons including the corrupted one
- The corrupted button has NO `title=` attribute (because `formatBlend()`
  returned `""` and the popup code skips `el.title` when blend is empty)
- Hovering the corrupted button shows no tooltip (browser default — no error)
- Console has zero thrown errors
- Other buttons' tooltips work normally

## Variant — null weights
- `formatBlend(null)` returns `""` (covered by the `weights || {}` fallback)

## Variant — non-numeric values
- `cloc_weights = { 1: "abc" }` → `Number("abc") = NaN`, filter `pct > 0` is
  false for NaN, so the entry is omitted. `formatBlend()` returns `""`.

## Receipt template
- timestamp: `<ISO>`
- variant: <A|B|C>
- popup_renders_all_buttons: <YES|NO>
- corrupted_button_has_title_attr: <YES|NO> (expect NO)
- console_errors: `<list>` (expect empty)
- other_buttons_tooltips_intact: <YES|NO>
- pass: <YES|NO>
