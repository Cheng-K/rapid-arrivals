---
name: Rapid Arrivals
description: A roadside timetable panel for Klang Valley arrivals — sunlight-first paper, midnight ink, and stamped provenance plates.
colors:
  paper: "#f6f6f2"
  sheet: "#fcfcf8"
  ink: "#14212b"
  ink-muted: "#4e5a63"
  rule: "#cbcec6"
  rule-strong: "#8d968f"
  live: "#0b6b4b"
  scheduled: "#8a4b08"
  headway: "#24506e"
  focus: "#0f5f8f"
  placeholder: "#6a746f"
  skeleton: "#e1e3db"
typography:
  display:
    fontFamily: '"Overpass", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "2.6rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
  countdown:
    fontFamily: '"Overpass", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "1.55rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: '"Overpass", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "1.45rem"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: '"Overpass", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "1.05rem"
    fontWeight: 800
    lineHeight: 1.3
    letterSpacing: "0.06em"
  body:
    fontFamily: '"Overpass", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.4
  button:
    fontFamily: '"Overpass", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "0.78rem"
    fontWeight: 800
    lineHeight: 1.4
    letterSpacing: "0.05em"
  label:
    fontFamily: '"Overpass", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "0.625rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.1em"
  caption:
    fontFamily: '"Overpass", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "0.68rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.01em"
rounded:
  card: "14px"
  notice: "12px"
  input: "8px"
  button: "6px"
  control: "4px"
  plate: "2px"
spacing:
  micro: "4px"
  tight: "8px"
  row: "11px"
  stack: "14px"
  gutter: "clamp(14px, 4vw, 22px)"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: "8px 14px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: "8px 14px"
    height: "40px"
  button-quiet-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  text-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "6px 10px"
    height: "40px"
  header-search:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "6px 11px"
    height: "36px"
  link-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: "10px 16px"
    height: "44px"
  field-input:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.input}"
    padding: "9px 12px"
    height: "48px"
  stop-card:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "12px 14px 10px"
  route-block:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "4px 7px"
---

# Design System: Rapid Arrivals

## Overview

**Creative North Star: "The Stop Pole"**

The interface is a roadside timetable panel printed on sunlit paper, not a map or a dashboard. A rider at arm's length in equatorial daylight should read which stop, which route, how long, and whether the number is live without tapping or squinting. The world is built from a warm paper ground (#f6f6f2), midnight ink (#14212b), hairline rules, dotted leaders, heavy tabular numerals, and stamped provenance plates in the row margin. Everything sits flat on the page like ink on card stock.

The signature is the arrival row: a route-colour block, a destination, a dotted leader, a large countdown, and a stamped plate whose shape carries the provenance before its colour does — solid for live, dashed for scheduled, ticked rails for a headway window. Live answers are visibly a different kind of print from scheduled or headway answers, so a timetable never masquerades as a prediction. Route colours come from the feed and are contrast-checked before they print; anything illegible falls back to ink on paper.

Density is deliberate and glance-first: one centred column, a sticky masthead, and stacked cards with generous row rhythm. Type does the loud work: one lead countdown at 2.6rem, every other countdown at 1.55rem, uppercase stop headings, and small tracked labels. There is no dark mode, no imagery, no icon set, and no shadow.

