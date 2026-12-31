---
name: ResolveAI
description: Midnight Intelligence — a dark public face and a bright review inbox
colors:
  primary: "#4f46e5"
  primary-fill: "#4f46e5"
  primary-hover: "#4338ca"
  primary-active: "#3730a3"
  primary-light: "#eef2ff"
  primary-subtle: "#f5f3ff"
  violet: "#8b5cf6"
  cyan: "#06b6d4"
  success: "#10b981"
  success-bg: "#ecfdf5"
  warning: "#f59e0b"
  warning-bg: "#fffbeb"
  danger: "#ef4444"
  danger-bg: "#fef2f2"
  info: "#0ea5e9"
  info-bg: "#f0f9ff"
  app-bg: "#f8fafc"
  surface: "#ffffff"
  surface-secondary: "#f1f5f9"
  border: "#e2e8f0"
  border-strong: "#cbd5e1"
  text: "#0f172a"
  text-secondary: "#475569"
  text-muted: "#475569"
  ai: "#4f46e5"
  ai-bg: "#eef2ff"
  ai-border: "#c7d2fe"
  ai-accent: "#818cf8"
  marketing-bg: "#0b0f1a"
  marketing-surface: "#111827"
  marketing-elevated: "#1f2937"
  marketing-border: "#293449"
  marketing-text: "#f8fafc"
  marketing-muted: "#94a3b8"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.04em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.primary-fill}"
    textColor: "{colors.surface}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.primary-active}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.xl}"
    padding: "16px"
---

# Design System: ResolveAI

## Overview

**Creative North Star: "Midnight Intelligence"**

ResolveAI has two rooms. The public landing and the left half of sign-in sit on midnight navy, with indigo as the only live accent. The working product — chat, inbox, knowledge, evals, learning — is a bright, calm review desk. The contrast is intentional: marketing can feel nocturnal; the inbox has to stay readable for long shifts.

The system is operational, not decorative. Indigo marks the next action and AI-related surfaces. Status uses green, amber, and red with a label, never color alone. Density is compact in the inbox and more open on dashboards.

**Key Characteristics:**
- Midnight landing (`#0b0f1a`) against a bright workspace (`#f8fafc`)
- One indigo action color, used for primary buttons, selection, and AI surfaces
- Inter for UI, JetBrains Mono only for measurements and identifiers
- Flat cards with a 1px border; shadow is a quiet lift, not a glow
- Human-review controls stay visible: approve, edit, reject, retry, manual reply

## Colors

Indigo on slate. Dark rooms use navy surfaces; work rooms use white cards on a cool gray canvas.

### Primary
- **Review Indigo** (`#4f46e5`): brand mark, selected rows, AI labels, focus rings, and filled buttons. White labels on this fill clear WCAG AA.
- **Pressed Indigo** (`#4338ca`): hover and active button state.

### Secondary
- **Signal Violet** (`#8b5cf6`): rare supporting accent on the landing, never a second CTA color.
- **Meter Cyan** (`#06b6d4`): sequence numbers and live telemetry, not body text.

### Tertiary
- **Grounded Green** (`#10b981`): success, live, indexed.
- **Hold Amber** (`#f59e0b`): needs-human and warning.
- **Stop Red** (`#ef4444`): reject, insufficient knowledge, errors.

### Neutral
- **Midnight** (`#0b0f1a`): landing and auth brand panel.
- **Night Surface** (`#111827`) and **Night Raised** (`#1f2937`): landing cards.
- **Canvas** (`#f8fafc`): app background.
- **Paper** (`#ffffff`): cards, sidebar, thread.
- **Ink** (`#0f172a`): primary text.
- **Slate** (`#475569`): secondary text on white and gray.
- **Quiet Slate** (`#475569`): muted labels that still meet contrast on white and tinted surfaces.
- **Night Mute** (`#94a3b8`): secondary text on midnight only.

### Named Rules
**The Two Rooms Rule.** Landing and auth brand panels stay midnight. The inbox, chat, and agent tools stay bright. Do not paint the working product dark to match the landing.

**The One Action Rule.** Filled indigo is reserved for the next step. Secondary actions stay outlined or quiet.

## Typography

