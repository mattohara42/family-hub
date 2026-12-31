# Family Hub — Feature Map

*Last updated: 2026-06-21*

A living reference of every feature, its key functions, state variables, localStorage keys, and HTML anchor points. Update this file whenever a feature is added or significantly changed.

---

## Architecture

- **Four files:** `family-hub.html` (structure), `family-hub.css` (all rules), `family-hub.js` (all logic), plus `hub-theme.css` (theme tokens only, loaded first; other apps may copy it unchanged)
- **Served via:** Netlify (production) or `python3 -m http.server 8080` → `http://localhost:8080/family-hub.html` (local dev)
- **Config block:** `config.js` sets `window.FH_CONFIG` (Firebase config + Google client ID); `netlify-build.js` rewrites it from the `GOOGLE_CLIENT_ID`/`FIREBASE_CONFIG` env vars when both are set. Top of `family-hub.js` reads it into `FIREBASE_CONFIG`/`GOOGLE_CLIENT_ID` and holds the pinned API constants
- **State:** Mix of `let` globals + `localStorage` + IndexedDB (photos only)
- **Shared state:** Firebase Firestore (shopping list, to-do list, budget, meal plan, family members, chores)
- **Theming:** CSS custom properties on `:root` — `--text`, `--surface`, `--surface2`, `--accent`, `--accent2`, `--muted`, `--card-bg-photo`, `--scrim`, etc.
- **Layout:** CSS Grid (`.layout` = `1fr 300px`) — `.cal-column` left, `.sidebar` right
- **Full-viewport stretch:** `body` is `flex-column 100dvh`; `.layout` fills remaining space; `.cal-card` grows to fill `.cal-column`; `.sidebar` scrolls with `overflow-y: auto`
- **Responsive breakpoints:** 1100px, 860px, 640px, 400px

---

## File Layout Maps

*Detailed structure of each of the three files. (Moved here from CLAUDE.md to keep that file lean.)*

```
family-hub.html   (HTML only — no inline CSS or JS)
├── <head>
│   ├── CDN scripts  (Firebase, Google GIS/API)
│   ├── <link rel="stylesheet" href="hub-theme.css">
│   └── <link rel="stylesheet" href="family-hub.css">
├── <body>
│   ├── #bgPhoto, #configBanner
│   ├── .layout
│   │   ├── .cal-column
│   │   │   ├── #calMainRow  (.cal-main-row: one flex row)
│   │   │   │   ├── #besideStrip  (widgets placed "beside"; Day/Agenda only, §6)
│   │   │   │   └── .cal-card  (#calViews → #calGrid / #weekView / #dayView / #agendaView)
│   │   │   ├── #yearStrip  (bottom-mode year widget — stays here always)
│   │   │   └── #bottomStrip  (widgets placed at "bottom")
│   │   └── .sidebar
│   │       ├── #controlCard  (collapsible: status pill, sign-in/out, ⚙️, per-cal toggles)
│   │       ├── #budgetTotalCard  (context-sensitive bill total pill)
│   │       └── Widget cards (weather incl. #wxSunArc, shopping, todo, budget, yearCard, wotd, dadjoke, quote, …)
│   └── Modals  (#settingsModal, #budgetModal, #mealModal, #eventEditorModal)
└── <script src="family-hub.js">

hub-theme.css     (theme tokens, loads first; order matters, a later block wins)
├── @font-face             self-hosted theme fonts
├── :root                  palette (dark defaults), type scale, --fs-*, --cal-slide
├── body.colorblind-mode   Accessible palette (Okabe-Ito)
├── body.light-mode        light palette
├── body                   aliases, Tactile material tokens, data colors (+ light, Accessible)
├── body.has-bg            photo surfaces
├── KTD-4                  colorblind-mode/safe-palette-on: no grain, no glow
└── body.theme-glass/-paper  each theme's tokens (last, so a theme's surfaces win)

family-hub.css    (stylesheet)
├── Layout                 (.layout + --sidebar-w, .cal-column, .sidebar, #bottomStrip, .cal-main-row/.beside-strip)
├── Calendar               (.cal-grid, .week-*, .day-*, .cal-event-*, .cal-dow)
├── Calendar card header   (.cal-card-header 3-zone grid)
├── Sidebar cards          (.card, #controlCard, #budgetTotalCard)
├── Weather                (.wx-*, .wx-sun-*, .wx-loc-nav, .wx-loc-dot)
├── List widgets           (.list-items, .list-item, shopping, todo)
├── Meal Planning          (.week-meals-strip, .day-meals-*, .meal-*)
├── Budget                 (.budget-*, .cal-event-budget)
├── Year at a Glance       (.mini-grid, .mini-cal-*, #yearCard, #yearStrip)
├── Event Editor           (.evt-editor-*, .btn-danger)
├── SMS popover            (.sms-*)
├── Settings modal         (.modal-*, .settings-panel, .widget-toggle-row)
├── Chore Chart            (.chore-*, .chore-members-row, #bottomStrip #choreCard grid layout)
├── TV mode                (body.tv-mode overrides, .tv-cursor-hidden)
├── Easter egg animations  (@keyframes hadouken, .hadouken-ball, @keyframes choreRedeemPulse)
└── Touch / responsive     (@media hover:none tap targets, @media breakpoints)

family-hub.js     (all logic)
├── ── CONFIGURATION BLOCK (top) ──
│   FIREBASE_CONFIG, GOOGLE_CLIENT_ID (read from config.js), WEATHER_*, pinned API constants
├── ── STATE VARIABLES ──
├── ── FIREBASE INIT ──
├── ── GOOGLE AUTH ──
├── ── WIDGET PLACEMENT ──     applyWidgetPlacement, applyWidgetVisibility
├── ── CALENDAR ──             switchCalView, render*Grid, makeDayCell, loadAllCalendars
├── ── CALENDAR TABS ──        renderCalendarTabs
├── ── CALENDAR EVENT EDITOR── openEventEditor, saveCalEvent, deleteCalEvent
├── ── LOCAL CALENDARS ──      injectLocalEvents, lcAddBirthday/lcAddRecurring/lcNewRecurring/lcEditRecurring (＋ Add or ✎ opens `lcOpenRecurForm()`, a drill-in screen: `#settingsModal.recur-editing` hides the rest of the Calendar panel and swaps the modal footer to the item's own Cancel/Add-or-Save, so there's only one Save on screen; `lcRecurScheduleChanged()` shows weekday chips for weekly only and Starts only when it changes the schedule)/etc. (LC_IDS, LC_DEFS); recurringOccursOn/recurringSummary for the 🔁 Recurring calendar
├── ── SCHOOL DAY CYCLE ──     schoolDayNumberFor, scdAddHoliday/scdAddSubject/scdAddCorrection (Week/Day view badge only, no LC_IDS entry) — settings UI lives in its own top-level 'school' tab, not 'calendar' (see below)
├── ── BUDGET ──               renderBudgetCard (context-sensitive), budgetDatesInRange, budgetEventsForDate (privacy-gated), toggleBudgetPrivacy
├── ── WEATHER ──              showWeatherLocation, loadWeatherByCity, renderWeatherData,
│                              renderSunArc, renderWeatherTicker, prev/nextWeatherLocation,
│                              add/removeWeatherLocation
├── ── PHOTOS ──               openPhotosPicker, loadBgFromDb, startSlideshow
├── ── SHOPPING ──             addShop, toggleShop, clearDoneShopping, clearAllShopping
├── ── TODO ──                 addTodo, renderTodoList, clearDoneTodo
├── ── SETTINGS ──             openSettings, saveSettings, switchSettingsTab
├── ── APPEARANCE ──           applyAppMode, setAppMode
├── ── YEAR STRIP ──           renderYearStrip, changeStripMonth (bottom mode)
├── ── YEAR CARD ──            renderYearCard, changeYearCardMonth (sidebar mode)
├── ── MEAL PLANNING ──        openMealModal, generateMealSuggestions, callMealAI
├── ── WORD OF DAY ──          loadWotd, renderWotd, WOTD_FALLBACKS
├── ── DAD JOKE ──             loadDadJoke, renderDadJoke
├── ── CHORE CHART ──          renderChoreCard, addChore, deleteChore, toggleChore, redeemChoreReward, renderChoreRewardList
├── ── EASTER EGGS ──          EASTER_EGG_FRANCHISES, checkAssistantEasterEgg, checkCalendarEasterEggs, buildVogonPoetry, triggerHadouken, handleSettingsGearClick, renderEggFranchiseChips
└── window.addEventListener('load', ...) — app init
```

**Key data shapes:**
```js
// All three calendar views read from this; disabledCals (Set) holds toggled-off calIDs
calEventCache = { calId: { 'YYYY-MM-DD': [{ eventId, calId, summary, description,
                  color, holiday, allDay, startDT, endDT, startDate, endDate }] } }

mealPlan['YYYY-MM-DD'] = { breakfast: { name, description, cuisine, prepTime,
                  healthyNotes, recipeSite, recipeSearchQuery, recipeUrl, ingredients[] },
                  lunch: {...}, dinner: {...} }
```

---

## Pinned API Constants (top of `family-hub.js`)

```js
const GEMINI_MODEL     = 'gemini-2.5-flash';      // pinned 2026-05-31
const GEMINI_API_BASE  = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENAI_MODEL     = 'gpt-4o-mini';            // pinned 2026-05-31
const OPENAI_API_BASE  = 'https://api.openai.com/v1';
// Weather: all keyless — no signup, no activation delay, no proxy
const OM_FORECAST_BASE     = 'https://api.open-meteo.com/v1/forecast';
const OM_GEOCODE_BASE      = 'https://geocoding-api.open-meteo.com/v1/search';
const OM_AIRQUALITY_BASE   = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const REVERSE_GEOCODE_BASE = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const DICT_API_BASE    = 'https://api.dictionaryapi.dev/api/v2/entries/en';
const DADJOKE_API_BASE = 'https://icanhazdadjoke.com';
```

---

## Feature Index

### 1. Calendar

**Views:** Month · Week · Day · Agenda
**State:**
```js
let calView     = localStorage.getItem('fh_calView') || (isMobile ? 'agenda' : 'week'); // 'month'|'week'|'day'|'agenda'
let calViewDate = new Date();
let calEventCache = {}; // { calId: { 'YYYY-MM-DD': [{summary, color, holiday, allDay, startDT, endDT}] } }
let disabledCals = new Set(); // calendar IDs toggled off by user
```
**Key functions:**
- `switchCalView(view)` — switches between month/week/day, saves to localStorage
- `renderCurrentView()` — dispatches to the correct render function; also calls `renderBudgetCard()`
- `renderMonthGrid()` — builds the month grid in `#calGrid`
- `renderWeekGrid()` — builds the 7-column week grid in `#weekView` (stacked rows on a phone, see §20 View toggle). The columns share one set of rows via CSS subgrid (`.week-grid`: header, `.week-day-allday`, `.week-day-body`, `.week-tasks-strip`, `.week-budget-strip`, `.week-meals-strip`), so each band lines up across the week even when only some days have it; every child sets its own `grid-row`. All-day events go in `.week-day-allday`, timed ones in `.week-day-body`. To-dos due that day and all-day 🔁 Recurring items (trash day etc.) share `.week-tasks-strip` below the timed events; a Recurring item with a time stays with the timed events. Each column's single track is `minmax(0, 1fr)`: with a plain `auto` track a nowrap to-do line widened the track past the column and shoved the header off-centre (2026-10-22)
- `renderDayGrid()` — builds the day timeline in `#dayView`
- `makeDayCell(year, month, day, otherMonth, isToday)` — creates one month grid cell
- `changeCalPeriod(delta)` — navigates forward/back by period (the instant change; `slideCalPeriod()` wraps it with the swipe transition)
- `getWeekStart(date)` — returns the Sunday of a given week
- `loadAllCalendars()` — fetches Google Calendar events for all enabled cals
- `renderCalendarTabs()` — draws toggle rows in `#calendarCard` sidebar card

**Calendar header (3-zone grid):**
- Left: `🏠 Family Hub` app title
- Centre: `‹ [Month Label] ›` period navigator
- Right: Month / Week / Day view tabs

**Sidebar calendar card:** `#calendarCard` shows per-calendar checkbox toggles (swatch + name + checkbox). Hidden when no calendars loaded; shows "Sign in to see your calendars" placeholder when signed out.

**HTML anchors:** `#calViews` (wraps the four view containers), `#calGrid`, `#weekView`, `#dayView`, `#agendaView`, `#calMonthLabel`, `#calendarTabs` (inside `#calendarCard`), `#calendarStatus`

**Swipe / period slide:** `setupCalSwipe()` binds touch handlers to `#calViews`, the wrapper that holds all four view containers. A gesture locks to an axis after `CAL_SWIPE_AXIS_LOCK` px — vertical is handed straight back to the scroller, horizontal drags the wrapper at `CAL_SWIPE_DAMPING` (0.45) with a slight fade. Release past `CAL_SWIPE_THRESHOLD` (50px) or faster than `CAL_SWIPE_VELOCITY` (0.5 px/ms) calls `slideCalPeriod(delta, fromPx)`: it clones the active view into a `.cal-view-ghost` pinned over the wrapper, hands the drag offset to the ghost, re-renders the new period underneath via `changeCalPeriod()`, then runs both past each other in one transition. The two panes stay exactly `clientWidth + CAL_SLIDE_GUTTER` apart so they read as one filmstrip. `CAL_SLIDE_MS` (260) times the ghost teardown and must match `--cal-slide` in the CSS. Under `prefers-reduced-motion: reduce` (or while `calSliding` is already true) it falls through to a plain `changeCalPeriod()`. `calSwipeScroller()` finds a genuinely horizontally-scrollable ancestor. That scroller owns the drag unless it's already at the edge the swipe heads for (`calScrollerAtEdge()`, checked once at axis lock, so scrolling up to the edge never spills into a page turn mid-gesture); then the swipe pages. Nothing in `#calViews` scrolls sideways today (phone Week used to, until it was stacked; see §20 View toggle), so this is a guard for any future one. The ghost copies the active view's flex direction and the Week list's `scrollTop`, since the clone loses `#weekView`'s id rules and every scroll position. `activeCalViewEl()` maps `calView` to the element that gets cloned and pushed.

**localStorage:** `fh_calView`, `fh_calIds` (array of calendar IDs), `fh_calMeta` (labels/colors)

**Other render-path integrations to know about when touching `renderWeekGrid()`/`renderDayGrid()`/`renderMonthGrid()`:**
- **School Day Cycle:** `renderWeekGrid()` appends a `.school-day-badge` (+ `.school-day-subjects` chips) into each day's header via `schoolDayNumberFor(dateKey)`/`schoolDaySubjectsForDayNumber(n)`; `renderDayGrid()` appends a `.school-day-section`. Month and Agenda don't show it — see the `SCHOOL DAY CYCLE` anchor-map entry near the top of this file for the full writeup. Inside `.school-day-section` (2026-09-24), the header and every subject sit on one `.school-day-line` — `.school-day-label` (flex-shrink:0) + a `.school-day-track` of `.school-day-item`s — instead of the old one-row-per-subject list, which was the tallest thing in Day view on a 2-3-subject day. `startMarqueeIfOverflowing(lineEl, trackEl)` measures `trackEl.scrollWidth - trackEl.clientWidth` a frame after render (needs real layout, so it's deferred past the synchronous `container.appendChild(wrap)` at the end of `renderDayGrid()`); only when that's positive does it set `--marquee-dist` and add `.school-day-scrolling`, which drives a `translateX` keyframe with `animation-delay: 1s` (family-hub.css) — a day that fits stays still, one that doesn't pauses a beat, then scrolls to reveal the rest and loops. `prefers-reduced-motion: reduce` swaps the animation for a plain scrollable overflow.
- **Budget:** all three views read `budgetEventsForDate(dateKey)` for their bill pills (Month's `.cal-event-budget`, Week's `.week-budget-strip`, Day's `.budget-day-section`) — see §12 Budget for the privacy-toggle gate that lives inside that one function.
- **Event pill member badges:** `.day-event-pill` is `flex-direction: column` (title above time), so `appendMemberBadges()` — which just appends siblings — would give each badge its own row below the time instead of sitting beside it. `appendPillMeta(pill, timeText, members)` (family-hub.js, next to `appendMemberBadges`) wraps time + badges in one `.evt-meta` flex row instead; called from both of `renderDayGrid()`'s pill builders (the all-day row passes `timeText: null`). Skips building the row entirely when there's neither a time nor any members, so an all-day pill with nobody assigned doesn't grow an empty row.

#### Calendar Palettes (curated colors)

Settings → Look & Feel → Theme → **Calendar colors** (`#calPaletteSelect`, preview in `#calPalettePreview` via `renderCalPalettePreview()`). `calPalette` is `'off'` (everyone's own picks) or a key of `CAL_PALETTES` (`soft`, `earthy`, `colorblind`). It is synced in Firestore `settings/calendarPalette` through `saveFsSetting()`, so every device shows the same colors; `fh_calPalette` only holds it when there's no Firestore.

While a palette is on, nobody's hand-picked color is used. Each palette has two sets. `people` goes to family members by list position (▲▼ reorders change who gets what) and `events`, a softer set, goes to every other source in `paletteSourceKeys()` order: Google calendars, Holidays, ICS subs, Birthdays, then each School period (`school_<id>`) and Recurring item (`rec_<id>`). Both cycle when slots outnumber colors. Turning the palette off restores the stored picks, which are never overwritten.

A birthday whose name matches a family member (whole name, case-insensitive) takes that member's color through `birthdayColor(b)`, palette or not; anyone else's uses the Birthdays color. The member snapshot re-renders the calendar so this holds when members load after birthdays.

Two accessors carry this, and any new color read should go through them rather than `m.color`/`sub.color`/`cal.color`: **`memberColor(m)`** and **`sourceColor(key, own)`**. Event colors are stamped at cache time (`cacheCalEvents()` args in `loadAllCalendars()`, `injectIcsEvent()`, `injectLocalEvents()`), so a palette change runs `refreshCalPalette()`, which refetches and redraws the lists. Pickers step aside: `body.cal-palette-on` hides `input.lc-color`, the `.cal-color-wrap` pickers are rendered `disabled`, and a member row shows a `.palette-dot` instead.

The `colorblind` palette replaced the old per-device "Colorblind-safe swatches" toggle (`fh_safePalette`, converted on load, then uploaded by `runFirestoreMigrations()` if no palette is synced yet). It still sets `body.safe-palette-on`, which keeps the material's grain and glow suppressed (KTD-4).

#### Color swatches (every color picker)

No picker in the app shows the browser's full color wheel. `setupColorSwatches()` (boot step `color swatches`) adds one capture-phase `click` listener that cancels the native picker on any `<input type="color">`, current or rendered later, and opens `#colorSwatchPop` (`openColorSwatches(input)`, appended to `<body>`) with the 16 colors in `COLOR_SWATCHES`. A pick sets the input's value and fires `input` then `change`, so each picker's own handler saves it unchanged (Google calendars, Holidays, ICS subs and the add form, Recurring, School, Family members). Escape, an outside click, scroll or resize closes it; a `disabled` input (palette on) doesn't open.

Every swatch keeps white text at 3:1 or better (luminance under 0.30), so `readableTextOn()` always picks white and Wall display's `eventFill()` never darkens it: the color picked is the color shown on every device. This replaced the free picker after a bright yellow showed as olive on the wall panel (2026-12-04). Colors saved before then stay until someone picks again. A new swatch must pass the same bar.

#### Event Details (read-only events)

Clicking any calendar event runs through **`onCalEventClick(ev)`**: ours opens the
event editor, anything read-only opens `#eventDetailsModal`. Feed events are worth
opening — the pill has no room for the broadcast network or streaming service a feed
puts in `DESCRIPTION`, the venue, or its link.

**NFL matchups (game-day card).** A title naming two NFL teams around `at`/`@`/`vs` ("Buffalo Bills at Minnesota Vikings", "Bills vs. Jets") is a matchup (`nflMatchup(ev)`, matched by nickname against `NFL_TEAMS`, cached per title). Pills in Month/Week/Day/Agenda show both teams' logos (`prependMatchupBadges()`) and a short "Bills @ Vikings" label; mobile Month shows "BUF @ MIN" with no logos. The details view swaps its title for `#evtDetailsMatchup` (`renderMatchupCard()`): a banner split diagonally between the two teams' primary colors, kickoff countdown (`nflKickoffLabel()`: Tonight/Tomorrow/weekday/"In N days"/Live now/Final), and TV networks as chips pulled from a "Watch the game on X / Y" description line (`nflTvChannels()`); when that line is found the rest of the description (app-store links) is hidden. Logos are hotlinked from ESPN's CDN (`a.espncdn.com/i/teamlogos/nfl/500/<code>.png`, unofficial, verified 2026-11-05); `nflTeamMark()` swaps in a disc in the team's primary color, ringed in its secondary, with its abbreviation (`nflColorsSvg()`) on load failure and remembers the failure per team. Only read-only events reach the card; an NFL game on an editable Google calendar opens the editor as before, though its pills still get the badges.

**Key functions:**
- `onCalEventClick(ev)` — the one dispatcher behind every event click in all four views and the multi-day overlay bar. Drag-to-reschedule stays gated on `isEventEditable(ev)`, so a read-only event is clickable but never draggable.
- `openEventDetails(ev)` / `closeEventDetails()` — read-only card: title, when, a `🔒 <calendar> · read-only` badge tinted with the calendar's colour, location, description, and an optional link. Needs **no** Google token (ICS subs work without one) and no-ops in `tvMode`. Description goes in via `textContent` (someone else's text) and the link renders only for `http(s)` URLs, so a feed can't smuggle a `javascript:` URI.
- `_evtDetailsWhen(ev)` — the when-line. Timed events format through `Date` (a feed's UTC start reads as local); all-day events anchor at noon and un-exclusive their `endDate`.
- `calLabelFor(calId)` — label for any calendar id: Google, ICS sub, local calendar (`LC_DEFS`), or holidays. Also used by the countdown event picker, which had its own copy of this lookup.

**HTML anchors:** `#eventDetailsModal`, `#evtDetailsTitle`, `#evtDetailsWhen`, `#evtDetailsSource`, `#evtDetailsWhere`, `#evtDetailsDesc`, `#evtDetailsLink`

**CSS:** `.evt-details-modal` / `.evt-details-head` / `.evt-details-when` / `.evt-details-source` / `.evt-details-where` / `.evt-details-desc` / `.evt-details-link`

**Gotcha:** this is why the unconditional `cursor: pointer` on `.cal-event`/`.week-event`/`.day-event-pill` (family-hub.css) is honest — every event pill really is clickable. Editable ones show `grab` instead, via `.cal-event[draggable="true"]`.

#### ICS Subscriptions (no-OAuth read-only calendars)

Subscribe to any public/secret `.ics` URL (Google, Outlook, school/sports feeds)
without signing into Google — events inject into the same `calEventCache` and
render in every calendar view, the countdown picker, and conflict detection.

**State:** `icsSubs` — Firestore collection `icsSubs` (`{id,url,label,color,weekdaysOnly}`, real-time sync across devices via `onSnapshot` in `attachFirestoreListeners()`; falls back to `lsGet('fh_icsSubs', [])` when `db` is unconfigured). `icsCache` = `lsGet('fh_icsCache', {})` (`{id:{fetchedAt,events}}`, 4 h TTL) — always local, it's just a fetch cache, not shared state.

**Key functions:**
- `parseIcs(text)` — VEVENT parser: summary/description/**location**/**url** (the last two feed the read-only details view), all-day vs timed, **TZID** (→ UTC via `tzWallToUTCISO`), **RRULE** + **EXDATE**, RFC line unfolding.
- `expandRecurrence(ev, winStart, winEnd)` — expands `FREQ=DAILY/WEEKLY/MONTHLY/YEARLY` with `INTERVAL`/`COUNT`/`UNTIL`/`BYDAY`(weekly)/`EXDATE` across the load window (~2 mo back → ~14 mo forward). Non-recurring events pass through unchanged.
- `normalizeIcsUrl(url)` — trims and rewrites a leading `webcal://`/`webcals://` to `https://`. Sports, TV and school feeds are published with that scheme, `fetch()` can't speak it, and `ics.js` rejects any non-http(s) scheme, so without this a pasted webcal link died with the generic "could not fetch" status. Applied in `addIcsSub()` (so the stored record and the dedupe-by-URL check both use the normalized form) and again in `fetchIcsSub()` (for subs stored before it existed, or synced in from another device).
- `fetchIcsSub(sub)` — direct fetch of the normalized URL, falling back to the same-origin `/.netlify/functions/ics` proxy (keeps private feed URLs in your own infra; only on a Netlify deploy).
- `isEventEditable(ev)` — the single predicate behind every edit affordance (`!!eventId && !holiday && !readOnly`). Feed events set `readOnly: true` in `injectIcsEvent()`, so click-to-edit, drag-to-reschedule and the assistant's `findCalEvent()` all skip them while they still render normally. `findCalEvent()` searches `assistantCalMaps()` (the Assistant's own 30-day Google window plus everything else in `calEventCache`), the same source `assistantEventsOn()` reads, so anything the Assistant can talk about it can also find to move or remove.
- `loadIcsSubs()` — rebuilds each sub's `calEventCache` slice from scratch (no duplicate injection); `injectIcsEvent()` keys events by **local** date (no UTC day-shift).
- `addIcsSub()` / `removeIcsSub(id)` / `renderIcsSubList()` — Settings → Calendar UI. Row label and color persist on `change`, not `input`: every Firestore write fires the `icsSubs` snapshot, which rebuilds the list and would steal focus mid-keystroke.

**Gotcha — duplicate events:** `pushEventDeduped(arr, base)` (family-hub.js, above `loadAllCalendars()`) is the single gate every day's event array is written through — `cacheEvents()`'s two branches and both `injectIcsEvent()` branches all call it instead of `arr.push()`. Non-holiday events dedupe by `eventId` (only ever repeated by a genuine re-fetch of the same instance — an ICS feed re-injecting an occurrence, or two overlapping `loadAllCalendars()` calls racing into the same cache); holiday events dedupe by `summary` instead, because Google's public holiday calendar (`en.usa#holiday@group.v.calendar.google.com`) has a known history of listing the same holiday twice under two different event IDs post-migration, so an ID-based check wouldn't catch it. Add any new code path that writes into `calEventCache` through this helper too, not a raw `.push()`.

**HTML anchors:** `#icsSubList`, `#icsUrlInput`, `#icsLabelInput`, `#icsColorInput`, `#icsSubStatus` (Settings → Calendar → 📡 ICS Subscriptions)

**localStorage:** `fh_icsCache` (always); `fh_icsSubs` only as the no-Firebase fallback (migrated to Firestore on first sign-in, deduped by URL — see `runFirestoreMigrations()`)

**Server:** `netlify/functions/ics.js` proxies a single feed URL server-side (keyless; SSRF-guards loopback/private hosts).

**Gotchas:** A feed event is read-only and must stay that way: `parseIcs` stores the feed's `UID` as the event's `id`, so `eventId` is truthy and the pre-`readOnly` guards (`!ev.holiday && ev.eventId`) let it through — it opened the editor as "✏️ Edit Event" with a Delete button and was draggable, though no write could resolve to a real Google URL. Never read an event's wall clock by slicing its ISO string (`startDT.slice(11,16)`, `startDT.slice(0,10)`). ICS events are stored as UTC (`...Z`) because `parseIcs` normalizes `TZID` through `tzWallToUTCISO`, so a slice returns UTC, not local: an 8:15 PM game prefilled the event editor as 12:15 AM on the following day, while the calendar views rendered it correctly via `new Date(startDT).toLocaleTimeString()`. Use `_evtLocalTime(iso)` for times and `localDateKey(new Date(iso))` for dates — both handle all three shapes the cache holds (UTC `Z`, Google's offset, floating local). A feed URL pasted as `webcal://` works (see `normalizeIcsUrl`), but the failure status is still one message for every cause (bad URL, CORS, non-calendar response, 404), so diagnosing a rejected feed means `curl`ing it by hand. Recurrence is pragmatic — no `BYMONTHDAY`/nth-weekday/`RDATE`/`RECURRENCE-ID` overrides. `TZID` resolves via `Intl` (unknown zones fall back to floating/local). Local dev without Netlify can't use the proxy, so CORS-restricted feeds (e.g. Google's `.ics`) only load when deployed.

