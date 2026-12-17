# E-CORE12-2 — Add a Core 12 category button via Settings, track against it

## Status: PENDING

## Given
- Onboarding completed with the `legal_department_ops` template (8 buttons)
- Settings page is open (Settings → Work buttons section)

## When
1. User clicks `+ Add Core 12 category`
2. Modal opens showing 12 tiles (one per Core 12 category, with hex color swatch)
3. User clicks the "Information Governance" tile (Core 4)

## Then (immediate)
- Modal closes
- Toast shows `Added "Information Governance"`
- `state.work_buttons` (in `chrome.storage.local["lom:v1"]`) now has 9 entries
- The 9th entry has:
  - `label = "Information Governance"`
  - `cloc_weights = { 4: 100 }`
  - `color_token = "violet"` (per CORE12_COLOR_TOKEN map)
  - `sort_order = 8`
- Buttons editor list re-renders showing the new button at the bottom

## Then (popup verification)
- Open the popup → 9 buttons render
- Hover the "Information Governance" button → native tooltip shows
  `Credits: Info Gov 100%`

## Then (tracking parity)
- Click "Information Governance" → timer starts
- Wait 30 seconds, click again → timer stops, entry logged
- Open Dashboard → Core 12 #4 (Info Gov) shows 30s of credit (no other category gets any)
- Total tracked seconds increases by exactly 30s

## Receipt template
- timestamp: `<ISO>`
- pre_button_count: 8
- post_button_count: 9
- new_button_label: `Information Governance`
- new_button_cloc_weights: `{4: 100}`
- new_button_color_token: `violet`
- popup_tooltip_text: `Credits: Info Gov 100%`
- tracked_seconds_against_button: 30
- dashboard_core12_cat4_seconds_delta: 30
- dashboard_other_categories_delta: 0
- pass: <YES|NO>
