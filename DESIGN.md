---
name: my public tracker
description: A roadside timetable panel for Klang Valley arrivals — sunlight-first paper, midnight ink, stamped provenance plates, and last-known demotion.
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
  plate-last-known:
    backgroundColor: "transparent"
    textColor: "{colors.ink-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.plate}"
    padding: "4px 6px"
  plate-offline:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.plate}"
    padding: "4px 6px"
---

# Design System: my public tracker

<!-- impeccable:design-map -->
Name: my public tracker
Colors: primary: ink #14212b; secondary: live #0b6b4b; tertiary: focus #0f5f8f; neutral: paper #f6f6f2; secondary: scheduled #8a4b08; secondary: headway #24506e; neutral: sheet #fcfcf8 (+5 more in the sidecar)
Fonts: Overpass (display, countdown, headline, title, body, button, label, caption)
Spacing: micro 4px, tight 8px, row 11px, stack 14px, gutter clamp(14px, 4vw, 22px)
Radius: card 14px, notice 12px, input 8px, button 6px, control 4px, plate 2px
North Star: "The Stop Pole"
Rules:
- The Shape-Before-Hue Rule. Provenance is readable in greyscale: solid filled plate = live, dashed outline plate = scheduled, ticked rails = headway.
- The Contrasted Feed Colour Rule. Route blocks print the feed's own route and text colours only when the pair clears 4.5:1; anything short of that falls back to midnight ink on paper.
- The Paper-First Rule. The ground is paper and the reading surface is sheet; there is no dark scheme, no coloured card fill, no gradient.
- The Lead Countdown Rule. Only the first row of the first pinned card gets the 2.6rem display countdown; every other countdown is 1.55rem, and headway windows step down again to 1.05rem.
- The Tabular Numerals Rule. Countdowns, headway windows, route numbers, data ages, stop codes, and the header date all set tabular numerals so a ticking digit never reflows its line.
- The Last-Known Rule. Age comes from response `serverTime`; at 10 minutes a row drops its countdown or window for "Last known N min ago", replaces its provenance plate with the unfilled muted-ink LAST KNOWN plate, and omits the timer role and duplicate row age.
- The Offline Notice Rule. While offline or unreachable on the arrivals screens, a thin printed strip under the masthead carries an ink-outline OFFLINE plate and "Showing last known arrivals."; search and about never claim arrivals.
- (+6 more)
Don't:
- Don't add drop shadows, glows, blurred backdrops, or hover lift; the system is flat print.
- Don't introduce a dark scheme, gradients, coloured card fills, or imagery.
- Don't communicate provenance by colour alone, or fill the scheduled plate — it stays dashed and transparent.
- Don't print the countdown type at headway windows or scheduled spans, and don't let a scheduled or headway row borrow the LIVE green.
- Don't round provenance plates into pills or push card radii beyond 14px.
- Don't use pale grey for the answer: muted ink (#4e5a63) is for ages, timestamps, hints, and footer copy only.
- Don't add a second typeface, italics, or an icon font; labels are Overpass uppercase tracked and numbers are tabular.
- Don't turn the centred 34rem column into a multi-column dashboard on wide screens.
- Don't let a row older than 10 minutes keep a ticking countdown, timer role, or provenance plate; don't show the arrivals offline strip on search or about.
Full: .impeccable/design-full.md (read a section when you need its detail)