---

### 2. Google Authentication

**Library:** Google Identity Services (GIS) token client
**Scopes:**
```
calendar.events  calendar.readonly  userinfo.profile  userinfo.email  photospicker.mediaitems.readonly
```
**State:**
```js
let googleToken = '';   // in-memory only — never persisted
let tokenClient;
let gsiReady = false;
```
**Key functions:**
- `initGoogleAuth()`: initializes GIS token client (once: `onGsiLoad()` and the load handler both call it, and a second client meant a second pop-up at every startup)
- `onGsiLoad()` — called by GIS script `onload`
- `signIn()`: interactive sign-in (`prompt: 'consent'`)
- `silentTokenRefresh()`: background renewal, at startup (session restore) and ~5 min before expiry via `scheduleTokenRefresh()`
- `quietTokenRequest()`: options for both quiet paths (`silentTokenRefresh()`, `ensureFreshToken()`): `prompt: ''` plus `login_hint` = the signed-in email, so Google can skip the account chooser that stranded the panel's pop-up. Not on `signIn()`, so a tap there can still pick another account
- `ensureFreshToken()` / `calFetch()`: refresh-first wrapper for calendar writes (see CLAUDE.md, GIS token expires)
- `signOut()` — clears token, clears calendar events, hides `#calendarCard`

**Stuck renewal pop-up (2026-11-26):** a renewal still opens a GIS pop-up, and when Google wants a tap (account chooser) it waits forever. On the wall panel it opened maximized at 12:47 AM and by morning had gone stale into Google's bare "400, malformed" page, with no way to dismiss it by touch. `silentTokenRefresh()` captures the pop-up handle by wrapping `window.open` around `requestAccessToken()` (GIS opens it synchronously), and if no token arrives within `SILENT_REFRESH_WAIT_MS` (30 s; a good renewal takes ~5 s) or GIS's `error_callback` fires (pop-up blocked or closed), `silentRefreshFailed()` closes the pop-up, logs it to the error log, and `setGoogleSignInLapsed(true)` shows `#calSignInLapsed` ("Sign in again" above the calendar) and turns the status row red. No further renewal is scheduled until someone signs in, so the panel doesn't get a new pop-up every hour. Only background renewals are watched: `signIn()` and `ensureFreshToken()` call `endSilentRefresh()` first, since GIS reuses one pop-up window and the watchdog must not close one a person is using. Closing works because Google's accounts pages send COOP only as report-only, so the opener keeps its handle; the error log says "could NOT close its window" if that ever changes.

**Control card:** `#controlCard` in sidebar — contains `#userInfo`, sign-in/sign-out buttons, ⚙️ settings button.

**Gotcha:** Must be served from `http://localhost:*` or an HTTPS origin (e.g. Netlify), not `file://`. Any new origin must be added to Authorized JavaScript Origins in Google Cloud Console and to Authorized Domains in Firebase Console.

---

### 3. Weather Widget

**API:** **Keyless** — Open-Meteo for forecast (`OM_FORECAST_BASE`), geocoding (`OM_GEOCODE_BASE`), and US AQI (`OM_AIRQUALITY_BASE`); RainViewer for radar tiles; BigDataCloud for reverse geocoding (`REVERSE_GEOCODE_BASE`, geolocation button); NWS for US severe-weather alerts. No signup, no activation delay, no Netlify proxy. (The separate `netlify/functions/events.js` event-discovery feature still uses an OWM key.)
**Multi-location:** Supports any number of saved cities; nav arrows and dot indicators appear when >1 location.

**State:**
```js
let weatherLocations    = lsGet('fh_wlocations', []);  // array of city strings — synced via Firestore settings/weatherLocations doc
let weatherLocIdx       = 0;                           // currently-displayed index
const weatherCache      = {};                          // { cityKey: { ts, data } } — in-memory
const WX_CACHE_TTL      = 30 * 60 * 1000;             // 30-minute cache TTL
let sunArcEnabled       = lsGet('fh_sunArc', true);   // sun-path arc on/off
```

**Key functions:**
- `showWeatherLocation(idx)` — loads (or restores from cache) weather for `weatherLocations[idx]`
- `loadWeatherByCity(city)` — geocodes the city (Open-Meteo), fetches current+hourly+daily forecast + US AQI, builds the normalized `data` object, caches it
- `geocodeCity(city)` — Open-Meteo forward geocode; parses `"City, ST"` / `"City, Country"` hints to pick the best match
- `wmoToCondition(code)` / `wmoDescription(code)` — map WMO weather codes to OWM-style condition strings / human descriptions
- `wxIcon(cond, night)` — the emoji for a condition (`WX_ICONS`), with 🌙 for a clear night. `night` comes from Open-Meteo's `is_day` (current and hourly, on the payload and each `hours` entry); daily outlook icons have no time of day and keep `WX_ICONS`
- `usAqiToBucket(aqi)` — US AQI (0-500) → `{ bucket 1-5, label }` for the ticker's color + text
- `omEpoch(isoLocal, offsetSec)` — convert an Open-Meteo location-local ISO time to a real UTC epoch
- `addRainViewerLayer(map)` — fetches RainViewer's latest radar frame and adds it as a Leaflet tile layer (keyless)
- `refreshRadarLayerIfStale()` — swaps in RainViewer's newest frame once the shown one is older than `WX_CACHE_TTL` (30 min, the same interval as the card; `_radarLayerTs` tracks it). Adds the new layer before removing the old so the map never flashes empty; a failed fetch keeps the old frame and retries next minute. Called from `renderRadarMap()` and the weather minute timer while in Radar mode
- `renderWeatherData(data)` — populates all weather DOM elements from a data object
- `renderSunArc(data)` — draws the optional sun-path arc (SVG): sun position between sunrise/sunset, daylight-remaining readout, golden-hour + day/night states. Gated by `sunArcEnabled`. Pure local compute (uses `sunriseTs`/`sunsetTs` epochs, no extra API call).
- Background refresh (top-level `setInterval` after `renderSunArc`): every minute re-runs `renderSunArc(lastWxData)` so the sun keeps moving, and refetches the shown location via `loadWeatherByCity(city, { quiet: true })` once its cache is older than `WX_CACHE_TTL`. `quiet` skips `showWxError()` so a failed background fetch keeps the last good card instead of showing the setup form. Before this, weather loaded once at boot and the whole card froze on the wall panel.
- `renderWeatherTicker(data)` — scrolling ticker: precip/humidity/wind/visibility/sunrise/sunset/AQI. Alerts are no longer in it (they were until 2026-12-06, and turning the ticker off hid them).
- `renderWeatherAlerts(data)` — NWS alert banner `#wxAlerts` at the top of `#weatherDisplay`, one `.wx-alert` row per alert ("⚠️ **Wind Advisory** until 4 AM", full headline as the tooltip), hidden when none are in effect. Independent of `wxTickerEnabled`. Fill is `--status-watch`, or `--status-over` for Severe/Extreme, with `--status-ink` text. `activeWxAlerts(alerts, now)` drops any whose `ends` has passed; the minute timer re-renders, so an alert leaves when it ends rather than at the next refresh. `wxAlertUntil(ends)` formats the "until" text (weekday only when it ends on another day).
- `fetchNwsAlerts(lat, lon)` — active severe-weather alerts from NWS `api.weather.gov` (free, keyless, **US-only**); returns `[{ event, headline, severity, ends }]` sorted by severity, `status: Actual` only (`ends` falls back to `expires`); `[]` on failure/non-US. Stored as `data.alerts`.
- `renderWeatherNav()` — draws prev/next buttons and dot indicators in `#wxLocNav`
- `prevWeatherLocation()` / `nextWeatherLocation()` — wrapping navigation
- `fetchWeather()` — reads from `#cityInput` first-time setup form
- `addWeatherLocation(city)` / `removeWeatherLocation(i)` — manage `weatherLocations` array
- `renderWeatherLocationsList()` — renders location list in Settings → Weather
- `saveWeatherLocations()` — persists via `saveFsSetting()` to Firestore `settings/weatherLocations` (or `fh_wlocations` if `db` unconfigured) and always syncs legacy `fh_wcity`

**HTML anchors:** `#weatherDisplay`, `#weatherSetup`, `#wTemp`, `#wDesc`, `#wIcon`, `#wHigh`, `#wLow`, `#wRain`, `#wForecast`, `#wxSunArc`, `#wxLocNav`, `#wxLocDots`, `#weatherCity`, `#wxLocationsList`, `#sunArcToggle` (Settings → Weather)

**Header (2026-11-07):** the card title is the cloud-sun icon alone; the word "Weather" is a `.sr-only` span (plus `title` on the `<h2>`), so the 5-day/Hourly/Curve/Radar tabs fit beside it. With the word visible, the wall panel's 350px header wrapped the tabs onto a row of their own. The `flex-wrap` fallback stays for anything narrower.

**Current conditions:** today's high/low/rain (`.wx-today`: `#wHigh`, `#wLow`, `#wRain`, `#wRainTime`) is a right-aligned column at the end of `.wx-current`, beside the big temperature, instead of a full-width band under it. `.wx-temp-row` wraps, so "Feels" drops under the temperature rather than breaking when that column (with a "starts 3 PM" line) leaves no room.

**localStorage:** `fh_wlocations` (array — no-Firebase fallback only; synced via Firestore `settings/weatherLocations` doc otherwise), `fh_wcity` (legacy, kept in sync with first location), `fh_sunArc` (bool — sun-path arc visibility, always local). *(`fh_wkey` removed — weather is keyless now.)*

**Migration:** On first run, any existing `fh_wcity` value is auto-migrated into `fh_wlocations[0]`. On first Firestore sign-in, an existing `fh_wlocations` gets uploaded to `settings/weatherLocations` (first device to sign in wins; see `runFirestoreMigrations()`).

**External (all keyless, covered by CSP `connect-src https:` / `img-src https:`):**
- Open-Meteo `api.open-meteo.com`, `geocoding-api.open-meteo.com`, `air-quality-api.open-meteo.com`
- RainViewer `api.rainviewer.com` (frame index) + `tilecache.rainviewer.com` (tiles)
- BigDataCloud `api.bigdatacloud.net` (reverse geocode for the 📍 geolocation button)
- NWS `api.weather.gov/alerts/active?point=` for severe-weather alerts. US-only; calls succeed with permissive CORS.

**Gotcha:** Open-Meteo returns conditions as integer **WMO codes** (mapped via `wmoToCondition`) and times as **location-local ISO** strings without a zone suffix (convert with `omEpoch`). Open-Meteo has no map tiles — radar uses RainViewer instead.

---

### 4. Google Photos Background Slideshow

**API:** Google Photos Picker API (session-based, OAuth token required)
**Storage:** IndexedDB database `fh_bgImages`. Each record is `{ type, data: Blob }`, written through `addBgRecords()`. A Blob in IndexedDB stays on disk until an image reads it; the old ArrayBuffer records were pulled into memory all at once on every load and copied again into Blobs (150 photos added ~370 MB at peak and held ~170 MB, measured 2026-11-12). `migrateBgRecordsToBlobs()` rewrites old records ten per transaction, once per device (`fh_bgBlobs`), and `rebuildBgPhotosFromDb()` still reads either shape. If a browser refuses to store a Blob, `addBgRecords()` logs it and falls back to ArrayBuffers. **Imports are additive** (Picker picks and local uploads join the existing pool); beyond `BG_MAX_PHOTOS` (200) the oldest photos are evicted (auto-increment ids = import order). "Clear background images" resets the pool.
**State:**
```js
const BG_MAX_PHOTOS = 200;  // pool cap — oldest evicted beyond this
let bgPhotos = [];
let bgIndex  = 0;
let bgTimer  = null;
let slideInterval = parseInt(localStorage.getItem('fh_slideInterval')) || 30;
```
**Key functions:**
- `rebuildBgPhotosFromDb()` — rebuilds `bgPhotos` object URLs from the full pool (shuffled), refreshes preview, restarts slideshow; returns count
- `evictBgOverflow()` — deletes oldest photos beyond `BG_MAX_PHOTOS`; returns evicted count
- `loadBgFromDb()` — startup wrapper around `rebuildBgPhotosFromDb()`
- `startSlideshow()` — manages `bgTimer` interval
- `openPhotosPicker()` — creates Picker session, opens picker popup, polls for result; **paginates** `mediaItems` (`nextPageToken`, capped at `BG_MAX_PHOTOS`); downloads at **`=w2560-h1440`** (display resolution — the screensaver shows photos full-screen) with 4 concurrent workers
- `saveBgFiles(files)` — local uploads, same additive + eviction path

**Staleness nudge:** every import stamps `fh_photosImportedAt`; `openSettings()` shows "✓ N image(s) in the pool · updated X days ago" and, past 30 days, an accent-colored prompt to re-pick (the Picker API can't auto-sync an album — re-picking is the only refresh).

**Gotcha:** Picker session URLs expire. If photos stop loading, re-open the picker. Download requires `Authorization: Bearer ${googleToken}` header — without it you get 403.

**localStorage:** `fh_slideInterval`, `fh_photosImportedAt`

---

### 5. Appearance Themes

Two independent pickers in ⚙️ Settings → Look & Feel: **Theme** (the material: Tactile, Glass, Paper) and **Colors** (below). Nautical and Aurora were removed 2026-11-07, along with the old Basic/Tactile flavor switch.

| Mode | Class on `<body>` | Description |
|---|---|---|
| Auto (default) | resolves to one below | Follows `prefers-color-scheme` (or sunset, per device) |
| Dark | _(none)_ | Deep charcoal, blue accent |
| Light | `light-mode` | Warm cream paper surfaces, dark text |
| Accessible | `colorblind-mode` | High-contrast dark, Okabe-Ito palette |

**State:**
```js
let appMode = localStorage.getItem('fh_mode') || 'auto'; // 'auto' | 'light' | 'dark' | 'colorblind'
```
**Auto mode (added 2026-09-17):** `'auto'` is the true default — before any explicit pick, the app already follows the device's `prefers-color-scheme`, and `'🌓 Auto'` in Settings → Look & Feel lets you opt back into that after picking something else. `resolveAppMode(mode)` maps `'auto'` to `'light'`/`'dark'` off `matchMedia('(prefers-color-scheme: light)')`; `applyAppMode()` applies classes off the *resolved* value while `appMode` itself keeps the logical `'auto'`. A `change` listener on that same media query reapplies whenever `appMode === 'auto'` — same pattern as the `'auto'` layout-orientation listener a bit further down the file. Auto only ever resolves to light/dark; Accessible stays a manual-only pick, since they're not a day/night distinction.

**Auto follows sunset (per device, added 2026-11-05):** Settings → Look & Feel → Theme → 🌇 Auto follows sunset (`#autoThemeSunToggle`, `autoThemeBySun`, `fh_autoThemeSun`, default off, never synced). Added because the Pi wall panel's OS never switches to dark, so plain Auto stayed light all night. When on, `resolveAppMode('auto')` returns dark between sunset and sunrise via `isNightNow()` and ignores `prefers-color-scheme`. `loadWeatherByCity()` calls `rememberSunTimes()` for the first weather location only, storing `{ rise, set }` as minutes after local midnight in `sunTimes`/`fh_sunTimes` so a stale value is only minutes off; with no weather ever loaded it falls back to 7:00 to 19:00. A one-minute `setInterval` reapplies Auto so the switch lands without a reload.

**Key functions:**
- `resolveAppMode(mode)` — `'auto'` → live `'light'`/`'dark'`; anything else passes through unchanged
- `applyAppMode(mode)` — removes all mode classes, adds the one for `resolveAppMode(mode)`
- `setAppMode(mode)` — calls `applyAppMode`, saves to localStorage, updates button highlights

**Theme (material axis, added 2026-11-07):** `THEMES` registry (`tactile` default; `glass` = clear slabs over a scene or the background photo with Inter Tight type, `paper` = a flat printed planner page with Newsreader + IBM Plex Sans and a warm newsprint palette under light/dark; `comic` = a comic-book page, added 2026-12-08: square panels ruled in 4px ink (`--card-border-width`), Archivo Black + Patrick Hand, cream day / navy night palettes, pastel `--panel-fill-<area>` fills and ink gutters (`--panel-gutter-bg`) under Panels). `appTheme` / `fh_theme` (per device, not synced; unknown values fall back to Tactile). `applyTheme(theme)` toggles `body.theme-<id>` (Tactile = no class); `setTheme()` persists and re-highlights; `renderThemeButtons()` builds `#themeButtons` from the registry (load listener), `highlightThemeButtons()` runs from `openSettings()`. CSS: material tokens on `body` (see CLAUDE.md, Theme axis) with Tactile's values as defaults, the material rules in `✦ MATERIAL`, and one block per theme in `hub-theme.css` (tokens) plus its few structural rules in `✦ THEMES` near the end of `family-hub.css`; a phone tweak (Glass's smaller column radius) sits at the very end. **Adding a theme:** an entry in `THEMES`, a `body.theme-<id>` block (+ `.light-mode` variant) setting the tokens, and any font it needs self-hosted in `fonts/` with an `@font-face` at the top of `hub-theme.css`. Run `npm test` afterwards: `tests/theme-contrast.test.js` picks up the new theme by itself (`looks()` in `tools/theme-check.js` reads the `theme-*` classes from the CSS) and checks it in dark, light and Accessible. Tactile's fonts are pre-cached by `sw.js`; other themes' fonts are runtime-cached on first use.

**Layout (arrangement axis, added 2026-12-07; plan in `docs/layout-axis-plan.md`):** orthogonal to Theme and Colors. `LAYOUTS` registry (`standard` default, `panels`). `appLayout` / `fh_appLayout` (per device, not synced; unknown values fall back to Standard; not `layoutMode`, which is the older portrait/landscape setting). `applyLayout()` sets `<html data-layout>` (also set once at parse time, before first paint) and calls `syncBesidePlacement()`; `setLayout()` persists, re-highlights `#layoutButtons`, and switches Month to Week when Panels turns on, since Month doesn't fit a 3-column panel. `panelsActive()` = Panels chosen **and** `PANELS_MQ` matches (`min-width: 900px`, `min-height: 501px`, landscape); the same query wraps `/* ── Panels layout ── */` in `family-hub.css`, so change them together. Under it, `.layout` is a 12-column `grid-template-areas` grid of slots, six rows plus tick and ctrl along the bottom. Since 2026-12-09 the panels deliberately don't line up, like a comic page: big (the clock, top left, 5 columns × 3 rows), side (the calendar, center, 4 × 4), tall (the right column, full height, where the Assistant and the other `PANEL_MORE_CARDS` sit), top (weather, under the clock), b4 (carousel, beside it, one row), b5 (Countdowns, under the carousel; added 2026-12-09, when it left the more tabs because it filled a full-height column with one line; its rows are a type step up from the sidebar list with tighter padding, so three fit without scrolling), b3 (Meals, the bottom left), b1 and b2 (To-do and Shopping, under the calendar). **Slots (added 2026-12-08):** `PANEL_SLOTS` × `PANEL_CONTENTS` (hero, more, weather, small, calendar, todo, shopping, meals, budget), map `panelSlots` (per device `fh_panelSlots`, slot → content, defaults `PANEL_SLOT_DEFAULTS`; a map that doesn't place every content once is ignored). `applyPanelSlots()` sets `--place-<content>: <slot>` on `.layout`, and each content's CSS `grid-area` reads it. Budget has no panel (removed 2026-12-09; its slot went to Meals) and is hidden under Panels. `setPanelSlot()` swaps when the content is already elsewhere; `renderPanelSlotPicker()` draws the dropdowns in `#panelSlotPicker` (Look & Feel, Panels only). **Carousel:** `PANEL_CAROUSEL_CARDS` (Quote, Dad Joke, Word of the Day) share the `small` content, their body centered and scaled up (`zoom: 1.3`, since the renderers set small inline sizes; Dad Joke only 1.05 with tighter lines, since a joke runs three or four lines and outgrew the panel at 1.3); `renderPanelCarousel()` puts `.carousel-on` on one, advances every `PANEL_CAROUSEL_MS` (20s), and `#panelCarouselDots` picks one (`showPanelCarousel()`). **Ticker:** `#panelTicker` (the bottom row, full width; the row collapses when it has nothing to show) shows `panelTickerQuotes`/`panelTickerNews`, kept by `renderStockCard()`/`renderNewsCard()`, through `renderPanelTicker()`; each part follows its widget switch; still under `prefers-reduced-motion`. **Year drawer:** `#panelYearBtn` in `#panelTabs` calls `toggleYearDrawer()` (`html.year-drawer-open`), which re-renders `renderYearCard()` with twelve months in a 4-column grid (two in the Standard card); `#yearCard` is `position: fixed` on the right under Panels, and a tap outside closes it. The grid and `.cal-column`/`.cal-main-row`/`.sidebar`/`#bottomStrip` are `display: contents`, so cards are placed by id without moving in the DOM. Cards you tap (`PANEL_MORE_CARDS`: Assistant, Home Assistant, Chores) share the `more` content (the tall slot by default): `renderPanelMoreTabs()` (end of `applyWidgetVisibility()` and `applyLayout()`) builds labeled tabs (icon plus the card's title) in `#panelMoreTabs` for the ones this device shows and puts `.panel-more` on the chosen one (`setPanelMoreCard()`, per device `fh_panelMore`), and CSS places that card in the slot under the tabs. With none shown, that slot is left empty. `#yearStrip` is hidden; `besideColumnActive()` returns false. New markup, hidden in Standard: `#heroCard` (`updateHeroCard()`, every 15s while Panels is active and after each weather render: clock, date, current weather from `lastWxData`, the next three events from `upcomingCalendarEvents(3)` (which `getNextCalendarEvent()` now wraps), to-dos due today (`todosDueOnDate()`) and the nearest countdown, all in `.hero-info`, which becomes a caption box over the picture) and `#panelTabs` (the view tabs plus Year, a row inside `.cal-card` under its header, whose own tabs Panels hides; Refocus turns into the phone's round ↺ there too; `switchCalView()` highlights `#panelTab_<view>` alongside `#viewTab_<view>`). `#mealsPanel` (Panels only, hidden in Standard) fills the Meals slot: `renderMealsPanel()` (from `renderCurrentView()`, so every meal-plan snapshot, and `applyLayout()`) shows the next seven days of `mealPlan`, dinner first, else the first meal planned; a tap opens `openMealDetail()`, or `openMealModal(dateKey, 'all')` on an empty day. Under Panels the Week view drops an unplanned day's "+ plan meal" box (the Meals panel plans meals), and the weather card's sun arc is a 48px strip and the 5-day forecast runs across in columns (`.wx-forecast:has(> .wx-day)`), so it fits without scrolling. The Control card is a slim strip in the calendar header's top-right corner (it shares the calendar's grid cell; `.cal-card-header` keeps `--panel-ctrl-w` free for it) and its `#ctrlBody` drops down; it used to take a whole bottom row. **Panel art (added 2026-12-08):** the clock (hero) panel shows a picture. `art/manifest.json` lists pictures by theme, then picture (`hero`, `weather-<cond>`), then `day`/`night` (`art/comic/*.webp`). `loadPanelArt()` (boot step `panelArt`) fetches it once into `panelArt`; `applyPanelArt()` (from `applyTheme()`, `applyAppMode()` and `setPanelArtWeather()`, which the weather render calls) sets `--panel-art-hero` on `.layout` and `.has-art` on `#heroCard`, which pins the picture to the bottom and moves the clock to the top. Day or night follows the sun once weather has loaded (`lastWxData.night`, so a Light page after sunset shows the night picture), Light/Dark Colors before that, Accessible = no art. The hero's caption box is 78% `--surface-solid`, so the scene shows through a little. The current weather's picture wins (`WX_ART_KEY`, Drizzle shares rain; `WX_ART_FALLBACK` storm → rain, fog → clouds), then the plain `hero` picture, then the flat fill. The weather panel gets no full picture (its text fought them). Other cards get art by how much text they carry, through `PANEL_ART_CARDS` (card id → manifest picture, treatment), which `applyPanelArt()` turns into `--panel-art` and an `.art-<kind>` class on each card: **spot** (`spot-todo`, `spot-shopping`), a drawing in the bottom-right corner, on `::before`, in a strip along the bottom the `.card-body` leaves free (`--panel-spot-size`), so no text runs over it; `#mealsPanel` gets `spot-meals` at the right end of its row of days (its body keeps a strip free on the right, not the bottom); **band** (`band-more`, a strip of the house front, shared by the `PANEL_MORE_CARDS`; from December to February a picture's `<name>-winter` version wins when the set has one, June to August its `<name>-summer` one (the band's is the front walk, Word of the Day's the lily pond), and in December a `<name>-december` one beats both; the Quote card's December picture is the decorated front door), the last flex row of the chosen `.panel-more` card, so the scrolling body never sits on it; **faded** (`faded-quote/-joke/-wotd`), the whole picture at 20% under the carousel card. The weather panel, calendar, ticker and control strip get none (weather has no spare corner: a spot sat on its stats row). The spot files are cut out of square Gemini drawings (the circle kept, the white outside made transparent, so one file serves day and night); the faded ones are drawings of the yard (gazebo, frog, koi pond); their night files are the day picture darkened toward the night navy. `#weatherCard`'s base background is `!important` (the condition tint), so its Panels fill is too. Prompts for new art: the "Comic panel art" doc (style block plus scene prompts, made in Gemini from photos). Tokens: `--panel-gutter` (body, `hub-theme.css`) and `--panel-fill-<area>`, unset in the current themes so each panel falls back to `--card-bg` (`--cal-card-bg` for the calendar).

