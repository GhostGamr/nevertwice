---
name: NeverTwice support desk
description: Design language and interface review for the Acme Pay operator workspace.
colors:
  primary: "#456260"
  text: "#293637"
  secondary: "#536263"
  canvas: "#ffffff"
  column: "#eef1ef"
  border: "#d6ddda"
  selection: "#e4ece9"
rounded:
  control: "6px"
  card: "8px"
spacing:
  unit: "4px"
  inside-card: "12px"
---

## Overview

A support operator needs to find a merchant’s ticket, identify its state and decide whether to intervene. The original OpenBoard treatment provides the right working model with four lanes, a list and a side inspector. Its lavender frame, small headings and uniform metadata chips give navigation and ticket details similar emphasis. The Jira-inspired treatment puts the issue subject first and reserves the muted teal for the next action and current selection.

The review covers the React inbox, inspector, review queue, knowledge gaps and proof dashboard. The existing implementation uses CSS custom properties, Tailwind’s reset, Lucide icons and Recharts. The README, architecture notes and demo script describe the workflows. The baseline had no separate interface style guide.

| Priority | Evidence in the original interface | Change |
| --- | --- | --- |
| High · accessibility | The mobile sidebar used a scrim while the board remained keyboard accessible behind it. | Open navigation as a native modal on narrow screens and restore focus to its trigger. |
| High · input | Card ranking required dragging or a keyboard shortcut. | Add single-click move-up and move-down actions alongside drag and keyboard ranking. |
| Medium · layout | Ticket search and merchant choices disappeared into the mobile sidebar. | Keep search in the global header and both board filters beside the results. |
| Medium · type and hierarchy | The page title and toolbar controls were 14px or smaller. Issue IDs preceded subjects and all metadata used outlined chips. | Give each page one prominent heading, lead cards with the subject and group identity and ownership in the footer. |
| Medium · color | The frame supplied most of the screen’s color. Escalated cards used the same chip treatment as the merchant. | Use neutral working surfaces and label exceptions with an amber treatment. |
| Low · copy and motion | Empty columns repeated “No tickets.” Panels appeared immediately and the chart library supplied its own animation. | Explain what belongs in an empty lane. Give deliberate panel openings short motion and keep measurements steady. |

## Colors

Use white for the working area, cool gray for lanes and muted teal for the primary action, current navigation item and focused control. Queued is slate, processing teal, attention amber and resolved green. Pair each state with text and an icon. Dark mode uses charcoal surfaces, light text and lighter semantic accents.

## Typography

Use the existing Inter and system sans stack throughout. The page title anchors the workspace. Ticket subjects are 14px and semibold, metadata 12px. Keep the real ticket key visible and searchable. Use tabular figures for counts and measurements.

## Layout

The global header owns ticket search, creation and appearance. The sidebar identifies the workspace and links to its four destinations. On the inbox, the view selector sits directly above the filters and lanes. On compact screens, navigation opens on demand and the board scrolls horizontally. The list offers a vertical reading order for the same results.

## Elevation & Depth

Cards use a quiet outline on gray lanes. Keep the workspace flat. Use stronger depth for a modal that owns focus and a dividing line for the docked inspector.

## Components

- **Issue card.** Read the subject, merchant and exception first, then the ticket key and assigned specialist. Group cards using the backend state. Within a lane, ordering changes local priority. Between lanes, a move persists the new operator status and records the change in ticket history.
- **Inspector.** Details carries the description, evidence and reply actions. History carries the live trace. Keep board context visible where the viewport allows it.
- **Motion.** Use short pointer feedback and a directional entrance for the inspector. Keyboard navigation, search results, charts and live measurements update immediately. Reduced motion removes spatial movement.

## Verification

The production build passed TypeScript checking and Vite bundling. A local Chromium session exercised both ticket layouts, filtering, empty search results, ranking by click and keyboard, the inspector’s History tab, and navigation to review, knowledge gaps and proof. The session opened and dismissed the creation and simulation dialogs without submitting a ticket.

At 320 CSS pixels the document fit the viewport and the Kanban lanes scrolled inside the board. Escape restored focus to the navigation trigger. With reduced motion enabled, Chromium reported no entrance animation on the dialog. Visual inspection covered the populated desktop board in both themes and the narrow light layout. Screen reader output and physical touch gestures were outside this check.