**Display Font:** Inter (with ui-sans-serif, system-ui)
**Body Font:** Inter (with ui-sans-serif, system-ui)
**Label/Mono Font:** JetBrains Mono for ids, chunk keys, and measured values

**Character:** Neutral, compact, and readable. Hierarchy comes from size and weight, not gradient fills or tracked-out kickers.

### Hierarchy
- **Display** (600, 48–56px, 1.05): landing headline only.
- **Headline** (600, 24–30px, 1.2): page titles.
- **Title** (600, 16–18px, 1.4): card and thread titles.
- **Body** (400, 14px, 1.5): conversation, forms, dashboard copy. Keep measure near 65–75ch on marketing pages.
- **Label** (600, 12px, 1.3): table headers, badges, helper text. Functional UI text stays at least 11px.

### Named Rules
**The Solid Headline Rule.** Headlines use solid ink or midnight text. Emphasis is weight, not gradient text.

## Layout

Marketing content sits in a 72rem column with 20px side padding. The agent shell is a 240px sidebar plus a fluid main pane. Inbox is three columns from 1280px: queue, thread, sources. Below 1024px the queue and thread swap; sources open as a sheet. Customer chat is list + thread from 768px.

Spacing rhythm is 8 / 16 / 24. Page padding is 16px on small screens and 24px from `sm`.

## Elevation & Depth

Depth is mostly tonal: canvas, paper, selected indigo wash. Shadows are small and offset.

### Shadow Vocabulary
- **Hairline lift** (`0 1px 2px rgba(15, 23, 42, 0.05)`): buttons, quiet cards.
- **Card lift** (`0 1px 2px rgba(15, 23, 42, 0.04), 0 10px 28px rgba(15, 23, 42, 0.05)`): overlays and health card.

### Named Rules
**The Flat Desk Rule.** Inbox surfaces stay flat. A shadow appears for overlays, not for every card.

## Shapes

Corners are gently rounded: 6px on buttons, 8px on inputs, 12px on inner panels, 16px on page cards. Borders are 1px slate. Pills are reserved for status, citations, and unread counts.

## Components

### Buttons
- **Shape:** compact rounded rectangle (6px).
- **Primary:** Action Indigo fill, white label, 44px height on main actions.
- **Hover / Focus:** darker indigo; 2px indigo focus ring with 2px offset.
- **Secondary:** white fill, 1px border, ink label.

### Chips
- **Style:** pill, 11–12px semibold, tinted background plus a text label.
- **State:** selected filters fill indigo; status chips keep Open / Resolved / Live wording.

### Cards / Containers
- **Corner Style:** 16px page cards, 12px inner panels.
- **Background:** white on canvas; night surface on landing.
- **Shadow Strategy:** hairline lift or none.
- **Border:** 1px `#e2e8f0` or midnight `#293449`.
- **Internal Padding:** 16–20px.

### Inputs / Fields
- **Style:** 44px height, 8px radius, 1px border, white or canvas fill.
- **Focus:** indigo border, white fill, visible focus ring.
- **Error / Disabled:** danger wash with a text message; disabled opacity 0.5–0.6.

### Navigation
- Landing: sticky midnight header, text links, Sign in.
- Agent: 240px white sidebar, grouped labels, selected row in indigo wash.
- Mobile agent: top bar with menu; inbox queue and thread are separate panes.

### AI Draft Card
The signature review surface. It shows generate/retry, confidence, grounding, citations, and approve / edit / reject. Unavailable and rate-limit states keep manual reply possible and say what to do next.

## Do's and Don'ts

### Do:
- **Do** keep Midnight Intelligence as a dark landing and a bright workspace.
- **Do** use Action Indigo (`#4f46e5`) for filled buttons with white labels.
- **Do** keep 44px targets on primary actions and visible `:focus-visible` rings.
- **Do** label status with words: Open, Grounded, AI draft unavailable, Too many requests.
- **Do** let long subjects, citations, and table rows wrap or scroll inside their pane.

### Don't:
- **Don't** use gradient text, spotlight glows, or tracked uppercase kickers above headings.
- **Don't** rely on color alone for grounding, errors, or unread state.
- **Don't** hide Generate AI Draft, Retry, or manual reply behind hover.
- **Don't** introduce a second accent for primary actions.
- **Don't** drop functional text below 11px.