**Comic extras:** `THEME_CAPTIONS` maps a theme to card-title captions (Comic: To-Do "Our heroes must…", Shopping "At the fridge…", Dad Joke "Dad says…", Budget "The treasury"); `applyThemeCaptions()` (end of `applyTheme()`) swaps the h2's last text node and keeps the plain title in `data-plain-title`, and `.narrator-caption` draws it as a lettered box (`--caption-bg`/`--caption-ink`). The calendar has no h2, so its caption is `#calCaption` above the views, one per view (`THEME_CAPTIONS.comic.calendar`: "Meanwhile, this week…", "…this month…", "…today…", "Coming up…"), refreshed by `switchCalView()`. `comicPow(el)` bursts POW! over a to-do's checkbox when it's checked off (from `makeTodoItem()`), Comic only, skipped under `prefers-reduced-motion`. `setTheme('comic')` suggests Panels with a toast when the screen can show it, but doesn't switch. **Holiday flair (added 2026-12-09):** in December, Comic under Panels gets a garland across the top of the page, a ribbon and bow on the clock panel and four paper snowflakes taped where gutters cross. `applyHolidayFlair()` (end of `applyTheme()`, from `saveSettings()`, and hourly so it comes down on New Year's Day) sets `html.holiday-flair` when `holidayFlair` (per device `fh_holidayFlair`, default on, toggle `#holidayFlairToggle` in Look & Feel) is on, the theme is Comic and the month is December. `family-hub.css` § Holiday flair does the rest, inside the Panels media query and `body:not(.colorblind-mode)` (Accessible gets no art). The pieces are grid items in `#holidayFlair` (first child of `.layout`, `display: contents` when on): the garland spans row 1 and hangs in a strip freed by `--hf-strip` (48px) of body top padding; the ribbon and bow read `--place-hero`, so they follow the clock panel's slot, and sit `--hf-ribbon-at` (7%) in from its right edge, clear of the caption box and the house; the snowflakes sit on fixed grid-line crossings (rows/columns 4/4, 4/6, 6/6, 5/8). Art is SVG in `art/comic/holiday/` (garland tile 240×60 repeated across, bow, ribbon tile, three snowflakes), all `pointer-events: none`.

**Icons (added 2026-11-07):** chrome uses Lucide line icons instead of emoji. The sprite is an inline `<svg class="icon-sprite">` of `<symbol id="i-<name>">` right after `<body>` in `family-hub.html` (Lucide v0.460.0, ISC notice in the comment above it), so `<use href="#i-name">` needs no fetch and fits the `'self'` CSP. `icon(name, lead)` in family-hub.js returns the markup (`lead` adds `.ic-lead`, a trailing gap for an icon followed by text outside a flex gap); `SETTINGS_GROUPS`, `THEMES` and `MOTION_ANIMS` items carry an `icon` key. Coverage (2026-11-07): card titles and ↺ refresh buttons, toolbar buttons, Settings nav, the Colors/Theme pickers, Settings toggle labels, section titles, intro badges and Widget Layout rows, modal titles, the Discover Events source tabs and Add button, and the meal planner's tabs and action buttons. CSS in `/* ── Icons ── */` (`✦ MATERIAL`): `.ic` is 1.15em, stroke `currentColor`, fill a 22% `--accent` tint (duotone); card-title icons are stroked in `--accent`. A few open-path icons (refresh-cw, rotate-ccw, rss, eye-off, users, wallet, utensils, check, repeat, link, pen-line, images, image-up, and parts of image/mic) carry `fill="none"` on their shapes, because the fill drew stray wedges across them. **Adding an icon:** copy the inner shapes of `icons/<name>.svg` from the `lucide-static` npm package into a new `<symbol>`, and add `fill="none"` to any open path the fill makes look wrong. JS that swaps an icon at runtime (budget privacy eye/eye-off, TTS volume, geolocation, event editor and meal modal titles, the Assistant's Widget Layout label, the plan-meal and week-ingredients buttons, the meal detail recipe link) sets `innerHTML` from `icon()`, escaping any user text with `esc()`. Card titles use `--font-body` rather than the display face.

**localStorage:** `fh_mode`. A saved `'nautical'`/`'aurora'` (or the older `'amazing'`/`'nautical-light'`) is removed on load, so the device falls back to Auto.

**TV / Display Mode:**
Activated via Settings → Look & Feel → 📺 TV / Display Mode toggle, or by appending `?tv=1` to the URL.
- Adds `body.tv-mode` — hides all edit controls and input chrome, enlarges text, suppresses hover effects
- Cursor hides after 4 s of inactivity (`body.tv-cursor-hidden`); any mouse move restores it
- Escape key exits TV mode
- **State:** `let tvMode = lsGet('fh_tvMode', false);`
- **Key function:** `applyTvMode(on?)` — toggles the class, saves to `fh_tvMode`
- **HTML:** `#tvModeToggle` in Settings → Look & Feel

**Wall display (per device):** Settings → Look & Feel → 🖼 Wall display (`#wallDisplayToggle`, `wallDisplay`, `fh_wallDisplay`, default off, never synced). For a touchscreen read from across the room; it replaced zooming Chromium on the Pi panel, which made event titles huge before chips and sidebar text were legible. `applyWallDisplay()` (load listener + `saveSettings()`) toggles `html.wall-display`; `/* ── Wall display ── */` in family-hub.css sets the root to 20px (literal `rem` sizes and spacing grow 25%) and re-sets the `--text-*` ladder flatter so the small steps gain most (xs 11.2→15.6px, md 16→18.4px), drops event pills to medium weight, and widens the sidebar to 380px at ≥1200px. Event fills go through `eventFill(color)`, which under wall display darkens the color (×0.92 per step, same hue) until `relLuminance()` ≤ 0.30 so text is always white; `parseHexColor()`/`relLuminance()` are shared with `readableTextOn()`. Toggling it calls `renderCurrentView()` because fills are painted inline.

**Motion switches (per device):** Settings → Look & Feel → Motion & effects lists every *endless* animation with its own on/off toggle, so a slow wall panel can stop the ones that keep the browser repainting (on the Pi 3B+ panel: ~33% idle CPU with them running, ~7% paused). `MOTION_ANIMS` (in `// ── Motion ──`, family-hub.js) is the list — `wxIcon`, `sunGlow`, `moonGlow`, `wxTicker` (forecast ticker + snarky line), `asstTicker`, `statusPulse` (`.status-fix`), `choreBadge` (`.chore-redeem-btn`), plus `glass`, the one non-animation: `body.no-anim-glass` drops every `backdrop-filter` with a blanket `!important` (blur is set on too many selectors to outrank one by one). Measured on the panel, blur roughly doubled the longest frames of a calendar swipe (1.1s → 0.5s without it); shadows were left alone since focus and badge rings use them. Off keys live in `motionOff` / `fh_motionOff` — localStorage only, deliberately not Firestore-synced, since the panel and a phone want different answers. `applyMotion()` (load listener + `saveSettings()`) toggles `body.no-anim-<key>`; `renderMotionToggles()` (from `openSettings()`) builds the rows into `#motionToggles` as `#motion-<key>` checkboxes. CSS lives in `/* ── Motion switches ── */` at the end of family-hub.css: each `body.no-anim-<key> <selector>` outranks the animation's own rule on specificity, and a stopped ticker gets `overflow-x: auto` so its tail stays reachable by swipe. Transient animations (spinners, mic, assistant thinking, Easter eggs) are intentionally not listed. **Adding a new endless animation?** Add it to `MOTION_ANIMS` and the CSS block, or the panel can't turn it off.

---

### 6. Widget Placement System

Every widget can be assigned to **Bottom**, **Beside** or **Sidebar** via ⚙️ Settings → Widget Layout.

**Beside (added 2026-11-05).** Day and Agenda are single-column lists and left most of a wide screen empty, while Month and Week need every pixel for their seven columns. So views are grouped by shape: a `'beside'` widget sits in `#besideStrip`, a column next to the events inside `#calMainRow`, only in Day/Agenda. In Month/Week it falls back to the sidebar. `besideColumnActive()` is the gate: Day/Agenda, not mobile, wider than 860px, and not in portrait layout (`portrait-mode`, or `auto-portrait` without `force-landscape`), since those stack the sidebar under the calendar and a third column would squeeze the events. `syncBesidePlacement()` re-runs `applyWidgetPlacement()` only when that gate flips (from `switchCalView()`, the resize listener and `applyLayoutMode()`), so Day ↔ Agenda or Month ↔ Week doesn't move any card (moving resets a card's scroll and the radar map's size). The column's side is per-device `besideSide` (`fh_besideSide`, `'left'` default), applied as `.beside-right` on `#calMainRow`. Its width is `--sidebar-w`, the same custom property that sizes the sidebar column on `.layout` (`clamp(300px, 20vw, 420px)`, so 300px up to a 1500px-wide screen and 384px at 1920; a flat 260px under 1100px; `clamp(380px, 22vw, 480px)` under Wall display at 1200px+, 422px at 1920).

**Weather is a regular widget** since the same change (`weather` key, `#weatherCard`, first in `WIDGET_ORDER`), so it can be hidden, moved Beside/Bottom, and dragged. `resolvedWidgetOrder()` inserts a widget missing from a saved `fh_widget_order` at its canonical position (before the next canonical key already saved) rather than at the end, so existing sidebars kept Weather near the top.

**State:**
```js
const WIDGET_DEFAULTS = { weather: true, shopping: true, todo: true, budget: true, chores: true, wotd: true, quote: true, dadjoke: true, yearstrip: false, assistant: true, countdown: true, news: false, stock: false, homeassistant: false };
let widgetVisibility = { ...WIDGET_DEFAULTS, ...lsGet('fh_widgets', {}) };

const WIDGET_PLACEMENT_DEFAULTS = {          // 'sidebar' | 'bottom' | 'beside'
  weather: 'sidebar', shopping: 'sidebar', todo: 'sidebar', budget: 'sidebar', chores: 'sidebar',
  wotd: 'sidebar', quote: 'sidebar', dadjoke: 'sidebar', yearstrip: 'bottom',
  assistant: 'sidebar', countdown: 'sidebar', news: 'sidebar', stock: 'sidebar', homeassistant: 'sidebar',
};
let widgetPlacement = { ...WIDGET_PLACEMENT_DEFAULTS, ...lsGet('fh_widget_placement', {}) };
let besideSide = lsGet('fh_besideSide', 'left');

const WIDGET_ORDER = [
  { key: 'weather',   id: 'weatherCard'   },
  { key: 'shopping',  id: 'shopCard'      },
  { key: 'todo',      id: 'todoCard'      },
  { key: 'budget',    id: 'budgetCard'    },
  { key: 'chores',    id: 'choreCard'     },
  { key: 'yearstrip', id: 'yearCard'      },
  { key: 'wotd',      id: 'wotdCard'      },
  { key: 'dadjoke',   id: 'dadjokeCard'   },
  { key: 'quote',     id: 'quoteCard'     },
  { key: 'assistant', id: 'assistantCard' },
  { key: 'countdown', id: 'countdownCard' },
  { key: 'news',      id: 'newsCard'      },
  { key: 'stock',     id: 'stockCard'     },
  { key: 'homeassistant', id: 'haCard'    },
];
```
**Key functions:**
- `applyWidgetPlacement()` — moves each card DOM node to `.sidebar`, `#bottomStrip`, `#besideStrip` (only while `besideColumnActive()`), or (under 640px, for shopping/todo/homeassistant only) its section wrapper in the mobile Lists sheet, in canonical order, then calls `applyWidgetVisibility()`. **Placement is desktop-only** otherwise: `.sidebar` itself is hidden on mobile (see §20); crossing the breakpoint re-distributes (resize handler).
- `applyWidgetVisibility()` — shows/hides each card, and hides `#bottomStrip`/`#besideStrip` when they hold no visible card; handles yearstrip special case (sidebar→`#yearCard`, bottom→`#yearStrip`). On mobile, if Home Assistant's widget was just disabled (locally or via settings sync) while its Lists-sheet section was open, it bounces the sheet to Shopping (see §20).

**Special case — Year at a Glance:**
- In **sidebar**: `#yearCard` (shows 2 months with ‹/› navigation)
- In **bottom**: `#yearStrip` (6-month horizontal strip, always inside `.cal-column`)

**Special case — Chore Chart:**
- In **sidebar**: per-member sections stacked vertically; add-row below card body
- In **bottom**: per-member sections tiled horizontally in a scrollable `.chore-members-row` flex container; add-row moves to the right side via CSS grid on `#choreCard`

**Drag-and-drop reordering:** `initWidgetDragDrop()` injects a `.widget-drag-handle` (⠿) into every card's `.card-header`; dragging a card onto another moves it into that card's slot in `widgetOrder` (`fh_widget_order`). It runs on Pointer Events (`startWidgetDrag()` → `moveWidgetDrag()` → `endWidgetDrag()`, with pointer capture on the handle and `elementFromPoint()` to find the card underneath), not HTML5 drag-and-drop: Chromium never starts an HTML5 drag from a finger on Linux, so until 2026-11-05 the wall panel's touchscreen couldn't reorder at all. The handle has `touch-action: none` so a finger drags instead of scrolling, and `autoScrollWidgetDrag()` scrolls the card's column while the pointer is within 60px of its top or bottom edge. The handle is always visible and finger-sized under `@media (hover: none)` and Wall display. Desktop-only in effect (`.sidebar`/`#bottomStrip` are), but the handle itself isn't gated by `isMobile` — it's hidden separately inside the mobile Lists sheet (`.mobile-sheet-body .widget-drag-handle`, family-hub.css) since a card's position there is fixed by `MOBILE_SHEET_SECTIONS` (§20), not draggable.

- `besideColumnActive()` / `syncBesidePlacement()` — see **Beside** above.

**Special case — Year at a Glance / Chore Chart Beside:** both only special-case `'bottom'`, so Beside behaves like Sidebar (`#yearCard`, stacked chore sections).

**HTML anchors:** `#bottomStrip` (inside `.cal-column`), `#calMainRow` / `#besideStrip` (inside `.cal-column`, wrapping `.cal-card`), `.sidebar`, `#besideSideSelect` (Settings → Widget Layout)

**localStorage:** `fh_widgets`, `fh_widget_placement`, `fh_besideSide`

---

### 7. Shopping List

