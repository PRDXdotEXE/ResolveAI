---
name: ResolveAI
description: Clear Review — one light room, one accent, and a next step on every screen
colors:
  primary: "#1d4e89"
  primary-fill: "#1d4e89"
  primary-hover: "#163a66"
  primary-active: "#122e52"
  primary-light: "#e8eef5"
  primary-subtle: "#f3f6fa"
  success: "#1f7a4d"
  success-bg: "#eef7f1"
  warning: "#9a6700"
  warning-bg: "#fbf6ea"
  danger: "#b42318"
  danger-bg: "#fdf2f1"
  app-bg: "#f6f5f2"
  surface: "#ffffff"
  surface-secondary: "#eeede8"
  border: "#e3e1da"
  border-strong: "#cfcbc2"
  text: "#1c1b19"
  text-secondary: "#4f4c46"
  text-muted: "#4f4c46"
  ai: "#1d4e89"
  ai-bg: "#e8eef5"
  ai-border: "#c5d4e6"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: 1.1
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
    backgroundColor: "{colors.primary-hover}"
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
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: ResolveAI

## Overview

**Creative North Star: "Clear Review"**

ResolveAI is one light room. Landing, sign-in, chat, and the agent desk share the same paper ground, ink type, and a single blue accent. A first-time visitor should know what the screen is for and what to do next without learning a second visual language.

The system is operational. Blue marks the next action. Status uses green, amber, and red with a word, never color alone. Copy stays short and names the job: try the demo, review a draft, check the sources, approve and send.

**Key Characteristics:**
- One warm-paper canvas (`#f6f5f2`) for every screen
- One blue action color (`#1d4e89`) for the next step
- Inter for UI, JetBrains Mono only for measurements and identifiers
- Space and type do more work than cards, badges, and borders
- Human-review controls stay visible: generate, approve and send, edit, reject, retry, manual reply

## Colors

Ink on warm paper. Blue is the only accent.

### Primary
- **Review Blue** (`#1d4e89`): filled buttons, selected rows, focus rings, and AI surfaces. White labels on this fill clear WCAG AA.
- **Pressed Blue** (`#163a66`): hover and active button state.

### Tertiary
- **Ready Green** (`#1f7a4d`): success, connected, ready to search.
- **Hold Amber** (`#9a6700`): waiting for review and warnings.
- **Stop Red** (`#b42318`): reject, missing sources, errors.

### Neutral
- **Paper** (`#f6f5f2`): app and landing background.
- **Sheet** (`#ffffff`): sidebar, thread, forms.
- **Ink** (`#1c1b19`): primary text.
- **Quiet Ink** (`#4f4c46`): secondary text that still meets contrast on paper and white.

### Named Rules
**The One Room Rule.** Landing, auth, and the working product share the same light system. Do not introduce a second marketing theme.

**The One Action Rule.** Filled blue is reserved for the next step. Secondary actions stay outlined or quiet.

## Typography

**Display Font:** Inter (with ui-sans-serif, system-ui)
**Body Font:** Inter (with ui-sans-serif, system-ui)
**Label/Mono Font:** JetBrains Mono for ids and measured values

**Character:** Plain, readable, and calm. Hierarchy comes from size, weight, and space.

### Hierarchy
- **Display** (600, 36–48px, 1.1): landing headline only.
- **Headline** (600, 24–30px, 1.2): page titles.
- **Title** (600, 16–18px, 1.4): section and thread titles.
- **Body** (400, 14–16px, 1.5): conversation, forms, dashboard copy. Keep measure near 65–75ch on the landing page.
- **Label** (600, 12px, 1.3): helper text and table headers. Functional UI text stays at least 12px.

### Named Rules
**The Solid Headline Rule.** Headlines use solid ink. Emphasis is weight, not gradient text.

## Layout

Landing and auth sit in a narrow reading column. The agent shell is a 240px sidebar plus a fluid main pane. Inbox is three columns from 1280px: queue, thread, sources. Below 1024px the queue and thread swap; sources open as a sheet. Customer chat is list + thread from 768px.

Spacing rhythm is 8 / 16 / 24. Page padding is 16px on small screens and 24px from `sm`.

## Elevation & Depth

Depth is mostly tonal: paper, sheet, selected blue wash. Shadows stay small.

### Shadow Vocabulary
- **Hairline lift** (`0 1px 2px rgba(28, 27, 25, 0.05)`): quiet cards.
- **Sheet lift** (`0 1px 2px rgba(28, 27, 25, 0.04), 0 8px 20px rgba(28, 27, 25, 0.04)`): overlays.

### Named Rules
**The Flat Desk Rule.** Inbox surfaces stay flat. A shadow appears for overlays, not for every group.

## Shapes

Corners stay modest: 6px on buttons, 8px on inputs, 12px on panels. Borders are 1px warm gray and used only when grouping needs a line. Pills are reserved for status and unread counts.

## Components

### Buttons
- **Shape:** compact rounded rectangle (6px).
- **Primary:** Review Blue fill, white label, 44px height on main actions.
- **Hover / Focus:** darker blue; 2px blue focus ring with 2px offset.
- **Secondary:** white fill, 1px border, ink label.

### Chips
- **Style:** short label, tinted background, a word for the state.
- **State:** selected filters fill blue; status chips keep Open / Resolved / Connected wording.

### Cards / Containers
- **Corner Style:** 12px panels.
- **Background:** white on paper.
- **Shadow Strategy:** none, or hairline lift.
- **Border:** 1px `#e3e1da` when a group needs an edge.
- **Internal Padding:** 16–20px.

### Inputs / Fields
- **Style:** 44px height, 8px radius, 1px border, white fill.
- **Focus:** blue border and visible focus ring.
- **Error / Disabled:** danger wash with a text message; disabled opacity 0.5–0.6.

### Navigation
- Landing: sticky paper header, one Try the demo action, Sign in.
- Agent: 240px white sidebar, short group labels, selected row in blue wash.
- Mobile agent: top bar with menu; inbox queue and thread are separate panes.
- Demo accounts keep View as Customer / View as Agent visible.

### AI Draft Card
The signature review surface. It shows generate or retry, confidence, whether the reply is based on the docs, sources, which model wrote it, and Approve and send / Edit / Reject. Unavailable and rate-limit states keep manual reply possible and say what to do next.

## Do's and Don'ts

### Do:
- **Do** keep one light room for landing, auth, and the workspace.
- **Do** use Review Blue (`#1d4e89`) for filled buttons with white labels.
- **Do** keep 44px targets on primary actions and visible `:focus-visible` rings.
- **Do** label status with words: Open, Based on your docs, AI draft unavailable, Too many requests.
- **Do** let long subjects, sources, and table rows wrap or scroll inside their pane.
- **Do** explain citations, model choice, learning, and evaluations in a few words on the screen that uses them.

### Don't:
- **Don't** use gradient text, spotlight glows, or tracked uppercase kickers above headings.
- **Do** keep the landing product preview: an interactive Stageshow walkthrough of the agent inbox, with the visitor driving generate, cite, edit, and approve.
- **Don't** rely on color alone for source quality, errors, or unread state.
- **Don't** hide Generate AI Draft, Retry, or manual reply behind hover.
- **Don't** introduce a second accent for primary actions.
- **Don't** drop functional text below 12px.