**Key Characteristics:**
- Sunlight-first paper ground (#f6f6f2) with near-white sheet cards (#fcfcf8) and midnight ink text (#14212b).
- Shape-first provenance plates: solid = live, dashed = scheduled, ticked = headway; hue only reinforces.
- One loudest number per screen: the first row of the first pinned card at 2.6rem; all other countdowns at 1.55rem.
- One family — self-hosted Overpass 400–800 — with weight and scale doing all hierarchy.
- Flat printed panels: hairline rules, two heavy ink rules, dotted leaders, zero drop shadows.
- 4.5:1 contrast gate on feed-supplied route colours with an ink-on-paper fallback.

## Colors

A paper-first palette: one ink, two paper tones, two rule greys, three semantic provenance inks, and one focus blue. Colour is used to classify provenance, never to decorate.

### Primary
- **Midnight Ink** (#14212b): the single filled action colour and the text colour for everything that matters — body copy, stop headings, countdowns, the masthead rule, card header rules, filled buttons, selection background. Also the fallback background for route blocks that fail the contrast gate.
- **Paper** (#f6f6f2): the page ground, the masthead fill, the lockup of ink-on-paper actions (button labels, the live plate's text), and the fallback route-block text colour.

### Secondary
- **Signal Green** (#0b6b4b): the live provenance only — solid fill of the LIVE plate with paper text (6.02:1 on paper). Never used for buttons, links, or success toasts.
- **Timetable Amber** (#8a4b08): the scheduled provenance only — dashed border and text of the SCHEDULED plate on the sheet surface (6.61:1 on sheet). Never filled.
- **Headway Slate Blue** (#24506e): the headway provenance only — ticked rail and text of the EVERY n MIN plate (8.34:1 on sheet).

### Tertiary
- **Focus Azure** (#0f5f8f): the keyboard focus outline for every focusable element (3px solid, 2px offset; 6.35:1 on paper). It is also the input's focus outline and sits beside midnight ink, never replaces it.

### Neutral
- **Sheet** (#fcfcf8): the reading surface — stop cards, the search input fill, empty-state and notice panels. One half-step lighter than the paper ground so panels read as laid sheets, not cut-outs.
- **Muted Ink** (#4e5a63): secondary metadata only — "Updated …" lines, data ages, header date, footer copy, hints, back link (6.53:1 on paper). Never the answer itself.
- **Rule** (#cbcec6): hairline card outlines, row dividers, footer rule. Decorative separation only.
- **Rule Strong** (#8d968f): the slightly darker hairline — dotted leaders, input borders, quiet-button borders, dashed panel borders.
- **Placeholder Slate** (#6a746f): placeholder text inside the search input only.
- **Skeleton Mist** (#e1e3db): loading-bar fill only; pulses by opacity, never by colour.

### Named Rules
**The Shape-Before-Hue Rule.** Provenance is readable in greyscale: solid filled plate = live, dashed outline plate = scheduled, ticked rails = headway. Colour only reinforces the form; never communicate provenance by hue alone.

**The Contrasted Feed Colour Rule.** Route blocks print the feed's own route and text colours only when the pair clears 4.5:1; when that pair fails, midnight ink is tried on the feed's background colour, and only then does the block fall back to midnight ink on paper. Never lower the threshold to keep a route's brand colour.

**The Paper-First Rule.** The ground is paper and the reading surface is sheet; there is no dark scheme, no coloured card fill, no gradient. Answer text is ink; muted ink is reserved for ages, timestamps, and hints.

## Typography

**Display Font:** Overpass (self-hosted variable woff2, weight 400–800, latin + latin-ext, with system-ui, -apple-system, "Segoe UI", sans-serif fallback)
**Body Font:** Overpass (same family; there is no second face)
**Label/Mono Font:** none — labels are Overpass 800 uppercase tracked; numbers use tabular numerals

**Character:** A single signage-derived grotesque, set heavy for the answers and measured for the prose. Overpass carries the print-panel temperament on its own: 800 weight for numerals, uppercase headings and stamped labels; 600 for destinations and metadata; 500–600 for supporting sentences; 400 for base text. Hierarchy comes from scale and weight, never from a second family or italics.

### Hierarchy
- **Display** (800, 2.6rem, line-height 1, letter-spacing -0.03em): the lead countdown — the first row of the first pinned card only. Steps down to 2.25rem below 360px viewports.
- **Countdown** (800, 1.55rem, line-height 1, letter-spacing -0.02em): every other countdown in every card and on the stop-detail screen.
- **Headline** (800, 1.45rem screen title / 1.35rem empty-state title, line-height 1.15–1.2, letter-spacing -0.02em): screen titles ("Search stops") and the empty-home heading; notice titles sit at 1rem/800.
- **Title** (800, 1.05rem stop title / 0.82rem card title, uppercase, letter-spacing 0.06–0.07em, line-height 1.3): stop names on cards and the detail header. The brand lockup is 1.05rem/800 at -0.015em, lowercase.
- **Headway window** (800, 1.05rem, line-height 1.1, tabular): service spans such as "06:15–24:15" in headway rows — deliberately smaller than any countdown.
- **Last-known answer** (700, 0.82rem, line-height 1.2, tabular, muted ink): replaces the countdown or headway window once response data reaches 10 minutes of age; never uses the countdown type and never carries a timer role.
- **Body** (400, 1rem, line-height 1.4): base text; the empty-state body is 0.92rem/500 muted capped at 34ch; hints and notices run 0.82–0.88rem at 500–600.
- **Label** (800, 0.625rem, line-height 1, letter-spacing 0.1em, uppercase): provenance plate labels. Action labels sit slightly larger: 0.7–0.82rem, 800, 0.05–0.09em uppercase.
- **Caption** (600, 0.68–0.76rem, tabular): data ages, "Updated" timestamps, the header date, and stop codes (0.7rem, 0.05em tracking).

### Named Rules
**The Lead Countdown Rule.** Only the first row of the first pinned card gets the 2.6rem display countdown; every other countdown is 1.55rem, and headway windows step down again to 1.05rem. There is exactly one loudest number on the screen.

**The Tabular Numerals Rule.** Countdowns, headway windows, route numbers, data ages, stop codes, and the header date all set tabular numerals so a ticking digit never reflows its line.

**The Headway Is Not a Countdown Rule.** A headway row shows its service window at 1.05rem under a ticked plate and never borrows the countdown sizes or the LIVE green. Scheduled and headway answers are visibly a different kind of print from a live one.

**The Last-Known Rule.** Data age is measured from the response's `serverTime`, never fetch time, so a cached service-worker response cannot pass off stale data as fresh. From 10 minutes of age onward a row drops the countdown or headway window for "Last known N min ago" at 0.82rem/700 muted ink, replaces its provenance plate with the unfilled LAST KNOWN plate, and omits the timer role and duplicated row age.

## Layout

A single centred column, capped at `min(100%, 34rem)` and full viewport height, with fluid side gutters of `clamp(14px, 4vw, 22px)` and bottom padding that clears the safe-area inset. Desktop is the phone layout on a wider sheet of paper, never a grid or multi-column dashboard.

- **Masthead:** a sticky header strip with the lowercase brand on the left and the "KL · Fri 18 Dec" date plus the SEARCH action on the right, closed by a 2px midnight-ink rule. Top padding clears the safe-area inset. The brand and SEARCH target 36px minimum height.
- **Screen frame:** 14px top padding, 26px bottom padding, footer pushed to the bottom of the column behind a 1px hairline rule.
- **Home:** a vertical stack of stop cards with a 14px gap. Each card carries a header row (uppercase stop name, "Updated …" age, Unpin action), an 8px gap below it, and a 2px ink rule; arrival rows follow with 11px vertical padding, 10px column gap, and 1px hairline dividers (the last row has none).
- **Stop detail:** back link, title row with age and Pin/Unpin, then one sheet card holding the arrival rows with the first row as the lead.
- **Search:** screen title, a full-width 48px-minimum input, then results as hairline-divided rows with 12px vertical padding and a Pin/Unpin button on the right.
- **Spacing rhythm:** 4px micro gaps inside controls, 8px between meta items, 11px row rhythm, 14px stack and card gutters.
- **Breakpoints:** one narrow-viewport query at 359px and below — the lead countdown drops to 2.25rem and the row gap tightens to 8px. Everything else is fluid.

### Named Rules
**The One-Column Rule.** Every screen is one centred column capped at 34rem. Wider viewports get more paper around the column, not another column.

**The Sticky Masthead Rule.** The header strip stays pinned with its 2px ink rule; the stop name is the first thing that scrolls away.

## Elevation & Depth

The system is flat print: there are no drop shadows, no raised cards, and no blurred surfaces. Depth is conveyed by tonal layering — sheet cards (#fcfcf8) laid on the paper ground (#f6f6f2) — plus hairline rules, 2px ink header rules, and the sticky masthead overlapping scrolled content. The only `box-shadow` in the stylesheet is the 1.5px inset ink ring that redraws a filled action as an outline on hover; it is a state cue, not elevation. Loading skeletons pulse by opacity on the flat card, never by shimmer or lift.

### Named Rules
**The Flat-Panel Rule.** Surfaces are flat at rest and on hover. No drop shadows, no glow, no translate-on-hover lift; the sole inset ring is the hover outline of filled actions.

## Shapes

The form language is cut paper and rubber stamps. Corners get tighter as elements get smaller: cards and dashed empty panels 14px, notices 12px, search inputs 8px, primary action buttons and the empty-state CTA 6px, compact controls (text buttons, the SEARCH link, route blocks, skeleton bars) 4px, and provenance plates 2px. The headway plate is square (0 radius) and has no side borders. Nothing in the system is a pill.

Borders do the structural work: 1px hairlines (#cbcec6) outline cards and divide rows; 1.5px borders frame inputs and plates; 2px ink underlines the masthead and each card header; the dotted leader is a 2px dotted #8d968f line that flexes between the destination and the answer; dashed 1px #8d968f frames empty states and notices, and a dashed 1.5px amber border is the scheduled plate's defining mark. Route blocks are small centred rectangles (min-width 2.7rem, max-width 7.5rem, 4px radius) sized to their short name.

### Named Rules
**The Stamped Plate Rule.** Provenance plates keep near-hard corners (2px; 0 for headway) and 1.5px borders so they read as stamped ink. Never round a plate into a pill or give it a soft fill.

**The Two-Heavy-Rules Rule.** Only the masthead underline and each card's header rule carry 2px midnight ink; every other separator is a 1px hairline or a dotted leader. Heavier rules would compete with the numerals.

## Components

### Header strip
A sticky masthead closed by the heavy ink rule.
- **Shape:** full column width, paper fill, 2px ink bottom border, 36px-minimum controls.
- **Brand:** "Rapid Arrivals", 800 weight, 1.05rem, -0.015em tracking; hover underlines at 2px with a 4px offset.
- **Meta:** "KL · Fri 18 Dec" in 0.76rem/600 muted ink with tabular numerals, never wrapped.
- **Search action:** ink-filled rectangle, paper text, 0.7rem/800 uppercase, 0.09em tracking, padding 6px 11px, 4px radius, 150ms ease-out transition; hover flips to transparent with ink text and a 1.5px inset ink ring.

### Offline notice strip
A flat printed service notice directly under the masthead while the browser is offline.
- **Shape:** full column width, paper ground, 1px hairline bottom rule, padding 8px 0; flex row, 8px gap, centre-aligned.
- **Plate (OFFLINE):** transparent fill, midnight ink text, 1.5px solid ink border, 2px radius, shared label type.
- **Copy:** "Showing last known arrivals." at 0.78rem/600 muted ink, line-height 1.3.
- **Behaviour:** appears only when offline/unreachable and disappears on the browser's `online` event; it never replaces the per-row last-known treatment.

### Stop card
The printed panel for one pinned stop.
- **Shape:** sheet fill, 1px hairline border, 14px radius, padding 12px 14px 10px.
- **Header:** uppercase stop name at 0.82rem/800 with 0.07em tracking on the left; "Updated just now" caption and an Unpin text button on the right; 8px bottom padding and a 2px ink rule underneath.
- **States:** loading uses the same frame with two skeleton bars (0.625rem-style title bar at 58% width and full-width row bars, 4px radius, breathing opacity 1.6s ease-in-out) plus visually hidden "Loading arrivals"; error swaps to a dashed 1px #8d968f border with a 1rem/800 title, 0.88rem/500 muted body, and a primary Retry button.
- **Stale note:** a 0.82rem/600 muted line ("Could not refresh; showing last known arrivals.") with a hairline bottom border sits above the rows when a refresh fails.

### Arrival row (signature)
The world's memorable moment: route block, destination, dotted leader, answer, stamped plate.
- **Layout:** two-column grid — route block (auto) and text column (minmax(0, 1fr)) — with a 10px gap and 11px vertical padding; 1px hairline divider below, removed on the last row.
- **Top line:** destination at 0.95rem/600, line-height 1.25, wrapping anywhere; a flexing 2px dotted #8d968f leader (minimum 12px); then the answer — countdown at 1.55rem/800 tabular (2.6rem on the lead row), headway window at 1.05rem/800 tabular, or the last-known state at 0.82rem/700 muted ink tabular.
- **Meta line:** the provenance plate followed by the data age (e.g. "42 s old") at 0.68rem/600 muted ink, tabular, 8px gap, 5px top margin. On last-known rows the plate is replaced by LAST KNOWN and the row age is omitted.
- **Last-known state:** at 10 minutes of response age or more, the countdown or headway window is replaced by "Last known N min ago" with no timer role, and the provenance plate by an unfilled 1px muted-ink LAST KNOWN plate. Applies to live, scheduled and headway rows alike.
- **Route block:** 0.95rem/800 tabular route short name centred in a 4px-radius rectangle, padding 4px 7px, min-width 2.7rem, max-width 7.5rem. Background and text come from the feed's route colours when their contrast ratio is at least 4.5:1; when that pair fails, midnight ink is tried on the feed's background colour, and only then does the block print midnight ink on paper.

### Provenance plates (signature)
Small stamped labels in the row margin; form carries the meaning first.
- **Shared:** inline-flex, 0.625rem/800 uppercase, 0.1em tracking, line-height 1, padding 4px 6px, 2px radius, nowrap.
- **Live (LIVE):** solid Signal Green fill, paper text, 1.5px solid green border.
- **Scheduled (SCHEDULED):** transparent fill, Timetable Amber text, 1.5px dashed amber border.
- **Headway (EVERY 6 MIN / HEADWAY):** transparent fill, Headway Slate Blue text, 1.5px solid top and bottom rails only, square corners, a 5px ticked rail on the left made from 2px-on/2px-off repeating stripes, and asymmetric padding 4px 4px 4px 10px.
- **Last known (LAST KNOWN):** transparent fill, Muted Ink text, 1px solid Muted Ink border, 2px radius, shared label type. The thin solid outline keeps it distinct from the dashed scheduled plate and the filled live plate.

### Buttons
Action controls are rectangular, uppercase, heavy, and invert on hover rather than gaining shadow.
- **Shape:** primary actions 6px radius; compact text buttons and the masthead search link 4px; minimum height 40px (primary/text), 44px (empty-state CTA), 36px (masthead search).
- **Primary (Pin, Retry):** ink fill, paper text, 1px ink border, padding 8px 14px, min-width 4.75rem, 0.78rem/800 with 0.05em tracking; hover turns the fill transparent and the text ink; active nudges 1px down; disabled drops to 50% opacity with a not-allowed cursor. Transitions run 150ms ease-out on background, colour, and border.
- **Quiet (Unpin in search and detail):** transparent fill, ink text, 1px #8d968f border; hover fills ink with paper text.
- **Text button (Unpin in a card header):** transparent fill, ink text, 1px #8d968f border, 4px radius, padding 6px 10px, 0.72rem/800 with 0.07em tracking; hover fills ink with paper text.
- **Primary link (Search stops CTA):** ink fill, paper text, 6px radius, padding 10px 16px, min-height 44px, 0.82rem/800 uppercase with 0.06em tracking; hover flips to transparent with ink text and a 1.5px inset ink ring.
- **Back link:** muted ink, 0.78rem/700, padding 6px 0; hover shifts to ink with an underline.
- **Focus:** every focusable element takes a 3px solid Focus Azure outline at 2px offset. The search input pairs it with a midnight-ink border at 1px offset.

### Search field and results
- **Input:** sheet fill, ink text, 1.5px #8d968f border, 8px radius, min-height 48px, padding 9px 12px, 1.05rem/600 text; placeholder "Stop name or code" in Placeholder Slate. Its label is visually hidden — the placeholder is the visible prompt. Focus swaps the border to ink and adds the 3px focus outline.
- **Results:** a hairline-divided list (1px #cbcec6 top, between, and bottom) with 12px row padding; stop name at 0.92rem/700 with 0.02em tracking and hover underline; stop code as a muted 0.7rem/600 caption with 0.05em tracking and tabular numerals (omitted when the feed supplies none); a Pin or quiet Unpin button sits on the right.
- **Result lines:** mode-grouped rows under the stop name at 4px gap. Each row carries a 14px inline SVG mode glyph (bus or rail, no icon font), a muted 0.625rem/800 tracked mode label (BUS, LRT, MRT, MONORAIL, BRT), and compact route badges — 0.72rem/800 tabular, padding 2px 5px, 4px radius, max-width 7.5rem, coloured through the Contrasted Feed Colour Rule. Rail rows print the badge and the feed's line name in 0.78rem/600 ink; bus rows show up to four codes then a muted +N. Colour is never the only carrier: the glyph and label carry the mode.
- **Hints:** 0.82rem/600 muted ink, 10px vertical padding (e.g. the empty-query hint and "No stops match …").

### About screen
Short read-only reference at `#/about`, linked from the footer.
- **Layout:** back link, 1.45rem "About" screen title, then hairline-separated sections (`about-section`: 18px top margin, 14px top padding, 1px rule top; the first has none).
- **Headings:** 0.82rem/800 uppercase, 0.07em tracking, line-height 1.3.
- **Body:** 0.9rem/500 midnight ink, line-height 1.45, max 65ch.
- **Content:** per-feed public-holiday limitation, iOS and Android install steps, offline/last-known explanation, and data attribution.

### Empty state, notices, and footer
- **Empty home:** sheet panel with a 1px dashed #8d968f border, 14px radius, padding 24px 18px 22px; title 1.35rem/800 at -0.02em; body 0.92rem/500 muted, max 34ch; primary-link CTA underneath.
- **Notice (failed search / failed stop):** sheet panel, 1px dashed #8d968f border, 12px radius, padding 16px; title 1rem/800, body 0.88rem/500 muted, Retry button.
- **Footer:** 1px hairline top rule, muted 0.72rem/500 copy ("Data by data.gov.my, CC BY 4.0 · About") with underlined links that shift to ink on hover.

### Motion
- State transitions (background, colour, border colour) run 150ms ease-out; active presses translate 1px down; the loading skeleton breathes opacity between 1 and 0.45 over 1.6s ease-in-out. Under `prefers-reduced-motion: reduce`, all animations and transitions collapse to 0.01ms and run once. Text selection inverts to ink on paper.

## Do's and Don'ts

### Do:
- **Do** keep the paper ground (#f6f6f2) and sheet cards (#fcfcf8) as the only surface tones, with ink (#14212b) for every answer.
- **Do** stamp provenance with form first: solid plate for LIVE, dashed outline for SCHEDULED, ticked rails for headway; pair it with the matching semantic ink.
- **Do** keep the 4.5:1 contrast gate on feed-supplied route colours and fall back to ink on paper when it fails.
- **Do** reserve the 2.6rem display countdown for the first row of the first pinned card; step every other countdown to 1.55rem and headway windows to 1.05rem.
- **Do** set tabular numerals on every countdown, window, age, code, and date.
- **Do** draw structure with hairlines, the two 2px ink rules, and the dotted leader; keep cards at 14px radius and primary buttons at 6px.
- **Do** flip filled controls to outlined ink on hover using a 1.5px inset ring, and give every focusable element the 3px Focus Azure outline.
- **Do** keep touch targets at least 40px tall for row actions, 44px for the primary CTA, 48px for the search input, and 36px for masthead controls.
- **Do** measure arrival and last-known age from the response's `serverTime` so cached data cannot pass off stale answers as fresh.
- **Do** demote rows at 10 minutes of age to the unfilled LAST KNOWN plate and "Last known N min ago" with no timer role.

### Don't:
- **Don't** add drop shadows, glows, blurred backdrops, or hover lift; the system is flat print.
- **Don't** introduce a dark scheme, gradients, coloured card fills, or imagery.
- **Don't** communicate provenance by colour alone, or fill the scheduled plate — it stays dashed and transparent.
- **Don't** print the countdown type at headway windows or scheduled spans, and don't let a scheduled or headway row borrow the LIVE green.
- **Don't** let a row older than 10 minutes keep a ticking countdown, a timer role, or its LIVE/SCHEDULED/headway provenance plate.
- **Don't** round provenance plates into pills or push card radii beyond 14px.
- **Don't** use pale grey for the answer: muted ink (#4e5a63) is for ages, timestamps, hints, and footer copy only.
- **Don't** add a second typeface, italics, or an icon font; labels are Overpass uppercase tracked and numbers are tabular.
- **Don't** turn the centred 34rem column into a multi-column dashboard on wide screens.