**Backend:** Firebase Firestore collection `shopping`
**Key functions:**
- `addShop()` — adds item to Firestore
- `toggleShop(id)` — marks item done/undone
- `clearDoneShopping()` — removes completed items only (confirms with nothing — immediate)
- `clearAllShopping()` — removes all items after `confirm()` dialog
- `renderShopList(entries)` — one flat list. Aisle categories (the add-row dropdown, grouped headers, and the Settings → Shopping category list) were removed 2026-10-20; old items may still carry a `category` field, which nothing reads. 📱 SMS (`#smsTriggerBtn`, icon only) sits in the add row before Add (2026-11-06, mirroring To-Do's ⋯ so both Add buttons end flush right; both share `.list-input-icon-btn`), not in the card header
- `toggleSmsPopover(event)` — shows/hides SMS contact picker
- `buildShoppingBody()` — formats the list into the message text (pending items only, if any are pending; otherwise everything)
- `sendToContact(phone)` — opens an `sms:` URL with `buildShoppingBody()`'s text pre-filled

**SMS popover:** `.sms-popover` uses a solid opaque background (`#1e2130` dark / `#f5f6fa` light) so it's readable over background photos.

**HTML anchors:** `#shopList`, `#shopInput`, `#shopEmpty`, `#smsPopover`, `#smsTriggerBtn`

**Mobile (2026-09-24):** `#smsTriggerBtn` goes icon-only inside the Lists sheet — its `.sms-btn-label` span ("SMS ▾") is hidden under `.mobile-sheet-body #smsTriggerBtn .sms-btn-label` (family-hub.css), leaving just 📱. The feature itself still works there (`sendToContact()`'s `sms:` link opens the phone's own Messages app, arguably the one place it works best), it just didn't need a full text button in an already-tight header row.

**SMS recipients:** derived from family members with a phone number (Settings → Family) via `getSmsContacts()` — no separate contact list. The legacy `fh_smsContacts` localStorage list is migrated into member phone numbers on load by `migrateSmsContactsToMembers()` (name-matched to existing members; unmatched nicks become new members).

---

### 8. To-Do List

**Backend:** Firebase Firestore collection `todo`
**Firestore schema:** `{ text, done, by, createdAt, dueDate?: 'YYYY-MM-DD', assignedTo?: string }`

**State:**
```js
let todoItems      = [];  // in-memory mirror of Firestore 'todo' (or localStorage fallback)
let familyMembers  = JSON.parse(localStorage.getItem('fh_familyMembers') || '[]');
```
**Key functions:**
- `addTodo()` — reads text + optional dueDate + assignedTo, writes to Firestore
- `renderTodoList()` — re-renders `#todoList` from `todoItems`; list scrolls at `max-height: 220px`
- `clearDoneTodo()` — removes completed items only
- (No clear-all for To-Do: removed 2026-10-20 at the family's request; only ✕ done remains)
- `todosDueOnDate(dateKey)` — returns todos with `dueDate === dateKey` that are not done

**localStorage:** `fh_familyMembers`

---

### 9. Settings Modal

**Key functions:** `openSettings()`, `closeSettings()`, `saveSettings()`, `switchSettingsTab(tab)`, `renderSettingsNav()`
**Tabs:** driven by the `SETTINGS_GROUPS` registry (nav groups → `{tab, label, desktopOnly?}` items) — `renderSettingsNav()` builds the nav from it and filters out `desktopOnly` items when `isMobile`, so adding a tab needs no separate mobile-visibility code. Current groups:
- **General:** `look` (🎨 Look & Feel) · `screensaver` (🖼 Images, desktopOnly) · `family` (👨‍👩‍👧 Family) · `assistant` (🤖 Assistant)
- **Calendar:** `calendar` (📅 Calendar — two `.settings-group-head` groups: "Calendar sources" (Google Calendars, ICS subs) and "Added by the hub" (Countdowns, Birthdays, 🔁 Recurring). Recurring replaced the separate Medications and Trash & Recycling sections: one list for anything on a schedule, each item `{ name, emoji, color, startDate, every, unit: day|week|month|year, weekdays (week only), time ('' = all-day) }`, shown as the one `local_recurring` calendar. A month/year rule repeats on the start date's day of month, clamped to the last day in shorter months) · `school` (🏫 School — School Day Cycle + Hourly Class Schedule, see the `SCHOOL DAY CYCLE` anchor-map entry near the top of this file) · `events` (💡 Events) · `mow` (🌿 Mowing, desktopOnly)
- **Widgets:** `widgets` (🧩 Widget Layout, desktopOnly) · `weather` (🌤 Weather, desktopOnly) · `feeds` (📊 Feeds, desktopOnly) · `shopping` (🛒 Shopping) · `chores` (⭐ Chores, desktopOnly) · `meals` (🍽 Meals) · `homeassistant` (🏠 Home Assistant)
- **Advanced** *(gated)*: `eggs` (🥚 Easter Eggs) — hidden until unlocked

There is no dedicated `todo` or `budget` tab — To-Do and Budget have no Settings surface of their own (To-Do's only settings touchpoint is the assignee dropdown, populated from Family; Budget is managed entirely in its sidebar card, see §12).

**HTML anchor:** `#settingsModal`, `#settingsModalGear` (triple-click target in modal `<h2>`)
**Pattern:** Each tab has a `.settings-panel[data-panel="X"]` div; `switchSettingsTab` toggles `.active` on both the nav button and the matching panel — generic, keyed only by `data-panel`/`data-tab` matching `tab`
**Easter eggs unlock:** `handleSettingsGearClick()` — triple-click on `#settingsModalGear` within 700ms adds `body.eggs-unlocked`, revealing the 🥚 tab

---

### 10. Year at a Glance

Two rendering modes depending on widget placement:

**Sidebar mode (`#yearCard`):**
- Shows 2 mini-months at a time
- ‹/› navigation buttons in card header
- "Today" button appears when navigated away from current month
- State: `let yearCardOffset = 0;`
- Functions: `renderYearCard()`, `changeYearCardMonth(delta)`, `resetYearCard()`, `updateYearCardTodayBtn()`

**Bottom mode (`#yearStrip` inside `.cal-column`):**
- 6-month horizontal strip (always constrained to calendar column width)
- State: `let stripStartMonth = 0;`
- Functions: `renderYearStrip()`, `changeStripMonth(delta)`, `resetStripToToday()`
- `renderYearStrip()` calls `renderYearCard()` at its top to keep both in sync

**HTML anchors:** `#yearCard`, `#yearCardBody`, `#yearCardTodayBtn`, `#yearStrip`, `#miniGrid`

**Today and the current week (2026-11-07):** in both modes today is a full accent circle (`.mini-day.today` / `.year-card-day.today`: fixed 1.8em square, `border-radius: 50%`, accent halo). The fixed size matters: each day sits in a centred flex column, so an unsized fill shrank to the digits and read as a thin sliver. The current week gets an 18% `--accent` band. The sidebar card has real week rows (`.year-card-week-row.today-week`); the strip's grid is flat, so `renderYearStrip()` tags that week's seven cells `.mini-week-today` (plus `.wk-start`/`.wk-end` for the rounded ends), and `.mini-cal-grid` has no column gap so the band stays unbroken.

---

### 11. Meal Planning

**State:**
```js
let mealPlan       = lsGet('fh_mealPlan', {});
// { 'YYYY-MM-DD': { breakfast: {name, description, recipeUrl, ingredients[]}, lunch, dinner } }
let mealAiKey      = localStorage.getItem('fh_mealAiKey')    || '';
let mealAiProvider = localStorage.getItem('fh_mealAiProvider') || 'gemini';
let mealDietPrefs  = lsGet('fh_mealDietPrefs', []);  // synced via Firestore settings/mealDietPrefs doc
let mealPantryDef  = localStorage.getItem('fh_mealPantry')   || '';
```
**Key functions:**
- `openMealModal(dateKey, mealType)` — opens the suggestion/planner modal (also the fallback when an empty slot is clicked)
- `generateMealSuggestions()` — builds prompt, calls AI, renders results
- `callMealAI(prompt)` — fetches from Gemini or OpenAI
- `acceptMealSuggestion(i)` — saves to `mealPlan`, updates calendar views
- `addIngredientsToShoppingList(i)` — pushes ingredients to Firestore shopping

**Meal Detail modal** (opens when clicking an *already-planned* meal in Week/Day view):
- `openMealDetail(dateKey, mealType)` — populates the detail popup; falls back to `openMealModal` if the slot is empty
- `closeMealDetail()`
- `fetchMealImage(name)` — best-effort dish photo, four passes, returning `{ url, stock }` (or `null` for a blank name) and caching per lowercased name in `_mealImgCache`. **1.** exact name against TheMealDB (free, keyless) · **2.** name with leading adjectives/cooking methods stripped (`STRIP_WORD`) · **2b.** from the main food noun (`MEAL_MAIN_NOUN`) to the end, then the bare noun · **3.** a LoremFlickr food photo, which always returns something. A query is never spent twice across passes. `stock:true` marks a representative image (passes 2b and 3) — the UI shows `#mealStockLabel` and does **not** persist it; passes 1–2 are the actual dish, so they are persisted. Never throws: a failed lookup is a miss.
- `MEAL_MAIN_NOUN` — proteins and dish forms TheMealDB is worth asking about alone, with a trailing `(?:e?s)?` so plurals match ("Meatballs", "Potatoes"). Cookware (`skillet`, `sheet pan`) is deliberately absent, so a name like "Tuscan Skillet Supper" finds no noun and goes straight to the stock fallback.
- `persistMealImage(dateKey, mealType, url)` — writes an exact match onto the meal via `setMealInFs` so later opens are instant and survive reloads. `openMealDetail()` reads `meal.image` **first** and skips the lookup entirely when it's set.
- Emoji placeholder (`#mealDetailImgPlaceholder`) shows until `img.onload` fires, so it remains the final fallback if an image fails to load. Tests: `tests/meal-image.test.js`.
- `toggleMealAdjust()` — reveals/hides the Adjust section; seeds `_mealDetailIngredients` from the current meal and renders the chip editor
- `addAdjustPreset(label)` — appends a quick-adjust chip's text to the instruction input (de-duped)
- `adjustMeal()` — re-generates the current meal via `callMealAI` per the user's adjustment, replaces it via `setMealInFs` (optimistic local update), and re-opens the detail
- `deleteMealFromDetail()` — `removeMeal()` + close
- Actions: **Keep** (close, no change) · **Adjust** (edit ingredients directly, or regenerate the whole meal with AI) · **Delete**

**Adjust pane — direct ingredient editing** (no AI call; separate from the AI regenerate box below it):
- `_mealDetailIngredients[]` — working copy of the open meal's ingredients while the Adjust pane is shown
- `addMealDetailIngredient()` / `removeMealDetailIngredient(i)` / `renderMealDetailIngredientEdit()` — manage the chip list (`#mealDetailIngredientEdit`, class `.meal-ing-chip`, same pattern as the manual-entry chips)
- `saveMealDetailIngredients()` — persists `_mealDetailIngredients` onto the meal via `setMealInFs` and re-opens the detail
- `addMealDetailIngredientsToShopping()` / `addMealIngredients(idx)` — both call the shared `addIngredientsToShopping(ingredients, label)` helper (dedupes against local shopping items when `!db`)

**Meal remove buttons:**
- Week view: each meal chip has a `✕` remove button (`.meal-remove-btn`) revealed on hover
- Day view: each meal slot has an inline remove button (`.day-meal-remove-btn`)

**HTML anchors:** `#mealModal`, `#mealSuggestionsWrap`, `#mealGenerateBtn`, `#mealDetailModal`, `#mealDetailImg`, `#mealDetailImgPlaceholder`, `#mealAdjustSection`, `#mealAdjustChips`, `#mealAdjustInput`, `#mealDetailIngredientEdit`, `#mealDetailIngredientInput`

**Add-a-Meal modal tabs** (`#mealModal`): three ways to fill a slot, one shown at a time via `.event-tab` pills (reused from Event Discovery) — `selectMealModalTab('ai'|'manual'|'recipebox')` toggles `#mealTabAi` / `#mealTabManual` / `#mealTabRecipebox`. Defaults to `'ai'` each time `openMealModal()` opens.

**External:** TheMealDB `search.php?s=` (keyless) for dish photos — covered by CSP `connect-src https:` / `img-src https:`.

**localStorage:** `fh_mealPlan`, `fh_mealAiKey`, `fh_mealAiProvider`, `fh_mealDietPrefs`, `fh_mealPantry`, `fh_mealLoadingMsgs`, `fh_mealTemplates` — `fh_mealDietPrefs` (Firestore `settings/mealDietPrefs` doc) and `fh_mealTemplates` (Firestore `mealTemplates` collection) are no-Firebase fallbacks only; `saveMealTemplate()`/`deleteMealTemplate(id)` manage the templates collection.

**Manual meal entry** (in `#mealModal`, alongside the AI suggester): type a dish name (+ meal-type picker when opened from an "all" slot) and add ingredients one at a time into a chip list, then **✓ Add This Meal** calls `setMealInFs(dateKey, mealType, {name, description:'', ingredients})` directly — no AI call.
- `addManualIngredient()` / `removeManualIngredient(i)` / `renderManualIngredientList()` — manage `_manualMealIngredients[]`, the working list for the form (chips rendered into `#manualMealIngredientList`, class `.meal-ing-chip`)
- `saveManualMeal()` — reads `#manualMealName` + `_manualMealIngredients`, saves the meal, and (if `#manualMealSaveToBox` is checked) also calls `saveRecipeBoxItem()`

**Recipe Box** (`recipeBox` collection — individual reusable dishes, distinct from `mealTemplates` which save a whole *week*):
```js
let recipeBox = lsGet('fh_recipeBox', []);
// [{ id, name, ingredients: [...], createdAt: 'YYYY-MM-DD',
//    // optional — populated by URL import, absent on hand-typed recipes:
//    instructions: [...], description, image, sourceUrl, sourceName,
//    servings, totalTime /* minutes */, author, cuisine, paywalled }]
```
- `RECIPE_EXTRA_FIELDS` / `recipeExtras(src)` — the optional field list, and the picker that keeps only populated ones. **Firestore rejects `undefined`**, so every write of a recipe-shaped object goes through `recipeExtras()` rather than spreading raw parsed data
- `saveRecipeBoxItem(name, ingredients, extra)` / `deleteRecipeBoxItem(id)` — Firestore `recipeBox` collection when `db` exists, else `fh_recipeBox` localStorage fallback (same pattern as `mealTemplates`). `extra` is optional — hand-typed recipes omit it
- `recipeToMeal(r)` — recipe record → meal record, mapping `sourceUrl`→`recipeUrl` and `totalTime`→`prepTime` so the existing meal-detail popup renders imported content with no changes to its own field names
- `useRecipeBoxItem(id)` — applies a saved recipe straight to the date/meal-type the modal is open for, then closes the modal
- `renderRecipeBoxPicker()` — filters `recipeBox` by `#recipeBoxSearch` text, renders **+ Use** rows into `#recipeBoxPickList` (inside `#mealModal`); imported recipes get a `.recipe-src-badge` source chip
- `renderRecipeBoxList()` — management list (name + step/ingredient counts + **source ↗** link + delete) rendered into `#recipeBoxList` in Settings → Meals

**localStorage:** `fh_recipeBox` — Firestore `recipeBox` collection is authoritative when `db` exists; localStorage is the no-Firebase fallback only (same migration pattern as `fh_mealTemplates`).

**Import a recipe from a URL** (`schema.org/Recipe` JSON-LD) — in `#mealTabRecipebox`, below the picker. Generic: any site emitting Recipe JSON-LD works (NYT Cooking, AllRecipes, Serious Eats, food blogs). Not an NYT-specific integration; NYT Cooking is the motivating case.

**Backend:** `netlify/functions/recipe.js` — `GET /.netlify/functions/recipe?url=<encoded>`
- `200 → { ok:true, recipe }` · `422 → { ok:false, error:'no-recipe' }` (page fetched, no Recipe JSON-LD) · `4xx/5xx → { ok:false, error }`
- Server-side because browsers can't fetch cross-origin recipe pages. Sends a browser-like User-Agent (recipe sites 403 bot UAs), 15s `AbortController` timeout, 5MB cap, content-type check, and the same hostname SSRF guard as `ics.js`/`news.js`
- Parser handles every JSON-LD shape in the wild: `@type` as string *or* array, nesting under `@graph`/`mainEntity`, instructions as a string / string[] / `HowToStep[]` / `HowToSection` groups, `image` as string / array / `ImageObject`, ISO-8601 durations (`PT1H15M` → minutes), and `recipeYield` as string / number / array. A malformed JSON-LD block is skipped rather than failing the import
- Pure helpers exported on `_test` → `tests/recipe.test.js` (50 cases, no network; handler tests stub `global.fetch`)

**Client:** `importRecipeFromUrl()` → `renderRecipeImportPreview()` → `saveImportedRecipe()` (Recipe Box only) or `useImportedRecipe()` (saves **and** fills the open slot). `clearRecipeImport()` resets; `_pendingRecipeImport` holds the parsed recipe between fetch and save. Anchors: `#recipeImportUrl`, `#recipeImportBtn`, `#recipeImportStatus`, `#recipeImportPreview`.

**Instructions display:** `#mealDetailSteps` in the meal detail popup — a collapsed `<details>` with a numbered `<ol>`, shown only when `meal.instructions` is non-empty (AI-suggested meals have none). Collapsed by default so a long method doesn't push Keep/Adjust/Delete off a wall-panel screen.

**Why NYT Cooking works while paywalled:** it serves the complete Recipe JSON-LD unauthenticated even when `isAccessibleForFree: false` — the paywall gates the human-facing render, not the structured metadata (probe 2026-07-06). **This is undocumented page behavior, not a contract.** When it stops holding, the function returns `no-recipe` and the UI points at "Type It In"; `recipe.paywalled` is stored so a recipe's origin stays visible.

---

### 12. Budget

**Backend:** Firebase Firestore collection `budget` (ordered by `createdAt`) — real-time via `onSnapshot`

**Context-sensitive display:** `renderBudgetCard()` reads `calView` and `calViewDate` to show the right period:
- Month view → "Total Bills this Month" in `#budgetTotalCard` sidebar pill
- Week view → "Total Bills this Week" in `#budgetTotalCard` sidebar pill
- Day view → "Bills Today" (pill hidden; detail shown in `#budgetCard` only)
- Card hidden entirely when no items fall in the current period

**Per-device privacy toggle:** `budgetHidden` (`fh_budgetHidden`, default `false`) hides $ content — the sidebar card's bill list/totals/Add button, *and* every calendar view's bill pills (Month's `.cal-event-budget`, Week's `.week-budget-strip`, Day's `.budget-day-section`) — while leaving the sidebar card and its 👁/🙈 toggle button visible so it can be flipped back on without opening Settings. `budgetEventsForDate(dateKey)` is the single gate: it returns `[]` whenever `budgetHidden` is true, and every calendar render path reads budget-by-date through it, so gating lives in one place. `toggleBudgetPrivacy()` flips the flag, persists it to `localStorage` (not synced — per-device on purpose, same reasoning as the Home Assistant token), and calls `renderCurrentView()`, which re-renders the active calendar view and ends by calling `renderBudgetCard()` → `applyBudgetPrivacy()`, refreshing both surfaces from one call. Independent of `widgetVisibility.budget`, which controls whether the sidebar card exists on a device at all — a device can keep the card enabled and just toggle content visibility with this instead.

**Mobile control (2026-09-24):** the sidebar card's 👁/🙈 button doesn't exist on mobile (sidebar is unconditionally hidden under 640px — §20), so `budgetHidden` had no mobile control at all even though it gates Month's pills and Day's "Bills Due Today" section, both of which mobile can see. `#calBudgetPrivacyBtn` puts the same toggle in the calendar header (beside the 🏠 Lists icon in `.cal-title-zone`, 2026-09-24), shown only when `isMobile && budgetItems.length` — no point surfacing it for a household that hasn't entered any bills. `applyBudgetPrivacy()` sets its icon/title identically to the sidebar button and drives its visibility; the `resize` listener calls `applyBudgetPrivacy()` on every breakpoint crossing (alongside `applyWidgetPlacement()`) so it appears/disappears correctly without a page reload.

**State:**
```js
let budgetItems = []; // live from Firestore onSnapshot
let budgetHidden = lsGet('fh_budgetHidden', false); // per-device privacy toggle
```
**Key functions:**
- `budgetDatesInRange(item, startD, endD)` — returns `['YYYY-MM-DD', ...]`
- `budgetEventsForDate(dateKey)` — budget items due on one date; gates on `budgetHidden` (see above)
- `renderBudgetCard()` — context-sensitive; called from `renderCurrentView()`; ends with `applyBudgetPrivacy()`
- `applyBudgetPrivacy()` / `toggleBudgetPrivacy()` — the privacy toggle
- Firestore `onSnapshot` (collection `budget`) keeps `budgetItems[]` live

**HTML anchors:** `#budgetCard`, `#budgetTotalCard`, `#budgetTotalInner`, `#budgetCardLabel`, `#budgetPrivacyBtn`, `#budgetHiddenNotice`, `#budgetAddBtn`, `#calBudgetPrivacyBtn` (mobile-only privacy toggle, in the calendar header — §20)

**localStorage:** `fh_budgetItems` (fallback only, auto-migrated to Firestore on first Firebase-enabled run) · `fh_budgetHidden` (always local — per-device privacy toggle, never synced)

---

### 13. Word of the Day

**API:** `${DICT_API_BASE}/{word}` — free, no key
**Fallback:** `WOTD_FALLBACKS` object contains built-in definitions for common words in the list — used when the API is unavailable; never shows blank.
**State:** Cached in localStorage as `{ date, word, phonetic, partOfSpeech, definition, example }`. Cache is rejected if `definition` is empty (forces re-fetch).
**Word source:** `WOTD_WORDS` array (~74 curated words), picked by `dayOfYear % length`
**Key functions:** `loadWotd(force)`, `renderWotd(w)`, `refreshWotd()`
**HTML anchors:** `#wotdCard`, `#wotdBody`
**localStorage:** `fh_wotd`

---

### 14. Dad Joke of the Day

**API:** `${DADJOKE_API_BASE}/` with `Accept: application/json` — free, no key
**Key functions:** `loadDadJoke(force)`, `renderDadJoke(joke)`, `refreshDadJoke()`
**HTML anchors:** `#dadjokeCard`, `#dadjokeBody`
**localStorage:** `fh_dadjoke`

---

### 15. Family Assistant

Gemini-powered chat (shares the Meals key `mealAiKey`) with live family-data context. See `ASSISTANT_BACKLOG.md` for the enhancement roadmap.

**Assistant rename:** Name is user-configurable. `applyAssistantName()` updates the card title, aria-labels, and the `#assistantWidgetLabel`. Named personalities: naming the assistant **Jarvis**, **HAL 9000**, or **Alfred** injects a character voice into `buildAssistantContext()`.

**State:** `assistantHistory` (persisted to `fh_assistantHistory`, last 40 half-turns; user turns carry `at` ms, and `assistantContents()` strips it and prefixes turns from an earlier day with the day they were sent so yesterday's "tomorrow" isn't read as today's, and drops the app's ✓/⚠️ result lines from model turns so Gemini can't learn to fake them, carrying them instead as a "Done:/Failed:" app note prefixed to the next user turn so Gemini still knows what an action actually did; a ✓/⚠️ line in a fresh reply is stripped and, with no action tag behind it, replaced by a "nothing was changed" warning), `shopItemsCache`, `ASSISTANT_QUICK_PROMPTS` (empty-state chips — keep current as capabilities grow).
```js
let assistantName = localStorage.getItem('fh_assistantName') || 'Family Assistant';
```

**Key functions:**
- `buildAssistantContext()` — builds the system prompt (calendar 7d, to-dos, shopping, budget, weather location) + the ACTIONS spec
- `panelSpeaker()` / `assistantAddressee()` — who the Assistant addresses. A phone uses "Your name" (`userName`). With Wall display on, the panel is shared, so the prompt says the speaker is unknown and bans names and sir/ma'am/Master (the Jarvis and Alfred persona notes drop their honorific line there). If a recent user turn says "It's Karen" / "this is Jack" / "I'm Matt" (matched against `familyMembers` names only), that member is addressed by name. It only counts within the current burst of chat: a gap of `PANEL_SPEAKER_GAP_MS` (10 min) between user turns, or since the last one, resets to unknown, because history persists for days and someone else is probably at the panel by then. The persona phrase triggers in `checkAssistantEasterEgg()` use the same addressee
- `sendAssistantMessage()` — calls Gemini, then `extractAssistantActions()` → `await executeAssistantActions()`
- `extractAssistantActions(raw)` — pulls `[ACTION:type:value]` tags; multi-arg values use a `|` delimiter
- `refreshAssistantCalendar()` / `assistantEventsOn(dateStr)` — the Assistant's own calendar window. `calEventCache` only holds the period on screen (`loadAllCalendars()` resets it to one day in Day view, one month in Month view), so the Assistant fetches today + `ASSISTANT_CAL_DAYS` (30) from each Google calendar into `assistantCalCache` (10-minute TTL, reset by every `loadAllCalendars()` so its own adds/edits show up). `assistantEventsOn()` merges that with whatever else `calEventCache` holds for the date (ICS subs already span months; local calendars), minus holidays. `buildAssistantContext()` lists days 1-7 with times, days 8-30 as titles only, and a **Birthdays** section from the hub's `birthdays` list sorted by next occurrence with the age they're turning. Called before both the chat and the daily briefing build their context. `cacheCalEvents(target, calId, items, color, holiday)` (hoisted out of `loadAllCalendars()`) fills either cache
- `geminiFetch(body)` — every Gemini call goes through it. With `mealAiKey` (`fh_mealAiKey`, per device) set it calls Gemini directly; blank (the normal production case) it posts to `/.netlify/functions/ai`, which holds `GEMINI_KEY`. No feature gates on `mealAiKey` any more. A non-JSON reply from the proxy path (no function: python http.server's 501 or a 404 page) becomes a JSON error telling you to run `netlify dev` or add a key. The function refuses any request whose `Origin` host isn't the `Host` it arrived on (403) and any model other than its `DEFAULT_MODEL` (400), and returns errors as `{ error: { message } }`
- `executeAssistantActions(actions, said)` *(async)* — dispatches to per-action `assistant*()` handlers; returns confirmation strings appended to the reply
- Confirm cards — `addEvent`/`editEvent`/`removeEvent` don't run from `executeAssistantActions()`. `describeEventChange()` runs the same checks (signed in, event found and editable, something to change; for adds, a title plus a date/time `_addEventWhen()` can read, which also phrases the day as "Sat, Oct 31, 3:00 PM" so a wrong "tomorrow" is visible before Yes) and either returns the ⚠️ error immediately or queues `{ id, type, parts, question }` in `assistantPendingConfirms`. `renderAssistantMessages()` appends a Yes/No card per pending item (`renderAssistantConfirms()`, `.assistant-confirm`), and `resolveAssistantConfirm(id, yes)` runs `assistantAddEvent`/`assistantEditEvent`/`assistantRemoveEvent` only on Yes, pushing the result (or "left it as it is") as a model turn. Adds joined 2026-10-30, after one landed on the wrong day. Cards are in-memory only, so a reload drops an unanswered one. The system prompt tells Gemini to phrase these as pending, not done
- `renderAssistantMessages()` — renders chat / empty-state chips; `useQuickPrompt(text)` sends a chip
- `initAssistantVoice()` — Web Speech mic **input**
- `toggleGeminiRecording()` / `transcribeAssistantVoice()` / `blobToWav16k()` — Gemini voice fallback. When `SpeechRecognition` fails with `'network'` (Chromium builds without Google's speech keys, e.g. Raspberry Pi OS's), `initAssistantVoice()`'s `onerror` flips `assistantVoiceEngine` to `'gemini'` for that device (`fh_voiceEngine`). From then on `toggleAssistantMic()` records with `MediaRecorder` (tap to start, tap to stop, 20s cap `GEMINI_VOICE_MAX_MS`), re-encodes to 16 kHz mono WAV (on Gemini's documented audio list, unlike the recorder's WebM), asks Gemini via `geminiFetch()` to transcribe, and auto-sends the transcript through `sendAssistantMessage()`.
- `speakAssistant(text)` / `toggleAssistantTTS()` / `updateAssistantTtsBtn()` / `stopAssistantSpeech()`: voice **output**. Gated by `assistantTTS` (`fh_assistantTTS`, default off), toggled by the header 🔇/🔊 button. Replies (markdown/emoji stripped) are spoken by **Gemini text-to-speech** (`GEMINI_TTS_MODEL`, `fetchGeminiSpeech()`): the `{ tts: true }` path of `/.netlify/functions/ai` (or the Interactions API directly with a device `mealAiKey`), played through a shared Web Audio context (`readyAssistantAudio()`), so no CSP `media-src` change. `ASSISTANT_VOICES` picks the voice by `assistantName`: Charon by default, Algenib with a butler style for Alfred, Iapetus with a refined British style for Jarvis (the accent comes from the style text; without it Iapetus read as American, 2026-11). `#assistantVoiceStatus` (`setAssistantVoiceStatus()`) shows "🔊 Preparing voice…" while Gemini works and "🔊 Reading aloud…" while the audio plays, clearing when it ends. If Gemini errors, is blocked from playing, or takes over 20s, `speakWithDeviceVoice()` uses `speechSynthesis` instead (Piper on the wall panel), with times rewritten first (`speakableTimes()`: `1:00 PM` → "1 P M", `1:05` → "1 oh 5") because Piper read them digit by digit; no status line there, since on the Pi Chromium reports "start" at once and never reports "end". `stopAssistantSpeech()` (new send, clear chat, 🔇) stops either. The ☀️ Briefing pill reads the briefing aloud too (`loadDailyBriefing({ speak: true })` via `speakBriefing()`, same 🔊 gate), and dismissing the banner stops that reading only; the once-a-day auto-open (`maybeAutoBriefing()`) stays silent. Chosen 2026-10-29: on the Pi 3 panel Gemini started a 12.6s reply after ~6s, Piper after ~22s.
- **Briefing extras (2026-11-05):** `loadDailyBriefing()` adds two kid-friendly bits to the prompt, worked into the paragraph. `funDaysFor(date)` looks up `FUN_DAYS` (`'MM-DD'` → name) and `FUN_DAYS_FLOATING` (nth weekday of a month, e.g. National Donut Day = first Friday in June), a hand-kept list because no free authoritative source exists and Gemini invents national days from memory; edit the table to add or drop days. `fetchOnThisDay(date)` reads Wikipedia's keyless `rest_v1/feed/onthisday/events/MM/DD` (CORS `*`, ~400KB), drops entries matching `ON_THIS_DAY_AVOID` (wars, violence, crime, disasters), keeps up to 25 and caches them per day in `fh_onThisDay`; the prompt then has Gemini pick one a young child would enjoy and steer away from war, violence, crime, disasters, death and politics, or skip it. A failed fetch just leaves the tidbit out.

**Action vocabulary** (`[ACTION:...]`): `addShopping` · `addTodo` · `completeTodo` · `checkShopping` · `addEvent:YYYY-MM-DD|HH:MM|Title|Member` (Google Calendar `primary`; `allday` for no time; `Member` optional) · `editEvent` · `removeEvent` · `setMeal:YYYY-MM-DD|mealType|Name` · `addBudget:Name|Amount|frequency`. Handlers: `assistantAddShopping/AddTodo/CompleteTodo/CheckShopping/AddEvent/EditEvent/RemoveEvent/SetMeal/AddBudget`, plus `fuzzyTextMatch()`.

**Member routing:** `assistantAddEvent()` assigns a family member (writes `extendedProperties.private.fhMembers`, which drives `applyMemberColors()`). The `Member` arg is resolved via `resolveFamilyMember()` (strips possessives, longest-name-first partial match); if omitted, `detectMemberInTitle()` still picks up a member named in the title (e.g. "Jake's dentist" → Jake). The system prompt instructs the model to fill `Member` for person-specific events.

**HTML anchors:** `#assistantCard`, `#assistantCardTitle` (renamed by `applyAssistantName`), `#assistantMessages`, `#assistantInput`, `#assistantMicBtn`, `#assistantTtsBtn`, `.assistant-chip`
**localStorage:** `fh_assistantTTS` (bool — read replies aloud), `fh_assistantName` (string — display name), `fh_voiceEngine` (`'browser'` | `'gemini'` — per-device mic engine, set automatically)

**Mobile surface (added 2026-09-17):** `#assistantCard` is reparented into `#mobileSheetAssistant` under 640px via `MOBILE_SHEET_SECTIONS.assistant` (§20), with its own Lists-sheet tab (`#mobileListsAssistantTab`, hidden unless `widgetVisibility.assistant`). Its Settings tab (`SETTINGS_GROUPS`, tab `'assistant'`) is reachable on mobile too — no `desktopOnly` — so the Gemini API key can be set from a phone; in production `mealAiKey` blank routes through `/.netlify/functions/ai` anyway, so a phone-specific key isn't required for the chat itself to work. `initAssistantVoice()` needed no changes to become reachable — it already feature-detects `SpeechRecognition`/`webkitSpeechRecognition` and was already called unconditionally from the load listener. Two copy changes made the mic-blocked/mic-priming/network-error messages browser-neutral instead of hardcoding "Chrome" (now reachable from Android Chrome and iOS Safari too): `showMicDeniedHelp()` branches on `isIOSDevice()` (`/iPad|iPhone|iPod/.test(navigator.userAgent)`) for the right permission path, since iOS Safari has no in-page address-bar 🔒 icon. See the CLAUDE.md gotcha "Mobile SpeechRecognition is best-effort" — the deeper iOS behavioral quirks (interim results, no Permissions API) are unverified on a real device.

**Requires:** Gemini key for chat; Google sign-in for `addEvent` (degrades gracefully otherwise).

**Remote panel reload:** Settings → Look → Wall panel → **🔄 Update wall panel now** (`#panelReloadBtn`, outside `.settings-desktop-only` so a phone can reach it) calls `requestPanelReload()`, which writes `{ value: Date.now() }` to Firestore `settings/panelReload`. `attachFirestoreListeners()` watches that doc with `onPanelReloadSnapshot()`: the first snapshot only sets the baseline (`_panelReloadSeen`, kept across re-attach so a request made while the panel was signed out still lands), and any later change reloads the page on devices with `wallDisplay` on. Compares values rather than clocks, so phone/panel clock skew can't matter. It skips the idle wait of the kiosk auto-update (§ Kiosk auto-update), which otherwise picks up a deploy within about 20 minutes.

**Kiosk auto-update:** a new deploy stamps a fresh `CACHE_VERSION` into `sw.js` (`netlify-build.js`). The page calls `reg.update()` every 15 minutes, and the new worker's `skipWaiting()` + `clients.claim()` fires `controllerchange`, which sets `_swUpdatePending`. `maybeReloadForUpdate()` (every 20s) then reloads once no modal is open, nothing has been touched for 60s, and the 5-minute `RELOAD_COOLDOWN_MS` has passed. Only the very first install's `controllerchange` is ignored, and that is decided by whether a registration already had an active worker at load (`getRegistration()`), not by `navigator.serviceWorker.controller`: a hard refresh loads the page uncontrolled while the worker exists, and keying on the controller made such a page ignore every later deploy (the panel sat on a two-day-old build, 2026-11). A running screensaver counts as idle, so that reload (and the "Update wall panel now" one) usually lands while it's up: both go through `reloadKeepingSaver()`, which leaves `fh_saverResume` in sessionStorage, and the load handler's `resumeSaverAfterReload()` starts it again (photo mode once `loadBgFromDb()` has the pool). Before that the panel came back on the dashboard until the idle delay ran out, which read as the screensaver going white (2026-11). An inline `<style>` in `family-hub.html` also paints `html` dark until the stylesheets load, since the render-blocking scripts ahead of them left a white blank page; `family-hub.css` sets `html` back to transparent.

**On-screen keyboard (kiosk):** For keyboardless wall displays. Opt-in via Settings → Look (`oskEnabled`, `fh_osk`, default off); never shown on phones (`isMobile`). `initOnScreenKeyboard()` (called from the load listener) delegates `focusin`/`focusout` — focusing any text-like field (`OSK_FIELDS`: textareas and text/search/url/email/tel/password/number inputs that aren't readonly or disabled, tested by `isOskField()`) calls `showOnScreenKeyboard()`, which builds/renders a fixed `.osk` panel appended to `<body>` (compact: centered, at most 720px wide, keys `clamp(30px, 6vh, 44px)` tall). Number/tel fields open on the digits layer. While it's up, `html.osk-open` shrinks `body` and any `.modal-overlay` by `--osk-h` (the panel's measured height) so nothing sits underneath it, and the focused field is scrolled into view. Tapping the still-focused field after `⌨✕` brings it back (a `click` listener, since no `focusin` fires). It's the wall panel's keyboard: the Pi's squeekboard is turned off there because it can't be resized in landscape (family-hub-setup.md step 5c). Keys type at the caret and dispatch real `input` events (so handlers like `geocodeEvtEdLocation()` fire); `⇧` is one-shot shift, `?123`/`ABC` toggle a symbols layer, `↵` fires the field's own Enter (send for the assistant, newline in a textarea), `⌫` backspaces, `⌨✕` dismisses. Keys `preventDefault` on mousedown to keep the field focused. Functions: `buildOnScreenKeyboard`, `renderOnScreenKeyboard`, `onOskKey`, `oskInsert`, `oskBackspace`, `oskEnter`, `showOnScreenKeyboard`, `hideOnScreenKeyboard`, `initOnScreenKeyboard`.

---

### 16. Chore Chart

**Backend:** Firebase Firestore collections `chores` + `familyMembers`
**Firestore schema:**
```js
// chores collection
{ text: string, points: number, assignedTo: memberId, doneDate: 'YYYY-MM-DD'|null, createdAt }

// familyMembers collection (also used by To-Do assignee and member colors)
{ name, color, points: number, rewardName?: string, rewardThreshold?: number }
```

**Daily reset pattern:** `doneDate` stores the date last completed (`YYYY-MM-DD`). A chore renders as done only if `doneDate === today` — no reset job needed.

**Points + rewards:** Completing a chore atomically increments `familyMembers.points` via `firebase.firestore.FieldValue.increment(n)`. When points reach `rewardThreshold`, a pulsing "🎉 Redeem!" button appears. `redeemChoreReward(memberId)` resets points to 0 and fires confetti + toast.

**Bottom-strip layout:** When `widgetPlacement.chores === 'bottom'`, `renderChoreCard()` wraps member sections in `.chore-members-row` (horizontal flex, overflow-x scroll). The card itself becomes a CSS grid (`1fr auto`) so the add-row sits as a vertical column on the right side.

**Key functions:**
- `renderChoreCard()` — renders per-member sections; detects bottom placement for horizontal layout
- `addChore()` — reads `#choreInput`, `#chorePoints`, `#choreAssignee`; writes to Firestore
- `deleteChore(choreId)` — removes from Firestore
- `toggleChore(choreId, memberId, pts, wasDone)` — batch updates `chores.doneDate` + `familyMembers.points`
- `redeemChoreReward(memberId)` — resets member points to 0, triggers confetti
- `renderChoreRewardList()` — populates Settings → ⭐ Chores reward configuration
- `updateChoreAssigneeDropdown()` — syncs `#choreAssignee` options from `familyMembers`

**HTML anchors:** `#choreCard`, `#choreCardBody`, `#choreInput`, `#chorePoints`, `#choreAssignee`, `#choreRewardList`

**CSS classes:** `.chore-member-section`, `.chore-member-header`, `.chore-member-name`, `.chore-pts-total`, `.chore-redeem-btn`, `.chore-progress-wrap`, `.chore-progress-fill`, `.chore-list`, `.chore-item`, `.chore-check`, `.chore-text`, `.chore-pts-badge`, `.chore-del-btn`, `.chore-add-row`, `.chore-pts-input`, `.chore-assignee-sel`, `.chore-members-row`

---

### 17. Easter Eggs

Hidden delights gated by `eggCategories`. All eggs are session-only; no persistence beyond the category on/off toggles.

**Category system:**
```js
const EGG_CATEGORY_DEFAULTS = { phrases: true, calendar: true, ui: true, weather: true };
let eggCategories = lsGet('fh_eggCategories', { ...EGG_CATEGORY_DEFAULTS });
```
Categories: `phrases` (assistant triggers), `calendar` (date-based), `ui` (interaction tricks), `weather` (weather card).

**Settings unlock:** Triple-clicking `#settingsModalGear` (the ⚙️ in the modal `<h2>`) within 700ms reveals the hidden 🥚 Easter Eggs tab via `body.eggs-unlocked`. Function: `handleSettingsGearClick()`.

**Assistant phrase triggers (`phrases` category):**
`checkAssistantEasterEgg(text)` — called in `sendAssistantMessage()` before the Gemini API call. Returns a canned response string or `null`.

Franchise triggers live in the `EASTER_EGG_FRANCHISES` registry (array of `{ id, label, triggers: [fn(t) => string|null, ...] }`) right above the function — the single source of truth for both the matching logic and the Settings chip-grid picker, so adding a franchise needs no other markup edits. 33 franchises as of this writing (LOTR, Hitchhiker's Guide, Dune, BSG, Star Trek, Star Wars, Seinfeld, Friends, Marvel, Harry Potter, The Office, Back to the Future, Jurassic Park, Ghostbusters, Elf, Toy Story, Anchorman, Mean Girls, Parks and Rec, video game cheats (IDDQD, IDKFA), and more). Each franchise can be individually toggled — picks live in `eggFranchises` (`lsGet`-style default: every registry id defaults to `true`, including ones added after a user's first run).

A handful of triggers aren't tied to any franchise (birthday, politeness, dark-mode escalation) and stay inline in `checkAssistantEasterEgg`, gated only by the `phrases` category master toggle — same as the three named-assistant personality overlays (Jarvis/HAL 9000/Alfred), which live further down the function keyed on `assistantName` rather than on user text.

**UI eggs (`ui` category):**
- **Konami Code** — rainbow hue-rotate + 🌈 burst
- **Emoji Fireworks** — 7× click app title emoji → 12 colored sparks
- **Do a Barrel Roll** — `rotateY` full-page flip
- **Darker Mode** — dims to near-black for 2 s
- **Hadouken** — `triggerHadouken()` spawns `.hadouken-ball` across viewport
- **Last to-do confetti** — `renderTodoList()` fires `spawnConfetti` when all to-dos are done
- **Destroy the Ring** — checking off a to-do named "destroy the ring" triggers an orange glow

**Calendar eggs (`calendar` category):** `checkCalendarEasterEggs(dateKey)` — May 4, Dec 24/25, Oct 31, Feb 14, Jul 4, Feb 2, seasonal emoji, Back to the Future drag, Welcome Back to the Shire.

**Weather eggs (`weather` category):** Triple-click temperature → toggle °F/°C; Perfect Weather (72°F); Heatwave (≥100°F); Full Moon glow; weather on Arrakis assistant trigger.

**Named-assistant personalities:** Detected in `buildAssistantContext()` — `assistantName.toLowerCase()` matched against `'jarvis'`, `'hal 9000'`, `'alfred'`. Each injects a character voice into the Gemini system prompt and enables special phrase triggers.

---

### 18. Event Discovery

**Overview:** Discover local events (concerts, shows, family activities, library programs, sports) within a configurable radius. Calendar-aware (shows free/busy conflicts), weather-aware, and uses intelligent IndexedDB caching with background refresh.

**Availability (added 2026-10-21):** both 💡 buttons (`#eventsDiscoverBtn`, `#mobileEventsBtn`) start `display:none`. On load `probeEventsBackend()` calls `/.netlify/functions/events?status=1`, which answers `{ configured: !!OWM_KEY, sources: { ticketmaster: !!TICKETMASTER_KEY } }` without geocoding; `applyEventsAvailability()` shows 💡 only when that says configured **and** the per-device Settings → Events toggle (`#eventsEnabled`, `fh_eventsEnabled`, default on) is on. No function at all (plain `http.server`, a failed fetch) counts as not configured. Without `TICKETMASTER_KEY` the 🎟️ Live Events tab is hidden, since it could only ever be empty. The tabs run Library, Town Events, JCC, Live Events, Things to Do, Red Wings, Around Town, and the modal reopens on the last tab used on that device (`eventsSourceTab`, `fh_eventsTab`, default Library; `syncEventSourceTab()` falls back to the first visible tab if the saved one is hidden). `#eventsSetupNote` under the toggle says why 💡 is hidden. This exists so a fork that skips the optional event keys never sees a broken feature.

**UX:** Click 💡 button on calendar header → modal opens with cached events → fresh data fetches in background → modal updates with age label ("Fresh — just now" to "⚠️ Cached — may be outdated").

**Data sources (multi-API aggregation):**
1. **Ticketmaster Discovery API** — dated ticketed events (concerts, shows, sports)
2. **OpenStreetMap / Overpass ("Things to Do")** — keyless POIs (museums, galleries, theatres, notable parks, zoos, viewpoints). **Fetched by the browser, not the function** (2026-11-07): every Overpass mirror timed out from Netlify's servers. The function returns its geocoded `center`; `loadThingsToDo(center, radius)` in `family-hub.js` asks all of `OVERPASS_ENDPOINTS` at once (`fetchOverpass()`, first good answer wins, 20s budget), maps the result with `thingsFromOverpass()` (25km cap, parks/reserves only with a `wikidata` tag), and keeps it per device in `fh_thingsToDo` for a week; an older result is still shown while Overpass is down. `thingsToDoStatus` drives the tab's loading/failed message
3. **LibraryWeb (LibCal)** — free Monroe County (Rochester NY) public library events via iCal feeds
4. **Red Wings** — Rochester Red Wings (AAA baseball) home games via MLB Stats API
5. **CitySpark ("Around Town")** — broad local events via aggregator (concerts, festivals, food, art, comedy, family)
6. **Fairport Festivals** — the village's published festival season (curated table in the function, no API)
7. **Town of Pittsford** — the town's municipal calendar (concerts, movie nights, festivals), scraped from its Drupal page
8. **JCC of Greater Rochester** (added 2026-11-21) — family, arts and PJ Library programs from the Louis S. Wolk JCC's calendar, via its Modern Events Calendar month-view AJAX endpoint
9. **CollectorFest Monthly** (added 2026-11-21) — the monthly sports card and collectibles show held at the JCC, from the site's iCal export

**Time limits (added 2026-10-20):** Netlify ends the function at 30s and the sources are awaited together, so the module shadows `fetch` with an 8s `AbortSignal.timeout` (`FETCH_TIMEOUT_MS`), wraps each source in `capped()` → `withTimeout(…, SOURCE_TIMEOUT_MS = 12000)` (a timed-out source returns nothing and shows in `warnings`), caps geocoding at 6s, and gives weather enrichment a 5s budget (`WEATHER_STEP_MS`) after which events ship without weather. `addWeatherContext(event, forecasts)` shares one OWM forecast per ~1° lat/lon cell per request instead of one call per event. On phones the six source tabs are an even 3×2 grid of buttons (icon, name and count each on their own line via `.event-tab-icon`/`.event-tab-count`) instead of a sideways-scrolling row, and 🔄 Refresh moves up beside ✕ (`.events-refresh-top` shown, `.events-refresh-row` hidden). Category sub-tabs (`.event-subtab`, e.g. Around Town's dozen) stay one swipeable row with a right-edge fade; the modal grows to 92svh and drops its bottom Close (✕ is in the title row). Image cards (`.event-card-img`) share the compact card's title / summary / `.event-compact-foot` shape; on phones the image becomes a 72px thumbnail beside the text, its date/distance overlay is hidden and `.event-img-meta` in the footer shows date, time and distance instead (hidden on desktop), and the summary clamps to two lines. Events with no description no longer print "No description available." Desktop keeps the single row. The modal takes its surface from the theme's `--modal-*` tokens and its source tabs use the `--control-*` tokens, like the calendar's view tabs.

Sources 6 and 7 both emit `source: 'towns'` and share the single "🎪 Town Events" tab; cards are told apart by `location.address` ("Fairport Village" / "Town of Pittsford"). `sourceStatus` keeps a separate entry per source so `sourceStats` still shows which one produced what. Sources 8 and 9 share the "JCC" tab (`source: 'jcc'`) the same way, with `sourceStatus` entries `jcc` and `collectorfest`.

**State:**
```js
let eventLocation       = lsGet('fh_eventLocation', 'Rochester');
let eventMaxDistance    = lsGet('fh_eventMaxDistance', 120);  // minutes driving time (converted to radius)
let eventsEnabled       = lsGet('fh_eventsEnabled', true);   // per-device 💡 toggle
let eventsBackend       = null;       // setup probe result; null until it answers
let eventsData          = [];         // filtered/sorted for display
let eventsRawData       = [];         // raw from API + calendar conflicts
let eventsSort          = 'distance'; // or 'date'
let eventsFetchTimestamp = 0;        // for age label
let eventsModalOpen     = false;
```

**Key functions:**
- `probeEventsBackend()` / `applyEventsAvailability()` — setup probe on load; show/hide 💡 and the Live Events tab
- `openEventsModal()` — reads cached events from IndexedDB, shows immediately; fetches fresh data in background
- `fetchAndUpdateEvents()` — calls `/.netlify/functions/events?location=<>&radius=<>`, saves to IndexedDB, re-renders modal (caching is inline here, not a separate function)
- `addEventToCalendar(event)` — opens event editor modal; reuses `saveCalEvent()` for Google Calendar write
- `openEventsModal()` / `closeEventsModal()` — modal state
- `applyFiltersAndSort()` — filters by distance, date window (30 days), type; sorts by distance or date
- `renderEventsList()` / `renderEventCard(event)` — builds card DOM for display

**Netlify backend function:** `netlify/functions/events.js` (400+ lines)
- `geocodeLocation()` — city name → lat/lon via OpenWeatherMap
- `fetchTicketmaster()`, `fetchLibraryWeb()`, `fetchRedWings()`, `fetchCitySpark()`, `fetchFairport()`, `fetchPittsford()`, `fetchJcc()`, `fetchCollectorFest()` — per-source fetchers
- `expandFairportSchedule()` / `addDaysISO()` — expand `FAIRPORT_SCHEDULE` (one-offs, `days` for multi-day runs) and `FAIRPORT_WEEKLY` (every 7 days between `start` and `end`) into one dated event per occurrence
- `parsePittsfordEvents(html)` — pull the event list out of the town page's `drupal-settings-json` blob and drop the municipal noise (pure; unit-tested)
- `parseJccMonth(payload)` / `selectJccEvents(family, oneoff)` — read one month of the JCC's MEC month view, then filter and collapse it; `parseCollectorFest(text)` — the show's iCal feed (all pure; unit-tested in `tests/jcc.test.js`)
- `calculateDistance()` — Haversine formula
- `deduplicateEvents()` — by title + date + venue
- `filterEventsByDistanceAndDate()` — 30-day window, radius filtering
- `addWeatherContext()` — enriches with OWM forecast data
- Error handling with exponential backoff (2 retries, 1s→2s→4s, 10s cap)

**HTML anchors:** `#eventsModal`, `.cal-event-discover-btn` (💡 button in calendar header)

**CSS classes:** `.event-card`, `.event-type-badge`, `.event-weather`, `.event-calendar-indicator`, `.event-age-label`, `.event-distance-pill`

**localStorage:** `fh_eventLocation`, `fh_eventMaxDistance`, `fh_eventsEnabled`

**IndexedDB:** Database `fh_events` (v1)
- Object store `events` (keyPath: id) with indexes: byDate, byType, byDistance
- Object store `eventCache` (keyPath: key) — stores { key: 'current', timestamp, location, radiusMinutes, eventCount }

**Configuration before production:**
```
Netlify environment variables:
  TICKETMASTER_KEY=<production-key>
  OWM_KEY=<production-key>
```

**Gotchas:**
- Ticketmaster requests pass explicit `startDateTime`/`endDateTime` for 30-day window (was returning past events)
- CitySpark requires `sort:'Time'` (not `'Date'`) for soonest-first results; `'Date'` returns tail
- CitySpark `DateStart` is local time with spurious `Z` — read components directly, do NOT tz-convert
- LibraryWeb: no all-branches feed exists; must fetch per-branch iCal separately + merge
- Fairport Festivals is a **hand-maintained table for one season** (currently 2026, transcribed from the FairportFestivals.com poster). It needs re-typing from the new poster each spring. Until then the 35-day window quietly returns nothing rather than showing stale dates. All events sit at the village center, with the real venue (Kennelly Park, Center Park) carried as text in `location.address`; the card shows that in place of the distance
- Pittsford: no iCal/feed — the Drupal `fullcalendar_view` page embeds the *whole* event list (~1400 items, 1.4 MB) as JSON in `drupal-settings-json`, so one fetch gets everything; cached 6 h. Their taxonomy is unreliable (the Food Truck Festival is tagged "Board Meeting"), so noise is filtered by colour for holidays/closures **only** (`#ac394b`, `#987b2a`) plus a title regex for the actual boards. Being a scrape it will break on a redesign — the failure is visible as `pittsford` in the response `warnings`
- JCC: no iCal feed (the RSS feed only ever lists today, and the homepage's JSON-LD times are off by five hours). `fetchJcc()` POSTs `action=mec_monthly_view_load_month` to `admin-ajax.php` for this month and next, once with `atts[category]=` `JCC_FAMILY_CATS` (Arts + Culture, Youth incl. Family, PJ Library: all kept) and once with `JCC_ONEOFF_CATS` (Jewish Life: kept only when an event occurs once in the window, since most of it is weekly Hebrew and Torah courses). Gym availability, Group-X and Pilates are never requested; `JCC_SKIP_TITLE` catches open gym listed under Youth. A recurring program collapses to its next session with the count in the description. Category ids come from `/wp-json/wp/v2/mec_category`; if the JCC renumbers them the tab goes quiet rather than wrong. Cached 6 h
- CollectorFest: each VEVENT's `SUMMARY` is only the date, so the title is fixed in `parseCollectorFest()`. The site's mod_security answers 406 to some clients (curl's default UA); the function's UA passes
- Dateless events (OpenStreetMap POIs, some library events) show "Anytime" in modal; require date selection if added to calendar

---

### 19. Screensaver

**Overview:** Idle-triggered full-screen ambient display with two modes — a **photo slideshow** and **Pond Chimes** (SCREENSAVER_BACKLOG.md S1+S3+S5). After N minutes without pointer/key/touch activity, fades to a black overlay showing either the background photo pool (`bgPhotos` — same IndexedDB pool as the background slideshow) with slow Ken Burns pan/zoom, or the vendored Pond Chimes pond in a same-origin iframe. Both carry an optional drifting clock (burn-in protection) and an optional info line (current temp + next calendar event). A configurable night window switches to a dim clock-only mode. Doesn't activate when the tab is hidden, or — in photo mode only — when the photo pool is empty.

**State:**
```js
let saverEnabled  = lsGet('fh_saver', false);
let saverIdleMin  = lsGet('fh_saverIdleMin', 10);   // minutes idle before start
let saverDwellSec = lsGet('fh_saverDwellSec', 20);  // seconds per photo
let saverClock    = lsGet('fh_saverClock', true);   // clock overlay on/off
let saverInfo     = lsGet('fh_saverInfo', true);    // temp + next event line
let saverNight    = lsGet('fh_saverNight', true);   // night dimming on/off
let saverNightStart = lsGet('fh_saverNightStart', '22:00'); // HH:MM
let saverNightEnd   = lsGet('fh_saverNightEnd', '06:30');   // HH:MM (wraps midnight)
let saverMode      = lsGet('fh_saverMode', 'photos');       // 'photos' | 'pond'
let saverPondSound = lsGet('fh_saverPondSound', true);      // pond audio on/off
let saverPondTap   = lsGet('fh_saverPondTap', 'play');      // 'play' | 'wake'
let saverActive   = false;                          // runtime only
let lastWxData    = null;  // set by renderWeatherData(); reused for the temp line
```

**Key functions:**
- `resetSaverIdleTimer()` — (re)arms the idle timeout; no-op when disabled or already active
- `startScreensaver()` — activates overlay; guards: enabled, not active, tab visible, and (photo mode only) photos exist — else re-arms; computes night state before the first photo, then mounts the pond or the first photo per `saverMode`
- `startScreensaverNow()` — the 💤 button (`#saverNowBtn`) beside ⚙️ in the control card header: starts the screensaver on demand in the configured `saverMode`, even with the idle screensaver switched off (`startScreensaver(true)` skips only the `saverEnabled` gate). Photo mode with an empty pool shows a toast instead. `_saverManualAt` gives `saverActivity()` a 1.5s grace so the click that started it, and the hand settling afterwards, don't wake it straight back up. Desktop only, like the rest of the screensaver (the sidebar is hidden on mobile)
- `stopScreensaver()` — fades out, clears timers + night class, hides the wake button, removes photo layers / the pond iframe after the fade, re-arms
- `startSaverPond()` / `stopSaverPond()` — create/destroy the `#saverPond` iframe (`pond/index.html`). Destroying it is what stops the pond's rAF loop, weather interval (idle once the hub supplies weather) and audio graph; `lastWxData.lat/lon` are passed as query params so the pond skips its own geolocation prompt
- `applySaverPondSound(frame)` — same-origin reach into the pond's `initAudio()` / `Tone.getDestination().mute`; wrapped in try/catch so a refused autoplay leaves a silent pond, not a broken one
- `applySaverPondWeather(frame)` / `pondWeather(d)` — hands the hub's current conditions to the pond's `setPondWeather()` (on mount and from `renderWeatherData()` on every refresh), so the pond stops fetching Open-Meteo itself and can't disagree with the weather card. `pondWeather()` converts `lastWxData` to the pond's metric units (cloud %, precip mm, snow cm, wind km/h, temp °C) from the `cloud`/`precipIn`/`snowIn` fields the forecast's `current=` request carries for this; it returns null for weather cached before those fields existed, and then the pond fetches its own as before. When there's something to push, `startSaverPond()` adds `?wx=hub` so the pond skips even its first fetch
- `wireSaverPondWake(frame)` — attaches wake listeners inside the iframe document (its pointer events never reach the hub's window listeners): `'wake'` → pointerdown/touchstart/keydown/wheel; `'play'` → keydown only, so every pointer event belongs to the pond
- `updateSaverModeFields()` — Settings: shows the dwell row or the pond options per the selected mode
- `advanceSaverPhoto()` — appends the next photo `<img>` (random `kb0–kb3` Ken Burns class, inline `animationDuration` = dwell + 4s), crossfades, retires the previous layer, schedules itself; no-op during night
- `updateSaverOverlay()` — every 10s: time + date, temp (`lastWxData` + `wxIcon()`), next event, night transitions (entering night drops photo layers + pauses cycling; exiting resumes), ±30/±20px drift
- `getNextCalendarEvent()` — soonest timed event later today across enabled calendars (skips holidays + `disabledCals`), else tomorrow's first event; returns display text or null
- `saverInNightWindow(d)` — HH:MM window test, handles midnight wrap
- `saverActivity(e)` — global listener (`pointerdown`/`pointermove` throttled 1/s/`keydown`/`touchstart`/`wheel`): wakes if active, else re-arms; `visibilitychange` stops when hidden

**Night mode:** `#screensaver.night` — photos hidden/dropped, the pond iframe destroyed and the wake button hidden, info hidden, clock forced visible at 35% opacity (even if the clock toggle is off). Leaving the window re-mounts whichever mode is selected.

**Pond Chimes mode:** the pond is vendored verbatim at `pond/` as a **git subtree** of `mattohara42/pond-chimes` (`git subtree pull --prefix=pond https://github.com/mattohara42/pond-chimes main --squash` to re-sync). It runs in a same-origin iframe so its globals and its `html, body` CSS reset stay in their own document — nothing in `pond/` is edited, and the two parent-side tweaks (audio, hiding the pond's own title card) reach in from the hub. Requires `frame-src 'self'` in the `family-hub.html` CSP **and** `X-Frame-Options = "SAMEORIGIN"` (not `DENY`) in `netlify.toml`. `pond/` is not in the service worker's `APP_SHELL` — the fetch handler runtime-caches it on first use.

**HTML anchors:** `#screensaver` (fixed overlay, `z-index: 20000` — above modals, below easter-egg layers), `#saverClock` / `#saverClockTime` / `#saverClockDate` / `#saverInfo` (`#saverInfoWx`, `#saverInfoEvent`), `#saverWakeBtn` (pond play-mode wake), `#saverPond` (created at runtime)

**CSS:** `/* ── Screensaver ── */` section — `.saver-img` (crossfade + `saverKb0–3` keyframes), `#screensaver.active`, `#screensaver.active.pond` (restores the cursor the slideshow hides), `#screensaver.night`, `#saverPond`, `#saverWakeBtn`, `#saverInfo`; the clock uses `--font-display`

**Settings:** Screensaver/Background tab (General group) → Screensaver section: enable toggle, mode select (photos / pond), idle minutes (1–240), dwell seconds (5–600, photo mode), pond sound toggle + pond tap behavior (pond mode), clock toggle, weather & next event toggle, night dimming toggle + from/to times. Wired in `openSettings()` / `saveSettings()`; init armed from the `load` handler.

**localStorage:** `fh_saver`, `fh_saverIdleMin`, `fh_saverDwellSec`, `fh_saverClock`, `fh_saverInfo`, `fh_saverNight`, `fh_saverNightStart`, `fh_saverNightEnd`, `fh_saverMode`, `fh_saverPondSound`, `fh_saverPondTap`

**Mobile:** never activates under 640px — `resetSaverIdleTimer()`/`startScreensaver()` bail when `isMobile` (battery + OS lock screen); crossing the breakpoint re-arms/disarms via the resize handler. The Settings toggle governs desktop/kiosk only.

---

### 20. Mobile Layout (permanent Calendar + Lists sheet)

**Overview (redesigned 2026-09-16, replacing the old bottom-nav/tab-registry system):** Under 640px there is no bottom nav bar. `.sidebar` is unconditionally hidden and Calendar (`.cal-column`) is the only permanent surface — mirrors "mostly on Day/Agenda, want to glance at the week, want to add fast" over the old always-visible five-tab bar. One floating button remains, `#mobileAddFab` (bottom-right, calls `openNewEventFromFab()`: quick-add defaulting to the day on screen in Day view, today in Month/Agenda; hidden while the editor is open via `body.evt-editor-open`, set/cleared by `openEventEditor()`/`closeEventEditor()`, (the FAB has sat below the modal layer since 2026-10-18, `z-index: 90` under `.modal-overlay`'s 100, so this is now belt-and-braces; it was 150 before, which put it over the Settings modal's Save button)); the Lists sheet opens from the 🏠 app icon in the calendar header instead of its own FAB (moved 2026-09-17 — a dedicated `#mobileListsBtn` FAB existed briefly first). The 💡 Find Events trigger is hidden from the calendar header on mobile and lives in the sheet's footer instead. The ⚙️ Settings gear (also hidden from the sidebar chrome, which is gone on mobile) is not in the sheet — it's `#calSettingsBtn`, its own header nav item pinned to the top-right corner of row 1 (added 2026-09-24, moved out of the sheet footer so Settings doesn't require opening the Lists drawer first).

**The app icon as the Lists trigger:** `.cal-app-emoji` is a real `<button onclick="openMobileLists()">` (`applyAppTitle()` in family-hub.js rebuilds it on every title/icon change, so both the static HTML and that template stay in sync). `openMobileLists()` no-ops when `!isMobile`, since `.mobile-sheet`'s CSS only exists under the 640px query — so the button is harmless if triggered on desktop. Desktop keeps the old borderless look (button chrome reset to `border:none;background:none;padding:0`); the 640px query re-adds a visible `border`/`background`/`border-radius` so it reads as an actual button rather than a decorative emoji. The icon already carried a 7-tap fireworks Easter egg (`setupEmojiFireworks()`, unconditional `addEventListener`, unrelated to the inline `onclick`) — both handlers fire on every click, harmlessly.

**Lists sheet — registry (single source of truth):**
```js
const MOBILE_SHEET_SECTIONS = { shopping: 'mobileSheetShop', todo: 'mobileSheetTodo', homeassistant: 'mobileSheetHome', assistant: 'mobileSheetAssistant' };
// widget key → id of the section wrapper (in the sheet markup) it's reparented into
```
`applyWidgetPlacement()` reparents the real card (`#shopCard`/`#todoCard`/`#haCard`/`#assistantCard`) into its section wrapper when `isMobile`, instead of `sidebar`/`bottomStrip` — no duplicated markup, so every existing render function (`addShop()`, `renderShopList()`, `sendAssistantMessage()`, etc.) keeps working unmodified regardless of which container holds the card. The sheet has a solid `--surface-solid` background (the translucent `--surface` let the Month grid show through). Its grab handle (`#mobileSheetHandle`, wired by `setupMobileSheetDrag()`) closes the sheet on a drag down past 80px and adds `.expanded` (92svh) on a drag up or a tap; `closeMobileLists()` clears `.expanded`. 💡 Find Events is an icon-only `.mobile-sheet-action` at the end of the tab row; the footer holds only Done. `setMobileListsSection(section)` toggles `.active` on the matching tab button and section wrapper; not persisted — the sheet always opens on Shopping (`mobileListsSection` starts `'shop'`). Home Assistant's tab (`#mobileListsHomeTab`) and Assistant's tab (`#mobileListsAssistantTab`) are each hidden unless their widget is on (`widgetVisibility.homeassistant` / `widgetVisibility.assistant`), same as their old nav-button gating; `applyWidgetVisibility()` also bounces the sheet to Shopping if the open section's widget gets disabled out from under it (added 2026-09-17 for Assistant, alongside the pre-existing Home Assistant case).

Secondary widgets (Chores, Word, Joke, Quotes, Countdown, News, Stock, Year-at-a-Glance) still have no mobile surface — unchanged from before this redesign; they're reachable only via Full Settings' configuration panels, not for day-to-day use on a phone. Assistant moved out of that group (2026-09-17) since voice input is meaningfully phone-first; its Settings tab followed (see §15) so the API key can be set from a phone too. Budget has no sheet section or Settings tab either, but it's no longer fully unreachable: `#calBudgetPrivacyBtn` in the calendar header exposes just its privacy toggle (see §12 "Mobile control") since the bill pills it gates render right there on Month/Day.

**Sheet cards lose their own title:** `.mobile-sheet-body .card-header h2 { display: none }` hides each reparented card's `<h2>` inside the sheet, since the active tab (`🛒 Shopping`, `✅ To-Do`, …) already names the list — showing it twice was the biggest single contributor to the sheet reading as "busy" (tabs row, then a repeated title row, then the list's own input row, then the sheet's footer). The header row's action buttons (SMS ▾, refresh, clear-done/-all) stay and get `justify-content: flex-end` in this context now that they're the row's only child. A future sheet section's card needs the same shape — title in the `h2`, actions in a sibling wrapper — to pick this up automatically. Two more header-row things follow suit (2026-09-24), cut for the same "busy" reason but each still functional, not removed: the `.widget-drag-handle` (⠿) has no meaning once a card's sheet position is fixed by `MOBILE_SHEET_SECTIONS`, so it's hidden entirely (see §6); Shopping's `#smsTriggerBtn` just goes icon-only, since `sendToContact()`'s `sms:` handoff to the phone's own Messages app still works fine without a text label (see §7).

**Key functions:**
- `openMobileLists()` / `closeMobileLists()` — show/hide `#mobileListsOverlay` (inline `style.display`, not a CSS class)
- `setMobileListsSection(section)` — switches which of Shopping/To-Do/Home/Assistant is showing inside the sheet
- `updateIsMobile()` + resize handler — `isMobile` (<640px); breakpoint crossings re-run `applyWidgetPlacement()` (moves cards between sidebar/bottomStrip/sheet), `applyBudgetPrivacy()` (shows/hides `#calBudgetPrivacyBtn` — §12), and `resetSaverIdleTimer()`

**View toggle:** the tab row is replaced under 640px by `#calViewSelect` (Month/Day/Agenda/Week). The prev/next period arrows (`.cal-month-nav button`) are also hidden — both redundant with `setupCalSwipe()`, which already pages the period on a swipe regardless of which view is active (the swipe follows the finger and lands with a slide — see §Swipe / period slide). Week on a phone stacks its days as full-width rows (the mobile block flips `.week-grid` to a vertical flex list and `.week-day-col` to a flex column, dropping the subgrid row placement), so it has no sideways scroll and a swipe pages it like every other view. The list scrolls vertically; `weekListScroll` keeps its position across re-renders of the same week and a trip to another view and back, follows today until the user scrolls (rows above today grow as calendar data arrives), and opens a different week on today if it's in it, otherwise Sunday (2026-10-22). First-ever load (`fh_calView` unset) defaults to `'agenda'` on mobile, `'week'` on desktop; a saved value always wins either way. Day/Agenda rows are also tightened for mobile (`.day-hour-row` min-height, `.agenda-event`/`.agenda-day-header` padding) — the desktop values were sized for a wall panel, not a phone. `.cal-view-tab` pills carry their own `var(--surface)` background + `1px solid var(--line)` border + `var(--text)` label color when unselected — chosen over a shared dark track so an unselected segment doesn't blend into the (now edge-to-edge) page background in either theme; the `@media (hover:none)` touch-hover-reset rule was updated to match (resets `border-color`, not the no-longer-used muted text color).

**Compact date headers:** on phones Day shows `"Wed 9/16"` (`shortWeekdayNumericDate()`), Agenda shows `"9/16 – 10/15"` (`_numericMDFmt`, en dash). Desktop and the wall panel spell the month (`"Wed, Sep 16"` via `dayHeaderLabel()`, `"Sep 16 – Oct 15"`), matching the Budget card's label (2026-11-06); the year strip's month labels read `"Nov 2026"`, since `"Nov 26"` looked like a date — both via small `Intl.DateTimeFormat` instances near the top of the Day View section in family-hub.js, replacing verbose `{weekday:'long', month:'long', ...}` labels that used to truncate under the view toggle. Month uses its own format, unrelated to this pair: `"September 2026"` on desktop, short `"Sep 2026"` under `isMobile` (`renderMonthGrid()`, 2026-10-20), since the one-row header fits about eight characters once Refocus and the budget toggle show. The label needs `min-width: 0` inside the later mobile block to shrink at all: an unguarded 140px `min-width` further down the file beat it on source order, and the label spilled left over Refocus.

**Refocus on mobile:** `#backToTodayBtn` keeps its "Refocus" text in the DOM (and `aria-label="Back to today"`) but renders as a 32px round ↺ icon under the mobile query (`font-size: 0` plus a `::before` glyph). The word alone took a third of the header width on a phone.

**Day view all-day ＋:** a round `.day-allday-add` button at the right end of `.day-allday-row` (2026-11-06; 44px on the wall display). It used to be text inside the "All day" label, which overflowed the label column onto "No all-day events" at every width. Still `display: none` under the mobile query, since `#mobileAddFab` already opens the editor on the viewed day, with its own All-day toggle.

**Edge-to-edge:** the 640px query zeroes `body` padding down to safe-area insets only (notch/home indicator stay — that's hardware, not decoration) and strips `.cal-card`'s border/radius/shadow with `!important` — needed because the material and theme overrides target `.card.cal-card` with more classes in the selector, which otherwise outranks a plain `.cal-card` rule regardless of source order.

**Mobile type scale:** the `--text-xs/sm/base/md/lg` custom properties are overridden larger under the 640px query (e.g. `--text-xs` 0.70rem → 0.80rem) — one bump that reaches everything already using the tokens, instead of chasing individual font-size rules. `#settingsModal` gets its own larger bump on top (`.settings-panel` and its children forced to `1rem`/`line-height: var(--leading-normal)`, `!important` since most panel copy is inline-styled and nothing else beats that): `.settings-section-head`/`.lc-section-title` 1.05rem, helper copy (`.settings-hint`, `.toggle-sub`, `.settings-intro`) .9rem so labels and controls lead, `.settings-nav-item` 1.05rem, `.settings-nav-label` 0.8rem, the "⚙️ Settings" dialog title 1.4rem.

**Preferences filtering:** `SETTINGS_GROUPS` items (family-hub.js) can carry `desktopOnly: true` — `renderSettingsNav()` drops those under `isMobile` (and drops a group entirely if every item in it was dropped) so Preferences only lists things that do something from a phone. Marked `desktopOnly`: Images/screensaver (never runs under 640px), Mowing (purely an Assistant-feature config, and Mowing itself has no mobile surface), Widget Layout (placement is a desktop-only concept), Weather (dropped as a mobile destination — §above), Feeds and Chores (News/Stock/Chore Chart are sidebar-only widgets). Kept: Look & Feel, Family, Calendar, Events, Shopping, Home Assistant, Assistant (2026-09-17 — its card is now in the Lists sheet, so its API key needs to be settable from a phone), Meals (its output shows up in Day view's meal slots, which mobile can reach).

**Within a panel (mobile pass, 2026-10-18):** a block that only means something on a wall display goes in a `.settings-desktop-only` wrapper, hidden under the mobile query (today: Look & Feel's Layout & display, i.e. orientation, TV mode, on-screen keyboard). Shared panel pieces: `.settings-hint` (helper text under a field), `.settings-intro` (the emoji callout that opens Assistant/Events), `.choice-group` (radios or checkboxes drawn as pills, checked state via `:has(input:checked)`; used by Assistant idle state, Events distance, Meals diet). `.field input` is width 100% for text boxes, so radios/checkboxes inside a `.field` are reset to `width: auto` (a full-width radio shoved its label across the row on iOS). On mobile, `.lc-add-row` forms put the first text box on its own line when more controls follow, so date/time/select inputs stop truncating; a lone box plus its Add button stays on one line.

**Event editor on mobile:** `#eventEditorModal .modal` used a hardcoded `max-height: 90vh`, which is iOS Safari's *large* viewport (assumes the address bar is collapsed) — with the bar visible, the modal's own footer (Save/Delete) rendered below the fold with no way to scroll to it. The 640px override switches it to `90svh` (the guaranteed-visible small viewport) and adds safe-area-aware bottom padding; needs no `!important` since it matches the original rule's ID+class specificity and simply comes later in the file.

Two more mobile-only fixes in that same override block (2026-09-24): `#eventEditorModal` (the overlay) drops to `overflow-y: hidden` on mobile: the overlay scrolls per the base `.modal-overlay` rule, and `.modal` already scrolls internally via its own `max-height`/`overflow-y: auto`, so the two nested scroll containers meant a drag near the top/bottom of the modal's content could hand the gesture to the overlay instead, moving the whole card around the viewport rather than scrolling what's inside it. Separately, the paired date/time rows (`.evt-editor-time-row`) briefly switched to `flex-direction: column` (one field per line) to dodge iOS Safari's date/time picker not always respecting the CSS box it's given (the picker has its own minimum render width, and content bled into the neighboring field instead of wrapping); that was reverted the same day in favor of trimming width back from every layer around the pair instead (`#eventEditorModal` overlay padding 10px→6px, `.modal` side padding 12px→8px, `.evt-editor-time-row` gap 6px→4px, its input padding 6px→4px, and the field's `flex-basis`/`min-width` 150px→130px), since stacking fixed the overlap but cost too much vertical space. Narrowest-tested at 320px (iPhone SE) with ~144px per field and a 4px gap; if a real device still overlaps at that width, stacking is the fallback that guarantees no overlap.

**Start/End time pickers (2026-09-25):** `#evtEdStart`/`#evtEdEnd` are `<select class="evt-editor-select">`s of 96 fifteen-minute options, not `<input type=time>`: iOS and Android's native time pickers ignore `step`, so the minute wheel always offered all 60 minutes. Options are built lazily by `fillEvtEdTimeOptions()`; always set them through `setEvtEdTime(id, 'HH:MM')`, which inserts an in-order off-grid option (an existing 9:10 event, `autoAdvanceEvtEnd()`'s 23:59 clamp) instead of letting the select go blank, and removes the previous one. Values stay `HH:MM`, so `saveCalEvent()` reads `.value` unchanged. The Start date field is still a native date input.

**Event editor borders (2026-09-25):** every control in `#eventEditorModal` uses one 1.5px border: text fields, selects, the This/All scope toggle, footer `.btn`s and the ✕ close button take `color-mix(in srgb, var(--accent) 30%, var(--line))`; calendar and member chips tint from their own color at the same width, and a selected chip goes full-strength (a selected member chip's `borderColor` is set inline with its fill, since its text is white). The scope toggle's old `rgba(255,255,255,.18)` border was invisible in light mode. `#eventEditorModal input[type=date]` drops native appearance because iOS sizes a native date input to its own intrinsic width and ignores `width:100%`, which pushed Start date past the card's right edge (fix unverified on a real iPhone).

**Settings modal width/overflow:** `#settingsModal .modal`'s `max-width` is `min(calc(100vw - 2rem), 860px)` (was `min(92vw, 860px)` — a fixed margin rather than a percentage one, per an explicit request). The horizontal overflow itself (long calendar names, the ICS URL row) was never a `box-sizing` problem — the universal `* { box-sizing: border-box }` reset already covers that — it was flex items defaulting to `min-width: auto` instead of `0` at two levels: `.settings-content` (so the whole content pane refused to shrink below its widest descendant) and `.lc-item-label` (so a long name pushed `.lc-item` — and the delete button beside it — wider than the modal). Both now get `min-width: 0`; `.lc-item-label` also gets `overflow:hidden;text-overflow:ellipsis;white-space:nowrap` so a long name truncates instead of overflowing. `#settingCalList`'s own rows (`.cal-row`/`.cal-label-input`) were already correctly built (`.cal-label-input` already had `flex:1;min-width:0`) — they just inherited the overflow from the un-shrinkable `.settings-content` ancestor above them.

**Day/Agenda typography tokens:** `--fs-title`/`--fs-item`/`--fs-meta` (hub-theme.css `:root`) alias into the existing `--text-md/base/sm` ladder — a semantic layer for Day/Agenda markup, not a second competing scale. `renderDayGrid()`'s previously-inline styles (section headers, the budget Total row, to-do rows, the "+" add-a-day-event trigger, the "No all-day events" placeholder) now carry classes (`.day-section-header`, `.budget-day-total`, `.day-todo-row`/`.day-todo-text`/`.day-todo-assignee`, `.day-add-btn`, `.day-allday-empty`) built on those tokens instead of ad hoc `font-size` values. Currency (`.budget-day-amt`, `.budget-day-total-amt`) and clock-time text (`.day-time-label`, `.day-hour-label`, `.evt-time`, `.agenda-time`) get `font-variant-numeric: tabular-nums`. This pass covers Day + Agenda; the rest of the app (Budget/Countdown sidebar cards, Week view, etc.) still has its own ad hoc sizes and is a follow-up, not done here.

**Agenda event fills:** the agenda renderer sets `--event-color` inline on each `.agenda-event` from `ev.color` (dynamic per event/calendar, can't be a class); the class declares `--event-color: var(--event-fallback)` as its own fallback for events with no color (a hub-theme.css token, dark enough for white text in every look; `paintEventFill()` uses it too). Since 2026-09-25 the row is a solid fill of that color with white text (`.agenda-time`/`.agenda-title` inherit it, time dimmed with `opacity: .85`), the same treatment as Month's `.cal-event` and Day's `.day-event-pill`, so the three mobile views share one look. It replaced a 32% `color-mix()` tint over `--surface-solid` with theme-colored text, which read as a different style from the other two views. Trade-off: white text on the lighter Google colors (Banana, Citron) has the same weak contrast Month and Day pills already had. `.agenda-event` uses `margin-bottom` (not a parent `gap`) so adjacent fills stay visually separated, and hover/active use `filter: brightness()` instead of swapping `background`. The older `agendaPastelClass()` / `--agenda-pastel-1..6` title-hash palette is gone; don't reintroduce a fill that ignores `ev.color`.

**Month cell tap on mobile:** `onMonthDayTap(dateKey)` (family-hub.js, above `makeDayCell()`) opens that date in Day view when `isMobile`, since a phone-width cell can't show the day's events (pills collapse to a dot under 400px). Desktop keeps tap-to-create (`openEventEditor(null, dateKey)`). On mobile every cell is tappable, other-month and signed-out included; event pills still open their own event.

**Month pill labels on mobile:** a phone-width cell fits about five characters, which for most titles was just a member's name. Member initials replaced that for a while and read as noise ("M J"), so under `isMobile`, `makeDayCell()` now takes the members out of the title instead: `eventMemberNames(ev)` (its `ev.members`, else every member named as a whole word in the title, via `memberNameRe()`), then `stripMemberNames(summary, names)` removes those names, any joiner that only sat between them (",", "&", "+", "and"), a trailing "with/for <name>", and dashes or colons left at either end ("Jack & Matt - Hockey" → "Hockey"; an "and" elsewhere stays; nothing left → full title). `applyMemberStripes(pill, names)` shows who as one 2px inset box-shadow stripe per member in their family color down the pill's left edge, and drops the separate member badges. Mobile pills wrap to two lines (`-webkit-line-clamp: 2`, hyphenated where the browser supports it) instead of clipping, and are no longer hidden under 400px. Golden test: `tests/member-names.test.js`. Events with no member, and holidays, keep their title. Bill pills drop the 💰 so the item's name comes first, and both pill types clip instead of ending in "..." (`text-overflow: clip`, in a 640px query placed after the base rules so it wins on source order). The `resize` listener re-renders Month when crossing the breakpoint, since the labels differ on each side.

**Tactile/theming:** sheet/FAB chrome derives from tokens (`--line`, `--surface-solid/-hi`, `--accent`); the material's mobile rules (`body .mobile-sheet`) use neutral tokens only (KTD-4-safe). Cards reparented into the sheet keep the paper material and border and only lose their rounded corners. Touch tap-target sizing lives inside `@media (hover: none)` per the CLAUDE.md invariant.

**HTML anchors:** `.mobile-fab` / `#mobileAddFab`, `.cal-app-emoji` (Lists trigger), `#mobileListsOverlay` / `.mobile-sheet` / `#mobileListsTabs` / `#mobileListsBody` (containing `#mobileSheetShop` / `#mobileSheetTodo` / `#mobileSheetHome` / `#mobileSheetAssistant`) / `.mobile-sheet-footer`, `#calBudgetPrivacyBtn` (calendar header — §12), `#calSettingsBtn` / `.cal-header-settings-btn` (calendar header, top-right of row 1)

**localStorage:** none specific to the mobile shell — `mobileListsSection` is in-memory only, always resets to Shopping. `fh_calView` is shared with desktop (see View toggle above).

---

### 21. Home Assistant

**Overview:** Shows and controls a hand-picked allowlist of Home Assistant entities (lights, switches, fans, locks, sensors, thermostats) from a sidebar card, over HA's REST API. Off by default; useless until configured.

**The constraint:** the hub is served over HTTPS, so it cannot call a plain `http://` LAN address (mixed content, and our own `connect-src`). Home Assistant needs a real HTTPS URL. The shipped setup uses Tailscale Serve (`https://<host>.<tailnet>.ts.net`), which the blanket `https:` in the CSP already permits. HA also rejects cross-origin browser calls unless the page's origin is in its CORS allowed origins (Settings → System → Network → HTTP server since HA 2026.8, which ignores the old `http:` YAML once migrated), and answers 400 through a proxy it doesn't trust. See `family-hub-setup.md` Step 6 and `docs/plans/2026-09-07-001-feat-home-assistant-integration-plan.md`.

**State:**
```js
const HA_DEFAULTS = { baseUrl: '', entities: [] };   // entities: [{ id, name }]
let haConfig  = { ...HA_DEFAULTS, ...lsGet('fh_haConfig', {}) };  // synced: Firestore settings/homeAssistant
let haToken   = localStorage.getItem('fh_haToken') || '';         // NEVER synced — per-device house key
let haStates  = {};        // entity_id → HA state object, or { error: '…' }
let haPending = {};        // entity_id → true while a service call settles
let haEntityIdSuggestions = [];   // filled by Test Connection, feeds the settings datalist
const HA_POLL_MS = 120000, HA_TIMEOUT_MS = 10000;
const HA_TOGGLE_DOMAINS = ['light', 'switch', 'fan', 'input_boolean'];
```

**Key functions:**
- `haFetch(path, opts)` — the `calFetch()` equivalent for HA: attaches the bearer token, 10s `AbortController`, and normalizes every failure into an error carrying `haKind` (`unconfigured` | `auth` | `notfound` | `timeout` | `unreachable` | `http`). A CORS rejection and a dead host are the same bare `TypeError` in the browser, so the `unreachable` copy names both causes on purpose
- `refreshHaStates()` — `GET /api/states/<id>` per allowlisted entity via `Promise.allSettled`, not the full `/api/states`. Smaller, and one bad entity ID can't blank the card. Per-entity 404s render on their own row; anything else becomes one banner
- `renderHaCard()` — rows into `#haBody`. Domain decides the control: toggle for `HA_TOGGLE_DOMAINS`, Lock/Unlock for `lock`, read-only otherwise. `unavailable` / `unknown` / errored rows dim and lose their control
- `haToggleEntity(id)` — `POST /api/services/{domain}/{service}` with `{ entity_id }`, then `haRecheckEntity()` (fire-and-forget, so the UI isn't blocked)
- `haRecheckEntity(id, prevState)` — re-reads at 1s and 4s before handing back to the poll. Z-Wave and Zigbee devices take seconds to report; snapping the row back would call a success a failure
- `startHaPolling()` / `initHomeAssistant()` — 120s interval, skipped while `document.hidden`, refreshed on return to visible. No timer at all when the widget is off or unconfigured
- `testHaConnection()` — validates the URL/token *currently in the boxes* (not the saved pair), then loads every entity ID into `#haEntityOptions` so the ID field autocompletes
- `addHaEntity()` / `removeHaEntity(i)` / `renderHaEntitySettings()` — the allowlist editor, writing through immediately like the news-feed editor
- Pure helpers, mirrored in `tests/home-assistant.test.js`: `haEntityDomain()`, `haServiceForToggle()`, `haActionLabel()`, `haFormatState()`, `haNormalizeBaseUrl()`

**Credential handling:** an HA long-lived token can operate every entity its user can see (HA has no per-entity permission model), so the setup guide creates a non-admin `Wall Panel` account for it. The token lives in `fh_haToken` on the device that pasted it and is excluded from the Firestore settings sync, which makes it individually revocable: a lost phone costs one token, not the house.

**Anchors:**
- HTML: `#haCard` (sidebar card, reparented into `#mobileSheetHome` on mobile — §20), `#haBody`, `#haView` (`#haViewBody`, `#haViewStatus`, `#haViewAllOffBtn`, `#haViewEditBtn`, `#haCamZoom`), `#haEdge`, `#haViewBtn`, `#mobileListsHomeTab`, settings panel `data-panel="homeassistant"` (`#haBaseUrl`, `#haTokenInput`, `#haTestResult`, `#haEntityList`, `#haEntityId`, `#haEntityName`, `#haEntityOptions`)
- CSS: `/* ── Home Assistant Card ── */` — `.ha-row`, `.ha-icon`, `.ha-name`, `.ha-state`, `.ha-btn`, `.ha-row-dim`, `.ha-empty`, `.ha-error`, `.ha-test`; `/* ── Home view (full screen) ── */` — `.ha-view`, `.ha-view-head`, `.ha-grid`, `.ha-tile` (`.is-on`/`.is-dead`/`.is-pending`/`.is-hidden`), `.ha-chip`, `.ha-step`, `.ha-range`, `.ha-cam`, `.ha-cam-zoom`, `.ha-edge`, rooms: `.ha-rooms`, `.ha-room` (`.has-on`), `.ha-room-head`, `.ha-room-all`, `.ha-room-grid`, `.ha-view-hint`
- JS: `// ── Home Assistant ──`
- Registries: `WIDGET_DEFAULTS.homeassistant` (false), `WIDGET_ORDER` (`haCard`), `MOBILE_SHEET_SECTIONS.homeassistant`, `SETTINGS_GROUPS` → Widgets
- Firestore: `settings/homeAssistant` (`{ value: haConfig }`)
- Mobile: the `🏠 Home` nav button is the one optional button in the bar; `applyWidgetVisibility()` hides it unless the widget is enabled

**Full-screen Home view (added 2026-12-22):** Home Assistant's own page, for when the card is too small. `#haView` is `position: fixed` over the whole Hub at z-index 95: under `.modal-overlay` (100) so Settings opens over it, and under the screensaver. It slides in from the right (`.open`; `.ha-dragging` turns the transition off while a finger drags it).
- **Ways in:** `#haViewBtn` (Home, in `.cal-title-zone`), the card's expand button (`i-maximize-2`, in `#haCard`'s header), and `#haEdge`, a thin handle on the right edge: drag it left past `HA_VIEW_OPEN_FRACTION` (25%) of the width, flick it, or tap it. It uses pointer events, so the panel's mouse works too, and `touch-action: none`, so it never fights `setupCalSwipe()` (which only listens on `#calViews`). **Ways out:** the ‹ Hub button, a swipe right anywhere in the view (axis-locked like the calendar swipe, so the view still scrolls; brightness sliders and the camera zoom keep their own drags), Escape (unless a modal is open), and on its own after `HA_VIEW_IDLE_MS` (5 min) with no activity anywhere (`_lastActivityTs`), so the wall never sits on it. `syncHaViewChrome()` (end of `applyWidgetVisibility()`) shows the button and handle only when the widget is on and the device isn't mobile; phones keep the card in the Lists sheet.
- **Data:** opening reads all of `GET /api/states` once into `haAll` (`refreshHaView()`; the card still reads per entity into `haStates`; the view copies fresh states for pinned entities across) and opens one WebSocket (`haLiveConnect()`, `wss://<base>/api/websocket`, so `connect-src` lists `wss:`). Over it the view authenticates with the same token, reads the room registries when `haReg` is missing or older than `HA_REG_MAX_AGE_MS` (10 min), and subscribes to `state_changed`, so a tile shows a device's new state as soon as HA has it (renders batched by `HA_LIVE_RENDER_MS`). The status line then reads "Live". While the socket isn't live, the 10s REST poll (`HA_VIEW_POLL_MS`) carries on, and `haViewTick()` retries the socket (60s after a failure). The socket closes with the view (`haLiveClose()`). The refresh button (`haRefreshAll()`) drops the cached rooms, so a change made in HA's Areas page shows at once.
- **Rooms (added 2026-12-23):** read over the WebSocket because REST has no area endpoint and `POST /api/template` is admin-only, while the panel's token is a non-admin user's. Four non-admin commands: `config/area_registry/list`, `config/floor_registry/list`, `config/device_registry/list`, `config/entity_registry/list_for_display`. `haBuildRegistry()` gives each entity its own area, else its device's (most integrations set the area on the device), and a `skip` set of config/diagnostic entities (`ec`) and ones hidden in HA (`hb`). `haRoomPlan()` lays the house out: a house-wide band for `HA_HOUSE_DOMAINS` (climate, lock, camera) plus garage/gate covers (`haIsHouseWide()`), then rooms (`HA_ROOM_DOMAINS`: lights, fans, switches, input booleans, TVs, other covers) grouped under floors in HA's own floor and area order (both reorderable in HA), then "No room yet" for the rest with a pointer to HA's Areas page. A room with nothing to control is left out; with no floors set, rooms are one unnamed group, and rooms on no floor go under "Other rooms". Each room card (`haRoomCard()`) shows the room's temperature and humidity from any sensor in it, how many lights are on, and an All on/All off button (`haRoomAll()`, one `light.turn_*` call with every light in the room, pinned ones included); tile names drop a leading room name (`haShortName()`, via `_haRoomCtx`). The header's **Lights off (n)** (`#haViewAllOffBtn`, `haAllLightsOff()`) turns off every light that's on, after a second tap within `HA_ALL_OFF_ARM_MS` (3s). If the socket can't open or HA won't share its rooms, the view falls back to the by-kind layout below and says so (`haRegErr`).
- **One screen (added 2026-12-23):** with rooms read, the view fits the panel without scrolling (`.ha-view-body.is-compact`). `haRoomPlan()` sorts every entity into a status-strip group by `haStatusKind()` (climate, camera, door: locks, door/garage_door/opening sensors and garage covers, window, safety: smoke/CO/gas/moisture sensors like the Nest Protects, appliance: `HA_APPLIANCE_PLATFORMS` such as `lg_thinq`, read from the registry's `pl`, vacuum) or into its room, and collects each room's scenes as its modes. `haStripHtml()` draws the strip as chips (`.ha-schip`, a colored dot for `tone-ok/-warn/-alert/-on`): thermostats with current and set temperature, cameras (tap for live view or the snapshot), each door and lock, one chip for windows and one for smoke and CO (one per sensor in alarm), one per appliance device (`haApplianceChips()`: its status and time-left sensors, matched by entity ID), each vacuum with its battery. The rooms are tiles (`haRoomTile()`, `.ha-rtile`): name, temperature and humidity, lights on (and other things on), up to `HA_TILE_SCENES` scene buttons (the most recent within `HA_SCENE_RECENT_MS` marked active, from the scene's state, which HA keeps as its last use) and a round all on/off. Devices with no room get a "No room yet" tile. `haFitRooms()` picks columns and rows with `haFitGrid()` so every tile fits; if tiles would be under `HA_TILE_MIN_W`×`HA_TILE_MIN_H`, the grid scrolls instead (`.is-tight`). A tap on a tile or a strip chip opens `#haSheet` over the grid (`renderHaSheet()`; `_haSheet` is a room, a strip group from `_haLists`, or one entity): the room's scenes, an All on/off, and its devices as the full tiles below (vacuums get Start, Pause and Back to dock). Done, a tap outside the panel or Escape closes it. Pinned entities show in their rooms here. State changes that touch nothing on screen (`haLiveRelevant()`) don't redraw, renders are batched (`HA_LIVE_RENDER_MS`), and camera stills load at most every 10s.
- **Depth and light buttons (added 2026-12-23):** a hero band replaces the plain strip at the top (`haHeroHtml()`): a card with how many lights are on and in how many rooms, one card per thermostat (room name, big current temperature, mode and setpoint, tinted for heating or cooling), then the status chips (`haStripHtml(..., { noClimate: true })`). Room tiles carry a Lucide icon picked from the room's name (`haRoomIcon()`, `HA_ROOM_ICONS`) and one button per light (`.ha-lpill`, tap to toggle; the dot takes the light's color). Buttons that don't fit are hidden by `haFitLightPills()` (needs layout, so it runs after render and on resize) and counted in a "+N" button that opens the room. A dark room sits sunk into the panel (`--well-bg`/`--well-shadow`) with a gray name. Each room has its own color (`haRoomColors()`: a family of `COLOR_SWATCHES` hues per kind of room in `HA_ROOM_HUES`, kind from `HA_ROOM_ICONS`, first unused one wins), set as `--room` and `--room-ink` (`readableTextOn()`); a lit room is washed in it, stronger the more of its lights are on (`--room-on`), and its icon badge, light buttons and power button take it too. Warm-white bulbs therefore still give a varied panel. Lights set to a real color (`haLightColor()`: a color mode and a saturated `rgb_color`) also glow in from the corner (`haRoomGlow()`, `--room-glow`) and color their button's dot. (Double-wide tiles for busy rooms were dropped on 2026-12-27; see the layout bullet below.)
- **Shared with Home Remote (added 2026-12-24):** the room look lives in `home-view.js` and `home-view.css`, loaded before `family-hub.js`/`family-hub.css`. `home-view.js` holds `HA_ROOM_ICONS`, `HA_ROOM_HUES`, `haRoomIcon()`, `haRoomColors()`, `haLightColor()`, `haRoomGlow()`, the room and hero icons (`HV_ICONS`, put into the page by `hvInstallIcons()` in `setupHaView()`), and pure renderers that take prepared data: `hvRoomTileHtml()`, `hvChipHtml()`, `hvHeroLightsHtml()`, `hvHeroClimateHtml()`, plus `hvFitLightPills()`. The Hub's `haRoomTile()`, `haChip()` and `haHeroHtml()` only gather data from `haAll` and call them. `home-view.css` holds the hero, chip, tile, light-button and scene styles (theme tokens only; a test checks); grid sizing, scrolling, the sheet and the phone tweaks stay in `family-hub.css`. Home Remote copies both files with its `tools/sync-hub-theme.js`, so change them here, merge, then sync there.
- **Content-sized layout and lit fills (2026-12-27):** a room with one light and no scenes gets a compact tile (`haRoomSize()`, `.is-compact`, `data-size`): one line with the power button beside the name and no light buttons, half the height of a full tile. A room whose lights are all unreachable is hatched with a dashed edge (`.is-offline`). `haFitRooms()` no longer fills a plain grid: it makes slots (a full tile, or two compact tiles stacked), picks how many rows of slots with `haFitGrid()`, shares the slots evenly between the rows and sets each tile's `grid-area`, so every row stretches to the full width and nothing is left blank (the grid's rows are half rows; its columns are a common multiple of the two row lengths). An odd compact tile takes a full slot as `.is-tall`. Below `HA_TILE_MIN_W`×`HA_TILE_MIN_H` per slot it falls back to the scrolling `.is-tight` grid. A lit room is now filled with its `--room` color and everything on it switches to `--room-ink`; mixes use `--surface-solid`, because Tactile's `--card-bg` is a gradient and `color-mix()` with it dropped the whole background. The temperature sits on the name's line and gives way before the name does. `hvFitLightPills()` also catches buttons that spill out of the top of the bottom-aligned row. On the wall display the tiles' buttons and badges are larger, and the status chips share out the hero band's width and height.
- **Room tiles, light buttons, scenes and house modes (2026-12-29):** a tile draws a button only for each light outside the room's light groups (`haExtraLights()`: a group lists its lights in `entity_id`), so a room with no group, or one whose lights are all in a group, shows none and its power button is the on and off; the "No room yet" tile keeps them all. `hvRoomTileHtml` takes `pills` (the ids to draw) and marks a tile with none `no-pills`, which gives its scenes a second row. Every scene goes on the tile; `hvFitScenes()` (home-view.js, run after `hvFitLightPills()` on render and resize) hides those that spill out of the row behind a "+N" button (`data-act="room"`) that opens the room's sheet. House modes (toggle helpers, `input_boolean`) are left off the Home view (`haRoomPlan()`) and shown in Settings → Look & Feel above Theme (`renderHaHouseModes()`, `#haHouseModesSection`): a switch each that calls `input_boolean.turn_on`/`turn_off` at once, like the Theme buttons, read from `haAll` or one `/api/states` read if the Home view hasn't loaded.
- **Layout without rooms:** `renderHaView()` draws **Pinned** first (the card's own list, `haConfig.entities`, with their labels; sensors only ever appear here), then `HA_VIEW_SECTIONS` in order: Climate, Cameras, Locks, Lights & fans (light/fan/switch/input_boolean), TVs & speakers, Shades & doors. Pinned stays first with rooms too. Each tile is `.ha-tile` on the material tokens (`--card-bg/-border/-shadow`, `--control-*`, `--chip-radius`), so every Theme and Colors look carries through; a light or fan that's on gets an `--accent` tint (`.is-on`). Thermostats and cameras span two grid columns.
- **Controls:** tiles carry `data-eid` and every control a `data-act`; one delegated click handler (`haViewAction()`) acts on them, so no entity ID is ever interpolated into an `onclick`. Thermostats: −/+ per setpoint (`haClimateSetpoints()`: one `temperature`, or `target_temp_low`/`_high` in heat/cool, sent together because HA wants both) stepped by `haStepSetpoint()` and sent `HA_CLIMATE_SEND_MS` (1.2s) after the last tap (`_haClimateDraft` shows the new number meanwhile); mode chips from `hvac_modes`; an Eco chip when `preset_modes` has `eco`. Fans: speed buttons from `percentage_step` (`haFanSpeeds()`, 2 to 6 steps, rounded down as HA's `ordered_list_item_to_percentage` does so a button reads back as itself; a fan that takes any percentage, like a fan group with a step of 1, gets three, named Low, Medium and High by `haFanSpeedNames()`), and Summer / Winter chips for a fan that can reverse (`haFanSeason()`, `fan.set_direction`; summer is `HA_FAN_SUMMER`, `forward`, an assumption until the real fans are checked). A speed chip is lit by HA's own reading of the percentage (`haFanSpeedOf()`). On a room tile (added 2026-12-29): when every light in the room belongs to one of its fans (`haFanLights()`: on the fan's own device, or `light.x` beside `fan.x`), the tile leaves out the light buttons, since its power button does the same, and the room's fans take their place in the bottom row (`hidePills`). Each fan is one row: a chip that shows the season and switches to the other (both Summer and Winter while a fan group's fans are off, since it reports no direction then), then chips in the scene chips' style, Off and each speed (`haFanTileRow()`, acts `fandir`, `fanoff`, `fan`, `fanon` on the row's `data-eid`). If the tile is narrow, `hvFitScenes()` hides speeds from the end behind a "+N" (2026-12-31; it used to scroll sideways and cut a chip in half), and the season always shows. A fan group stands in for the fans it lists in `entity_id` (`haTileFans()`). A room with light buttons shows its fans only in its sheet, because a wall tile has no height for another row. Such a room is never drawn compact. Dimmable lights (`haLightDims()`): a brightness slider (`light.turn_on` with `brightness_pct` on `change`; `_haSliding` holds re-renders while it's held). Lights whose `supported_color_modes` list a color mode (`haLightColors()`) or `color_temp` (`haLightWarmth()`, the light's own `min/max_color_temp_kelvin`, else HA's 2000 to 6535K) get a round Color and warmth button (`haTintControls()`); it opens Warm, Neutral and Cool chips (`haWhitesFor()`), a warmth slider, eight color swatches and a hue slider. Each sends one `light.turn_on` with `color_temp_kelvin` or `hs_color`; the panel's open state is `_haTintOpen`, and slider let-gos route through `haRangeChanged()` by `data-act`. Home Remote has the same controls. Locks: an unlock needs a second tap within `HA_UNLOCK_ARM_MS` (3s), since one stray tap on a wall panel would open the door; locking is one tap. TVs: play/pause and power from `supported_features`. Covers: open, stop (if supported), close. Every call goes through `haViewCall()`, which re-reads the entity at 1s and 4s like `haRecheckEntity()`.
- **Live cameras (added 2026-12-23):** once the live socket is up, `haLoadCamCaps()` asks each camera's stream types once (`camera/capabilities`, cached in `_haCamCaps`). A WebRTC-only camera (Nest's newer cameras and doorbells, for which HA serves only a placeholder still) gets a "Tap for live view" tile instead of a snapshot. A tap opens `#haCamZoom` with `#haCamZoomVideo` and `haStartCamLive()` (through `haOpenCamStream()`) does what HA's own player does: `camera/webrtc/get_client_config`, an `RTCPeerConnection` with a data channel if HA names one, then audio and video `recvonly` transceivers, `camera/webrtc/offer` (a subscription bringing back the session id, the answer and ICE candidates) and `camera/webrtc/candidate` for ours. The video flows from the camera's service, not through HA. It stops when the zoom closes (tap), after `HA_CAM_LIVE_MS` (3 min), or with the socket (`haStopCamLive()` unsubscribes, which ends HA's camera session). Commands on the socket go through `haLiveSend()`/`haLiveRequest()`. All of these are non-admin commands.
- **One fitting rule for room tiles (2026-12-31):** every row of buttons on a tile (scenes, fan speeds, light buttons) gives way the same way, through `hvFitRow()` in home-view.js: hide from the end until the rest fit, and show the row's "+N", which opens the room. Every "+N" is shaped like the chips beside it. Long scene and light names end in "…" (a light button is at most 16em). The temperature moves under the room name when both don't fit on one line, instead of shortening. A tile with no light buttons keeps its power button at the bottom right, like every full tile. Status chip names wrap to two lines at most, and their values end in "…".
- **Panel polish (2026-12-31, after the camera column):** every scene, fan and "+N" chip is `--ha-chip-h` tall (36px, 44px on the wall display) with a matching line height, so a row's room is known; before, a wall chip (45.6px with the inherited line height) didn't fit its 44px row and every scene went behind "+N". Scenes wrap onto a second row before hiding. A tile with no light buttons is a grid (`.no-pills`): name across the top, scenes filling the height under it, fans along the bottom, and the all-lights button in the bottom right beside them. A row of one button never hides it (`hvFitRow()`). A fan row is one line: its name gives way first, then speeds behind "+N". Chips on dark tiles and in the strip draw their edge from `--text`, so every chip shows a border. The strip and the camera column pad their scroll boxes so chip and tile shadows aren't cut off in a hard line. Camera tiles use a dark room tile's glass. A grab plays its stream in the camera's tile (a video outside the page may never draw a frame), takes the frame `HA_CAM_SNAP_SETTLE_MS` after the first one arrives (`requestVideoFrameCallback` where there is one), records why a grab kept nothing (`_haCamFail`, logged as "Home view camera picture"), and drops kept pictures of cameras Home Assistant no longer has.
- **Camera column (added 2026-12-31):** in the one-screen layout the cameras leave the strip (`haStripHtml(..., { noCamera })`) for `.ha-camcol` (`haCamColHtml()`, `haCamTileHtml()`), a column of pictures down the right beside the room grid, both in `.ha-mainrow`. Its width follows the row's height (container units) so three 16:9 pictures fill it, capped at 25% of the width; on a phone it becomes a sideways row. Each tile shows the camera's latest picture (`haCamPic()`), its name and age (`haCamAgo()`, kept current by `haPaintCamWhen()` on the view tick); a tap opens `#haCamZoom` as before. A camera with stills uses `_haCamSrc`. A live-only (WebRTC) camera has no still in HA, so the hub keeps a frame itself (`_haCamShots`, saved as `fh_haCamShots`, JPEG data URLs at `HA_CAM_SNAP_W` wide): the frame on screen when a live view closes (`haStopCamLive()` → `haCamKeepFrame()`), and a short grab while the view is open (`haCamNextGrab()` → `haGrabCamFrame()`: one camera at a time, oldest first, at most once per `HA_CAM_SNAP_MS` (10 min) per camera, never during a live view or the screensaver, given up after `HA_CAM_SNAP_WAIT_MS`). Both the zoom and the grab open streams with `haOpenCamStream()`/`haCloseCamStream()`. Each grab is a Nest stream (an API call, and a wake-up for a battery camera), so keep the gap generous.
- **Cameras:** the snapshot is HA's `entity_picture` (`/api/camera_proxy/<id>?token=…`; the token rotates, and each poll brings the new one), loaded off-screen and swapped in only once it loads (`haRefreshCameraImages()`, `_haCamSrc`), so tiles never flash blank. A tap opens it large (`#haCamZoom`). Battery Nest cameras and doorbells only stream live, and HA may have no still for them; the tile then says so.
- **Edit:** the view's Edit button shows Hide/Show on each tile; `haConfig.hidden` (synced with the rest of `haConfig`) is left out of the view. Pinned tiles are managed in Settings instead.

- **Solar card (added 2026-12-30):** the hero band gets a "Solar" card after the thermostats when Home Assistant has the APsystems ECU Reader integration (`HV_SOLAR_PLATFORMS`, matched by the entity registry's `pl`). `haSolarHtml(ids)` reads its `*_current_power` (W) and `*_today_energy` (kWh) sensors (`hvSolarIds()`), and `hvSolarText()`/`hvHeroSolarHtml()` in home-view.js (shared with Home Remote) draw it: the power now while the panels produce (warm glow, `has-on`), today's kWh with "Not producing now" after dark, "Offline" when the reader doesn't answer. A tap (`data-act="solar"`) opens the sheet's `solar` kind (`haSolarSheet()`): the now line as its meta, then Totals (today, lifetime, best output so far from the integration's `*_lifetime_energy` and `*_lifetime_maximum_power`) and each inverter's output now, summed over its `*_power_ch_N` sensors and grouped by device (`hvSolarDetail()` words it; `.ha-solar-*` in family-hub.css). Best output is the integration's own running maximum, so it counts from when the integration was set up. Hiding either sensor in Home Assistant or in the view's hidden list hides it from the card. `haLiveRelevant()` re-renders on any of the integration's sensors. The mock has an invented ECU.
- **Find-my-phone chips (added 2026-12-31):** a Home Assistant script whose id matches `HA_FIND_PHONE` (`script.find_<someone>_phone`, like `script.find_karens_phone`) is a strip kind of its own (`haStatusKind()` returns `phone`, whatever its room) and gets a 📱 chip at the front of the strip, named by the script's friendly name. A tap (`data-act="ring"`) runs `haRingPhone()`: one `script.turn_on`, a "Ringing …" toast, and the chip reads Ringing (no tap) while Home Assistant reports the script on, or for `HA_RING_HOLD_MS` after the tap, so repeat taps don't stack. The script itself, a critical alert to that phone through the Home Assistant app, lives in Home Assistant, so the panel never names a notify service. No other script shows. That's a display rule, since the panel's token can call any service anyway. Home Remote shows the same chips by the same name rule (its `FIND_PHONE`).
- **Find… chip (changed 2026-12-31, Matt's ask):** the per-person phone chips became one 📱 **Find…** chip. `haFindPeople()` lists every find-my-phone script with its person's name (`hvFindWho()` in home-view.js: "Find mommy's phone" reads Mommy) and state; the chip reads just "Find…" (Matt's pick), and `hvFindChip()` sets only its dot (on while a phone rings, warn when none answers). A tap (`data-act="find"`) opens the `find` sheet: one big button per person (`.ha-find-person`, `data-act="ring"`), which rings through `haRingPhone()` as before. The sheet stays open and shows Ringing, so a second person can be rung. Adding a person is only a new `find_<name>_phone` script in Home Assistant.
- **Offline rooms (2026-12-31):** a room whose lights are all offline and has nothing else live (`haRoomOffline()`) gets a compact tile and moves to the end of the grid, after No room yet: its modes and power button can't do anything until the lights are back.
- **Solar trends (added 2026-12-31, year over year 2026-12-31):** the solar sheet has tabs for Now, Days, Weeks, Months and Years (`HV_SOLAR_VIEWS`, `_haSolarPeriod`, reset to Now on each open, so "right now" sits apart from the trends). Now leads with a picture of the sky (`haSolarNowLead()`: home-view.js `hvSolarSky()` from the first shown `weather.*` entity's condition and `sun.sun`, drawn by `hvSkySvg()` from fixed shapes, static so it costs the panel nothing), the power now, the weather and today's energy, then the totals and each inverter (the title's line stays empty there, since the lead says it). A trend tab has only its chart. Every chart is built from Home Assistant's daily long-term statistics for the ECU's lifetime energy sensor (or today's): `haSolarLoad('year')` asks `recorder/statistics_during_period` (types `change`, period `day`, kWh) for the whole history and keeps it for 10 minutes (`_haSolarStats.year`), and every tab draws from that one read, since the averages need all of it. `hvSolarTrend()` lays out 30 days, 12 weeks (Monday starts) and 12 months, each beside the same stretch a year earlier, or every year; a 30-day chart is `dense`, with last year's bar behind this year's. Each bar also carries `avg`, what that stretch makes on average (each calendar month's mean day over every year, finished days only, drawn as a dashed line, `.ha-solar-avg`), once the history spans a year. Its note says the total and the kWh a day, then "up N% on the same days last year, and down M% on the average since 2023" (`hvSolarVs()`), counting finished days only and, for last year, only days both years have. Months adds the last full month the same way. A bar missing days inside the history (an offline reader, a gap in imported history) is striped (`is-partial`, with a "Missing days" legend key) instead of reading as a poor day. `.ha-solar-*` and `.sky-*` are in home-view.css. History before HA's own starts only after it's imported into that statistic. The mock answers with invented seasonal history.
- **Solar roof (added 2026-12-31):** the solar sheet's Now tab draws the roof under the sky lead when Settings → Home Assistant → Solar roof holds a layout (`haConfig.solarRoof`, synced; house data, so never in the code): `{ "panelW": 350, "groups": [{ "name", "panels": [{ "x", "y", "id" }] }] }`, where `id` is an inverter channel's `*_power_ch_N` sensor and `x`/`y` count panels from the section's top left in halves. A section may carry its own `x`/`y` (every section or none) to place it on one shared drawing (`hvSolarRoofPlace()`, `.ha-roof.is-placed`, scaled down with container units to fit a narrow sheet; leave a row under a section for the next one's name); without them sections wrap side by side. home-view.js checks it (`hvSolarRoofParse()`, which `saveSettings()` uses to refuse a bad one with a toast), adds each channel's watts now (`hvSolarRoofModel()`), and draws each section with its total and each panel filled from the bottom by its watts over `panelW` (`hvSolarRoofHtml()`, `.ha-roof-*` in home-view.css), as the APsystems app does. A layout that stops checking out draws nothing. Home Remote takes the same layout as `solarRoof` in its config.json.
- **Solar sheet design pass (2026-12-31):** Matt asked for it in his words, "We can also make these more beautiful. They look like they need a design pass." The sheet now uses the sheet's whole width, and `.ha-solar-sheet` is a size container, so a wide sheet (the wall panel) sets the roof beside the numbers and draws taller bars. Now: the sky on a backdrop that follows the weather (`hvSolarSky().tone`: day, grey or night, `.ha-solar-skybox`), the power now as a big number with a small unit (`hvSolarSplit()`), then Today, Lifetime and Best output as headline numbers (`hvSolarDetail().stats`, `hvSolarStatsHtml()`), the roof, and each inverter behind a tap (`data-act="solarmore"`, `_haSolarMore`, reset on each open), each named by its serial's last four digits (`hvSolarShortName()`, the full name in a tooltip). The roof draws each section on a plate and each panel as a dark blue glass face with its cells, lit from the bottom by its watts, its number in a small label; a section's name and total share a line and the total wraps under a long name. Trend tabs lead with the same headline numbers (`hvSolarTrend().stats`): the total big, the kWh a day under it, and a chip each for last year and the average (`hvSolarChip()`, ▲ green, ▼ amber, the small print such as "Counting the 78 days both years have" in its tooltip). The note stays as the numbers' screen-reader label. On 30 days last year is a short dark mark at its height instead of a bar behind this year's; the average is one dashed step that reaches across the gaps. Years puts each year's total on its bar and, under the year, "so far" or how many days are missing (`values`, `bar.sub`, `hvSolarBarValue()`), and calls its dashed line "A typical year" (`avgLabel`).
- **Voice and chat work the house (added 2026-12-26):** with Home Assistant set up on the device (`haConfigured()`), `buildAssistantContext()` adds a `[ACTION:home:the command]` tag, so the Assistant's mic (both engines) and typed chat can say "turn off the kitchen lights". Gemini copies the user's words into the tag and writes no text of its own. `executeAssistantActions(actions, said)` hands it to `assistantHomeCommand(command, said)`, which posts it to Home Assistant's own voice assistant (Assist, `POST /api/conversation/process`) with the panel's token through `haFetch()`. Assist does the understanding and acts on whatever is exposed to it in HA. Its answer comes back as a `✓ 🏠` line (always spoken, even when Gemini wrote text) or a ⚠️ line. Before Assist hears anything, `haVoiceCheck()` in `ha-voice.js` refuses locks, doors, the garage and the alarm, by wording (`HA_VOICE_REFUSED`, checked on both what was said and the tag) and by the friendly names of such devices (`haVoiceShy()`; "turn off the front door" would lock it), reading the house from `haAll` when the Home view refreshed it in the last minute (`HA_VOICE_STATES_MS`), else one `GET /api/states`. If Assist reports acting on such a device anyway (`haVoiceStrays()`), a ⚠️ line says to take it off Assist's exposed list, which is the fence that counts. Same rules as Home Remote's Siri Shortcut (`mattohara42/home-remote`, `service/src/app.ts`). `ha-voice.js` is a plain script loaded before `family-hub.js` and exports under Node for `tests/ha-voice.test.js`; the mock answers `turn on/off <name>`.

**Home Assistant's own screens:** `tools/home-assistant-theme/family-hub.yaml` is a Home Assistant theme with Tactile's dark and light colors, so HA's app matches the Hub. Nothing in the Hub reads it; its README has the install steps, and its colors are copied from `hub-theme.css` by hand.

**Testing without hardware:** `node tests/ha-mock.js` starts a fake HA on `http://localhost:8123` (flags for `--reject-auth` and `--no-cors`). It includes a Nest-style thermostat with Eco, one in heat/cool, a camera with a snapshot (an SVG), a camera with none, a 6-speed fan, dimmable lamps, a TV and a garage door, and it logs every service call (one entity or a list). It also answers the WebSocket API the Home view uses (including camera capabilities, with the doorbell WebRTC only, and WebRTC signalling with a fake answer): auth, the four registry lists (three floors, six areas, the TV placed through its device, a light hidden in HA, a diagnostic sensor, two lights with no room) and `state_changed` events after each service call. `http://localhost:8123` and `ws://localhost:8123` are in the dev CSP alongside the Netlify dev port. `node --test tests/home-assistant.test.js` covers the pure helpers.

### 22. Startup & Error Log

**Why:** the wall panel runs unattended, so errors that only reached the console were never seen. On 2026-11-12 the panel went white and a phone crash-looped (fine in incognito), and neither device had recorded anything.

**Startup steps:** every call in the `load` handler goes through `bootStep(name, fn)`, which catches a throw (and a returned promise's rejection), logs it and moves on. Before this, one throwing step aborted every step after it and left the hub half-started. Failed step names collect in `_bootFailures`; if any failed, one toast names them. Add new startup work as another `bootStep()`.

**Error log:** `logError(where, err)` keeps the last `ERROR_LOG_MAX` (30) entries per device in `fh_errorLog` as `{ t, where, msg, n? }`; a repeat of the newest entry bumps `n`. `window.onerror` and `unhandledrejection` feed it. The control card's status view lists the newest five under "Problems on this device" (`renderErrorLogRows()`, selectable text), with a Clear button (`clearErrorLog()`). Phones have no control card, so their log is only in localStorage for now.

**Loads that died:** a crash, freeze or out-of-memory kill can't log itself. `setBootPhase()` keeps the current phase in `fh_bootPhase` (`loading scripts`, then `startup: <step>`, then `settling after startup`); `settleBoot()` clears it `BOOT_SETTLE_MS` (10s) after startup, and so do `pagehide` and the page being hidden, since a deliberate close or switch away isn't a crash. A load that finds the marker still set logs "Previous load: stopped during …", which says how far the dead load got.

### 23. Email Scan (school dates from ParentSquare)

**What it is:** a Google Apps Script in the owner's Google account, not Hub code. Source in `tools/email-scan/` (`Code.gs`, `dedupe.gs`, `deliveries.gs`, `dmv.gs`, `appsscript.json`), pasted into the Apps Script editor. Twice a day (about 6:45am and 4:45pm) it reads new ParentSquare mail plus anything the owner tagged with a Gmail label `Hub`. It asks Gemini for dated school items and writes the new ones to a **"From Email"** Google calendar. The Hub shows that calendar like any other, so the Hub has no code for this feature. Design: `docs/brainstorms/2026-11-21-email-scan-requirements.md`; plan and rollout: `docs/plans/2026-11-21-001-feat-email-scan-plan.md`.

**Showing it in the Hub:** the Hub doesn't discover new Google calendars, so each one has to be added by hand. The owner subscribed to both through their **secret iCal address** (Google Calendar → calendar Settings and sharing → Integrate calendar → "Secret address in iCal format") as ICS subs (Settings → Calendar → ICS), so neither calendar had to be made public. As ICS subs they are read-only in the Hub, refresh every 4 hours (`ICS_TTL_MS`) and need the Netlify `ics.js` proxy. Adding them by Calendar ID under Google Calendars would work too, and would make them editable. Treat the secret URL like a password: anyone who has it can read the calendar, and resetting it in Google breaks the sub.

**Access:** Gmail is read-only (`gmail.readonly`, through the Advanced Gmail service), so the script never changes the mailbox. No Hub device's token gains a mail scope. Every link is stripped from the email text before it goes to Gemini, because ParentSquare's links carry per-user sign-in tokens.

**Kinds:** `no-school`, `half-day`, `early-dismissal`, `conference` (the day-level kinds, always all-day events, with any time in the title) and `event` (timed if the email gives a time). `ADD_KINDS` (comma-separated, seeded by `setup()` with all five; blank means all) picks which ones get added; the rest are counted as `kind off` and dropped (`wantedKinds_()`).

**Dedupe:** each event carries private Calendar tags: `fhKind`, `fhDate`, `fhTitle`, `fhStart`, `fhEnd`, `fhEndDate`, and `fhSig`, a fingerprint of the title and times as Calendar saved them. A date holds one of each day-level kind. Events match on title overlap (`titleTokens_`/`jaccard_`, threshold `TITLE_MATCH_MIN`). A repeat only gains a source link (at most three). A changed time updates the event and notes "Changed from …". An event whose `fhSig` no longer matches was edited by hand and is never touched again. One day inside a break already on the calendar counts as a repeat and leaves the break as it is. Deletions stick: `madeEvents` remembers every event the scan made, and anything matching one of them that's no longer on its date (deleted or moved by hand) comes back as `removed`, not `create`. Each run also adds whatever scan-tagged events are on the calendar to that list, which covers events from before it existed. Rules: `decideItem_()`/`sameThing_()`/`mergeMade_()` in `dedupe.gs`.

**State (Script Properties):** `GEMINI_KEY` (set by hand), `CALENDAR_ID`, `SKIP_SUBJECTS`, optional `EXTRA_QUERY`, `seenIds` (message ID to first-handled time, pruned after 10 days; a message is marked only after its extraction and writes succeeded, and saved after each one so a run killed at 6 minutes keeps its progress), `madeEvents` (`[date, endDate, kind, title]` per event, past dates pruned; one property holds about 150), `ADD_KINDS`, `zeroStreak`, `lastRun`/`lastNew`/`lastResult`/`lastError`.

**Alarms:** a run that throws gets Google's failed-trigger email to the owner. The script throws on purpose when every message failed, when `ZERO_STREAK_LIMIT` (10) digests in a row produced nothing (a retired model or a broken prompt looks like this), or when there has been no ParentSquare mail for `QUIET_DAYS` (7) outside July and August.

**Deliveries (added 2026-11-22, `deliveries.gs`):** a second Gmail search (`DEFAULT_DELIVERY_QUERY`: shipping subjects, `-category:promotions -category:social`; overridable with the `DELIVERY_QUERY` property), always over the last `DELIVERY_WINDOW_DAYS` (7), even in `backfill()`. Mail that also matches the school search is treated as school mail. Each message is one Gemini call with `DELIVERY_SCHEMA` (isShipment, merchant, status `ordered|shipped|delayed|out-for-delivery|delivered`, arrivalDate, items, orderNumber, trackingNumber, carrier). `sanitizeDelivery_()` keeps an order or tracking number only if it appears in the email as printed, so a guessed number can't tie two packages together. Events go on the **Deliveries** calendar (`DELIVERY_CALENDAR_ID`, made by `setup()`), all-day on the arrival date, titled by `deliveryTitle_()`. **Gifts stay secret (2026-12-07):** every title is generic ("📦 Package arriving", "in transit", "out for delivery", "delivered ✓"), since the store alone gives a present away ("LEGO in transit"). The description is only a note (`deliveryDescription_()`): no order or tracking number, and no Gmail link, since that opens the email on any browser signed in to the account, the wall panel included. Store and items live in the private tags `fhName`/`fhItems`, numbers in `fhKeys`, links in `fhSources` (older events' `Source:` lines are read by `deliverySources_()`); neither the Hub nor the Calendar app shows tags. Other family members' orders don't reach the scan yet: it reads only the Gmail account it runs in. Matching (`decideDelivery_()`): a shared key (`o:<store>:<order>` or `t:<tracking>`), else the one open package from that store whose numbers don't conflict. The first email's store name and items stick (tags `fhName`/`fhItems`), so a carrier's "out for delivery" keeps "Zappos". An older status read late only adds its numbers. A hand-edited event is locked (`fhSig`), and a deleted one stays deleted (`madeDeliveries`, keys kept `DELIVERY_MADE_DAYS` = 120). Nothing is created for "delivered" alone, or for an email with neither a date nor a tracking number (usually an order confirmation; a later email dates it). **Undated tracked packages (2026-12-06):** an email with a tracking number but no date used to be skipped and marked seen, so the package never appeared. Now it goes on today titled "in transit" (`deliveryTitle_()` with `undated`), tagged `fhUndated` with the day it was added. Each run, before reading mail, `rollUndatedDeliveries_()` moves such events from an earlier day to today (`shouldRollUndated_()`: not delivered, not edited by hand, added at most `DELIVERY_UNDATED_DAYS` = 10 days ago, after which it stays put). The first later email with a date sets the real day and clears `fhUndated`; the run summary counts moves as `delivery rolled N`. On/off: `delivery` in `ADD_KINDS` (blank means on); `setup()` appends it once to a list saved before deliveries existed. Tags: `fhDelivery`, `fhMerchant`, `fhName`, `fhItems`, `fhStatus`, `fhDate`, `fhKeys`, `fhUndated`, `fhSources`, `fhSig`. **ASCII only:** every `.gs` file is plain ASCII, with emoji written as escapes (`'\u{1F4E6}'`), and `npm test` enforces it. A paste into the Apps Script editor once read the 📦 as Mac Roman and titled a package "★üì¶ adidas arriving".

**NY DMV to-dos (added 2026-11-24, `dmv.gs`):** the one part of the scan that writes **to-dos, not events**. DMV notices are deadlines to act before, and a to-do with a `dueDate` already shows on its day in every calendar view (`todosDueOnDate()`), can be checked off, and turns red when overdue. Gmail search `from:dmv.ny.gov`, run before the school scan by `withDmv_()` from `run()`/`backfill()`; a DMV failure doesn't stop the school scan but is rethrown afterwards. No Gemini: DMV mail is a fixed template (two of them, `notifications@` before 2026 and `eservices@` since), read by `parseDmv_()` into registration (`Expires:`), inspection (`due by` / `expired on`) or a renewal receipt (`REGISTRATION RENEWAL PROCESSED`). A reminder-looking subject it can't read counts as `unrecognized` in `lastDmv`, which is the sign the template changed. One to-do per kind, plate and deadline: the Firestore doc ID is `dmv-<kind>-<plate>-<YYYY-MM-DD>` (`dmvKey_()`), so 1st/2nd/3rd/expired reminders collapse onto it. Fields: `text` (`dmvTitle_()`), `done`, `by: 'Email scan'`, `dueDate`, `assignedTo` (`TODO_ASSIGNEE`), `source: 'email-scan'`, and a server `createdAt` (the Hub's list query orders by it, so a doc without it would never show). A renewal receipt checks the plate's registration to-dos off (`updateMask: done`, precondition `exists: true`, so a deleted one is never recreated); inspections have no receipt and are checked off by hand. A reminder followed by a receipt in the same batch (a backfill) is skipped (`decideDmv_()`). A deleted to-do stays deleted (`madeDmv`, kept `DMV_MADE_DAYS` = 400 past its due date). Writes go through the Firestore REST `:commit` endpoint with `ScriptApp.getOAuthToken()` (scope `datastore`) and `x-goog-user-project` set to the Firebase project. That sign-in is checked by IAM, not `firestore.rules`, so the script owner must own or edit the Firebase project. Off until `FIREBASE_PROJECT_ID` is set; `probeFirestore()` checks the whole write path against a scratch `emailScanProbe` collection first. Fishing licenses were asked for too, but no license mail from NY DEC exists in the inbox to build a parser from (2026-11-24).

**Editor functions:** `setup()` (idempotent), `teardown()` (removes the triggers), `run()`, `backfill()` (60 days, resumable: rerun until nothing is left), `backfillDmv()` (the DMV half alone: no Gemini, no school mail), `resetSeen()` (also clears `madeEvents`, `madeDeliveries` and `madeDmv`, so deleted events and to-dos can come back), `probeFirestore()` (DMV write-path check), `previewIntake()` (prints what Gemini would receive), `scrubDeliveries()` (one-off: gives package events made before the generic titles the new title and description; hand-edited ones are left alone and counted), `status()`.

**Calls that never answer:** Apps Script can't time out `UrlFetchApp`, and on a preview 3.x model a single Gemini call sometimes runs past the 6-minute limit (2026-11-23: the same Oct 26 digest killed three runs in a row with no reply at all, at low thinking and with `maxOutputTokens` capped). `scan_` sets `inFlight` to the message id before each call and clears it afterward, so a run that finds it still set knows the last run died on that message. It counts the death in `killedOn`, retries that message after everything else, and once it reaches `KILL_LIMIT` (2) marks it seen and reports it as a failure (`lastError`), so one bad message can't stall every run. `resetSeen()` clears both.

**Model pin:** `GEMINI_MODEL` in `Code.gs` is pinned on its own, at `gemini-3.6-flash`, while the Hub stays on `gemini-2.5-flash` (2026-11-22). The scan's newer AI Studio key got a 404 for 2.5-flash ("no longer available to new users"); the Hub's older Netlify key still has it. 3.6 rather than 3.8 because 3.7/3.8 were overloaded that night: 503s, and calls that queued past Apps Script's 6-minute limit. The Hub can't simply follow: 3.x Flash (measured on 3.8) ignores `thinkingBudget: 0` (and rejects `thinkingLevel: 'minimal'`), and its thinking counts against `maxOutputTokens`, so the Hub's 512–1024 caps cut a ~100-word briefing to 15–27 words, at 7–9 s instead of 1–2 s. Moving the Hub means raising every cap to allow for ~1–2k thinking tokens first. `tests/email-scan.test.js` still requires the Hub and proxy to match each other.

---

## localStorage Key Index

| Key | Type | Feature | Notes |
|---|---|---|---|
| `fh_name` | string | Settings | Display name |
| `fh_panelSlots` | JSON object | Layout | Panels slot → content map; per device. Unset or invalid means `PANEL_SLOT_DEFAULTS` |
| `fh_panelMore` | string | Layout | Card id shown in Panels' "more" slot; per device. Unset or hidden falls back to the first shown card |
| `fh_appLayout` | string | Layout | `'standard'` (unset) \| `'panels'`; per device. Panels only applies on a landscape screen at least 900px wide |
| `fh_mode` | string | Theme | `'auto'` (unset) \| `'light'` \| `'dark'` \| `'colorblind'` |
| `fh_calView` | string | Calendar | `'month'` \| `'week'` \| `'day'` \| `'agenda'` — unset defaults to `'agenda'` on mobile, `'week'` on desktop (§20) |
| `fh_calIds` | JSON array | Calendar | Google Calendar IDs |
| `fh_calMeta` | JSON object | Calendar | `{ calId: { label, color } }` |
| `fh_wkey` | string | Weather | OpenWeatherMap API key |
| `fh_wlocations` | JSON array | Weather | Fallback only — synced via Firestore `settings/weatherLocations` doc otherwise. Array of city strings e.g. `["Boston, US", "London, GB"]` |
| `fh_wcity` | string | Weather | Legacy single city — kept in sync with `fh_wlocations[0]` |
| `fh_sunArc` | bool | Weather | Sun-path arc visibility (default true) |
| `fh_slideInterval` | string | Photos | Slideshow seconds |
| `fh_photosImportedAt` | string | Photos | Epoch ms of last photo import (staleness nudge) |
| `fh_widgets` | JSON object | Widgets | `{ shopping: bool, todo: bool, … }` |
| `fh_haConfig` | JSON object | Home Assistant | Fallback only — synced via Firestore `settings/homeAssistant` otherwise. `{ baseUrl, entities: [{ id, name }] }` |
| `fh_haToken` | string | Home Assistant | Long-lived access token. **Per-device, never synced** — see FEATURES §21 |
| `fh_widget_placement` | JSON object | Widgets | `{ shopping: 'sidebar'\|'bottom'\|'beside', … }` |
| `fh_besideSide` | JSON string | Widgets | `'left'`\|`'right'`: which side of the events the Day/Agenda beside column sits (per device) |
| `fh_mealPlan` | JSON object | Meals | `{ dateKey: { breakfast, lunch, dinner } }` |
| `fh_mealAiKey` | string | Meals | Optional per-device Gemini key override. Blank (the normal production case) routes through `/.netlify/functions/ai` and the server's `GEMINI_KEY` |
| `fh_mealAiProvider` | string | Meals | `'gemini'` \| `'openai'` |
| `fh_mealDietPrefs` | JSON array | Meals | Fallback only — synced via Firestore `settings/mealDietPrefs` doc otherwise. e.g. `['Vegetarian', 'Gluten-Free']` |
| `fh_mealPantry` | string | Meals | Default pantry text |
| `fh_mealLoadingMsgs` | JSON array | Meals | Custom loading messages |
| `fh_mealTemplates` | JSON array | Meals | Fallback only — migrated to Firestore `mealTemplates` collection on first Firebase-enabled run |
| `fh_budgetItems` | JSON array | Budget | Fallback only — migrated to Firestore on first Firebase-enabled run |
| `fh_budgetHidden` | boolean | Budget | Always local — per-device privacy toggle (hides $ content in the sidebar card and all calendar views), never synced |
| `fh_familyMembers` | JSON array | To-Do | `[{ name }]` — used to populate assignee dropdown |
| `fh_icsSubs` | JSON array | ICS Subscriptions | Fallback only — migrated to Firestore `icsSubs` collection (deduped by URL) on first Firebase-enabled run |
| `fh_icsCache` | JSON object | ICS Subscriptions | Always local — fetched-event cache, not shared state |
| `fh_birthdays` | JSON array | Life Admin | Fallback only — migrated to Firestore `birthdays` collection |
| `fh_onThisDay` | JSON `{date, events[]}` | Daily briefing | Today's filtered Wikipedia "on this day" candidates, so the three daily briefings share one fetch |
| `fh_recurring` | JSON array | Recurring | Fallback only — migrated to Firestore `recurringItems` collection. Legacy `fh_medications`/`fh_trash` are folded into it on load (`lcLoadRecurring()`) |
| `fh_school` | JSON array | Life Admin | Fallback only — migrated to Firestore `schoolPeriods` collection |
| `fh_schoolDayCycle` | JSON object | School Day Cycle | `{ startDate, endDate, cycleLength, corrections: [{date, day}] }` (`corrections`: "on this date it's Day N", set in ✏️ Correct the Day when the school's count drifts from ours; `schoolDayNumberFor()` counts on from the latest one on or before the date) — fallback only, synced via Firestore `settings/schoolDayCycle` doc otherwise (defaults come from `SCHOOL_CYCLE_DEFAULTS`) |
| `fh_schoolHolidays` | JSON array | School Day Cycle | Fallback only — migrated to Firestore `schoolHolidays` collection — `[{date, label}]`, weekdays skipped when computing Day N |
| `fh_schoolDaySubjects` | JSON array | School Day Cycle | Fallback only — migrated to Firestore `schoolDaySubjects` collection — `[{subject, dayNumbers, members}]`, per-kid subject assignments keyed to the cycle's Day N |
| `fh_countdowns` | JSON array | Countdowns | Fallback only — migrated to Firestore `countdowns` collection |
| `fh_newsFeeds` | JSON array | News Feed | Fallback only — migrated to Firestore `newsFeeds` collection (deduped by URL) |
| `fh_stockTickers` | JSON array | Stock Ticker | Fallback only — synced via Firestore `settings/stockTickers` doc otherwise |
| `fh_mowConfig` | JSON object | Mow Advisor | Fallback only — synced via Firestore `settings/mowConfig` doc otherwise (only user-set override keys, defaults come from `MOW_CONFIG`) |
| `fh_wotd` | JSON object | Word of Day | `{ date, word, phonetic, partOfSpeech, definition, example }` |
| `fh_dadjoke` | JSON object | Dad Joke | `{ date, joke }` |
| `fh_assistantName` | string | Assistant | Display name (default `'Family Assistant'`) |
| `fh_assistantTTS` | bool | Assistant | Read replies aloud via TTS (default off) |
| `fh_voiceEngine` | string | Assistant | `'browser'` (default) or `'gemini'`; flips to `'gemini'` on a `SpeechRecognition` `'network'` error and stays there on that device |
| `fh_tvMode` | bool | TV Mode | TV / Display Mode on/off (default false) |
| `fh_osk` | bool | On-screen keyboard | Touch keyboard for keyboardless wall displays (default false; ignored on phones) |
| `fh_wallDisplay` | bool | Wall display | Per-device wall-panel look: flatter type scale on `<html>`, 380px sidebar, deeper event fills (default false; never synced) |
| `fh_autoThemeSun` | bool | Auto follows sunset | Per-device: Auto theme goes dark sunset to sunrise instead of following the OS (default false; never synced) |
| `fh_sunTimes` | object | Auto follows sunset | `{ rise, set }` minutes after local midnight, from the first weather location; fallback 7:00/19:00 |
| `fh_motionOff` | JSON array | Motion switches | `MOTION_ANIMS` keys switched off on this device (default `[]`, all animations on); never synced |
| `fh_eggCategories` | JSON object | Easter Eggs | `{ phrases, calendar, ui, weather }` — all true by default |
| `fh_eggFranchises` | JSON object | Easter Eggs | `{ [franchiseId]: bool }` — per-franchise on/off pick within the `phrases` category, all true by default |
| `fh_saver` | bool | Screensaver | Idle photo screensaver on/off (default false) |
| `fh_saverIdleMin` | number | Screensaver | Minutes idle before start (default 10) |
| `fh_saverDwellSec` | number | Screensaver | Seconds per photo (default 20) |
| `fh_saverClock` | bool | Screensaver | Clock overlay (default true) |
| `fh_saverInfo` | bool | Screensaver | Temp + next event line (default true) |
| `fh_saverNight` | bool | Screensaver | Night dimming (default true) |
| `fh_saverNightStart` | string | Screensaver | Night window start `HH:MM` (default `22:00`) |
| `fh_saverNightEnd` | string | Screensaver | Night window end `HH:MM` (default `06:30`, wraps midnight) |
| `fh_saverMode` | string | Screensaver | `'photos'` (default) or `'pond'` |
| `fh_saverPondSound` | bool | Screensaver | Pond audio on/off (default true) |
| `fh_saverPondTap` | string | Screensaver | Pond tap behavior: `'play'` (default) or `'wake'` |
| `fh_eventLocation` | string | Event Discovery | Default search location (default `'Rochester'`) |
| `fh_eventMaxDistance` | number | Event Discovery | Max distance in minutes driving time (default 120) |
| `fh_eventsEnabled` | boolean | Event Discovery | Show the 💡 button on this device (default `true`); hidden regardless when the function reports no `OWM_KEY` |
| `fh_errorLog` | JSON array | Error log | Last 30 `{ t, where, msg, n? }` on this device (§22) |
| `fh_bootPhase` | string | Error log | Set while a load is starting; still set at the next load means that load died (§22) |
| `fh_bgBlobs` | `'1'` | Photos | Old ArrayBuffer photo records have been rewritten as Blobs (§4) |

**Firestore collections:**

| Collection | Ordered by | Used by |
|---|---|---|
| `shopping` | `createdAt` | Shopping list |
| `todo` | `createdAt` | To-Do list |
| `budget` | `createdAt` | Budget |
| `mealPlan` | — (doc per date key) | Meal Planning |
| `familyMembers` | `createdAt` | To-Do assignees, Chore Chart members + points |
| `chores` | `createdAt` | Chore Chart |
| `icsSubs` | `createdAt` | ICS calendar subscriptions |
| `birthdays` | `createdAt` | Life Admin card |
| `recurringItems` | `createdAt` | 🔁 Recurring (Calendar settings). `runFirestoreMigrations()` moves any legacy `medications`/`trashPickups` docs here (ids `med_<old>`/`trash_<old>`) and deletes the originals |
| `schoolPeriods` | `createdAt` | Life Admin card |
| `schoolHolidays` | `date` | School Day Cycle non-school-day list |
| `schoolDaySubjects` | `createdAt` | School Day Cycle per-kid subject assignments |
| `countdowns` | `createdAt` | Countdown timers |
| `mealTemplates` | `createdAt` (display date string) | Meal Plan Templates |
| `newsFeeds` | `createdAt` | News Feed widget |
| `settings` | — (fixed doc id per key: `stockTickers`, `weatherLocations`, `mealDietPrefs`, `mowConfig`) | Single-value config synced whole via `saveFsSetting(fsKey, lsKey, value)` |

**IndexedDB:** `fh_bgImages` (object store `images`) — stores downloaded photo blobs for background slideshow
