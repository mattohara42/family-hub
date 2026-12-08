# Layout axis and Comic theme: plan

Decided 2026-12-07. Mockups: https://claude.ai/artifact/X1w7Q6fWC4wArAzkEkNTo5 (Comic and Tactile home screens side by side).

## The decision

The Hub gets a third look axis, **Layout**, independent of Colors and Theme. Any layout works with any theme. Comic becomes a fourth Theme, a permanent option next to Tactile, Glass and Paper.

- **Colors:** Dark, Light, Accessible (unchanged)
- **Theme (material):** Tactile, Glass, Paper, Comic
- **Layout (arrangement):** Standard (today's layout, default), Panels (new)

## Panels layout

A tight panel grid like the mockup: a 12-column grid with fixed rows sized for the 1920×1080 kiosk.

- Hero (clock, date, next event): 6 columns, 2 rows
- Weather: 3 columns. Dad joke and Word of the Day sit below it.
- Calendar week: 3 columns, 2 rows, down the right side
- Bottom row: To-Do (4), Shopping (4), Meals (2), Budget (2)
- ViewTabs strip along the bottom

Implementation: a `data-layout` attribute on `<html>`, stored and synced the same way the theme and colors are. `[data-layout="panels"]` rules in family-hub.css use `grid-template-areas`. Gutter width becomes a token, so each theme decides how the gutters look: black ink gutters in Comic, normal gaps in Tactile.

Each panel can show a background picture. Art comes from `art/manifest.json`, keyed by theme, then panel, then `day`/`night`. When a panel has no art it falls back to a flat fill token (`--panel-fill-<panel>`), so the layout works before any art exists.

## Comic theme

Tokens in hub-theme.css under `body.theme-comic` (the existing theme mechanism; the plan first said `[data-theme="comic"]`):

- **Palette:** cream page `#F1E8D4`, ink `#161616`, pastel panel fills (sky `#BFE0F2`, mint `#CFE6C7`, peach `#F6D2B3`, butter `#F7E3A3`, lilac `#D9CCEA`, rose `#F2C4C0`, teal `#C9E4E0`), action red `#C23A27`. Like Paper, Comic brings its own palette in every Colors setting except Accessible. Its Dark setting is the night scene.
- **Type:** Archivo Black for big figures and caption headings, Patrick Hand for labels and list items. Both are OFL, self-hosted Latin subsets like the existing fonts.
- **Shape:** 4–5px ink borders, square corners, no shadows. Pills (Chip) get ink outlines.
- **Narrator captions:** owned by the theme, not the layout. A per-theme map of card titles: "Meanwhile, this week…", "Our heroes must…", "Meanwhile, at the fridge…", "Dad says…", "The treasury". Other themes keep their plain titles.
- **Micro-interaction:** a POW! burst when a to-do is checked off. It's short and skipped under `prefers-reduced-motion`.

## Phasing

1. **PR 1:** the Layout axis plus the Panels layout, built and tested with the existing themes. The settings UI gets a Layout control.
2. **PR 2:** Comic theme tokens, fonts and narrator captions. Extend the WCAG contrast tests to Comic in each Colors setting.
3. **PR 3:** the art manifest loader, plus the first art set (hero day and night, plus weather), with WebP sized for 1080p. Art prompts are written in Gemini to keep the style consistent.

## Settled defaults (2026-12-07)

- **Phones:** Panels is for the kiosk. Below about 900px wide, the app uses Standard whatever the Layout setting says.
- **Comic on Standard:** a supported combination. Picking Comic suggests switching to Panels but doesn't force it.
- **Pi 3B+ performance:** before PR 3, run a quick test of full-screen background art on the kiosk.
