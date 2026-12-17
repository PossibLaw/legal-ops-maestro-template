# E-CORE12-1 — Hover a popup button shows the Core 12 blend

## Status: PENDING

## Given
- Extension is loaded as unpacked from `extension/`
- Onboarding completed with the `legal_department_ops` template
- The popup contains the "Reporting / Analytics" button with weights
  `{ 1: 70, 2: 20, 10: 10 }`

## When
- User opens the popup (extension icon click or `Cmd/Ctrl+Shift+L`)
- User mouses over the "Reporting / Analytics" button and waits for the
  browser's native tooltip delay (~600ms)

## Then
- The browser displays a native tooltip with text exactly:
  `Credits: BI 70% · Finance 20% · Strategy 10%`
- DOM inspection of the button element shows
  `title="Credits: BI 70% · Finance 20% · Strategy 10%"`
- No console errors

## Variation — different button blend
- Hover "Vendor Management" (weights `{ 3: 70, 2: 20, 9: 10 }`) →
  tooltip: `Credits: Vendors 70% · Finance 20% · Service Delivery 10%`

## Receipt template
- timestamp: `<ISO>`
- popup_button_label: `Reporting / Analytics`
- DOM_title_attr: `<copied verbatim>`
- expected: `Credits: BI 70% · Finance 20% · Strategy 10%`
- match: <YES|NO>
- console_errors: `<list>`
- pass: <YES|NO>
