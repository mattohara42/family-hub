// ════════════════════════════════════════════════════════════════
//  🔧 CONFIGURATION: Firebase + Google client ID live in config.js
// ════════════════════════════════════════════════════════════════

// config.js loads first and sets window.FH_CONFIG. Missing or empty values
// show the setup banner instead of crashing (see isConfigured below).
const FH_CONFIG        = window.FH_CONFIG || {};
const FIREBASE_CONFIG  = FH_CONFIG.firebase || {};
const GOOGLE_CLIENT_ID = FH_CONFIG.googleClientId || '';
const GOOGLE_SCOPES    = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
].join(' ');

// Weather needs NO API key — it uses keyless Open-Meteo (see helpers below).
const WEATHER_CITY     = "";   // ← e.g. "Rochester, US"  (optional — can also set in ⚙️)

// ── Pinned API versions & model names ─────────────────────────
// Update these when providers deprecate a version, then note the date.
const GEMINI_MODEL          = 'gemini-2.5-flash';            // pinned 2026-05-31
const GEMINI_API_BASE       = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENAI_MODEL          = 'gpt-4o-mini';                 // pinned 2026-05-31
const OPENAI_API_BASE       = 'https://api.openai.com/v1';
// Weather: Open-Meteo (forecast/geocode/air quality) + RainViewer (radar tiles)
// + NWS (US alerts). All keyless — no signup, no activation delay, no proxy.
const OM_FORECAST_BASE      = 'https://api.open-meteo.com/v1/forecast';
const OM_GEOCODE_BASE       = 'https://geocoding-api.open-meteo.com/v1/search';
const OM_AIRQUALITY_BASE    = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const REVERSE_GEOCODE_BASE  = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const DICT_API_BASE         = 'https://api.dictionaryapi.dev/api/v2/entries/en';
const DADJOKE_API_BASE      = 'https://icanhazdadjoke.com';

// ── Netlify proxy helper (AI only) ─────────────────────────────
// Weather is keyless now, so the only server-side proxy left is for the AI
// key: when mealAiKey is blank (production), geminiFetch() routes through
// /.netlify/functions/ai which holds the key server-side.

// ── Weather helpers (Open-Meteo, keyless) ──────────────────────
// Open-Meteo reports conditions as WMO codes (integers). Map them to the
// OWM-style condition strings the renderer already keys on (WX_ICONS,
// animClass, tints — all use 'Clear'/'Rain'/'Snow'/…) so nothing downstream
// has to change.
function wmoToCondition(code) {
  if (code == null)               return 'Clouds';
  if (code <= 1)                  return 'Clear';
  if (code <= 3)                  return 'Clouds';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57)   return 'Drizzle';
  if (code >= 71 && code <= 77)   return 'Snow';
  if (code === 85 || code === 86) return 'Snow';
  if (code >= 95)                 return 'Thunderstorm';
  return 'Rain'; // 61-67 rain, 80-82 rain showers
}

const WMO_DESC = {
  0:'clear sky', 1:'mainly clear', 2:'partly cloudy', 3:'overcast',
  45:'fog', 48:'rime fog', 51:'light drizzle', 53:'drizzle', 55:'dense drizzle',
  56:'freezing drizzle', 57:'freezing drizzle', 61:'light rain', 63:'rain', 65:'heavy rain',
  66:'freezing rain', 67:'freezing rain', 71:'light snow', 73:'snow', 75:'heavy snow',
  77:'snow grains', 80:'light showers', 81:'showers', 82:'violent showers',
  85:'snow showers', 86:'snow showers', 95:'thunderstorm', 96:'thunderstorm w/ hail',
  99:'thunderstorm w/ hail',
};
function wmoDescription(code) { return WMO_DESC[code] || 'unknown'; }

// US AQI (0-500) → { bucket 1-5 for the color lookup, human label }.
function usAqiToBucket(aqi) {
  if (aqi == null)  return { bucket: null, label: '' };
  if (aqi <= 50)    return { bucket: 1, label: 'Good' };
  if (aqi <= 100)   return { bucket: 2, label: 'Moderate' };
  if (aqi <= 150)   return { bucket: 3, label: 'Unhealthy (Sensitive)' };
  if (aqi <= 200)   return { bucket: 4, label: 'Unhealthy' };
  if (aqi <= 300)   return { bucket: 5, label: 'Very Unhealthy' };
  return { bucket: 5, label: 'Hazardous' };
}

// US state/territory abbreviation → full name, so a "City, NY" hint can match
// Open-Meteo's full-name admin1 ("New York").
const US_STATES = {
  al:'alabama', ak:'alaska', az:'arizona', ar:'arkansas', ca:'california',
  co:'colorado', ct:'connecticut', de:'delaware', fl:'florida', ga:'georgia',
  hi:'hawaii', id:'idaho', il:'illinois', in:'indiana', ia:'iowa', ks:'kansas',
  ky:'kentucky', la:'louisiana', me:'maine', md:'maryland', ma:'massachusetts',
  mi:'michigan', mn:'minnesota', ms:'mississippi', mo:'missouri', mt:'montana',
  ne:'nebraska', nv:'nevada', nh:'new hampshire', nj:'new jersey', nm:'new mexico',
  ny:'new york', nc:'north carolina', nd:'north dakota', oh:'ohio', ok:'oklahoma',
  or:'oregon', pa:'pennsylvania', ri:'rhode island', sc:'south carolina',
  sd:'south dakota', tn:'tennessee', tx:'texas', ut:'utah', vt:'vermont',
  va:'virginia', wa:'washington', wv:'west virginia', wi:'wisconsin', wy:'wyoming',
  dc:'district of columbia',
};

// Forward geocode "City" / "City, ST" / "City, Country" → best match
// { latitude, longitude, name, admin1, country, country_code } or null.
async function geocodeCity(city) {
  const [namePart, ...rest] = String(city).split(',');
  const hint = rest.join(',').trim().toLowerCase();
  const stateName = US_STATES[hint] || null;   // expand "ny" → "new york"
  const url = new URL(OM_GEOCODE_BASE);
  url.searchParams.set('name', namePart.trim());
  url.searchParams.set('count', hint ? '10' : '1');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  const r = await fetch(url.toString());
  const d = await r.json();
  const results = d?.results || [];
  if (!results.length) return null;
  if (hint) {
    const m = results.find(g => {
      const admin1 = (g.admin1 || '').toLowerCase();
      return admin1 === hint ||
             (stateName && admin1 === stateName) ||
             (g.country_code && g.country_code.toLowerCase() === hint) ||
             (g.country && g.country.toLowerCase() === hint);
    });
    if (m) return m;
  }
  return results[0];
}

// Open-Meteo times come back as location-local ISO strings with no zone suffix
// (because timezone=auto). Convert one to a real UTC epoch (seconds) using the
// location's UTC offset, so it can be compared against Date.now().
function omEpoch(isoLocal, offsetSec) {
  return Math.round(Date.parse(isoLocal + 'Z') / 1000) - offsetSec;
}

function geminiFetch(body) {
  if (mealAiKey) {
    // The key goes in a header, not the URL, so it stays out of history and logs.
    return fetch(`${GEMINI_API_BASE}/${GEMINI_MODEL}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': mealAiKey },
      body: JSON.stringify(body),
    });
  }
  return fetch('/.netlify/functions/ai', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: GEMINI_MODEL, ...body }),
  }).then(r => {
    // A non-JSON reply means there's no function here (python http.server's 501,
    // or a 404 page), not a Gemini error, which the proxy passes through as JSON.
    if ((r.headers.get('content-type') || '').includes('json')) return r;
    return new Response(JSON.stringify({ error: { message:
      'No AI proxy here and no Gemini key on this device. Run `netlify dev`, or add a key in ⚙️ Settings → 🤖 Assistant.' } }),
      { status: r.status, headers: { 'Content-Type': 'application/json' } });
  });
}

// ════════════════════════════════════════════════════════════════

// ── Security: HTML-escape helper (prevents XSS in innerHTML) ──
/** Escape a value before inserting into innerHTML. */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Allow only http/https URLs; return '#' for anything else (e.g. javascript:). */
function safeUrl(url) {
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') ? url : '#';
  } catch { return '#'; }
}

/** Markup for a Lucide icon from the inline sprite in family-hub.html
 *  (#i-<name>). Chrome only (buttons, titles, nav, Settings labels), never
 *  content. Pass lead=true when a text label follows, for the gap after it.
 *  A name missing from the sprite renders as nothing. */
function icon(name, lead = false) {
  return `<svg class="ic${lead ? ' ic-lead' : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

/** Safe JSON.parse from localStorage — returns fallback on missing or corrupt data. */
function lsGet(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; }
  catch { return fallback; }
}

// ── Detect unconfigured state ──────────────────────────────────
const isConfigured = Boolean(FIREBASE_CONFIG.apiKey && GOOGLE_CLIENT_ID);

if (!isConfigured) {
  document.getElementById('configBanner').style.display = 'block';
}

// ── Firebase init ──────────────────────────────────────────────
let db = null;
if (isConfigured) {
  firebase.initializeApp(FIREBASE_CONFIG);
  db = firebase.firestore();
}

// ── State ──────────────────────────────────────────────────────
let currentUser     = null;
let googleToken     = null;
// Firebase Auth (separate from the GIS Google token) populates request.auth for
// Firestore rules. null = not attempted / OK; Error = signInWithCredential failed
// → Firestore sees us as unauthenticated and denies writes.
let firebaseAuthError = null;
// calendarMeta: [{ id, label, color }]  — migrates from old string-array format
const DEFAULT_COLORS = ['#6c8ef5','#f5a623','#4caf82','#e06c75','#c678dd','#61afef'];
function loadCalendarMeta() {
  const parsed = lsGet('fh_calMeta', null);
  if (parsed) return parsed;
  // Migrate from old string-array format
  const old = lsGet('fh_calendars', ['primary']);
  return old.map((id, i) => ({ id, label: '', color: DEFAULT_COLORS[i % DEFAULT_COLORS.length] }));
}
let calendarMeta  = loadCalendarMeta();
let showHolidays  = localStorage.getItem('fh_holidays') === 'true';
let holidaysColor = localStorage.getItem('fh_holidaysColor') || '#e8a838';
const HOLIDAYS_ID = 'en.usa#holiday@group.v.calendar.google.com';
// File-level constants win; localStorage is the fallback for values set via ⚙️ Settings
let weatherCity     = WEATHER_CITY     || localStorage.getItem('fh_wcity') || ''; // kept for compat
// Multi-location weather
// Migrate legacy single-city to array on first run
(function migrateWeatherLocations() {
  const stored = lsGet('fh_wlocations', null);
  if (stored) return; // already migrated
  const legacy = WEATHER_CITY || localStorage.getItem('fh_wcity') || '';
  localStorage.setItem('fh_wlocations', JSON.stringify(legacy ? [legacy] : []));
})();
let weatherLocations    = lsGet('fh_wlocations', []);
let weatherLocIdx       = 0;                   // currently-displayed location index
const weatherCache      = {};                  // { cityKey: { ts, data } }
const WX_CACHE_TTL      = 30 * 60 * 1000;     // 30 minutes; also how often every weather piece (card, radar) reloads
let weatherForecastMode = localStorage.getItem('fh_wxForecastMode') || '5day'; // '5day' | 'hourly'
let sunArcEnabled       = lsGet('fh_sunArc', true);        // sun-path arc visibility
let snarkyMode          = lsGet('fh_snarkyMode', false);   // WTF/snarky forecast toggle
let wxEnabledViews      = lsGet('fh_wxEnabledViews', { '5day': true, 'hourly': true, 'curve': true, 'radar': true, 'snarky': true });
const snarkyCache       = {};                              // { cacheKey: text } — in-memory per session
let wxTickerEnabled     = lsGet('fh_wxTicker', true);      // weather info ticker
let wxActivityEnabled   = lsGet('fh_wxActivity', true);    // activity tags strip
// ── Event Discovery ──
let eventLocation       = lsGet('fh_eventLocation', 'Rochester');  // City name for event search
let eventMaxDistance    = lsGet('fh_eventMaxDistance', 120);       // Minutes: 30, 60, or 120
let eventsEnabled       = lsGet('fh_eventsEnabled', true);         // per-device 💡 toggle
let eventsBackend       = null;  // setup probe result: { configured, sources }; null until it answers
let userName        = localStorage.getItem('fh_name') || 'Someone';
let appTitle        = localStorage.getItem('fh_appTitle') || 'Family Hub';
let appTitleEmoji   = localStorage.getItem('fh_appTitleEmoji') || '🏠';
let assistantName   = localStorage.getItem('fh_assistantName') || 'Family Assistant';
// Curated calendar palettes (synced, settings/calendarPalette). When one is on,
// nobody's hand-picked color is used: 'people' goes to family members in list
// order and 'events' to every calendar source in paletteSourceKeys() order,
// both cycling when there are more slots than colors. 'off' = everyone's picks.
const CAL_PALETTES = {
  soft: {
    label:  'Soft',
    // Every color here, people and events, gives white text at least ~3.5:1
    people: ['#DB6546','#3D7DCA','#549575','#9B72CF','#B97D1A','#CF688B','#359791','#7382DD'],
    events: ['#788AA5','#9F8561','#679180','#9780AE','#AE7E67','#799066','#9B874A','#6B8EA0'],
  },
  earthy: {
    label:  'Earthy',
    people: ['#B5562F','#C99A2E','#5E7F3F','#2F6F7E','#7D4E6D','#A0673D','#46638F','#8E3B46'],
    events: ['#A39B8B','#B3A47E','#8F9C87','#8A9FA3','#A08F98','#B09A85','#919AAB','#A68C80'],
  },
  // Okabe-Ito for people, Paul Tol's "light" scheme for everything else.
  colorblind: {
    label:  'Colorblind-safe',
    people: ['#E69F00','#56B4E9','#009E73','#F0E442','#0072B2','#D55E00','#CC79A7'],
    events: ['#77AADD','#99DDFF','#44BB99','#BBCC33','#EEDD88','#EE8866','#FFAABB','#DDDDDD'],
  },
};
// The old per-device "Colorblind-safe swatches" toggle became the colorblind palette.
if (lsGet('fh_safePalette', false) && localStorage.getItem('fh_calPalette') === null) {
  localStorage.setItem('fh_calPalette', JSON.stringify('colorblind'));
}
localStorage.removeItem('fh_safePalette');
let calPalette = lsGet('fh_calPalette', 'off');
let familyMembers   = lsGet('fh_familyMembers', []);
// each: { name: string }
let todoItems       = []; // in-memory mirror of Firestore 'todo' collection for calendar use
// Nautical and Aurora were retired (2026-11-07); a device still on one of
// them (or on their older names) falls back to Auto.
if (['nautical', 'aurora', 'amazing', 'nautical-light'].includes(localStorage.getItem('fh_mode'))) localStorage.removeItem('fh_mode');
// The Basic/Tactile flavor choice is gone too: Tactile's material is now the base CSS.
localStorage.removeItem('fh_flavor');
const _savedMode    = localStorage.getItem('fh_mode');
let appMode         = _savedMode || 'auto';  // 'auto' | 'light' | 'dark' | 'colorblind'
// Theme = the material/design axis, orthogonal to the Colors axis above.
// To ship a theme, add an entry here AND a `body.theme-<id>` block in
// hub-theme.css that sets the material tokens (structural rules go in the
// ✦ THEMES section of family-hub.css). Tactile is the base CSS (no class).
// Per device, like fh_mode.
const THEMES = [
  { id: 'tactile', icon: 'hand',     label: 'Tactile' },
  { id: 'glass',   icon: 'gem',      label: 'Glass' },
  { id: 'paper',   icon: 'notebook', label: 'Paper' },
  { id: 'comic',   icon: 'zap',      label: 'Comic' },
];
// Narrator captions: a theme may retitle cards (card id -> caption).
// applyThemeCaptions() swaps the h2's text and puts the plain title back
// for every other theme.
const THEME_CAPTIONS = {
  comic: {
    todoCard:    'Our heroes must…',
    shopCard:    'At the fridge…',
    mealsPanel:  'Later, in the kitchen…',
    dadjokeCard: 'Dad says…',
    budgetCard:  'The treasury',
    // The calendar has no h2 to swap: #calCaption shows one per view
    calendar: { week: 'Meanwhile, this week…', month: 'Meanwhile, this month…',
                day: 'Meanwhile, today…', agenda: 'Coming up…' },
  },
};
const _savedTheme   = localStorage.getItem('fh_theme');
let appTheme        = THEMES.some(t => t.id === _savedTheme) ? _savedTheme : 'tactile';
// Layout = the arrangement axis, orthogonal to Theme and Colors
// (docs/layout-axis-plan.md). Per device, like fh_theme. Applied as
// <html data-layout>; family-hub.css § Panels layout does the rest.
// Not `layoutMode`: that's the older portrait/landscape setting.
const LAYOUTS = [
  { id: 'standard', icon: 'layout-dashboard', label: 'Standard' },
  { id: 'panels',   icon: 'layout-grid',      label: 'Panels' },
];
const _savedLayout  = localStorage.getItem('fh_appLayout');
let appLayout       = LAYOUTS.some(l => l.id === _savedLayout) ? _savedLayout : 'standard';
// Panels only applies on a wide landscape screen; anything narrower (phones,
// incl. a sideways phone at ≤500px tall) gets Standard whatever the setting.
// Mirrors the @media around § Panels layout in family-hub.css; change together.
const PANELS_MQ = window.matchMedia('(min-width: 900px) and (min-height: 501px) and (orientation: landscape)');
const panelsActive = () => appLayout === 'panels' && PANELS_MQ.matches;
document.documentElement.dataset.layout = appLayout;   // before first paint
// Compute isMobile boolean for viewport-width-dependent logic
// A phone turned sideways is ~930px wide but only ~430px tall, so width alone
// handed it the desktop layout squeezed into a strip. Mirrors the CSS mobile
// query (family-hub.css, every `max-width: 640px` block).
function updateIsMobile() {
  return window.innerWidth < 640
    || window.matchMedia('(max-height: 500px) and (orientation: landscape) and (pointer: coarse)').matches;
}
let isMobile = updateIsMobile();

// Update isMobile on resize; crossing the breakpoint re-distributes widget
// cards (placement is desktop-only — see applyWidgetPlacement)
window.addEventListener('resize', () => {
  const wasMobile = isMobile;
  isMobile = updateIsMobile();
  if (wasMobile !== isMobile) {
    applyWidgetPlacement();
    applyBudgetPrivacy();   // calBudgetPrivacyBtn only shows under isMobile
    if (calView === 'month') renderMonthGrid(); // pill labels differ under isMobile
    resetSaverIdleTimer();  // screensaver is desktop-only; re-arm/disarm on crossing
  }
  syncBesidePlacement();    // the beside column needs a desktop-width layout
});

// Optional: Lock orientation to portrait on mobile (if browser supports it)
function lockPortraitOrientation() {
  // iOS Safari has screen.orientation but not .lock — calling it throws
  // synchronously (no promise, so .catch can't help) and kills the load handler
  if (isMobile && screen.orientation && typeof screen.orientation.lock === 'function') {
    screen.orientation.lock('portrait-primary').catch((err) => {
      console.debug('Portrait lock not supported:', err);
    });
  }
}

// URL param ?layout=auto|portrait|landscape overrides saved setting (emergency escape)
(function() {
  const p = new URLSearchParams(window.location.search).get('layout');
  if (p === 'auto' || p === 'portrait' || p === 'landscape') {
    localStorage.setItem('fh_layoutMode', p);
    // Strip the param from the URL without reloading
    const url = new URL(window.location.href);
    url.searchParams.delete('layout');
    window.history.replaceState({}, '', url);
  }
})();
let layoutMode      = localStorage.getItem('fh_layoutMode') || 'auto'; // 'auto' | 'portrait' | 'landscape'
let tvMode          = lsGet('fh_tvMode', false);
let wallDisplay     = lsGet('fh_wallDisplay', false); // per-device: wall-panel type scale + deeper event fills
let autoThemeBySun  = lsGet('fh_autoThemeSun', false); // per-device: Auto theme follows sunset/sunrise, not the OS setting
let holidayFlair    = lsGet('fh_holidayFlair', true);  // per-device: Comic's December decorations (applyHolidayFlair)
let sunTimes        = lsGet('fh_sunTimes', null);      // { rise, set } in minutes after local midnight, from the home weather location
// SMS recipients are derived from family members with a phone number
function getSmsContacts() {
  return familyMembers.filter(m => m.phone).map(m => ({ nick: m.name, phone: m.phone }));
}
// One-time migration: legacy fh_smsContacts → family member phone numbers.
// Runs once familyMembers is populated (first Firestore snapshot, or on load
// when running without Firestore); removing the key makes later calls no-ops.
function migrateSmsContactsToMembers() {
  const legacy = lsGet('fh_smsContacts', []);
  if (!legacy.length) return;
  legacy.forEach(c => {
    if (!c?.phone) return;
    const m = familyMembers.find(m => m.name.toLowerCase() === (c.nick || '').toLowerCase());
    if (m) {
      if (!m.phone) setFamilyMemberPhone(db ? m.id : familyMembers.indexOf(m), c.phone);
    } else if (db) {
      db.collection('familyMembers').add({ name: c.nick || 'Contact', order: familyMembers.length, gender: 'neutral', color: null, phone: c.phone }).catch(_fsError);
    } else {
      familyMembers.push({ name: c.nick || 'Contact', phone: c.phone });
      localStorage.setItem('fh_familyMembers', JSON.stringify(familyMembers));
    }
  });
  localStorage.removeItem('fh_smsContacts');
  console.log('[SMS] Migrated', legacy.length, 'legacy SMS contact(s) into family members.');
}

// ── Meal Planning state ────────────────────────────────────────
let mealPlan        = lsGet('fh_mealPlan', {});
let mealAiKey       = localStorage.getItem('fh_mealAiKey')                || '';
let mealAiProvider  = localStorage.getItem('fh_mealAiProvider')           || 'gemini';
let mealDietPrefs   = lsGet('fh_mealDietPrefs', []);
let mealPantryDef   = localStorage.getItem('fh_mealPantry')               || '';
let mealTemplates   = lsGet('fh_mealTemplates', []);
let recipeBox        = lsGet('fh_recipeBox', []);
let _manualMealIngredients = []; // ingredients being built for the manual-entry meal form
// ── Family Assistant state ─────────────────────────────────────────────────
const ASSISTANT_HISTORY_KEY = 'fh_assistantHistory';
const ASSISTANT_HISTORY_MAX = 40; // store up to 40 half-turns (~20 exchanges)
let assistantHistory = (()=>{
  try {
    const saved = JSON.parse(localStorage.getItem(ASSISTANT_HISTORY_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch { return []; }
})();   // [{role:'user'|'model', parts:[{text}], at?}] (at: ms a user turn was sent)
let shopItemsCache    = [];   // in-memory mirror of shopping items for context
let assistantRecognition = null;  // SpeechRecognition instance
let assistantListening   = false; // true while mic is open
let assistantVoiceSent   = false; // this mic session already sent its final result
let assistantVoiceEngine = lsGet('fh_voiceEngine', 'browser'); // 'browser' (SpeechRecognition) | 'gemini' (record + Gemini transcribes)
let assistantRecorder    = null;  // MediaRecorder while a Gemini-voice clip is recording
let assistantSending     = false; // a sendAssistantMessage() round-trip is in flight
let assistantTTS         = lsGet('fh_assistantTTS', false); // read replies aloud
let assistantWelcomeMode = localStorage.getItem('fh_assistantWelcome') || 'ticker'; // 'static' | 'ticker'
let oskEnabled           = lsGet('fh_osk', false); // on-screen keyboard for keyboardless wall displays
let motionOff            = lsGet('fh_motionOff', []); // MOTION_ANIMS keys switched off on this device
// Starter prompts shown as clickable chips in the empty chat state.
// ⚠️ Keep this current: when a new assistant capability ships (see ASSISTANT_BACKLOG.md),
// add a representative prompt here so users discover it.
const ASSISTANT_QUICK_PROMPTS = [
  "What's on this week?",
  "What do I need at the store?",
  "What's for dinner?",
  "Add milk to shopping",
  "Plan pizza for Friday dinner",
  "Add a $60 internet bill monthly",
  "When should I mow the lawn?",
];
// ── Widget visibility & placement ────────────────────────────────────────────
const WIDGET_DEFAULTS = { weather: true, shopping: true, todo: true, budget: true, chores: true, wotd: true, quote: true, dadjoke: true, yearstrip: false, assistant: true, countdown: true, news: false, stock: false, homeassistant: false };
let widgetVisibility = { ...WIDGET_DEFAULTS, ...lsGet('fh_widgets', {}) };

// Placement: 'sidebar' (right column), 'bottom' (full-width strip below the
// calendar) or 'beside' (#besideStrip, a column next to the events that only
// exists in Day and Agenda; in Month/Week a 'beside' card falls back to the
// sidebar, since those grids need the full width). See besideColumnActive().
const WIDGET_PLACEMENT_DEFAULTS = {
  weather: 'sidebar', shopping: 'sidebar', todo: 'sidebar', budget: 'sidebar', chores: 'sidebar',
  wotd: 'sidebar', quote: 'sidebar', dadjoke: 'sidebar',
  yearstrip: 'bottom', assistant: 'sidebar', countdown: 'sidebar',
  news: 'sidebar', stock: 'sidebar', homeassistant: 'sidebar',
};
let widgetPlacement = { ...WIDGET_PLACEMENT_DEFAULTS, ...lsGet('fh_widget_placement', {}) };
// Which side of the events the 'beside' column sits on (per device).
let besideSide = lsGet('fh_besideSide', 'left');   // 'left' | 'right'

// Canonical sidebar order for re-insertion
const WIDGET_ORDER = [
  { key: 'weather',   id: 'weatherCard'    },
  { key: 'shopping',  id: 'shopCard'       },
  { key: 'todo',      id: 'todoCard'       },
  { key: 'budget',    id: 'budgetCard'     },
  { key: 'chores',    id: 'choreCard'      },
  { key: 'yearstrip', id: 'yearCard'       },  // sidebar 2-month view
  { key: 'wotd',      id: 'wotdCard'       },
  { key: 'dadjoke',   id: 'dadjokeCard'    },
  { key: 'quote',     id: 'quoteCard'      },
  { key: 'assistant', id: 'assistantCard'  },
  { key: 'countdown', id: 'countdownCard' },
  { key: 'news',      id: 'newsCard'      },
  { key: 'stock',     id: 'stockCard'     },
  { key: 'homeassistant', id: 'haCard'    },
];

// Mobile sheet registry — widget key → the section wrapper it's reparented
// into when isMobile (see applyWidgetPlacement). Calendar is the permanent
// mobile surface; Shopping/To-Do/Home Assistant/Assistant live in the Lists
// sheet instead of getting their own screen.
const MOBILE_SHEET_SECTIONS = {
  shopping:      'mobileSheetShop',
  todo:          'mobileSheetTodo',
  homeassistant: 'mobileSheetHome',
  assistant:     'mobileSheetAssistant',
};

// User-defined widget order (keys only). Persisted in fh_widget_order.
// New widgets not in saved order are appended at the end.
let widgetOrder = lsGet('fh_widget_order', null);

function resolvedWidgetOrder() {
  const base = WIDGET_ORDER.map(w => w.key);
  if (!widgetOrder) return [...base];
  const order = widgetOrder.filter(k => base.includes(k));
  // A widget added after the order was saved goes in at its canonical spot
  // (before the next canonical widget already in the saved order), not at the
  // end: Weather joined as the first widget and would otherwise drop to the
  // bottom of every sidebar that had ever been dragged.
  base.filter(k => !order.includes(k)).forEach(k => {
    const next = base.slice(base.indexOf(k) + 1).find(x => order.includes(x));
    order.splice(next ? order.indexOf(next) : order.length, 0, k);
  });
  return order;
}

/** True when 'beside' widgets get their own column: Day/Agenda on a desktop
 *  layout wide enough for three columns. Portrait and tablet widths stack the
 *  sidebar under the calendar, and a third column would squeeze the events. */
function besideColumnActive() {
  if (isMobile || panelsActive() || (calView !== 'day' && calView !== 'agenda')) return false;
  if (window.innerWidth <= 860) return false;
  const b = document.body.classList;
  return !(b.contains('portrait-mode') || (b.contains('auto-portrait') && !b.contains('force-landscape')));
}

// besideColumnActive() as of the last applyWidgetPlacement(); null until the
// first one runs at load, so earlier callers of syncBesidePlacement() no-op.
let _besideApplied = null;

/** Re-place widgets only when the beside column turns on or off. Moving cards
 *  resets their scroll and the radar map's size, so view switches within a
 *  group (Day <-> Agenda, Month <-> Week) leave everything where it is. */
function syncBesidePlacement() {
  if (_besideApplied === null || besideColumnActive() === _besideApplied) return;
  applyWidgetPlacement();
}

/** Move widget cards between sidebar and #bottomStrip, then enforce visibility */
function applyWidgetPlacement() {
  const sidebar     = document.querySelector('.sidebar');
  const bottomStrip = document.getElementById('bottomStrip');
  const besideStrip = document.getElementById('besideStrip');
  if (!sidebar || !bottomStrip || !besideStrip) return;
  const besideOn = besideColumnActive();
  _besideApplied = besideOn;
  document.getElementById('calMainRow')?.classList.toggle('beside-right', besideSide === 'right');

  // Distribute each widget card to the right container in user-defined order.
  // Placement ('sidebar'/'bottom') is a desktop-layout concept — the sidebar
  // itself is hidden on mobile. Shopping/To-Do/Home Assistant/Assistant are
  // reachable on mobile there instead, reparented into the Lists sheet
  // (MOBILE_SHEET_SECTIONS); everything else just rides along in the hidden
  // sidebar, same as before this redesign.
  resolvedWidgetOrder().forEach(key => {
    const entry = WIDGET_ORDER.find(w => w.key === key);
    if (!entry) return;
    const card = document.getElementById(entry.id);
    if (!card) return;
    const sheetSection = isMobile && document.getElementById(MOBILE_SHEET_SECTIONS[key]);
    const placement = widgetPlacement[key];
    const dest = sheetSection
      || (!isMobile && placement === 'bottom' ? bottomStrip
        : besideOn && placement === 'beside' ? besideStrip
        : sidebar);
    dest.appendChild(card);
  });

  // Enforce show/hide (also shows/hides the bottom and beside containers)
  applyWidgetVisibility();

  // The radar map measures its container once; a card that changed column
  // changed width, so let Leaflet re-measure after layout. Read _radarMap when
  // the frame runs, not now: a weather reload can destroyRadarMap() (null it)
  // in between, which crashed the wall panel on load.
  requestAnimationFrame(() => _radarMap?.invalidateSize());
}

// ── Widget drag-and-drop ──
// Pointer Events rather than HTML5 drag-and-drop: Chromium never starts an
// HTML5 drag from a finger on Linux, so on the wall panel's touchscreen the
// handle did nothing. One pointer path covers mouse, touch and pen.
let _widgetDrag = null;   // { key, card, handle, pointerId, target, x, y, raf }

function initWidgetDragDrop() {
  WIDGET_ORDER.forEach(({ key, id }) => {
    const card = document.getElementById(id);
    if (!card) return;
    card.dataset.widgetKey = key;

    // Inject grip handle into card-header (skip if already added)
    const header = card.querySelector('.card-header');
    if (header && !header.querySelector('.widget-drag-handle')) {
      const handle = document.createElement('span');
      handle.className = 'widget-drag-handle';
      handle.textContent = '⠿';
      handle.title = 'Drag to reorder';
      handle.addEventListener('pointerdown', e => startWidgetDrag(e, card, key, handle));
      header.prepend(handle);
    }
  });
}

function startWidgetDrag(e, card, key, handle) {
  if (e.button !== 0 || _widgetDrag) return;
  e.preventDefault();   // no text selection; the handle has no click of its own
  handle.setPointerCapture(e.pointerId);
  _widgetDrag = { key, card, handle, pointerId: e.pointerId, target: null, x: e.clientX, y: e.clientY, raf: 0 };
  card.classList.add('widget-dragging');
  handle.addEventListener('pointermove', moveWidgetDrag);
  handle.addEventListener('pointerup', endWidgetDrag);
  handle.addEventListener('pointercancel', endWidgetDrag);
  _widgetDrag.raf = requestAnimationFrame(autoScrollWidgetDrag);
}

function moveWidgetDrag(e) {
  const d = _widgetDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  d.x = e.clientX; d.y = e.clientY;
  // Pointer capture keeps events on the handle, so find the card under the
  // finger by position. The dragged card is only dimmed, so skip it.
  const over = document.elementFromPoint(d.x, d.y)?.closest('[data-widget-key]');
  const target = over && over !== d.card ? over : null;
  if (target !== d.target) {
    d.target?.classList.remove('widget-drop-target');
    target?.classList.add('widget-drop-target');
    d.target = target;
  }
}

/** While dragging, scroll the card's column when the pointer is within 60px
 *  of its top or bottom edge, so a card can travel past what's on screen. */
function autoScrollWidgetDrag() {
  const d = _widgetDrag;
  if (!d) return;
  const col = d.card.parentElement;
  if (col && col.scrollHeight > col.clientHeight) {
    const r = col.getBoundingClientRect(), edge = 60;
    if (d.y < r.top + edge)         col.scrollTop -= Math.ceil((r.top + edge - d.y) / 4);
    else if (d.y > r.bottom - edge) col.scrollTop += Math.ceil((d.y - (r.bottom - edge)) / 4);
  }
  d.raf = requestAnimationFrame(autoScrollWidgetDrag);
}

function endWidgetDrag(e) {
  const d = _widgetDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  _widgetDrag = null;
  cancelAnimationFrame(d.raf);
  d.handle.removeEventListener('pointermove', moveWidgetDrag);
  d.handle.removeEventListener('pointerup', endWidgetDrag);
  d.handle.removeEventListener('pointercancel', endWidgetDrag);
  d.card.classList.remove('widget-dragging');
  d.target?.classList.remove('widget-drop-target');
  if (e.type !== 'pointerup' || !d.target) return;

  // Same reorder as before: the dragged card takes the target's slot
  const order  = resolvedWidgetOrder();
  const srcIdx = order.indexOf(d.key);
  const tgtIdx = order.indexOf(d.target.dataset.widgetKey);
  if (srcIdx === -1 || tgtIdx === -1) return;
  order.splice(srcIdx, 1);
  order.splice(tgtIdx, 0, d.key);
  widgetOrder = order;
  localStorage.setItem('fh_widget_order', JSON.stringify(widgetOrder));
  applyWidgetPlacement();
}

function applyWidgetVisibility() {
  // yearstrip: which card to show depends on placement
  const yearInBottom = widgetPlacement.yearstrip === 'bottom';
  const yearCard  = document.getElementById('yearCard');
  const yearStrip = document.getElementById('yearStrip');
  if (yearCard)  yearCard.style.display  = (!yearInBottom && widgetVisibility.yearstrip) ? '' : 'none';
  if (yearStrip) yearStrip.style.display = (yearInBottom  && widgetVisibility.yearstrip) ? '' : 'none';

  // All other widget cards
  const MAP = {
    weather:  'weatherCard',
    shopping: 'shopCard',
    todo:     'todoCard',
    budget:   'budgetCard',
    chores:   'choreCard',
    wotd:     'wotdCard',
    quote:    'quoteCard',
    dadjoke:  'dadjokeCard',
    assistant:'assistantCard',
    countdown:'countdownCard',
    news:     'newsCard',
    stock:    'stockCard',
    homeassistant: 'haCard',
  };
  Object.entries(MAP).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) el.style.display = widgetVisibility[key] ? '' : 'none';
  });

  // Home Assistant's and Assistant's tabs in the mobile Lists sheet are
  // optional — hide each unless its widget is on, so nobody who doesn't run
  // Home Assistant or use the AI assistant pays for the crowding.
  const homeTab = document.getElementById('mobileListsHomeTab');
  if (homeTab) homeTab.style.display = widgetVisibility.homeassistant ? '' : 'none';
  const assistantTab = document.getElementById('mobileListsAssistantTab');
  if (assistantTab) assistantTab.style.display = widgetVisibility.assistant ? '' : 'none';
  // If the open sheet section got disabled (here or via a synced pref
  // change), bounce to Shopping instead of a blank section.
  if (mobileListsSection === 'home' && !widgetVisibility.homeassistant) setMobileListsSection('shop');
  if (mobileListsSection === 'assistant' && !widgetVisibility.assistant) setMobileListsSection('shop');
  // Full-screen Home view: header button + right-edge handle follow the widget too
  syncHaViewChrome();

  // Hide the bottom strip / beside column when they hold no visible card
  ['bottomStrip', 'besideStrip'].forEach(id => {
    const strip = document.getElementById(id);
    if (!strip) return;
    const hasVisible = [...strip.children].some(c => c.style.display !== 'none');
    strip.style.display = hasVisible ? '' : 'none';
  });
  renderPanelMoreTabs();
}

// ── Budget ───────────────────────────────────────────────────────────────────
let budgetItems = []; // populated by Firestore onSnapshot (or localStorage fallback)
const BUDGET_COLOR = '#e57373'; // persisted on the Firestore record; render paths use var(--red) via CSS
// Per-device "privacy" toggle — hides $ content everywhere it can appear
// (the sidebar card, and the Month/Week/Day calendar views' bill pills)
// while leaving the sidebar card + toggle button visible, so a public wall
// display can be flipped to Budget and back without walking through
// Settings. Independent of widgetVisibility.budget, which controls whether
// the whole card exists on this device at all.
let budgetHidden = lsGet('fh_budgetHidden', false);

// ── Chore Chart state ───────────────────────────────────────────
let choreItems = []; // { id, text, points, assignedTo (member id), doneDate }

/** Returns dates (as YYYY-MM-DD strings) on which a budget item falls within [startD, endD] */
function budgetDatesInRange(item, startD, endD) {
  const results = [];
  const cur = new Date(startD);
  cur.setHours(0,0,0,0);
  const end = new Date(endD);
  end.setHours(23,59,59,999);

  while (cur <= end) {
    let hit = false;
    const dom = cur.getDate();
    const dow = cur.getDay();
    const m   = cur.getMonth();

    if (item.frequency === 'monthly') {
      hit = (dom === item.dayOfMonth);
    } else if (item.frequency === 'weekly') {
      hit = (dow === item.dayOfWeek);
    } else if (item.frequency === 'biweekly') {
      const anchor = new Date(item.startDate);
      anchor.setHours(0,0,0,0);
      const diffDays = Math.round((cur - anchor) / 86400000);
      hit = (diffDays >= 0 && diffDays % 14 === 0);
    } else if (item.frequency === 'yearly') {
      hit = (m === item.month && dom === item.dayOfMonth);
    }
    if (hit) {
      results.push(localDateKey(cur));
    }
    cur.setDate(cur.getDate() + 1);
  }
  return results;
}

/** Returns todo items with dueDate === dateKey that are not done */
function todosDueOnDate(dateKey) {
  return todoItems.filter(t => t.dueDate === dateKey && !t.done);
}

// All budget events for a given date key (YYYY-MM-DD). Gated on budgetHidden
// so every render path that reads it — the sidebar card, and the Month/Week/
// Day calendar views' bill pills — honors the privacy toggle from one place.
function budgetEventsForDate(dateKey) {
  if (!budgetItems.length || budgetHidden) return [];
  const d = new Date(dateKey + 'T00:00:00');
  return budgetItems.filter(item => budgetDatesInRange(item, d, d).length > 0);
}

/** Total budget amount due in a date range */
function budgetTotalInRange(startD, endD) {
  return budgetItems.reduce((sum, item) => {
    const hits = budgetDatesInRange(item, startD, endD);
    return sum + hits.length * item.amount;
  }, 0);
}

function fmt$(n) { return '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

function freqLabel(item) {
  if (item.frequency === 'monthly')  return `Monthly · day ${item.dayOfMonth}`;
  if (item.frequency === 'yearly')   return `Yearly · ${new Date(2000, item.month, item.dayOfMonth).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  if (item.frequency === 'weekly')   return `Weekly · ${'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[item.dayOfWeek]}`;
  if (item.frequency === 'biweekly') return `Bi-weekly · from ${item.startDate}`;
  return item.frequency;
}

/** Called whenever budgetItems changes — refreshes card and calendar overlays. */
function onBudgetChanged() {
  renderBudgetCard();
  renderCurrentView();
}

// ── Budget Card ───────────────────────────────────────────────────────────────

function renderBudgetCard() {
  const labelEl = document.getElementById('budgetCardLabel');
  const body    = document.getElementById('budgetCardBody');
  const card    = document.getElementById('budgetCard');
  if (!body || !card) return;

  // ── Compute range & label from the active calendar view ──
  let start, end, periodLabel, summaryTitle;
  const today = localDateKey(new Date());

  if (calView === 'week') {
    const ws = getWeekStart(calViewDate);
    const we = addDays(ws, 6);
    start = ws; end = we;
    const sameMonth = ws.getMonth() === we.getMonth();
    periodLabel = sameMonth
      ? ws.toLocaleDateString([], { month: 'long', year: 'numeric' }) + '  ' + ws.getDate() + '–' + we.getDate()
      : ws.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' – ' + we.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    summaryTitle = 'Total Bills this Week';
  } else if (calView === 'day') {
    const d = calViewDate;
    start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    end   = start;
    periodLabel = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    summaryTitle = 'Bills Today';
  } else {
    // month (default)
    const yr = calViewDate.getFullYear(), mo = calViewDate.getMonth();
    start = new Date(yr, mo, 1);
    end   = new Date(yr, mo + 1, 0);
    periodLabel = calViewDate.toLocaleDateString([], { month: 'long', year: 'numeric' });
    summaryTitle = 'Total Bills this Month';
  }

  // Collect occurrences in range
  const upcoming = [];
  budgetItems.forEach(item => {
    budgetDatesInRange(item, start, end).forEach(d => upcoming.push({ item, date: d }));
  });
  upcoming.sort((a, b) => a.date.localeCompare(b.date));

  // ── Budget total sidebar card — always show week + month ──
  const totalCard  = document.getElementById('budgetTotalCard');
  const totalInner = document.getElementById('budgetTotalInner');
  if (totalCard && totalInner) {
    // Week range anchored to calViewDate
    const ws = getWeekStart(calViewDate);
    const we = addDays(ws, 6);
    const weekItems = [];
    budgetItems.forEach(item => budgetDatesInRange(item, ws, we).forEach(d => weekItems.push(item)));
    const weekTotal = weekItems.reduce((s, item) => s + item.amount, 0);

    // Month range anchored to calViewDate
    const yr = calViewDate.getFullYear(), mo = calViewDate.getMonth();
    const ms = new Date(yr, mo, 1), me = new Date(yr, mo + 1, 0);
    const monthItems = [];
    budgetItems.forEach(item => budgetDatesInRange(item, ms, me).forEach(d => monthItems.push(item)));
    const monthTotal = monthItems.reduce((s, item) => s + item.amount, 0);

    if (budgetItems.length && (weekTotal > 0 || monthTotal > 0)) {
      const dontPanic = Math.round(monthTotal * 100) === 4200
        ? ' <span class="dont-panic-badge">DON\'T PANIC</span>' : '';
      totalInner.innerHTML =
        `<div class="budget-total-row"><span class="budget-total-label">Total Bills this Week</span><span class="budget-total-amount">${fmt$(weekTotal)}</span></div>
         <div class="budget-total-row"><span class="budget-total-label">Total Bills this Month</span><span class="budget-total-amount">${fmt$(monthTotal)}${dontPanic}</span></div>`;
      totalCard.style.display = '';
    } else {
      totalCard.style.display = 'none';
    }
  }

  // Hide entire budget card only when there are no budget items at all
  if (!budgetItems.length) {
    card.style.display = 'none';
    // Still sync the privacy buttons: deleting the last bill must hide the
    // mobile header's eye, which only shows while there are bills to hide.
    applyBudgetPrivacy();
    return;
  }
  if (widgetVisibility.budget) card.style.display = '';

  if (labelEl) labelEl.textContent = periodLabel;
  body.innerHTML = '';

  // ── Add form (hidden by default) ──
  const addForm = document.createElement('div');
  addForm.id = 'budgetAddForm';
  addForm.style.display = 'none';
  addForm.innerHTML = `
    <div class="budget-add-form-inner">
      <div class="budget-add-title">New Budget Item</div>
      <div class="field"><label>Name</label>
        <input type="text" id="biName" placeholder="e.g. Internet, Electric, Loan…" /></div>
      <div class="field"><label>Amount ($)</label>
        <input type="number" id="biAmount" placeholder="0.00" step="0.01" min="0" /></div>
      <div class="field"><label>Frequency</label>
        <select id="biFreq" onchange="updateBudgetFormFields()" class="budget-select">
          <option value="monthly">Monthly</option>
          <option value="weekly">Weekly</option>
          <option value="biweekly">Bi-weekly</option>
          <option value="yearly">Yearly</option>
        </select></div>
      <div class="field" id="biDayOfMonthField">
        <label>Day of Month</label>
        <input type="number" id="biDayOfMonth" min="1" max="31" placeholder="e.g. 15" /></div>
      <div class="field" id="biDayOfWeekField" style="display:none">
        <label>Day of Week</label>
        <select id="biDayOfWeek" class="budget-select">
          <option value="0">Sunday</option><option value="1">Monday</option>
          <option value="2">Tuesday</option><option value="3">Wednesday</option>
          <option value="4">Thursday</option><option value="5">Friday</option>
          <option value="6">Saturday</option>
        </select></div>
      <div class="field" id="biMonthField" style="display:none">
        <label>Month</label>
        <select id="biMonth" class="budget-select">
          <option value="0">January</option><option value="1">February</option>
          <option value="2">March</option><option value="3">April</option>
          <option value="4">May</option><option value="5">June</option>
          <option value="6">July</option><option value="7">August</option>
          <option value="8">September</option><option value="9">October</option>
          <option value="10">November</option><option value="11">December</option>
        </select></div>
      <div class="field" id="biStartDateField" style="display:none">
        <label>First Occurrence Date</label>
        <input type="date" id="biStartDate" class="budget-date-input" /></div>
      <div style="display:flex;gap:8px;margin-top:4px">
        <button class="btn btn-secondary btn-sm" onclick="cancelBudgetCardAdd()" style="flex:1">Cancel</button>
        <button class="btn btn-primary btn-sm"   onclick="saveAddBudgetItem()"   style="flex:1">Add</button>
      </div>
    </div>`;
  body.appendChild(addForm);

  // ── Bill rows ──
  upcoming.forEach(({ item, date }) => {
    const isPast  = date < today;
    const isToday = date === today;
    const row = document.createElement('div');
    row.className = 'budget-card-row'
      + (isPast  ? ' budget-card-row-past'  : '')
      + (isToday ? ' budget-card-row-today' : '');
    const dateLbl = calView === 'day' ? '' :
      new Date(date + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' });
    row.innerHTML = `
      ${dateLbl ? `<span class="budget-card-date">${dateLbl}${isToday ? ' <span class="budget-card-today-badge">today</span>' : ''}</span>` : ''}
      <span class="budget-card-name">${esc(item.name)}</span>
      <span class="budget-card-amt">${fmt$(item.amount)}</span>
      <button class="budget-item-del" onclick="deleteBudgetItem('${item.id}')" title="Remove">✕</button>`;
    body.appendChild(row);
  });

  // ── Manage bills toggle ──
  const manageToggle = document.createElement('button');
  manageToggle.className = 'budget-manage-toggle';
  manageToggle.textContent = 'Manage bills ▾';
  manageToggle.onclick = () => {
    const list = document.getElementById('budgetManageList');
    const open = list.style.display !== 'none';
    list.style.display = open ? 'none' : '';
    manageToggle.textContent = open ? 'Manage bills ▾' : 'Manage bills ▴';
  };
  body.appendChild(manageToggle);

  const manageList = document.createElement('div');
  manageList.id = 'budgetManageList';
  manageList.style.display = 'none';
  budgetItems.forEach(item => {
    const r = document.createElement('div');
    r.className = 'budget-item-row';
    r.innerHTML = `
      <div class="budget-item-dot"></div>
      <div style="flex:1">
        <div class="budget-item-name">${esc(item.name)}</div>
        <div class="budget-item-meta">${freqLabel(item)}</div>
      </div>
      <div class="budget-item-amt">${fmt$(item.amount)}</div>
      <button class="budget-item-del" onclick="deleteBudgetItem('${item.id}')" title="Remove">✕</button>`;
    manageList.appendChild(r);
  });
  body.appendChild(manageList);

  applyBudgetPrivacy();
}

// Applied after every renderBudgetCard() so it always has the last word on
// whether the $ content is showing, regardless of what triggered the render.
function applyBudgetPrivacy() {
  const body   = document.getElementById('budgetCardBody');
  const total  = document.getElementById('budgetTotalCard');
  const addBtn = document.getElementById('budgetAddBtn');
  const notice = document.getElementById('budgetHiddenNotice');
  const btn    = document.getElementById('budgetPrivacyBtn');
  if (body)   body.style.display   = budgetHidden ? 'none' : '';
  if (total && budgetHidden) total.style.display = 'none';
  if (addBtn) addBtn.style.display = budgetHidden ? 'none' : '';
  if (notice) notice.style.display = budgetHidden ? '' : 'none';
  if (btn) {
    btn.innerHTML = icon(budgetHidden ? 'eye-off' : 'eye');
    btn.title = budgetHidden ? 'Show bill amounts' : 'Hide bill amounts (privacy)';
  }
  // The sidebar Budget card (btn, above) isn't reachable on mobile at all —
  // this is the same toggleBudgetPrivacy()/budgetHidden gate, surfaced in the
  // calendar header instead so a phone has *some* way to flip it. Only shown
  // once the family actually has budget items to hide.
  const calBtn = document.getElementById('calBudgetPrivacyBtn');
  if (calBtn) {
    calBtn.style.display = (isMobile && budgetItems.length) ? '' : 'none';
    calBtn.innerHTML = icon(budgetHidden ? 'eye-off' : 'eye');
    calBtn.title = budgetHidden ? 'Show bill amounts' : 'Hide bill amounts (privacy)';
    calBtn.setAttribute('aria-label', calBtn.title);
  }
}
function toggleBudgetPrivacy() {
  budgetHidden = !budgetHidden;
  localStorage.setItem('fh_budgetHidden', JSON.stringify(budgetHidden));
  // renderCurrentView() re-renders Month/Week/Day (budgetEventsForDate() gates
  // on budgetHidden) and ends by calling renderBudgetCard(), which itself
  // calls applyBudgetPrivacy() — one call refreshes both surfaces.
  renderCurrentView();
}

function openBudgetCardAdd() {
  const form = document.getElementById('budgetAddForm');
  if (!form) return;
  document.getElementById('biName').value       = '';
  document.getElementById('biAmount').value     = '';
  document.getElementById('biFreq').value       = 'monthly';
  document.getElementById('biDayOfMonth').value = new Date().getDate();
  document.getElementById('biStartDate').value  = localDateKey(new Date());
  updateBudgetFormFields();
  form.style.display = '';
  document.getElementById('biName').focus();
  document.getElementById('budgetAddBtn').style.display = 'none';
}

function cancelBudgetCardAdd() {
  const form = document.getElementById('budgetAddForm');
  if (form) form.style.display = 'none';
  const btn = document.getElementById('budgetAddBtn');
  if (btn) btn.style.display = '';
}

function updateBudgetFormFields() {
  const freq = document.getElementById('biFreq').value;
  document.getElementById('biDayOfMonthField').style.display = (freq === 'monthly' || freq === 'yearly') ? '' : 'none';
  document.getElementById('biDayOfWeekField').style.display  = (freq === 'weekly')    ? '' : 'none';
  document.getElementById('biMonthField').style.display      = (freq === 'yearly')    ? '' : 'none';
  document.getElementById('biStartDateField').style.display  = (freq === 'biweekly')  ? '' : 'none';
}

async function deleteBudgetItem(id) {
  const item = budgetItems.find(b => b.id === id);
  if (!item || !confirm(`Remove "${item.name}"?`)) return;
  if (db) {
    await db.collection('budget').doc(id).delete().catch(_fsWriteError);
  } else {
    budgetItems = budgetItems.filter(b => b.id !== id);
    localStorage.setItem('fh_budgetItems', JSON.stringify(budgetItems));
    onBudgetChanged();
  }
}

function scrollToBudgetCard() {
  const card = document.getElementById('budgetCard');
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function saveAddBudgetItem() {
  const name   = document.getElementById('biName').value.trim();
  const amount = parseFloat(document.getElementById('biAmount').value);
  const freq   = document.getElementById('biFreq').value;
  if (!name)                        { alert('Please enter a name.');         return; }
  if (isNaN(amount) || amount < 0)  { alert('Please enter a valid amount.'); return; }

  const item = { name, amount, frequency: freq, color: BUDGET_COLOR,
                 createdAt: firebase.firestore.FieldValue.serverTimestamp() };
  if (freq === 'monthly')  { item.dayOfMonth = parseInt(document.getElementById('biDayOfMonth').value) || 1; }
  if (freq === 'weekly')   { item.dayOfWeek  = parseInt(document.getElementById('biDayOfWeek').value); }
  if (freq === 'biweekly') { item.startDate  = document.getElementById('biStartDate').value; }
  if (freq === 'yearly')   {
    item.month      = parseInt(document.getElementById('biMonth').value);
    item.dayOfMonth = parseInt(document.getElementById('biDayOfMonth').value) || 1;
  }

  if (db) {
    await db.collection('budget').add(item).catch(_fsWriteError);
  } else {
    item.id = String(Date.now());
    budgetItems.push(item);
    localStorage.setItem('fh_budgetItems', JSON.stringify(budgetItems));
    onBudgetChanged();
  }
  cancelBudgetCardAdd();
}

// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_MEAL_LOADING_MSGS = [
  "Checking with Wingmings…","Acquiring Cheesy Dibbles…","CANAL!!!","Sipica Sipica!","CHOOCH!",
  "Adding side trip to Barnes and Bungle…","Maflingo Alert…","Don't go furout me!",
  "Stinging and Stoonging…","Building the sangwiches…","Searching for trockolates…"
];
let mealLoadingMsgs = lsGet('fh_mealLoadingMsgs', null) || [...DEFAULT_MEAL_LOADING_MSGS];
const MEAL_DIET_OPTIONS = ['Vegetarian','Vegan','Gluten-Free','Dairy-Free','Low-Carb','Nut-Free'];
const RECIPE_SITES = {
  allrecipes:    { name: 'AllRecipes',     url: q => `https://www.allrecipes.com/search?q=${encodeURIComponent(q)}` },
  seriouseats:   { name: 'Serious Eats',   url: q => `https://www.seriouseats.com/search?q=${encodeURIComponent(q)}` },
  nytcooking:    { name: 'NYT Cooking',    url: q => `https://cooking.nytimes.com/search?q=${encodeURIComponent(q)}` },
  epicurious:    { name: 'Epicurious',     url: q => `https://www.epicurious.com/search/${encodeURIComponent(q)}` },
  simplyrecipes: { name: 'Simply Recipes', url: q => `https://www.simplyrecipes.com/search?q=${encodeURIComponent(q)}` },
  bonappetit:    { name: "Bon Appétit",    url: q => `https://www.bonappetit.com/search?q=${encodeURIComponent(q)}` },
};
// Modal state
let _mealDate = '';   // YYYY-MM-DD
let _mealType = 'dinner'; // 'breakfast'|'lunch'|'dinner'|'all'
let _mealSuggestions = []; // current AI suggestions
// Meal-detail modal state
let _mealDetailDate = '';
let _mealDetailType = '';
const _mealImgCache = {};   // { lowercaseName: thumbUrl|null } — best-effort dish photos
const MEAL_ADJUST_PRESETS = ['Vegetarian','Vegan','Lactose-free','Gluten-free','Lower-carb','Spicier','Kid-friendly','Quicker'];

// ── Google Sign-In ─────────────────────────────────────────────
let tokenClient;
let gsiReady = false;

// GIS access tokens are short-lived (~1 h) and in-memory only. On a wall
// display the tab stays open all day, so the token silently expires and the
// next calendar write fails auth — reading as a hang/"timeout" and looking
// like the session wasn't persisted. We track expiry, refresh silently before
// it lapses, and expose ensureFreshToken() so writes can await a valid token.
let tokenExpiresAt   = 0;      // epoch ms when googleToken stops being valid
let tokenRefreshTimer = null;  // scheduled proactive silent refresh
let tokenWaiters      = [];    // {resolve, reject} awaiting the next token grant
const TOKEN_SKEW_MS   = 5 * 60 * 1000; // refresh this long before actual expiry

// Called from the OAuth callback once a token (or error) comes back, to settle
// any ensureFreshToken() promises waiting on this grant.
function settleTokenWaiters(err) {
  const waiters = tokenWaiters;
  tokenWaiters = [];
  waiters.forEach(w => err ? w.reject(err) : w.resolve(googleToken));
}

// Schedule a silent (prompt-less) refresh shortly before the current token
// expires so the app keeps a live token without user interaction.
function scheduleTokenRefresh() {
  clearTimeout(tokenRefreshTimer);
  if (!tokenExpiresAt) return;
  const delay = Math.max(0, tokenExpiresAt - TOKEN_SKEW_MS - Date.now());
  tokenRefreshTimer = setTimeout(silentTokenRefresh, delay);
}

// A background renewal still opens a Google pop-up. Normally it closes itself
// within seconds, but when Google wants a tap (account chooser, consent) the
// pop-up just waits, and on the wall panel it opens maximized over the hub.
// One sat there from 12:47 AM until morning on 2026-11-26 and went stale into
// Google's bare "400, malformed" page, which can't be dismissed by touch.
// So we keep a handle on the pop-up (GIS calls window.open synchronously
// inside requestAccessToken), close it if no token arrives in time, and show
// our own "Sign in again" bar instead. Only for background renewals: a sign-in
// someone started (signIn(), a write via ensureFreshToken()) is left alone.
const SILENT_REFRESH_WAIT_MS = 30000;  // a good renewal takes ~5 s on the Pi
let silentRefreshPopup   = null;
let silentRefreshTimer   = null;       // watchdog; non-null while a renewal is in flight
let googleSignInLapsed   = false;      // renewal failed; a person has to sign in

// Options for a quiet renewal. login_hint names the signed-in account, so
// Google can skip the account chooser when the browser holds more than one
// Google login or its session needs re-confirming (the chooser is what
// stranded the panel's pop-up on 2026-11-26). Untested on the Pi: if the
// chooser still appears, silentTokenRefresh()'s watchdog still catches it.
function quietTokenRequest() {
  const opts = { prompt: '' };
  if (currentUser && currentUser.email) opts.login_hint = currentUser.email;
  return opts;
}

function silentTokenRefresh() {
  if (!tokenClient) return;
  endSilentRefresh();
  const realOpen = window.open;
  window.open = function (...args) {
    silentRefreshPopup = realOpen.apply(window, args);
    return silentRefreshPopup;
  };
  try { tokenClient.requestAccessToken(quietTokenRequest()); }
  finally { window.open = realOpen; }
  silentRefreshTimer = setTimeout(() => silentRefreshFailed('no answer in 30 s'), SILENT_REFRESH_WAIT_MS);
}

// Stop watching the current renewal; close its pop-up if it's still up.
// Returns true if a pop-up was still open and we closed it.
function endSilentRefresh() {
  clearTimeout(silentRefreshTimer);
  silentRefreshTimer = null;
  const popup = silentRefreshPopup;
  silentRefreshPopup = null;
  if (!popup || popup.closed) return false;
  popup.close();
  return true;
}

function silentRefreshFailed(reason) {
  if (!silentRefreshTimer) return;     // not a background renewal
  const hadPopup = !!silentRefreshPopup && !silentRefreshPopup.closed;
  const popup = silentRefreshPopup;
  endSilentRefresh();
  // popup.closed reads true right after close() when it worked; false would
  // mean Google cut the window off from us and it may still be on screen.
  const closeNote = hadPopup ? (popup.closed ? ', closed its window' : ', could NOT close its window') : '';
  logError('Google sign-in', `Background renewal failed (${reason})${closeNote}`);
  setGoogleSignInLapsed(true);
  settleTokenWaiters(new Error('Google sign-in needs a tap. Use "Sign in again".'));
}

function setGoogleSignInLapsed(lapsed) {
  googleSignInLapsed = lapsed;
  const bar = document.getElementById('calSignInLapsed');
  if (bar) bar.style.display = lapsed && currentUser ? '' : 'none';
  updateStatusPill();
}

// Resolve with a valid access token, silently refreshing first if the current
// one is missing or within the skew window. Rejects if no silent token can be
// obtained (e.g. the Google session cookie is gone → interactive sign-in needed).
function ensureFreshToken() {
  const fresh = googleToken && Date.now() < tokenExpiresAt - TOKEN_SKEW_MS;
  if (fresh) return Promise.resolve(googleToken);
  if (!tokenClient) return Promise.reject(new Error('Google sign-in not ready'));
  return new Promise((resolve, reject) => {
    // Guard against a callback that never fires (popup blocked, cookie gone)
    let timeout;
    const waiter = {
      resolve: v => { clearTimeout(timeout); resolve(v); },
      reject:  e => { clearTimeout(timeout); reject(e); },
    };
    timeout = setTimeout(() => {
      tokenWaiters = tokenWaiters.filter(w => w !== waiter);
      reject(new Error('Sign-in timed out — please sign in with Google again.'));
    }, 20000);
    tokenWaiters.push(waiter);
    endSilentRefresh();   // GIS reuses one pop-up window; don't let the watchdog close this one
    tokenClient.requestAccessToken(quietTokenRequest());
  });
}

// fetch() against Google APIs that guarantees a fresh token, retries once on a
// 401 after a silent refresh, and aborts after a timeout instead of hanging.
async function calFetch(url, opts = {}, { retryOn401 = true } = {}) {
  const token = await ensureFreshToken();
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 20000);
  const headers = { ...(opts.headers || {}), Authorization: `Bearer ${token}` };
  let resp;
  try {
    resp = await fetch(url, { ...opts, headers, signal: controller.signal });
  } catch (e) {
    clearTimeout(t);
    if (e.name === 'AbortError') throw new Error('Request timed out — check your connection and try again.');
    throw e;
  }
  clearTimeout(t);
  if (resp.status === 401 && retryOn401) {
    // Token was rejected (expired/revoked). Force a silent refresh and retry once.
    tokenExpiresAt = 0;
    return calFetch(url, opts, { retryOn401: false });
  }
  return resp;
}

// Called by the GSI script once it has loaded
function onGsiLoad() {
  gsiReady = true;
  initGoogleAuth();
}

// ── Error monitoring ────────────────────────────────────────────
// Catches unhandled JS errors and promise rejections.
// If SENTRY_DSN is set (via Sentry SDK loaded before this file), errors are
// also sent to Sentry. Otherwise they surface as a dismissible toast so
// family members can report problems.
window.addEventListener('unhandledrejection', e => {
  logError('Unhandled rejection', e.reason);
  if (typeof Sentry !== 'undefined') Sentry.captureException(e.reason);
  if (typeof showToast === 'function') showToast('⚠️ Something went wrong — check the browser console.', 5000);
});
window.onerror = (msg, src, line, col, err) => {
  if (/ResizeObserver loop/.test(msg || '')) return; // benign browser quirk, not a real error
  const file = String(src || '').split('/').pop();
  logError('Uncaught error', `${msg} (${file}:${line}:${col})`);
  if (typeof Sentry !== 'undefined') Sentry.captureException(err || new Error(msg));
};

// ── Error log ──
// The wall panel runs unattended, so an error that only reaches the console
// is never seen. The last ERROR_LOG_MAX are kept per device (fh_errorLog) and
// listed in the control card's status rows. A load that dies before it
// settles (a crash, a freeze, running out of memory) can't log itself, so each
// load leaves fh_bootPhase behind until it has run for BOOT_SETTLE_MS, and the
// next load reports the phase it found. Added 2026-11-12, after the panel went
// white and a phone crash-looped with nothing recorded on either.
const ERROR_LOG_KEY  = 'fh_errorLog';
const ERROR_LOG_MAX  = 30;
const BOOT_PHASE_KEY = 'fh_bootPhase';
const BOOT_SETTLE_MS = 10000;

function readErrorLog() {
  const log = lsGet(ERROR_LOG_KEY, []);
  return Array.isArray(log) ? log : [];
}

/** Record an error on this device. `err` may be an Error, a string or anything
    thrown. A repeat of the newest entry bumps its count instead of filling the
    log with one error from an interval. */
function logError(where, err) {
  const msg = String((err && err.message) || err || 'Unknown error').slice(0, 300);
  console.error(`[Family Hub] ${where}:`, err);
  try {
    const log  = readErrorLog();
    const last = log[log.length - 1];
    if (last && last.where === where && last.msg === msg) { last.n = (last.n || 1) + 1; last.t = Date.now(); }
    else log.push({ t: Date.now(), where, msg });
    localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(log.slice(-ERROR_LOG_MAX)));
  } catch {}
  try { if (controlCardOpen) renderCtrlStatusView(); } catch {}
}

/** The control card's "Problems on this device" rows: newest first, five at most. */
function renderErrorLogRows() {
  const log = readErrorLog();
  if (!log.length) return '';
  const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const rows = log.slice(-5).reverse().map(e => `
    <li><span class="ctrl-error-when">${esc(when(e.t))}${e.n > 1 ? ` (×${e.n})` : ''}</span>
      ${esc(e.where)}: ${esc(e.msg)}</li>`).join('');
  return `
    <div class="ctrl-status-row">
      <span class="ctrl-status-dot fail"></span>
      <div class="ctrl-status-text">
        <span class="ctrl-status-label">Problems on this device (${log.length})</span>
        <ul class="ctrl-error-list">${rows}</ul>
        <button class="btn btn-sm" onclick="event.stopPropagation();clearErrorLog()">Clear</button>
      </div>
    </div>`;
}

function clearErrorLog() {
  try { localStorage.removeItem(ERROR_LOG_KEY); } catch {}
  renderCtrlStatusView();
}

function setBootPhase(phase) {
  try { localStorage.setItem(BOOT_PHASE_KEY, phase); } catch {}
}
function clearBootPhase() {
  try { localStorage.removeItem(BOOT_PHASE_KEY); } catch {}
}

(() => {
  let prev = null;
  try { prev = localStorage.getItem(BOOT_PHASE_KEY); } catch {}
  if (prev) logError('Previous load', `stopped during "${prev}" before it settled (the tab crashed or froze)`);
  setBootPhase('loading scripts');
})();
// A deliberate close, reload or switch away isn't a crash
window.addEventListener('pagehide', clearBootPhase);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearBootPhase(); });

/** Run one startup step so a throw is logged and skipped instead of aborting
    every step after it (one bad saved setting used to leave the whole hub
    half-started). A returned promise's rejection is logged too. */
const _bootFailures = [];
function bootStep(name, fn) {
  setBootPhase(`startup: ${name}`);
  try {
    const r = fn();
    if (r && typeof r.catch === 'function') r.catch(e => logError(`Startup: ${name}`, e));
  } catch (e) {
    _bootFailures.push(name);
    logError(`Startup: ${name}`, e);
  }
}

// ── Remote panel reload ──
// Settings → Look → "Update wall panel now" (usable from a phone) bumps
// settings/panelReload; every device with Wall display on reloads right away
// rather than waiting for the idle auto-update below. The first snapshot is
// only a baseline, and later ones are compared to it rather than to a clock,
// so a phone and the panel disagreeing on the time can't matter. The baseline
// survives listener re-attach, so a request made while the panel was signed
// out still lands once it signs back in.
let _panelReloadSeen;   // undefined until the first snapshot

function onPanelReloadSnapshot(doc) {
  const v = doc.exists ? doc.data().value : null;
  if (_panelReloadSeen === undefined) { _panelReloadSeen = v; return; }
  if (v === _panelReloadSeen) return;
  _panelReloadSeen = v;
  if (wallDisplay) reloadKeepingSaver();
}

async function requestPanelReload() {
  if (!db) { showToast('⚠️ Needs Firestore, which isn\'t set up on this device.', 4000); return; }
  try {
    await db.collection('settings').doc('panelReload').set({ value: Date.now() });
    showToast('🔄 Sent. The wall panel will reload in a few seconds.', 4000);
  } catch (e) { _fsWriteError(e); }
}

// ── Kiosk auto-update ─────────────────────────────────────────────
// A wall display keeps this tab open for days, so it never picks up a new
// deploy on its own. The service worker is network-first with skipWaiting +
// clients.claim, so when a new sw.js lands it takes control and fires
// controllerchange — we reload to pick it up, but only while idle (no modal
// open, no interaction for 60s) so we never interrupt someone mid-edit.
// netlify-build.js stamps a unique CACHE_VERSION on every deploy, so two
// deploys landing a few minutes apart (e.g. two merged PRs back to back)
// each look like a fresh update — without a cooldown, that reloads the tab
// once per deploy in quick succession, which reads as a reload loop even
// though each one is a distinct, legitimate update.
const RELOAD_COOLDOWN_MS = 5 * 60000;
let _swUpdatePending = false;
let _lastActivityTs  = Date.now();
function markActivity() { _lastActivityTs = Date.now(); }
function maybeReloadForUpdate() {
  if (!_swUpdatePending) return;
  const busy = [...document.querySelectorAll('.modal-overlay')]
    .some(m => getComputedStyle(m).display !== 'none');
  if (busy) return;
  if (Date.now() - _lastActivityTs < 60000) return;
  let lastReload = 0;
  try { lastReload = Number(sessionStorage.getItem('fh_lastAutoReload')) || 0; } catch {}
  if (Date.now() - lastReload < RELOAD_COOLDOWN_MS) return;
  try { sessionStorage.setItem('fh_lastAutoReload', String(Date.now())); } catch {}
  reloadKeepingSaver();
}

// A running screensaver counts as idle, so the two reloads above usually land
// while it's up. Without this the panel came back on the bright dashboard and
// sat there until the idle delay ran out again, which read as the screensaver
// "going white". The flag lives in sessionStorage so it only survives this
// one reload of this tab.
let _saverResumePending = false;
function reloadKeepingSaver() {
  try { if (saverActive) sessionStorage.setItem('fh_saverResume', '1'); } catch {}
  location.reload();
}

/** Called on load, and again once the photo pool is read from IndexedDB:
    photo mode can't start until then. `final` means the photos are as loaded
    as they'll get, so start (or re-arm the idle timer) either way. */
function resumeSaverAfterReload(final = false) {
  if (!_saverResumePending) return;
  if (saverMode !== 'pond' && !bgPhotos.length && !final) return;
  _saverResumePending = false;
  startScreensaver(true);   // manual: it was up before, even if 💤 started it
}

// ── Touch hover suppression ──
// A tap leaves :hover stuck on the tapped element, so the last-pressed button
// kept its hover color (the wall panel's › arrow stayed blue). The panel has a
// mouse attached, so it reports (hover: hover) and a media query can't tell.
// Track the last pointer type instead; CSS gates hover colors on
// html:not(.touch-input).
document.addEventListener('pointerdown', e => {
  document.documentElement.classList.toggle('touch-input', e.pointerType !== 'mouse');
}, { capture: true, passive: true });

window.addEventListener('load', () => {
  bootStep('service worker', () => {
    if (!('serviceWorker' in navigator)) return;
    // A new SW taking control = a fresh deploy, so reload-when-idle. The one
    // exception is the very first install, whose clients.claim() also fires
    // controllerchange. That's told apart by whether a worker was already
    // installed, not by whether this page is controlled: a hard refresh
    // loads the page uncontrolled even though the worker exists, and keying
    // on the controller made every page loaded that way ignore the next
    // deploy for good (the wall panel sat on a two-day-old build, 2026-11).
    navigator.serviceWorker.getRegistration().then(existing => {
      let ignoreNextChange = !(existing && existing.active);
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (ignoreNextChange) { ignoreNextChange = false; return; }
        _swUpdatePending = true;
      });
      return navigator.serviceWorker.register('/sw.js');
    })
      .then(reg => { setInterval(() => reg.update().catch(() => {}), 15 * 60000); })
      .catch(err => console.warn('[SW] Registration failed:', err));
    setInterval(maybeReloadForUpdate, 20000);
  });
  bootStep('events backend probe', probeEventsBackend);
  if (!isConfigured) { settleBoot(); return; }
  // GSI may already be ready (cached) or will call onGsiLoad when it loads
  bootStep('Google sign-in', () => {
    if (typeof google !== 'undefined' && google.accounts) {
      gsiReady = true;
      initGoogleAuth();
    }
  });
  bootStep('colors',          () => applyAppMode(appMode));
  bootStep('theme',           () => { applyTheme(appTheme); renderThemeButtons(); });
  bootStep('layout',          () => { applyLayout(appLayout); renderLayoutButtons(); renderPanelSlotPicker(); });
  bootStep('panelArt',        loadPanelArt);
  bootStep('motion',          applyMotion);
  bootStep('wall display',    applyWallDisplay);
  bootStep('app title',       applyAppTitle);
  bootStep('assistant name',  applyAssistantName);
  bootStep('calendar palette', applyCalPalette);
  bootStep('color swatches',  setupColorSwatches);
  bootStep('layout mode',     applyLayoutMode);
  bootStep('TV mode', () => {
    if (new URLSearchParams(location.search).get('tv') === '1') tvMode = true;
    applyTvMode();
  });
  bootStep('orientation lock', lockPortraitOrientation);
  if (!db) bootStep('SMS contacts migration', migrateSmsContactsToMembers); // with Firestore this runs on the first members snapshot instead
  bootStep('screensaver timer', resetSaverIdleTimer); // no-op when disabled
  bootStep('status pill',     updateStatusPill);
  bootStep('weather', () => {
    if (weatherLocations.length) showWeatherLocation(0);
    else if (weatherCity) { weatherLocations = [weatherCity]; showWeatherLocation(0); }
  });
  bootStep('calendar view',   () => switchCalView(calView));   // sets up tabs + renders the right view
  bootStep('year strip',      renderYearStrip);
  bootStep('calendar swipe',  setupCalSwipe);
  bootStep('mobile sheet',    setupMobileSheetDrag);
  // Load ICS subs even without Google auth; loadAllCalendars also calls this for signed-in users
  if (icsSubs.length && !googleToken) {
    bootStep('ICS subscriptions', () =>
      loadIcsSubs().then(() => { renderCalendarTabs(); renderCurrentView(); renderYearStrip(); }));
  }
  bootStep('Firestore listeners', setupListeners);
  bootStep('screensaver resume flag', () => {
    _saverResumePending = sessionStorage.getItem('fh_saverResume') === '1';
    sessionStorage.removeItem('fh_saverResume');
  });
  bootStep('photos',          loadBgFromDb);   // resumes a photo-mode screensaver once the pool is read
  bootStep('to-do assignees', populateTodoAssigneeDropdown);
  bootStep('widget placement', applyWidgetPlacement);   // moves cards to sidebar/bottom, then calls applyWidgetVisibility
  bootStep('widget drag',     initWidgetDragDrop);
  bootStep('budget card',     renderBudgetCard);
  bootStep('chore card',      renderChoreCard);
  bootStep('word of the day', loadWotd);
  bootStep('dad joke',        loadDadJoke);
  bootStep('quote',           loadQuote);
  bootStep('news',            loadNewsFeeds);
  bootStep('stocks',          loadStockQuotes);
  bootStep('Home Assistant',  initHomeAssistant);
  bootStep('Home view',       setupHaView);
  if (eggCategories.ui) {
    bootStep('Konami code',     setupKonamiCode);
    bootStep('emoji fireworks', setupEmojiFireworks);
  }
  bootStep('assistant voice', initAssistantVoice);
  bootStep('on-screen keyboard', initOnScreenKeyboard);   // touch keyboard for keyboardless wall displays (opt-in)
  bootStep('assistant TTS button', updateAssistantTtsBtn); // set the 🔊/🔇 voice-output toggle state
  bootStep('assistant messages', renderAssistantMessages); // render empty-state welcome + quick-prompt chips
  // Daily briefing: open once per day, after weather/calendar have had time to
  // load; re-check hourly so a long-open kiosk shows a fresh one each morning.
  setTimeout(() => bootStep('daily briefing', maybeAutoBriefing), 6000);
  setInterval(maybeAutoBriefing, 60 * 60000);
  bootStep('countdowns',      renderCountdownCard); // generate after page settles + weather/cal data loads
  // Last, so a screensaver that can't start never holds up the rest. Pond
  // mode starts now; photo mode waits for loadBgFromDb() to read the pool.
  bootStep('screensaver resume', resumeSaverAfterReload);
  // Close SMS popover on outside click
  document.addEventListener('click', e => {
    const pop = document.getElementById('smsPopover');
    if (pop && !pop.contains(e.target) && e.target.id !== 'smsTriggerBtn')
      pop.style.display = 'none';
  });
  // Escape key closes event editor
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const modal = document.getElementById('eventEditorModal');
      if (modal && modal.style.display !== 'none') closeEventEditor();
    }
    // Alt+Shift+L → cycle layout mode (emergency escape if settings are unreachable)
    if (e.altKey && e.shiftKey && e.key === 'L') {
      const modes = ['auto', 'landscape', 'portrait'];
      layoutMode = modes[(modes.indexOf(layoutMode) + 1) % modes.length];
      localStorage.setItem('fh_layoutMode', layoutMode);
      applyLayoutMode();
      // Brief toast so user knows what mode they're now in
      const t = document.createElement('div');
      t.textContent = `Layout: ${layoutMode}`;
      Object.assign(t.style, { position:'fixed', bottom:'24px', left:'50%', transform:'translateX(-50%)',
        background:'var(--accent)', color:'#fff', padding:'8px 18px', borderRadius:'8px',
        fontSize:'0.9rem', zIndex:'9999', pointerEvents:'none' });
      document.body.appendChild(t);
      setTimeout(() => t.remove(), 2000);
    }
  });
  if (_bootFailures.length) {
    showToast(`⚠️ Some parts didn't start (${_bootFailures.join(', ')}). The rest is running; details are under Status.`, 8000);
  }
  settleBoot();
});

/** Startup ran to the end. The load counts as healthy once it has also run
    BOOT_SETTLE_MS, which is when the "did the last load die?" marker clears. */
function settleBoot() {
  setBootPhase('settling after startup');
  setTimeout(clearBootPhase, BOOT_SETTLE_MS);
}

function initGoogleAuth() {
  if (!isConfigured) return;   // empty client_id makes GIS throw; the banner explains
  // Both onGsiLoad() and the load handler call this; when GIS loads first
  // (it's usually cached) the second call made a second client and a second
  // sign-in pop-up at every startup.
  if (tokenClient) return;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: GOOGLE_SCOPES,
    callback: async (resp) => {
      if (resp.error) {
        console.error('OAuth error', resp);
        silentRefreshFailed(resp.error);
        settleTokenWaiters(new Error(resp.error));   // unblock any pending write
        return;
      }
      endSilentRefresh();
      setGoogleSignInLapsed(false);
      googleToken = resp.access_token;
      // Track expiry so we can refresh before it lapses. expires_in is seconds.
      const ttl = Number(resp.expires_in) || 3600;
      tokenExpiresAt = Date.now() + ttl * 1000;
      scheduleTokenRefresh();
      settleTokenWaiters(null);                       // resolve ensureFreshToken() waiters

      // Sign in to Firebase Auth with the Google credential so that
      // Firestore Security Rules can use request.auth (A01/A07 fix).
      try {
        const credential = firebase.auth.GoogleAuthProvider.credential(null, googleToken);
        await firebase.auth().signInWithCredential(credential);
        firebaseAuthError = null;
      } catch(e) {
        console.warn('Firebase Auth sign-in failed', e);
        firebaseAuthError = e;   // surfaced in the status card + on write failures
      }
      updateStatusPill();

      // Fetch user profile if not already known
      if (!currentUser) {
        try {
          const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${googleToken}` }
          });
          const p = await r.json();
          currentUser = { name: p.name, email: p.email, picture: p.picture };
          localStorage.setItem('fh_user', JSON.stringify(currentUser));
          onSignedIn();
        } catch(e) { console.error('userinfo fetch failed', e); }
      }
      loadAllCalendars();
    },
    // Pop-up blocked, or closed before it answered. Without this a blocked
    // renewal left nothing on screen and the calendar quietly went stale.
    error_callback: (err) => {
      console.warn('OAuth pop-up error', err);
      silentRefreshFailed(err && err.type || 'pop-up error');
      settleTokenWaiters(new Error(err && err.message || 'Google sign-in pop-up failed'));
    }
  });

  // Restore session from previous visit
  const saved = lsGet('fh_user', null);
  if (saved) {
    currentUser = saved;
    onSignedIn();
    // Silently refresh token (no prompt)
    silentTokenRefresh();
  }
}

function signIn() {
  if (!isConfigured) { alert('Please complete setup first — see the banner at the top.'); return; }
  if (!gsiReady || !tokenClient) {
    alert('Google sign-in is still loading, please try again in a moment.');
    return;
  }
  endSilentRefresh();     // GIS reuses one pop-up window; don't let the watchdog close this one
  tokenClient.requestAccessToken({ prompt: 'consent' });
}

function signOut() {
  if (googleToken) google.accounts.oauth2.revoke(googleToken);
  firebase.auth().signOut().catch(() => {});
  clearTimeout(tokenRefreshTimer);
  endSilentRefresh();
  tokenExpiresAt = 0;
  settleTokenWaiters(new Error('Signed out'));
  currentUser = null; googleToken = null;
  setGoogleSignInLapsed(false);
  localStorage.removeItem('fh_user');
  document.getElementById('calNotSignedIn').style.display = '';
  calEventCache = {};
  disabledCals.clear();
  // Mirror onSignedIn()'s settings-panel toggle in reverse — the sign-out
  // button lives inside settingCalSignedIn, so it must hide with the rest
  document.getElementById('settingCalNotSignedIn').style.display = '';
  document.getElementById('settingCalSignedIn').style.display = 'none';
  updateStatusPill();
  renderCurrentView();
  renderYearStrip();
}

function onSignedIn() {
  document.getElementById('calNotSignedIn').style.display = 'none';
  // Reveal calendar section in settings
  document.getElementById('settingCalNotSignedIn').style.display = 'none';
  document.getElementById('settingCalSignedIn').style.display = '';
  renderSettingCalList();
  updateStatusPill();
}

// ── Control card (collapsible status + calendars) ──────────────
let controlCardOpen = false;

function updateStatusPill() {
  // "Firebase OK" means not just configured, but that Firestore will accept
  // writes: if we're signed into Google, Firebase Auth must have succeeded too
  const firebaseOk = isConfigured && db !== null && !(currentUser && firebaseAuthError);
  const googleOk   = !!currentUser;
  const calOk      = googleOk && (typeof calendarMeta !== 'undefined') && calendarMeta.length > 0;
  const weatherOk  = !!(typeof weatherLocations !== 'undefined' && weatherLocations.length > 0);
  const allOk      = firebaseOk && googleOk && !googleSignInLapsed && calOk && weatherOk;

  const pill = document.getElementById('statusPill');
  if (!pill) return;
  if (allOk) {
    pill.textContent = 'Connected';
    pill.className = 'status-pill status-connected';
  } else {
    pill.textContent = 'STATUS';
    pill.className = 'status-pill status-fix';
  }
  // Refresh body content if open
  if (controlCardOpen) showControlCardView();
}

function toggleControlCard() {
  controlCardOpen = !controlCardOpen;
  const body    = document.getElementById('ctrlBody');
  const chevron = document.getElementById('ctrlChevron');
  if (!body || !chevron) return;
  body.style.display    = controlCardOpen ? '' : 'none';
  chevron.style.transform = controlCardOpen ? 'rotate(90deg)' : '';
  if (controlCardOpen) showControlCardView();
}

function handleStatusPillClick(e) {
  e.stopPropagation();
  controlCardOpen = true;
  const body    = document.getElementById('ctrlBody');
  const chevron = document.getElementById('ctrlChevron');
  if (body)    body.style.display = '';
  if (chevron) chevron.style.transform = 'rotate(90deg)';
  showControlCardView();
}

function showControlCardView() {
  renderCtrlStatusView();
}

function renderCtrlStatusView() {
  const container = document.getElementById('ctrlStatusRows');
  if (!container) return;

  const configOk   = isConfigured && db !== null;
  const authFailed = !!currentUser && !!firebaseAuthError;
  const firebaseOk = configOk && !authFailed;
  const googleOk   = !!currentUser;
  const calOk      = googleOk && (typeof calendarMeta !== 'undefined') && calendarMeta.length > 0;
  const weatherOk  = !!(typeof weatherLocations !== 'undefined' && weatherLocations.length > 0);
  const aiOnDevice = !!(typeof mealAiKey !== 'undefined' && mealAiKey);

  const firebaseDesc = !configOk
    ? 'Add FIREBASE_CONFIG to family-hub.js'
    : authFailed
      ? `⚠️ Signed in to Google but NOT to the database — new items won't save. Enable Google under Firebase → Authentication → Sign-in method. (${firebaseAuthError.code || firebaseAuthError.message || 'auth failed'})`
      : 'Firestore connected — shared state is live';
  const checks = [
    {
      label: 'Firebase',
      desc:  firebaseDesc,
      ok: firebaseOk
    },
    {
      label: 'Google Sign-in',
      desc:  googleOk && googleSignInLapsed
        ? 'Sign-in ran out and couldn\'t renew by itself. Tap Sign in with Google'
        : googleOk
          ? `Signed in as ${currentUser.name || currentUser.email}`
          : 'Required for Calendar access and Google Photos',
      ok: googleOk && !googleSignInLapsed
    },
    {
      label: 'Google Calendar',
      desc:  calOk
        ? `${calendarMeta.length} calendar${calendarMeta.length !== 1 ? 's' : ''} loaded — toggle visibility in ⚙️ Calendar`
        : googleOk ? 'Sign in and grant Calendar permissions when prompted' : 'Requires Google sign-in',
      ok: calOk
    },
    {
      label: 'Weather',
      desc:  weatherOk ? 'Open-Meteo (no key needed) — locations set' : 'Add a location in ⚙️ Weather',
      ok: weatherOk
    },
    {
      label: 'Gemini AI',
      desc:  aiOnDevice ? 'Using the Gemini key saved on this device' : 'Using the server key on Netlify (GEMINI_KEY)',
      ok: true
    },
  ];

  container.innerHTML = checks.map(c => `
    <div class="ctrl-status-row">
      <span class="ctrl-status-dot ${c.ok ? 'ok' : 'fail'}"></span>
      <div class="ctrl-status-text">
        <span class="ctrl-status-label">${c.label}</span>
        <span class="ctrl-status-desc">${c.desc}</span>
      </div>
    </div>
  `).join('') + renderErrorLogRows();

  // Sign-in / sign-out button visibility
  const signIn  = document.getElementById('signInBtn');
  const signOut = document.getElementById('signOutBtn');
  if (signIn)  signIn.style.display  = googleOk && !googleSignInLapsed ? 'none' : '';
  if (signOut) signOut.style.display = googleOk ? ''     : 'none';
}


// ── Calendar ───────────────────────────────────────────────────
const CAL_COLORS = DEFAULT_COLORS;
const DOW_LABELS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

let calViewDate    = new Date();  // anchor date for any view
// First-ever load defaults to Agenda on mobile (a rolling list — the best
// fit for "quick glance, then quickly add") and Week on desktop; a saved
// fh_calView always wins.
let calView        = localStorage.getItem('fh_calView') || (isMobile ? 'agenda' : 'week'); // 'month'|'week'|'day'|'agenda'
// calEventCache: { [calId]: { [YYYY-MM-DD]: [{summary, color, holiday, allDay, startDT, endDT}] } }
let calEventCache  = {};
// IDs currently hidden by the user clicking a pill
let disabledCals   = new Set();

/** Can this cached event be written back to Google? Only events we own are
 *  editable: a holiday is Google's own read-only calendar, and an ICS-feed
 *  event (`readOnly`, set by injectIcsEvent) has the publisher's UID as its
 *  `eventId` and a subscription as its `calId`, so a PATCH or DELETE could
 *  only fail against the API. Gate every edit affordance on this — click to
 *  open the editor, drag to reschedule, and the assistant's own lookup — so
 *  read-only events render normally but offer no action that cannot work. */
function isEventEditable(ev) {
  return !!ev.eventId && !ev.holiday && !ev.readOnly;
}

/** Display label for any calendar id: a Google calendar, an ICS subscription,
 *  one of the generated local calendars, or holidays. */
function calLabelFor(calId) {
  if (calId === HOLIDAYS_ID) return '🎉 Holidays';
  const ics = icsSubs.find(s => s.id === calId);
  if (ics) return ics.label || calId;
  const meta = calendarMeta.find(c => c.id === calId);
  if (meta) return meta.label || String(calId).split('@')[0];
  const lc = LC_DEFS.find(c => c.id === calId);
  if (lc) return lc.label;
  return calId;
}

/** Every calendar event click goes through here: ours opens the editor, anything
 *  read-only opens the details view. Both are worth tapping — a feed event
 *  carries the broadcast network, venue and link the pill has no room for. */
function onCalEventClick(ev) {
  if (isEventEditable(ev)) openEventEditor(ev);
  else openEventDetails(ev);
}

function getWeekStart(date) {
  const d = new Date(date);
  d.setDate(d.getDate() - d.getDay()); // rewind to Sunday
  d.setHours(0, 0, 0, 0);
  return d;
}

// Step by calendar days, not 86400000 ms: a DST day is 23 or 25 hours, so
// ms math from local midnight lands on the wrong date (Nov 1 + 24h = Nov 1).
function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function changeCalPeriod(delta) {
  if (calView === 'month') {
    calViewDate = new Date(calViewDate.getFullYear(), calViewDate.getMonth() + delta, 1);
  } else if (calView === 'week') {
    calViewDate = addDays(calViewDate, delta * 7);
  } else if (calView === 'agenda') {
    calViewDate = addDays(calViewDate, delta * 30);
  } else {
    calViewDate = addDays(calViewDate, delta);
  }
  renderCurrentView();
  renderYearStrip();
  if (googleToken) loadAllCalendars();
}

function goToToday() {
  const now = new Date();
  const alreadyToday = calViewDate.toDateString() === now.toDateString();
  calViewDate = now;
  renderCurrentView();
  renderYearStrip();
  if (googleToken) loadAllCalendars();
  if (!alreadyToday && eggCategories.ui) showToast(`The Shire has been quiet in your absence, ${userName}.`, 3000);
}

function switchCalView(view) {
  calView = view;
  localStorage.setItem('fh_calView', view);
  ['month','week','day','agenda'].forEach(v => {
    // Header tabs, plus the Panels row inside the calendar panel (#panelTabs)
    document.querySelectorAll(`#viewTab_${v}, #panelTab_${v}`).forEach(btn => btn.classList.toggle('active', v === view));
  });
  const sel = document.getElementById('calViewSelect');   // mobile's one-row header
  if (sel) sel.value = view;
  applyThemeCaptions();   // the calendar caption follows the view
  syncBesidePlacement();   // Day/Agenda have the beside column, Month/Week don't
  renderCurrentView();
  if (googleToken) loadAllCalendars();
}

function renderCurrentView() {
  injectLocalEvents();
  document.getElementById('calGrid').style.display      = calView === 'month'  ? ''     : 'none';
  document.getElementById('weekView').style.display     = calView === 'week'   ? 'flex' : 'none';
  document.getElementById('dayView').style.display      = calView === 'day'    ? 'flex' : 'none';
  document.getElementById('agendaView').style.display   = calView === 'agenda' ? 'flex' : 'none';
  if (calView === 'month')  renderMonthGrid();
  if (calView === 'week')   renderWeekGrid();
  if (calView === 'day')    renderDayGrid();
  if (calView === 'agenda') renderAgendaView();
  renderMealsPanel();   // shares the meal plan; a no-op outside Panels

  // Show "Today" button when the view has navigated away from the current period
  const btn = document.getElementById('backToTodayBtn');
  if (btn) {
    const now = new Date();
    let awayFromToday = false;
    if (calView === 'month') {
      awayFromToday = calViewDate.getFullYear() !== now.getFullYear() || calViewDate.getMonth() !== now.getMonth();
    } else if (calView === 'week') {
      const ws = getWeekStart(calViewDate);
      const todayWs = getWeekStart(now);
      awayFromToday = ws.toDateString() !== todayWs.toDateString();
    } else if (calView === 'day' || calView === 'agenda') {
      // Agenda's 30-day window starts on calViewDate itself
      awayFromToday = calViewDate.toDateString() !== now.toDateString();
    }
    btn.style.display = awayFromToday ? '' : 'none';
  }

  renderBudgetCard();
  checkCalendarEasterEggs();
}

function checkCalendarEasterEggs() {
  if (!eggCategories.calendar) return;
  const now   = new Date();
  const mo    = now.getMonth() + 1; // 1-based
  const day   = now.getDate();

  // May the 4th — show badge in nav label when today is in view
  const labelEl = document.getElementById('calMonthLabel');
  const existing = document.getElementById('may4Badge');
  if (existing) existing.remove();
  const todayInView = (() => {
    if (calView === 'month')  return calViewDate.getFullYear() === now.getFullYear() && calViewDate.getMonth() === now.getMonth();
    if (calView === 'week')   return getWeekStart(calViewDate) <= now && now <= addDays(getWeekStart(calViewDate), 6);
    if (calView === 'day')    return calViewDate.toDateString() === now.toDateString();
    return true; // agenda
  })();
  if (mo === 5 && day === 4 && todayInView && labelEl) {
    const badge = document.createElement('span');
    badge.id = 'may4Badge';
    badge.className = 'may4-badge';
    badge.textContent = '⭐ May the 4th be with you';
    labelEl.parentNode.insertBefore(badge, labelEl.nextSibling);
  }

  // Dec 24 — Home Alone
  if (mo === 12 && day === 24 && todayInView) {
    if (!sessionStorage.getItem('fh_egg_dec24')) {
      sessionStorage.setItem('fh_egg_dec24', '1');
      showToast('🎄 Merry Christmas, ya filthy animal.', 4000);
    }
  }

  // July 4 — Independence Day
  if (mo === 7 && day === 4 && todayInView && labelEl) {
    const existing4 = document.getElementById('july4Badge');
    if (!existing4) {
      const badge = document.createElement('span');
      badge.id = 'july4Badge';
      badge.className = 'may4-badge';
      badge.textContent = '🇺🇸 Today we celebrate our Independence Day!';
      labelEl.parentNode.insertBefore(badge, labelEl.nextSibling);
    }
  }

  // Feb 2 — Groundhog Day
  if (mo === 2 && day === 2 && todayInView) {
    if (!sessionStorage.getItem('fh_egg_feb2')) {
      sessionStorage.setItem('fh_egg_feb2', '1');
      showToast("It's Groundhog Day… again.", 3500);
    }
  }
}

// ── Week View ─────────────────────────────────────────────────
// On a phone the Week days stack and the grid scrolls vertically. Re-renders
// of the same week (data arriving, a to-do ticked, a trip to another view and
// back) keep the scroll position; a different week opens on today if it's in
// it, otherwise on Sunday. top stays null (follow today) until the user
// scrolls, since rows above today grow as calendar data arrives. Tracked from
// scroll events because a hidden view reads scrollTop 0.
let weekListScroll = { week: null, top: null };

function renderWeekGrid() {
  const container = document.getElementById('weekView');
  container.innerHTML = '';
  const today     = new Date();
  const weekStart = getWeekStart(calViewDate);
  const weekEnd   = addDays(weekStart, 6);

  // Nav label
  const sameMonth = weekStart.getMonth() === weekEnd.getMonth();
  const sameYear  = weekStart.getFullYear() === weekEnd.getFullYear();
  let label;
  if (sameMonth && sameYear) {
    label = weekStart.toLocaleDateString([], { month: 'long', year: 'numeric' })
          + '  ' + weekStart.getDate() + '–' + weekEnd.getDate();
  } else {
    label = weekStart.toLocaleDateString([], { month: 'short', day: 'numeric' })
          + ' – ' + weekEnd.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  }
  document.getElementById('calMonthLabel').textContent = label;

  const DOW = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const grid = document.createElement('div');
  grid.className = 'week-grid';

  for (let i = 0; i < 7; i++) {
    const day    = addDays(weekStart, i);
    const isToday = day.toDateString() === today.toDateString();
    const dateKey = `${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`;

    const col = document.createElement('div');
    col.className = 'week-day-col' + (isToday ? ' today' : '');

    // Header
    const hdr = document.createElement('div');
    hdr.className = 'week-day-header';
    hdr.innerHTML = `<div class="week-day-dow">${DOW[i].slice(0,3)}</div>
                     <div class="week-day-num">${day.getDate()}</div>`;
    const weekCycleDayNum = schoolDayNumberFor(dateKey);
    if (weekCycleDayNum != null) {
      const cycleBadge = document.createElement('div');
      cycleBadge.className = 'school-day-badge';
      cycleBadge.textContent = `Day ${weekCycleDayNum}`;
      hdr.appendChild(cycleBadge);
      const cycleSubjects = schoolDaySubjectsForDayNumber(weekCycleDayNum);
      if (cycleSubjects.length) {
        const subjectsRow = document.createElement('div');
        subjectsRow.className = 'school-day-subjects';
        cycleSubjects.forEach(s => {
          const chip = document.createElement('span');
          chip.className = 'school-day-subject-chip';
          chip.textContent = s.subject;
          appendMemberBadges(chip, s.members);
          subjectsRow.appendChild(chip);
        });
        hdr.appendChild(subjectsRow);
      }
    }
    if (googleToken) {
      hdr.title = 'Click to add event';
      hdr.style.cursor = 'pointer';
      hdr.classList.add('can-add');
      hdr.onclick = () => openEventEditor(null, dateKey);
    }
    col.appendChild(hdr);

    // Events
    const evts = Object.entries(calEventCache)
      .filter(([calId]) => !disabledCals.has(calId))
      .flatMap(([, byDate]) => byDate[dateKey] || [])
      .sort(compareEventStart);

    const weekEventPill = ev => {
      const pill = document.createElement('div');
      pill.className = 'week-event';
      paintEventFill(pill, ev.color);
      pill.title = ev.summary;
      if (!ev.allDay && ev.startDT) {
        const t = document.createElement('span');
        t.className = 'week-event-time';
        t.textContent = new Date(ev.startDT).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        pill.appendChild(t);
      }
      const s = document.createElement('span');
      const wm = nflMatchup(ev);
      s.textContent = wm ? nflShortLabel(wm) : (ev.holiday ? '🎉 ' : '') + ev.summary + (ev.recurringEventId ? ' ↻' : '');
      pill.appendChild(s);
      if (wm) prependMatchupBadges(s, wm);
      appendMemberBadges(pill, ev.members);
      pill.onclick = e => { e.stopPropagation(); onCalEventClick(ev); };
      if (isEventEditable(ev)) {
        pill.draggable = true;
        pill.addEventListener('dragstart', e => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', JSON.stringify({
            eventId: ev.eventId, calId: ev.calId, allDay: ev.allDay,
            startDT: ev.startDT, endDT: ev.endDT,
            startDate: ev.startDate, endDate: ev.endDate,
          }));
          setTimeout(() => pill.classList.add('cal-dnd-dragging'), 0);
        });
        pill.addEventListener('dragend', () => pill.classList.remove('cal-dnd-dragging'));
      }
      return pill;
    };

    // All-day events get their own band (a shared grid row, see .week-grid)
    // so timed events start at the same height in every column. All-day
    // Recurring items (trash day, upkeep) are chores, so they sit with the
    // to-dos at the bottom instead
    const isChore = ev => ev.allDay && ev.calId === LC_IDS.recurring;
    const allDayEvts = evts.filter(ev => ev.allDay && !isChore(ev));
    if (allDayEvts.length) {
      const allDay = document.createElement('div');
      allDay.className = 'week-day-allday';
      allDayEvts.forEach(ev => allDay.appendChild(weekEventPill(ev)));
      col.appendChild(allDay);
    }

    const body = document.createElement('div');
    body.className = 'week-day-body';
    if (!evts.length) {
      const empty = document.createElement('div');
      empty.className = 'week-empty';
      empty.textContent = '—';
      body.appendChild(empty);
    } else {
      evts.filter(ev => !ev.allDay).forEach(ev => body.appendChild(weekEventPill(ev)));
    }

    col.appendChild(body);

    // ── To-Dos due and all-day Recurring items, below the timed events ──
    const weekTodos = todosDueOnDate(dateKey);
    const choreEvts = evts.filter(isChore);
    if (weekTodos.length || choreEvts.length) {
      const tasksStrip = document.createElement('div');
      tasksStrip.className = 'week-tasks-strip';
      choreEvts.forEach(ev => tasksStrip.appendChild(weekEventPill(ev)));
      weekTodos.forEach(todo => {
        const el = document.createElement('div');
        el.className = 'week-todo-item';
        el.textContent = '✅ ' + todo.text + (todo.assignedTo ? ' · ' + todo.assignedTo : '');
        el.title = todo.text;
        tasksStrip.appendChild(el);
      });
      col.appendChild(tasksStrip);
    }

    // Drop zone: the whole day column accepts dragged events
    if (googleToken) {
      col.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; col.classList.add('cal-dnd-over'); });
      col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('cal-dnd-over'); });
      col.addEventListener('drop', e => {
        e.preventDefault();
        col.classList.remove('cal-dnd-over');
        try { rescheduleEvent(JSON.parse(e.dataTransfer.getData('text/plain')), dateKey); } catch(_) {}
      });
    }

    // Budget strip
    const budgetDayItems = budgetEventsForDate(dateKey);
    if (budgetItems.length && budgetDayItems.length) {
      const budgetStrip = document.createElement('div');
      budgetStrip.className = 'week-budget-strip';
      budgetDayItems.forEach(item => {
        const el = document.createElement('div');
        el.className = 'week-budget-item';
        el.textContent = `💰 ${item.name} ${fmt$(item.amount)}`;
        el.title = `${item.name} — ${fmt$(item.amount)}`;
        budgetStrip.appendChild(el);
      });
      budgetStrip.onclick = scrollToBudgetCard;
      budgetStrip.style.cursor = 'pointer';
      col.appendChild(budgetStrip);
    }

    // ── Meal strip (always at the BOTTOM of the day card) ──
    const mealsStrip = document.createElement('div');
    mealsStrip.className = 'week-meals-strip';
    const dayMeals = mealPlan[dateKey] || {};
    const MEAL_ICONS = { breakfast:'🌅', lunch:'☀️', dinner:'🌙' };
    const plannedTypes = ['breakfast','lunch','dinner'].filter(t => dayMeals[t]);
    if (plannedTypes.length) {
      plannedTypes.forEach(t => {
        const item = document.createElement('div');
        item.className = 'week-meal-item';
        item.title = dayMeals[t].name;
        item.onclick = () => openMealDetail(dateKey, t);

        const label = document.createElement('span');
        label.textContent = MEAL_ICONS[t] + ' ' + dayMeals[t].name;
        label.style.cssText = 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0';

        const removeBtn = document.createElement('button');
        removeBtn.className = 'meal-remove-btn';
        removeBtn.title = 'Remove meal';
        removeBtn.textContent = '×';
        removeBtn.onclick = e => { e.stopPropagation(); removeMeal(dateKey, t); };

        item.appendChild(label);
        item.appendChild(removeBtn);
        mealsStrip.appendChild(item);
      });
    } else {
      const addBtn = document.createElement('button');
      addBtn.className = 'week-add-meal-btn';
      addBtn.innerHTML = icon('utensils', true) + '+ plan meal';
      addBtn.onclick = () => openMealModal(dateKey, 'all');
      mealsStrip.appendChild(addBtn);
    }
    col.appendChild(mealsStrip);

    grid.appendChild(col);
  }
  container.appendChild(grid);

  const weekKey = weekStart.getTime();
  if (weekListScroll.week !== weekKey) weekListScroll = { week: weekKey, top: null };
  const todayCol = grid.querySelector('.week-day-col.today');
  grid.scrollTop = weekListScroll.top ?? (todayCol
    ? todayCol.getBoundingClientRect().top - grid.getBoundingClientRect().top : 0);
  const setTop = grid.scrollTop;
  grid.addEventListener('scroll', () => {
    // Our own scrollTop write fires this too; only a real move unpins today
    if (weekListScroll.top !== null || Math.abs(grid.scrollTop - setTop) > 1)
      weekListScroll.top = grid.scrollTop;
  }, { passive: true });

  // Bulk "add all week's ingredients to shopping list" button
  const bulkBar = document.createElement('div');
  bulkBar.style.cssText = 'display:flex;justify-content:flex-end;padding:6px 2px 2px';
  const bulkBtn = document.createElement('button');
  bulkBtn.className = 'btn btn-sm';
  bulkBtn.innerHTML = icon('shopping-cart', true) + 'Add week\'s ingredients to shopping';
  bulkBtn.style.cssText = 'font-size:.75rem;padding:4px 10px';
  bulkBtn.onclick = exportWeekMealsToShopping;
  bulkBar.appendChild(bulkBtn);
  container.appendChild(bulkBar);
}

// ── Compact numeric date labels (Day/Agenda headers) ──
// Locale-aware via Intl instead of hardcoded en-US string slicing; Month
// view keeps its own toLocaleDateString call ("September 2026") untouched.
const _weekdayShortFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const _numericMDFmt    = new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric' });
function shortWeekdayNumericDate(d) {
  return `${_weekdayShortFmt.format(d)} ${_numericMDFmt.format(d)}`;
}
// Desktop/wall panel has room for the month name, and "Fri, Nov 6" matches
// the Budget card's label; phones keep the numeric form for the one-row header.
const _dayLabelFmt   = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const _shortMDFmt    = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
function dayHeaderLabel(d) {
  return isMobile ? shortWeekdayNumericDate(d) : _dayLabelFmt.format(d);
}

// ── Day View ──────────────────────────────────────────────────
function renderDayGrid() {
  const container = document.getElementById('dayView');
  container.innerHTML = '';
  const d       = calViewDate;
  const dateKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

  // Nav label — compact so it doesn't truncate under the view toggle
  document.getElementById('calMonthLabel').textContent = dayHeaderLabel(d);

  const evts = Object.entries(calEventCache)
    .filter(([calId]) => !disabledCals.has(calId))
    .flatMap(([, byDate]) => byDate[dateKey] || []);

  const allDayEvts = evts.filter(ev => ev.allDay);
  const timedEvts  = evts.filter(ev => !ev.allDay && ev.startDT)
    .sort(compareEventStart);

  const wrap = document.createElement('div');
  wrap.className = 'day-view-wrap';

  // ── All-day section ──
  const allDayRow = document.createElement('div');
  allDayRow.className = 'day-allday-row';
  const adLabel = document.createElement('div');
  adLabel.className = 'day-time-label';
  adLabel.textContent = 'All day';
  const adPills = document.createElement('div');
  adPills.className = 'day-allday-pills';
  if (allDayEvts.length) {
    allDayEvts.forEach(ev => {
      const p = document.createElement('div');
      p.className = 'day-event-pill';
      paintEventFill(p, ev.color);
      const am = nflMatchup(ev);
      p.innerHTML = `<span class="evt-title">${am ? esc(nflShortLabel(am)) : (ev.holiday ? '🎉 ' : '') + esc(ev.summary) + (ev.recurringEventId ? ' ↻' : '')}</span>`;
      if (am) prependMatchupBadges(p.firstChild, am);
      appendPillMeta(p, null, ev.members);
      p.style.cursor = 'pointer';
      p.onclick = () => onCalEventClick(ev);
      adPills.appendChild(p);
    });
  } else {
    adPills.className += ' day-allday-empty';
    adPills.textContent = 'No all-day events';
  }
  allDayRow.appendChild(adLabel);
  allDayRow.appendChild(adPills);
  // Its own button at the row's end: inside the 56px label column, "All day ＋"
  // overflowed onto "No all-day events" and the ＋ had no tap area of its own.
  if (googleToken) {
    const adAdd = document.createElement('button');
    adAdd.className = 'day-allday-add';
    adAdd.title = 'Add all-day event';
    adAdd.setAttribute('aria-label', 'Add all-day event');
    adAdd.textContent = '＋';
    adAdd.onclick = () => openEventEditor(null, dateKey, null, null, true);
    allDayRow.appendChild(adAdd);
  }
  wrap.appendChild(allDayRow);

  // ── School Day Cycle section (day view) — one line; see startMarqueeIfOverflowing() ──
  const dayCycleNum = schoolDayNumberFor(dateKey);
  if (dayCycleNum != null) {
    const cycleSection = document.createElement('div');
    cycleSection.className = 'school-day-section';
    const line = document.createElement('div');
    line.className = 'school-day-line';
    const label = document.createElement('span');
    label.className = 'school-day-label';
    label.style.color = 'var(--accent2)';
    label.textContent = `🔁 Day ${dayCycleNum}`;
    const track = document.createElement('span');
    track.className = 'school-day-track';
    schoolDaySubjectsForDayNumber(dayCycleNum).forEach((s, i) => {
      if (i > 0) {
        const sep = document.createElement('span');
        sep.className = 'school-day-sep';
        sep.textContent = '·';
        track.appendChild(sep);
      }
      const item = document.createElement('span');
      item.className = 'school-day-item';
      const nameEl = document.createElement('span');
      nameEl.className = 'school-day-subject-name';
      nameEl.textContent = s.subject;
      item.appendChild(nameEl);
      appendMemberBadges(item, s.members);
      track.appendChild(item);
    });
    line.appendChild(label);
    line.appendChild(track);
    cycleSection.appendChild(line);
    wrap.appendChild(cycleSection);
    startMarqueeIfOverflowing(line, track);
  }

  // ── Budget section (day view) ──
  const budgetDayItems = budgetEventsForDate(dateKey);
  if (budgetItems.length && budgetDayItems.length) {
    const budgetSection = document.createElement('div');
    budgetSection.className = 'budget-day-section';
    budgetSection.style.cursor = 'pointer';
    budgetSection.onclick = scrollToBudgetCard;
    const budgetHdr = document.createElement('div');
    budgetHdr.className = 'day-section-header';
    budgetHdr.style.color = 'var(--red)';
    budgetHdr.textContent = '💰 Bills Due Today';
    budgetSection.appendChild(budgetHdr);
    budgetDayItems.forEach(item => {
      const r = document.createElement('div');
      r.className = 'budget-day-item';
      r.innerHTML = `<span class="budget-day-name"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--red);margin-right:6px"></span>${esc(item.name)}</span>
                     <span class="budget-day-amt">${fmt$(item.amount)}</span>`;
      budgetSection.appendChild(r);
    });
    const dayTotal = budgetDayItems.reduce((s, it) => s + it.amount, 0);
    const totRow = document.createElement('div');
    totRow.className = 'budget-day-total';
    totRow.innerHTML = `<span class="budget-day-total-label">Total</span><span class="budget-day-total-amt">${fmt$(dayTotal)}</span>`;
    budgetSection.appendChild(totRow);
    wrap.appendChild(budgetSection);
  }

  // ── To-Do items due today ──
  const dayTodos = todosDueOnDate(dateKey);
  if (dayTodos.length) {
    const todoSection = document.createElement('div');
    todoSection.className = 'day-todo-section';
    const todoHdr = document.createElement('div');
    todoHdr.className = 'day-section-header';
    todoHdr.style.color = 'var(--accent)';
    todoHdr.textContent = '✅ To-Dos Due Today';
    todoSection.appendChild(todoHdr);
    dayTodos.forEach(todo => {
      const r = document.createElement('div');
      r.className = 'day-todo-row';
      r.innerHTML = `<span class="day-todo-text">${esc(todo.text)}</span>
                     ${todo.assignedTo ? `<span class="day-todo-assignee">👤 ${todo.assignedTo}</span>` : ''}`;
      todoSection.appendChild(r);
    });
    wrap.appendChild(todoSection);
  }

  // ── Hourly timeline 6 AM – 10 PM ──
  const MEAL_HOURS = { breakfast: 8, lunch: 12, dinner: 17 };
  const MEAL_ICONS  = { breakfast: '🌅', lunch: '☀️', dinner: '🌙' };
  const MEAL_LABELS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
  const dayMealsObj = mealPlan[dateKey] || {};

  const hourBuckets = {};
  timedEvts.forEach(ev => {
    const h = new Date(ev.startDT).getHours();
    (hourBuckets[h] || (hourBuckets[h] = [])).push(ev);
  });

  const timeline = document.createElement('div');
  timeline.className = 'day-timeline';

  const nowHour = new Date().getHours();
  const isViewingToday = calViewDate.toDateString() === new Date().toDateString();

  for (let h = 6; h <= 22; h++) {
    const isCurrentHour = isViewingToday && h === nowHour;
    const row   = document.createElement('div');
    row.className = 'day-hour-row' + (isCurrentHour ? ' current-hour' : '');

    const lbl = document.createElement('div');
    lbl.className = 'day-hour-label';
    lbl.textContent = h === 12 ? '12 PM' : h < 12 ? `${h} AM` : `${h-12} PM`;

    const slot = document.createElement('div');
    slot.className = 'day-hour-slot';

    (hourBuckets[h] || []).forEach(ev => {
      const startStr = new Date(ev.startDT).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const endStr   = ev.endDT ? new Date(ev.endDT).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;
      const pill = document.createElement('div');
      pill.className = 'day-event-pill';
      paintEventFill(pill, ev.color);
      const tm = nflMatchup(ev);
      pill.innerHTML = `<span class="evt-title">${tm ? esc(nflShortLabel(tm)) : esc(ev.summary) + (ev.recurringEventId ? ' ↻' : '')}</span>`;
      if (tm) prependMatchupBadges(pill.firstChild, tm);
      appendPillMeta(pill, `${startStr}${endStr ? ' – ' + endStr : ''}`, ev.members);
      pill.style.cursor = 'pointer';
      pill.onclick = () => onCalEventClick(ev);
      slot.appendChild(pill);
    });

    // Meal plan chip at this hour
    const mealType = Object.keys(MEAL_HOURS).find(t => MEAL_HOURS[t] === h);
    if (mealType) {
      const meal = dayMealsObj[mealType];
      const chip = document.createElement('div');
      chip.className = 'day-meal-chip' + (meal ? ' has-meal' : '');
      chip.onclick = e => { e.stopPropagation(); (meal ? openMealDetail : openMealModal)(dateKey, mealType); };
      if (meal) {
        chip.innerHTML = `<span class="day-meal-chip-icon">${MEAL_ICONS[mealType]}</span>`
          + `<span class="day-meal-chip-text">${esc(meal.name)}</span>`
          + `<button class="meal-remove-btn" title="Remove" onclick="event.stopPropagation();removeMeal('${dateKey}','${mealType}')">×</button>`;
      } else {
        chip.innerHTML = `<span class="day-meal-chip-icon">${MEAL_ICONS[mealType]}</span>`
          + `<span class="day-meal-chip-label">${MEAL_LABELS[mealType]}</span>`
          + `<span class="day-meal-chip-add">＋</span>`;
      }
      slot.appendChild(chip);
    }

    // Click on empty hour slot to create event (only when no meal chip and no events)
    if (googleToken && !(hourBuckets[h] || []).length && !mealType) {
      slot.style.cursor = 'pointer';
      const hh = String(h).padStart(2,'0');
      slot.onclick = () => openEventEditor(null, dateKey, `${hh}:00`, `${String(h+1).padStart(2,'0')}:00`);
    }

    row.appendChild(lbl);
    row.appendChild(slot);
    timeline.appendChild(row);
  }

  wrap.appendChild(timeline);
  container.appendChild(wrap);

  // Auto-scroll to first event (or 8 AM if no events)
  const firstHour = timedEvts.length
    ? Math.min(...timedEvts.map(ev => new Date(ev.startDT).getHours()))
    : 8;
  const scrollTo = Math.max(0, firstHour - 6 - 1); // -1 to show one hour before
  setTimeout(() => { timeline.scrollTop = scrollTo * 54; }, 30);
}

function renderMultidayOverlay() {
  if (calView !== 'month') return;
  const grid = document.getElementById('calGrid');
  if (!grid) return;

  // Remove previous overlay
  grid.querySelector('.cal-multiday-overlay')?.remove();
  // Reset all spacers
  grid.querySelectorAll('.cal-md-spacer').forEach(s => { s.style.height = '0'; });

  // Build cell position map keyed by date string.
  // Measure spacer top while height=0 so we know exactly where bars should start
  // (right below the day-number circle, regardless of font size or cell padding).
  const cellEls = Array.from(grid.querySelectorAll('[data-date]'));
  if (!cellEls.length) return;
  const gridRect = grid.getBoundingClientRect();
  const cellMap = {};
  cellEls.forEach(el => {
    const r = el.getBoundingClientRect();
    const spacerEl = el.querySelector('.cal-md-spacer');
    const sr = spacerEl ? spacerEl.getBoundingClientRect() : null;
    cellMap[el.dataset.date] = {
      el,
      left:      r.left  - gridRect.left,
      top:       r.top   - gridRect.top,
      right:     r.right - gridRect.left,
      spacerTop: sr ? sr.top - gridRect.top : (r.top - gridRect.top + 26),
    };
  });

  // Collect unique true multi-day events (allDay, endDate > startDate, non-holiday)
  const seen = new Set();
  const mdEvents = [];
  Object.entries(calEventCache)
    .filter(([calId]) => !disabledCals.has(calId))
    .flatMap(([, byDate]) => Object.values(byDate).flat())
    .forEach(ev => {
      if (!ev.allDay || ev.holiday || !ev.eventId) return;
      if (!ev.endDate || ev.endDate <= ev.startDate) return;
      if (seen.has(ev.eventId)) return;
      seen.add(ev.eventId);
      mdEvents.push(ev);
    });
  if (!mdEvents.length) return;

  // Sort: earlier start first; longer duration first within same start
  mdEvents.sort((a, b) => {
    if (a.startDate < b.startDate) return -1;
    if (a.startDate > b.startDate) return 1;
    const aDur = (new Date(a.endDate) - new Date(a.startDate));
    const bDur = (new Date(b.endDate) - new Date(b.startDate));
    return bDur - aDur;
  });

  // Group cells into week rows by Y position
  const rowByTop = {};
  cellEls.forEach(el => {
    const topKey = Math.round(cellMap[el.dataset.date].top);
    if (!rowByTop[topKey]) rowByTop[topKey] = [];
    rowByTop[topKey].push(el.dataset.date);
  });
  const rows = Object.entries(rowByTop)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([top, dates]) => ({ top: Number(top), dates: dates.sort() }));

  const MAX_LANES = 3;
  const BAR_H    = 18;
  const BAR_GAP  = 2;

  // Per-cell lane tracking: cellLanes[dateKey][lane] = eventId or null.
  // Two non-overlapping events in the same week row can share lane 0 without conflict.
  const cellLanes = {};
  Object.keys(cellMap).forEach(dk => { cellLanes[dk] = new Array(MAX_LANES).fill(null); });

  // Helper: iterate all dates in a segment range
  const segDates = (startDate, endDate) => {
    const out = [];
    const d = new Date(startDate + 'T00:00:00');
    const end = new Date(endDate + 'T00:00:00');
    while (d <= end) { out.push(localDateKey(d)); d.setDate(d.getDate() + 1); }
    return out;
  };

  const segments = [];

  mdEvents.forEach(ev => {
    const evSegments = [];
    rows.forEach((row, rowIdx) => {
      const visible = row.dates.filter(d => d >= ev.startDate && d < ev.endDate);
      if (!visible.length) return;
      evSegments.push({ rowIdx, startDate: visible[0], endDate: visible[visible.length - 1] });
    });
    if (!evSegments.length) return;

    // Find the lowest lane free in every cell this event covers
    let lane = -1;
    outer: for (let l = 0; l < MAX_LANES; l++) {
      for (const { startDate, endDate } of evSegments) {
        for (const dk of segDates(startDate, endDate)) {
          if (cellLanes[dk] && cellLanes[dk][l] !== null) continue outer;
        }
      }
      lane = l; break;
    }
    if (lane === -1) return; // too many overlapping events

    // Mark each covered cell as occupied in this lane
    evSegments.forEach(({ startDate, endDate }) => {
      segDates(startDate, endDate).forEach(dk => {
        if (cellLanes[dk]) cellLanes[dk][lane] = ev.eventId;
      });
    });

    evSegments.forEach(seg => segments.push({ ev, ...seg, lane }));
  });

  if (!segments.length) return;

  // Spacers: per-cell height = (highest occupied lane + 1) × bar stride
  Object.entries(cellLanes).forEach(([dk, lanes]) => {
    const highest = lanes.reduce((max, v, i) => v !== null ? i : max, -1);
    const sp = cellMap[dk]?.el.querySelector('.cal-md-spacer');
    if (sp) sp.style.height = highest >= 0 ? ((highest + 1) * (BAR_H + BAR_GAP)) + 'px' : '0';
  });

  // Build overlay
  const overlay = document.createElement('div');
  overlay.className = 'cal-multiday-overlay';

  segments.forEach(({ ev, startDate, endDate, lane }) => {
    const sc = cellMap[startDate];
    const ec = cellMap[endDate];
    if (!sc || !ec) return;

    // Match the dimming single-day pills get from their (other-month) cell:
    // the bar lives in a sibling overlay, not inside the cell, so it never
    // inherited .cal-day.other-month's opacity on its own.
    const segOtherMonth = segDates(startDate, endDate)
      .every(dk => cellMap[dk]?.el.classList.contains('other-month'));

    const bar = document.createElement('div');
    bar.className = 'cal-multiday-bar' + (segOtherMonth ? ' other-month' : '');
    bar.textContent = isMobile ? stripEmoji(ev.summary) : ev.summary;
    bar.title = ev.summary;
    bar.style.cssText =
      `left:${sc.left}px;` +
      `top:${sc.spacerTop + lane * (BAR_H + BAR_GAP)}px;` +
      `width:${ec.right - sc.left}px;` +
      `height:${BAR_H}px;`;
    paintEventFill(bar, ev.color);

    bar.addEventListener('click', e => { e.stopPropagation(); onCalEventClick(ev); });
    // A read-only event's bar opens details but can never be dragged.
    if (isEventEditable(ev)) {
      bar.draggable = true;
      bar.addEventListener('dragstart', e => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({
          eventId: ev.eventId, calId: ev.calId, allDay: ev.allDay,
          startDT: ev.startDT, endDT: ev.endDT,
          startDate: ev.startDate, endDate: ev.endDate,
        }));
        setTimeout(() => bar.classList.add('cal-dnd-dragging'), 0);
      });
      bar.addEventListener('dragend', () => bar.classList.remove('cal-dnd-dragging'));
    }

    overlay.appendChild(bar);
  });

  grid.appendChild(overlay);
}

// Re-render overlay on window resize (BoundingClientRect values change)
window.addEventListener('resize', () => { if (calView === 'month') renderMultidayOverlay(); });

function renderMonthGrid() {
  const year  = calViewDate.getFullYear();
  const month = calViewDate.getMonth();

  // Short month on phones ("Nov 2026"): the one-row mobile header has room
  // for about eight characters once Refocus and the budget toggle are showing.
  document.getElementById('calMonthLabel').textContent =
    calViewDate.toLocaleDateString([], { month: isMobile ? 'short' : 'long', year: 'numeric' });

  const grid = document.getElementById('calGrid');
  grid.innerHTML = '';

  // Day-of-week headers
  DOW_LABELS.forEach((d, i) => {
    const el = document.createElement('div');
    el.className = 'cal-dow';
    el.textContent = d;
    grid.appendChild(el);
  });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrev  = new Date(year, month, 0).getDate();
  const today = new Date();
  const todayDow = today.getDay(); // 0=Sun … 6=Sat

  // Mark the matching DOW header
  grid.querySelectorAll('.cal-dow')[todayDow]?.classList.add('current-dow');

  // Determine which column indices (0=Sun … 6=Sat) belong to the current week
  const todayInThisMonth = today.getFullYear() === year && today.getMonth() === month;
  const currentWeekStart = todayInThisMonth ? getWeekStart(today) : null;
  const currentWeekEnd   = currentWeekStart ? addDays(currentWeekStart, 6) : null;
  const inCurrentWeek = d => currentWeekStart && d >= currentWeekStart && d <= currentWeekEnd;

  // Prev-month filler
  for (let i = firstDay - 1; i >= 0; i--) {
    const d = new Date(year, month - 1, daysInPrev - i);
    const cell = makeDayCell(year, month - 1, daysInPrev - i, true);
    if (inCurrentWeek(d)) cell.classList.add('current-week');
    grid.appendChild(cell);
  }
  // Current month
  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(year, month, d);
    const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === d;
    const cell = makeDayCell(year, month, d, false, isToday);
    if (inCurrentWeek(dateObj)) cell.classList.add('current-week');
    grid.appendChild(cell);
  }
  // Next-month filler
  const total = firstDay + daysInMonth;
  const trailing = total % 7 === 0 ? 0 : 7 - (total % 7);
  for (let d = 1; d <= trailing; d++) {
    const fd = new Date(year, month + 1, d);
    const cell = makeDayCell(year, month + 1, d, true);
    if (inCurrentWeek(fd)) cell.classList.add('current-week');
    grid.appendChild(cell);
  }

  // Multi-day spanning events are rendered in an overlay layer after layout
  requestAnimationFrame(() => renderMultidayOverlay());
}

/** Month cell tap. On mobile the cell is too small to review a day's events
 *  (pills collapse to a dot under 400px), so it opens that day in Day view;
 *  Day view's own ＋ controls and the FAB still create events from there.
 *  Desktop keeps the tap-to-create behavior. */
function onMonthDayTap(dateKey) {
  if (isMobile) {
    calViewDate = new Date(dateKey + 'T00:00:00');
    switchCalView('day');
    renderYearStrip();
  } else {
    openEventEditor(null, dateKey);
  }
}

/** Bill and to-do pills in a Month cell have no editor of their own. On
 *  mobile a tap on one opens the day like a tap anywhere else in the cell;
 *  on desktop they stay inert rather than opening a blank new-event editor. */
function monthInfoPillClick(dateKey) {
  return e => {
    e.stopPropagation();
    if (isMobile) onMonthDayTap(dateKey);
  };
}

function makeDayCell(year, month, day, otherMonth, isToday) {
  const cell = document.createElement('div');
  const canAdd = !otherMonth && !!googleToken;
  cell.className = 'cal-day' + (otherMonth ? ' other-month' : '') + (isToday ? ' today' : '') + (canAdd ? ' can-add' : '');

  const num = document.createElement('div');
  num.className = 'cal-day-num';
  num.textContent = day;
  if (!otherMonth && googleToken) {
    num.title = 'Click to add event';
    num.style.cursor = 'pointer';
    num.onclick = e => { e.stopPropagation(); onMonthDayTap(key); };
  }
  cell.appendChild(num);

  // Merge visible events from all enabled calendars
  const key  = `${year}-${String(new Date(year, month, day).getMonth() + 1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  cell.dataset.date = key; // used by overlay renderer and DnD drop
  const evts = Object.entries(calEventCache)
    .filter(([calId]) => !disabledCals.has(calId))
    .flatMap(([, byDate]) => byDate[key] || [])
    .sort(compareEventStart);
  // Cell-level click opens new event editor (desktop) or that day's Day view
  // (mobile, where the cell is too small to show the day's events)
  if (isMobile || (!otherMonth && googleToken)) {
    cell.style.cursor = 'pointer';
    cell.onclick = () => onMonthDayTap(key);
  }

  // Spacer placeholder — height set by renderMultidayOverlay() so single-day pills
  // appear below any overlay bars that pass through this cell
  const mdSpacer = document.createElement('div');
  mdSpacer.className = 'cal-md-spacer';
  cell.appendChild(mdSpacer);

  // Split: multi-day all-day events go to overlay; everything else renders inline
  const isMultiDay = ev => ev.allDay && !ev.holiday && ev.startDate && ev.endDate && ev.endDate > ev.startDate;
  const sdEvts = evts.filter(ev => !isMultiDay(ev));

  sdEvts.slice(0, 3).forEach(ev => {
    const pill = document.createElement('div');
    pill.className = 'cal-event' + (ev.holiday ? ' cal-event-holiday' : '');
    paintEventFill(pill, ev.color);
    const pillText = document.createElement('span');
    // Mobile cells fit a few characters per line, and most titles open with a
    // member's name ("Jack hockey practice" → "Jack ..."). So on mobile the
    // names come out of the title ("Hockey practice") and each member becomes
    // a stripe in their color on the pill's left edge instead.
    const who = isMobile && !ev.holiday ? eventMemberNames(ev) : [];
    const mm = nflMatchup(ev);
    if (mm) {
      // Mobile cells fit a few characters: "BUF @ MIN", no logos.
      pillText.textContent = nflShortLabel(mm, isMobile);
      if (!isMobile) prependMatchupBadges(pillText, mm);
    } else if (who.length) {
      pillText.textContent = stripEmoji(stripMemberNames(ev.summary, who));
      applyMemberStripes(pill, who);
    } else {
      pillText.textContent = isMobile
        ? stripEmoji(ev.summary) + (ev.recurringEventId ? ' ↻' : '')
        : (ev.holiday ? '🎉 ' : '') + ev.summary + (ev.recurringEventId ? ' ↻' : '');
      if (!isMobile) appendMemberBadges(pill, ev.members);
    }
    pill.appendChild(pillText);
    pill.title = ev.summary;
    pill.onclick = e => { e.stopPropagation(); onCalEventClick(ev); };
    if (isEventEditable(ev)) {
      pill.draggable = true;
      pill.addEventListener('dragstart', e => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({
          eventId: ev.eventId, calId: ev.calId, allDay: ev.allDay,
          startDT: ev.startDT, endDT: ev.endDT,
          startDate: ev.startDate, endDate: ev.endDate,
        }));
        setTimeout(() => pill.classList.add('cal-dnd-dragging'), 0);
      });
      pill.addEventListener('dragend', () => pill.classList.remove('cal-dnd-dragging'));
    }
    cell.appendChild(pill);
  });
  if (sdEvts.length > 3) {
    const more = document.createElement('div');
    more.style.cssText = 'font-size:.65rem;color:var(--muted);padding-left:4px';
    more.textContent = `+${sdEvts.length - 3} more`;
    cell.appendChild(more);
  }

  // Drop zone for drag-and-drop rescheduling
  if (googleToken) {
    cell.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; cell.classList.add('cal-dnd-over'); });
    cell.addEventListener('dragleave', e => { if (!cell.contains(e.relatedTarget)) cell.classList.remove('cal-dnd-over'); });
    cell.addEventListener('drop', e => {
      e.preventDefault();
      cell.classList.remove('cal-dnd-over');
      try {
        const ev = JSON.parse(e.dataTransfer.getData('text/plain'));
        rescheduleEvent(ev, key);
      } catch(_) {}
    });
  }

  // Budget events
  const budgetDay = budgetEventsForDate(key);
  budgetDay.forEach(item => {
    const pill = document.createElement('div');
    pill.className = 'cal-event-budget';
    // Mobile cells only fit the first few letters, so lead with the name.
    pill.textContent = isMobile ? `${item.name} ${fmt$(item.amount)}` : `💰 ${item.name} ${fmt$(item.amount)}`;
    pill.title = `${item.name} — ${fmt$(item.amount)} (${freqLabel(item)})`;
    pill.onclick = monthInfoPillClick(key);
    cell.appendChild(pill);
  });

  // To-Do due dates
  todosDueOnDate(key).forEach(todo => {
    const pill = document.createElement('div');
    pill.className = 'cal-event-todo';
    pill.textContent = '✅ ' + todo.text + (todo.assignedTo ? ' · ' + todo.assignedTo : '');
    pill.title = todo.text + (todo.assignedTo ? ' — assigned to ' + todo.assignedTo : '');
    pill.onclick = monthInfoPillClick(key);
    cell.appendChild(pill);
  });

  if (eggCategories.ui) setupWormHold(cell);
  return cell;
}

function setupWormHold(cell) {
  let holdTimer = null;
  const HOLD_MS = 3000;

  let spawned = false;
  let lastTouchEnd = 0;

  const start = () => {
    spawned = false;
    holdTimer = setTimeout(() => { spawned = true; spawnWorm(cell); }, HOLD_MS);
  };
  const cancel = () => { clearTimeout(holdTimer); holdTimer = null; };
  // Ignore the emulated mousedown a browser fires right after a touch ends,
  // or it restarts the hold and clears `spawned` before the click lands.
  const mouseStart = () => { if (Date.now() - lastTouchEnd > 800) start(); };

  cell.addEventListener('mousedown', mouseStart);
  cell.addEventListener('mouseup', cancel);
  cell.addEventListener('mouseleave', cancel);
  // Passive on purpose: preventDefault() on touchstart suppresses the click
  // that follows, which silently broke every Month cell tap on touch devices.
  cell.addEventListener('touchstart', start, { passive: true });
  cell.addEventListener('touchmove', cancel, { passive: true }); // swipe/scroll isn't a hold
  cell.addEventListener('touchend', () => { lastTouchEnd = Date.now(); cancel(); });
  cell.addEventListener('touchcancel', cancel);
  // A completed hold is the Easter egg, not a tap: swallow the release's click
  // so the worm isn't immediately replaced by Day view / the event editor.
  cell.addEventListener('click', e => {
    if (!spawned) return;
    spawned = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
}

function spawnWorm(cell) {
  if (cell.querySelector('.cal-worm')) return; // already active
  const worm = document.createElement('div');
  worm.className = 'cal-worm';
  worm.textContent = '🪱';
  cell.style.position = 'relative';
  cell.appendChild(worm);
  setTimeout(() => worm.remove(), 2200);
}

// Push onto a day's cached event array unless it's already there. Google's
// holiday calendar has a known history of listing the same holiday twice
// under different event IDs (post-migration duplicates), so holiday events
// dedupe by summary; everything else dedupes by eventId, which is only ever
// repeated by a genuine re-fetch of the same instance (e.g. an ICS feed
// re-injecting an occurrence, or two overlapping loads racing into the cache).
function pushEventDeduped(arr, base) {
  const isDup = base.holiday
    ? arr.some(e => e.summary === base.summary)
    : arr.some(e => e.eventId && e.eventId === base.eventId);
  if (!isDup) arr.push(base);
}

/** Store Google Calendar API items under target[calId][YYYY-MM-DD], with time
 *  data. target is calEventCache for the view, or the Assistant's own window. */
function cacheCalEvents(target, calId, items, color, holiday = false) {
  if (!target[calId]) target[calId] = {};
  items.forEach(ev => {
    const startDate = ev.start?.date || ev.start?.dateTime?.slice(0,10);
    if (!startDate) return;
    const base = {
      eventId:   ev.id || null,
      calId,
      summary:   ev.summary || (holiday ? '(Holiday)' : '(No title)'),
      description: ev.description || '',
      color, holiday,
      allDay:    !!ev.start?.date,
      startDT:   ev.start?.dateTime || null,
      endDT:     ev.end?.dateTime   || null,
      startDate:        ev.start?.date     || null,
      endDate:          ev.end?.date       || null,
      members:          (ev.extendedProperties?.private?.fhMembers || '').split(',').map(s => s.trim()).filter(Boolean),
      recurringEventId: ev.recurringEventId || null,
      location:         ev.location || '',
    };
    // Multi-day all-day events: cache on every date in their range
    if (base.allDay && base.startDate && base.endDate && base.endDate > base.startDate) {
      const endD = new Date(base.endDate + 'T00:00:00');
      for (let d = new Date(base.startDate + 'T00:00:00'); d < endD; d.setDate(d.getDate() + 1)) {
        const key = localDateKey(d);
        if (!target[calId][key]) target[calId][key] = [];
        pushEventDeduped(target[calId][key], base);
      }
    } else {
      if (!target[calId][startDate]) target[calId][startDate] = [];
      pushEventDeduped(target[calId][startDate], base);
    }
  });
}

async function loadAllCalendars() {
  if (!googleToken) return;
  assistantCalCache.fetchedAt = 0;   // events may have changed; refetch on the next question
  document.getElementById('calendarStatus').innerHTML = '<span class="spinner"></span>';

  // Compute date range based on current view
  let timeMin, timeMax;
  if (calView === 'week') {
    const ws = getWeekStart(calViewDate);
    const we = addDays(ws, 6);
    we.setHours(23, 59, 59);
    timeMin = ws.toISOString(); timeMax = we.toISOString();
  } else if (calView === 'day') {
    const d = calViewDate;
    timeMin = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).toISOString();
    timeMax = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59).toISOString();
  } else if (calView === 'agenda') {
    const start = new Date(calViewDate); start.setHours(0, 0, 0, 0);
    const end   = addDays(start, 30); end.setHours(23, 59, 59);
    timeMin = start.toISOString(); timeMax = end.toISOString();
  } else {
    const year = calViewDate.getFullYear(), month = calViewDate.getMonth();
    timeMin = new Date(year, month, 1).toISOString();
    timeMax = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
  }

  calEventCache = {};

  // Fetch user calendars
  const fetches = calendarMeta.map(async ({ id, color }) => {
    try {
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events`
        + `?maxResults=100&orderBy=startTime&singleEvents=true`
        + `&timeMin=${timeMin}&timeMax=${timeMax}`;
      const r    = await fetch(url, { headers: { Authorization: `Bearer ${googleToken}` } });
      const data = await r.json();
      if (data.items) cacheCalEvents(calEventCache, id, data.items, sourceColor(id, color), false);
    } catch(e) { console.warn('Cal error', id, e); }
  });

  // Fetch holidays if enabled
  if (showHolidays) {
    fetches.push((async () => {
      try {
        const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(HOLIDAYS_ID)}/events`
          + `?maxResults=100&orderBy=startTime&singleEvents=true`
          + `&timeMin=${timeMin}&timeMax=${timeMax}`;
        const r    = await fetch(url, { headers: { Authorization: `Bearer ${googleToken}` } });
        const data = await r.json();
        if (data.items) cacheCalEvents(calEventCache, HOLIDAYS_ID, data.items, sourceColor(HOLIDAYS_ID, holidaysColor), true);
      } catch(e) { console.warn('Holidays error', e); }
    })());
  }

  await Promise.all(fetches);

  // Inject ICS subscription events (uses its own cache; independent of Google auth)
  await loadIcsSubs();

  applyMemberColors();

  renderCalendarTabs();
  updateStatusPill();
  renderCurrentView();
  renderYearStrip();
  renderCountdownCard();
  document.getElementById('calendarStatus').textContent = '';
}

// ── Agenda View ──
function renderAgendaView() {
  const el = document.getElementById('agendaView');
  if (!el) return;
  el.innerHTML = '';

  const start = new Date(calViewDate); start.setHours(0,0,0,0);
  const today = new Date(); today.setHours(0,0,0,0);
  const days = 30;

  let hasAny = false;
  for (let i = 0; i < days; i++) {
    const d = new Date(start); d.setDate(d.getDate() + i);
    const key = localDateKey(d);
    const isToday = d.getTime() === today.getTime();

    const evts = Object.entries(calEventCache)
      .filter(([calId]) => !disabledCals.has(calId))
      .flatMap(([, byDate]) => byDate[key] || [])
      .sort(compareEventStart);

    const bills = budgetEventsForDate(key);   // [] while 👁 hides amounts
    if (!evts.length && !bills.length) continue;
    hasAny = true;

    const hdr = document.createElement('div');
    hdr.className = 'agenda-day-header' + (isToday ? ' agenda-today' : '');
    hdr.textContent = d.toLocaleDateString(undefined, { weekday:'short', month:'short', day:'numeric' });
    el.appendChild(hdr);

    evts.forEach(ev => {
      const row = document.createElement('div');
      row.className = 'agenda-event agenda-clickable';
      const fill = eventFill(ev.color);
      if (fill) row.style.setProperty('--event-color', fill);
      row.style.color = readableTextOn(fill);
      row.onclick = () => onCalEventClick(ev);

      const info = document.createElement('div');
      info.className = 'agenda-info';

      const timeEl = document.createElement('div');
      timeEl.className = 'agenda-time';
      if (ev.allDay) {
        timeEl.textContent = 'All day';
      } else if (ev.startDT) {
        timeEl.textContent = new Date(ev.startDT).toLocaleTimeString(undefined, { hour:'numeric', minute:'2-digit' });
      }

      const title = document.createElement('div');
      title.className = 'agenda-title';
      title.style.display = 'flex';
      title.style.alignItems = 'center';
      const titleText = document.createElement('span');
      const gm = nflMatchup(ev);
      titleText.textContent = gm ? nflShortLabel(gm) : (ev.holiday ? '🎉 ' : '') + ev.summary + (ev.recurringEventId ? ' ↻' : '');
      title.appendChild(titleText);
      if (gm) prependMatchupBadges(titleText, gm);
      appendMemberBadges(title, ev.members);

      info.appendChild(timeEl);
      info.appendChild(title);
      row.appendChild(info);
      el.appendChild(row);
    });

    // Bills due this day, after its events (same source as Day's "Bills Due Today")
    bills.forEach(item => {
      const row = document.createElement('div');
      row.className = 'agenda-event agenda-bill';
      row.innerHTML = `<div class="agenda-info"><div class="agenda-time">Bill due</div>
        <div class="agenda-title">💰 ${esc(item.name)}</div></div>
        <div class="agenda-bill-amt">${fmt$(item.amount)}</div>`;
      el.appendChild(row);
    });
  }

  if (!hasAny) {
    const empty = document.createElement('div');
    empty.className = 'agenda-empty';
    empty.textContent = googleToken ? 'No events in the next 30 days' : 'Sign in to see your events';
    el.appendChild(empty);
  }

  // Update header label — compact so it doesn't truncate under the view toggle
  const endDate = new Date(start); endDate.setDate(endDate.getDate() + days - 1);
  const lbl = document.getElementById('calMonthLabel');
  const mdFmt = isMobile ? _numericMDFmt : _shortMDFmt;
  if (lbl) lbl.textContent = mdFmt.format(start) + ' – ' + mdFmt.format(endDate);
}

function renderCalendarTabs() {
  const tabs = document.getElementById('calendarTabs');
  if (!tabs) return;

  tabs.innerHTML = '';

  const all = calendarMeta.map(c => ({ ...c, color: sourceColor(c.id, c.color) }));
  if (showHolidays) all.push({ id: HOLIDAYS_ID, label: 'Holidays', color: sourceColor(HOLIDAYS_ID, holidaysColor) });
  // ICS subscriptions
  icsSubs.forEach(sub => all.push({ id: sub.id, label: sub.label, color: sourceColor(sub.id, sub.color) }));
  // Local calendars that have data
  LC_DEFS.forEach(lc => {
    const hasData =
      lc.id === LC_IDS.birthdays ? birthdays.length > 0 :
      lc.id === LC_IDS.school    ? schoolPeriods.length > 0 :
      lc.id === LC_IDS.recurring ? recurringItems.length > 0 : false;
    if (hasData) all.push({ id: lc.id, label: lc.label, color: sourceColor(lc.id, lc.color) });
  });

  if (!all.length) {
    tabs.innerHTML = `<div style="color:var(--muted);font-size:var(--text-xs);padding:6px 0;text-align:center">
      ${googleToken ? 'No calendars found' : 'Sign in to see your calendars'}
    </div>`;
    return;
  }

  all.forEach(({ id, label, color }) => {
    const enabled = !disabledCals.has(id);
    const name    = label || (id === 'primary' ? 'My Calendar' : id.split('@')[0]);

    const row = document.createElement('label');
    row.className = 'cal-toggle-row';
    row.title = enabled ? 'Click to hide' : 'Click to show';

    const swatch = document.createElement('span');
    swatch.className = 'cal-toggle-swatch';
    swatch.style.background = enabled ? color : 'transparent';
    swatch.style.borderColor = color;

    const nameEl = document.createElement('span');
    nameEl.className = 'cal-toggle-name';
    nameEl.textContent = name;

    const toggle = document.createElement('input');
    toggle.type    = 'checkbox';
    toggle.checked = enabled;
    toggle.className = 'cal-toggle-check';
    toggle.onchange = () => {
      if (toggle.checked) disabledCals.delete(id);
      else                disabledCals.add(id);
      renderCalendarTabs();
      renderCurrentView();
      renderYearStrip();
    };

    row.appendChild(swatch);
    row.appendChild(nameEl);
    row.appendChild(toggle);
    tabs.appendChild(row);
  });
}

// Render the editable calendar list inside Settings
function renderSettingCalList() {
  const ul = document.getElementById('settingCalList');
  if (!ul) return;
  ul.innerHTML = '';

  calendarMeta.forEach(({ id, label, color }, i) => {
    const li = document.createElement('li');
    li.className = 'cal-row';

    // Color swatch / picker
    const colorWrap = document.createElement('div');
    colorWrap.className = 'cal-color-wrap';
    colorWrap.style.background = sourceColor(id, color);
    const swatch = document.createElement('div');
    swatch.className = 'cal-color-swatch';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = color;
    colorInput.disabled = !!activePalette();
    colorInput.oninput = e => {
      calendarMeta[i].color = e.target.value;
      colorWrap.style.background = e.target.value;
      saveCalendarMeta();
      renderCalendarTabs();
      renderMonthGrid();
    };
    colorWrap.appendChild(swatch);
    colorWrap.appendChild(colorInput);

    // Label input (ID shown as tooltip)
    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'cal-label-input';
    labelInput.value = label;
    labelInput.placeholder = id === 'primary' ? 'My Calendar' : id.split('@')[0];
    labelInput.title = id;
    labelInput.oninput = e => {
      calendarMeta[i].label = e.target.value;
      saveCalendarMeta();
      renderCalendarTabs();
    };

    // Show / hide toggle
    const enabled = !disabledCals.has(id);
    const visToggle = document.createElement('input');
    visToggle.type = 'checkbox';
    visToggle.checked = enabled;
    visToggle.className = 'cal-vis-toggle';
    visToggle.title = enabled ? 'Visible — click to hide' : 'Hidden — click to show';
    visToggle.onchange = () => {
      if (visToggle.checked) disabledCals.delete(id);
      else disabledCals.add(id);
      renderCalendarTabs();
      renderCurrentView();
      renderYearStrip();
    };

    // Remove button (hidden when only one calendar)
    const removeBtn = document.createElement('button');
    removeBtn.className = 'cal-remove-btn';
    removeBtn.textContent = '✕';
    removeBtn.title = 'Remove calendar';
    if (calendarMeta.length === 1) removeBtn.style.visibility = 'hidden';
    removeBtn.onclick = () => removeCalendar(id);

    li.appendChild(visToggle);
    li.appendChild(colorWrap);
    li.appendChild(labelInput);
    li.appendChild(removeBtn);
    ul.appendChild(li);
  });

  // Holidays row (treated like a regular calendar)
  {
    const li = document.createElement('li');
    li.className = 'cal-row';

    const colorWrap = document.createElement('div');
    colorWrap.className = 'cal-color-wrap';
    colorWrap.style.background = sourceColor(HOLIDAYS_ID, holidaysColor);
    const swatch = document.createElement('div');
    swatch.className = 'cal-color-swatch';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = holidaysColor;
    colorInput.disabled = !!activePalette();
    colorInput.oninput = e => {
      holidaysColor = e.target.value;
      localStorage.setItem('fh_holidaysColor', holidaysColor);
      colorWrap.style.background = holidaysColor;
      // Update already-cached events in place
      if (calEventCache[HOLIDAYS_ID]) {
        Object.values(calEventCache[HOLIDAYS_ID]).forEach(dayEvts =>
          dayEvts.forEach(ev => { ev.color = holidaysColor; })
        );
      }
      renderCalendarTabs();
      renderCurrentView();
    };
    colorWrap.appendChild(swatch);
    colorWrap.appendChild(colorInput);

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'cal-label-input';
    labelInput.value = 'US Holidays';
    labelInput.disabled = true;
    labelInput.title = HOLIDAYS_ID;

    const visToggle = document.createElement('input');
    visToggle.type = 'checkbox';
    visToggle.checked = showHolidays;
    visToggle.className = 'cal-vis-toggle';
    visToggle.title = showHolidays ? 'Visible — click to hide' : 'Hidden — click to show';
    visToggle.onchange = () => toggleHolidays(visToggle.checked);

    li.appendChild(visToggle);
    li.appendChild(colorWrap);
    li.appendChild(labelInput);
    ul.appendChild(li);
  }
}

function saveCalendarMeta() {
  localStorage.setItem('fh_calMeta', JSON.stringify(calendarMeta));
}

function toggleHolidays(checked) {
  showHolidays = checked;
  localStorage.setItem('fh_holidays', checked ? 'true' : 'false');
  if (googleToken) loadAllCalendars();
  else renderCalendarTabs();
}

function removeCalendar(id) {
  if (calendarMeta.length <= 1) return;
  calendarMeta = calendarMeta.filter(c => c.id !== id);
  saveCalendarMeta();
  renderSettingCalList();
  loadAllCalendars();
}

function addCalendar() {
  const input = document.getElementById('calIdInput');
  const id = input.value.trim();
  if (!id || calendarMeta.some(c => c.id === id)) return;
  const nextColor = DEFAULT_COLORS[calendarMeta.length % DEFAULT_COLORS.length];
  calendarMeta.push({ id, label: '', color: nextColor });
  saveCalendarMeta();
  input.value = '';
  renderSettingCalList();
  loadAllCalendars();
}

// ── ICS Calendar Subscriptions ─────────────────────────────────
let icsSubs      = lsGet('fh_icsSubs', []);    // [{id, url, label, color}]
let icsCache     = lsGet('fh_icsCache', {});   // {id: {fetchedAt, events[]}}
const ICS_TTL_MS = 4 * 60 * 60 * 1000;        // refresh every 4 hours

/** Parse an ICS text string into a flat array of event objects compatible with cacheCalEvents(). */
function parseIcs(text) {
  const events = [];
  // Unfold folded lines (continuation lines start with a space OR tab), per RFC 5545.
  const lines  = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  let cur = null;

  const val    = line => line.slice(line.indexOf(':') + 1).trim();
  const dtParse = prop => { // returns {date} | {dateTime} (ISO; UTC 'Z' when zone is known)
    const head = prop.slice(0, prop.indexOf(':'));
    const v    = prop.slice(prop.indexOf(':') + 1).trim();
    const tzMatch = head.match(/TZID=([^;:]+)/i);
    const tzid = tzMatch ? tzMatch[1] : null;
    if (/^\d{8}$/.test(v)) { // all-day: 20250901
      return { date: `${v.slice(0,4)}-${v.slice(4,6)}-${v.slice(6,8)}` };
    }
    // datetime: 20250901T120000Z (UTC) | 20250901T120000 (+TZID or floating)
    const y=+v.slice(0,4), mo=+v.slice(4,6), d=+v.slice(6,8),
          h=+v.slice(9,11), mi=+v.slice(11,13), s=+(v.slice(13,15)||'0');
    if (v.endsWith('Z')) {
      return { dateTime: `${pad(y,4)}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}Z` };
    }
    if (tzid) {
      return { dateTime: tzWallToUTCISO(y, mo, d, h, mi, s, tzid) };
    }
    // Floating (no zone): treat as the viewer's local time.
    return { dateTime: `${pad(y,4)}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}` };
  };

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT' && cur) {
      if (cur.start) events.push(cur);
      cur = null; continue;
    }
    if (!cur) continue;
    if (line.startsWith('SUMMARY'))     cur.summary     = val(line);
    if (line.startsWith('DESCRIPTION')) cur.description = val(line).replace(/\\n/g, '\n').replace(/\\,/g, ',');
    if (line.startsWith('LOCATION'))    cur.location    = val(line).replace(/\\,/g, ',').replace(/\\n/g, ' ');
    if (line.startsWith('URL'))         cur.url         = val(line);
    if (line.startsWith('DTSTART'))     cur.start       = dtParse(line);
    if (line.startsWith('DTEND'))       cur.end         = dtParse(line);
    if (line.startsWith('UID'))         cur.id          = val(line);
    if (line.startsWith('RRULE'))       cur.rrule       = val(line);
    if (line.startsWith('EXDATE')) {
      val(line).split(',').forEach(part => {
        const stamp = part.trim();
        if (stamp.length >= 8) (cur.exdates ||= []).push(
          `${stamp.slice(0,4)}-${stamp.slice(4,6)}-${stamp.slice(6,8)}`);
      });
    }
  }
  return events;
}

// Zero-pad a number to `len` digits (default 2).
function pad(n, len = 2) { return String(n).padStart(len, '0'); }

// Order events within one day: all-day first, then by real start time.
// Compare as times, not strings: Google sends a local offset
// ("T16:00:00-05:00") while ICS feeds send UTC ("T18:00:00Z"), so a string
// sort put a 1 PM feed event after 6 PM Google ones.
function compareEventStart(a, b) {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  const ta = a.startDT ? Date.parse(a.startDT) : 0;
  const tb = b.startDT ? Date.parse(b.startDT) : 0;
  return (ta || 0) - (tb || 0);
}

// Format a Date as a local YYYY-MM-DD key (NOT UTC — avoids day-shift bugs).
function localDateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Convert a wall-clock time in a named IANA zone to a UTC ISO string. Falls
// back to a floating (zoneless) ISO if the zone is unknown to Intl.
function tzWallToUTCISO(y, mo, d, h, mi, s, tzid) {
  try {
    const guess = Date.UTC(y, mo - 1, d, h, mi, s);
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tzid, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const p = dtf.formatToParts(new Date(guess)).reduce((a, x) => (a[x.type] = x.value, a), {});
    const asTz = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return new Date(guess - (asTz - guess)).toISOString();
  } catch {
    return `${pad(y,4)}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}`;
  }
}

// Parse an ICS stamp (20251231 | 20251231T235900Z | 20251231T235900) to a Date.
function icsStampToDate(v) {
  const y = +v.slice(0,4), mo = +v.slice(4,6), d = +v.slice(6,8);
  if (v.length <= 8) return new Date(y, mo - 1, d);
  const h = +v.slice(9,11), mi = +v.slice(11,13), s = +(v.slice(13,15) || '0');
  return v.endsWith('Z') ? new Date(Date.UTC(y, mo-1, d, h, mi, s)) : new Date(y, mo-1, d, h, mi, s);
}

/** Expand a parsed event into concrete instances within [winStart, winEnd].
 *  Non-recurring events return [ev]. Supports FREQ DAILY/WEEKLY/MONTHLY/YEARLY
 *  with INTERVAL, COUNT, UNTIL, BYDAY (weekly) and EXDATE. Returns events in the
 *  same {start,end} shape parseIcs produces, so injection is identical.
 */
function expandRecurrence(ev, winStart, winEnd) {
  if (!ev.rrule) return [ev];
  const rule = {};
  ev.rrule.split(';').forEach(kv => { const [k, v] = kv.split('='); if (k) rule[k.toUpperCase()] = v; });
  const freq = (rule.FREQ || '').toUpperCase();
  if (!['DAILY','WEEKLY','MONTHLY','YEARLY'].includes(freq)) return [ev];

  const interval = Math.max(1, parseInt(rule.INTERVAL || '1', 10));
  const count    = rule.COUNT ? parseInt(rule.COUNT, 10) : null;
  const until    = rule.UNTIL ? icsStampToDate(rule.UNTIL) : null;
  const DOW      = { SU:0, MO:1, TU:2, WE:3, TH:4, FR:5, SA:6 };
  const byday    = rule.BYDAY ? rule.BYDAY.split(',').map(b => DOW[b.replace(/^[+-]?\d+/, '')]).filter(n => n != null) : null;

  const isAllDay  = !!ev.start.date;
  const baseStart = isAllDay ? new Date(ev.start.date + 'T00:00:00') : new Date(ev.start.dateTime);
  if (isNaN(baseStart)) return [ev];
  const baseEnd   = ev.end ? (isAllDay ? new Date(ev.end.date + 'T00:00:00') : new Date(ev.end.dateTime)) : null;
  const durationMs = baseEnd && !isNaN(baseEnd) ? (baseEnd - baseStart) : (isAllDay ? 86400000 : 3600000);
  const exdates = ev.exdates || [];

  // Lazily yield candidate start Dates in chronological order.
  function* candidates() {
    if (freq === 'WEEKLY' && byday && byday.length) {
      const days = [...new Set(byday)].sort((a,b) => a - b);
      let weekStart = new Date(baseStart); weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      while (true) {
        for (const dow of days) {
          const c = new Date(weekStart); c.setDate(weekStart.getDate() + dow);
          c.setHours(baseStart.getHours(), baseStart.getMinutes(), baseStart.getSeconds(), 0);
          yield c;
        }
        weekStart.setDate(weekStart.getDate() + 7 * interval);
      }
    } else {
      const c = new Date(baseStart);
      while (true) {
        yield new Date(c);
        if (freq === 'DAILY')        c.setDate(c.getDate() + interval);
        else if (freq === 'WEEKLY')  c.setDate(c.getDate() + 7 * interval);
        else if (freq === 'MONTHLY') c.setMonth(c.getMonth() + interval);
        else                         c.setFullYear(c.getFullYear() + interval); // YEARLY
      }
    }
  }

  const out = [];
  let emitted = 0, iter = 0;
  for (const c of candidates()) {
    if (++iter > 2000) break;                       // safety cap
    if (c < baseStart) continue;                    // BYDAY days before DTSTART aren't generated
    if (until && c > until) break;
    if (count != null && emitted >= count) break;
    emitted++;                                       // counts toward COUNT before EXDATE/window removal
    if (exdates.includes(localDateKey(c))) continue;
    if (c > winEnd) break;                           // chronological → safe to stop
    if (c < winStart) continue;
    const endD = new Date(c.getTime() + durationMs);
    out.push({
      summary: ev.summary, description: ev.description, id: ev.id,
      start: isAllDay ? { date: localDateKey(c) }    : { dateTime: c.toISOString() },
      end:   isAllDay ? { date: localDateKey(endD) } : { dateTime: endD.toISOString() },
    });
  }
  return out;
}

/** Rewrite a `webcal://` feed link to `https://`. Sports/TV/school feeds are
 *  handed out with that scheme because it makes a desktop calendar app subscribe
 *  instead of downloading the file, but `fetch()` can't speak it and
 *  `netlify/functions/ics.js` refuses any non-http(s) scheme — so a pasted
 *  webcal link failed with the generic "could not fetch" message. Same host,
 *  same bytes, so swapping the scheme is all that's needed. */
function normalizeIcsUrl(url) {
  return String(url || '').trim().replace(/^webcals?:\/\//i, 'https://');
}

/** Fetch one ICS URL (direct, falling back to the same-origin Netlify proxy),
 *  parse, and return its events. The proxy keeps private feed URLs in your own
 *  infra (only available on a Netlify deploy; local dev relies on direct fetch). */
async function fetchIcsSub(sub) {
  let text = null;
  // Normalize here too, not just in addIcsSub(): subs stored before this existed
  // (and any synced in from another device) still carry the raw webcal URL.
  const url = normalizeIcsUrl(sub.url);
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.ok) text = await r.text();
  } catch {}
  if (!text || !text.includes('BEGIN:VCALENDAR')) {
    try {
      const r = await fetch(`/.netlify/functions/ics?url=${encodeURIComponent(url)}`, { cache: 'no-store' });
      if (r.ok) text = await r.text();
    } catch {}
  }
  if (!text || !text.includes('BEGIN:VCALENDAR')) return null;
  return parseIcs(text);
}

/** Inject one concrete ICS event instance into calEventCache under its sub id. */
function injectIcsEvent(sub, ev) {
  const cache = calEventCache[sub.id] || (calEventCache[sub.id] = {});
  const entry = {
    eventId:     ev.id || null,
    calId:       sub.id,
    summary:     ev.summary || '(No title)',
    description: ev.description || '',
    location:    ev.location    || '',
    url:         ev.url         || '',
    color:       sourceColor(sub.id, sub.color),
    holiday:     false,
    readOnly:    true,   // subscription: eventId is the feed's UID, calId a sub
    allDay:      !!ev.start?.date,
    startDT:     ev.start?.dateTime || null,
    endDT:       ev.end?.dateTime   || null,
    startDate:   ev.start?.date     || null,
    endDate:     ev.end?.date       || null,
  };
  // Multi-day all-day events: cache on every date in their range (end is exclusive).
  if (entry.allDay && entry.startDate && entry.endDate && entry.endDate > entry.startDate) {
    const endD = new Date(entry.endDate + 'T00:00:00');
    for (let d = new Date(entry.startDate + 'T00:00:00'); d < endD; d.setDate(d.getDate() + 1)) {
      pushEventDeduped((cache[localDateKey(d)] ||= []), entry);
    }
  } else {
    // Date key from the actual local instant (handles UTC/zoned/floating uniformly).
    const key = entry.allDay ? entry.startDate : localDateKey(new Date(entry.startDT));
    pushEventDeduped((cache[key] ||= []), entry);
  }
}

/** Load all ICS subscriptions, using cache when fresh; inject into calEventCache. */
async function loadIcsSubs() {
  if (!icsSubs.length) return;
  const now = Date.now();
  // Recurrence expansion window: ~2 months back to ~14 months forward.
  const winStart = new Date(); winStart.setMonth(winStart.getMonth() - 2); winStart.setHours(0,0,0,0);
  const winEnd   = new Date(); winEnd.setMonth(winEnd.getMonth()   + 14); winEnd.setHours(23,59,59,999);

  const fetches = icsSubs.map(async sub => {
    const cached = icsCache[sub.id];
    let events = cached && (now - cached.fetchedAt < ICS_TTL_MS) ? cached.events : null;
    if (!events) {
      events = await fetchIcsSub(sub);
      if (events) {
        icsCache[sub.id] = { fetchedAt: now, events };
        try { localStorage.setItem('fh_icsCache', JSON.stringify(icsCache)); } catch {}
      } else {
        events = cached?.events || []; // fall back to stale cache
      }
    }
    // Rebuild this sub's slice from scratch so repeated loads never duplicate.
    calEventCache[sub.id] = {};
    events.forEach(raw => {
      expandRecurrence(raw, winStart, winEnd).forEach(inst => injectIcsEvent(sub, inst));
    });
  });
  await Promise.all(fetches);
}

/** Add a new ICS subscription from the settings UI. */
async function addIcsSub() {
  const url   = normalizeIcsUrl(document.getElementById('icsUrlInput').value);
  const label = document.getElementById('icsLabelInput').value.trim();
  const color = document.getElementById('icsColorInput').value;
  const statusEl = document.getElementById('icsSubStatus');
  if (!url) return;
  if (icsSubs.some(s => s.url === url)) {
    statusEl.textContent = 'Already subscribed to that URL.'; return;
  }
  statusEl.textContent = 'Fetching…';
  const events = await fetchIcsSub({ url });
  if (!events) {
    statusEl.textContent = '⚠️ Could not fetch that URL. Make sure it is a valid public ICS link.'; return;
  }
  const sub = { url, label: label || url, color };
  if (db) {
    try {
      await db.collection('icsSubs').add({ ...sub, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      // The 'icsSubs' onSnapshot listener picks up the new doc, caches its
      // events, and re-renders — nothing else to do here.
    } catch (e) {
      statusEl.textContent = '⚠️ Could not save subscription: ' + (e.message || e); return;
    }
  } else {
    const id = 'ics_' + Date.now();
    icsCache[id] = { fetchedAt: Date.now(), events };
    icsSubs.push({ id, ...sub });
    localStorage.setItem('fh_icsSubs', JSON.stringify(icsSubs));
    localStorage.setItem('fh_icsCache', JSON.stringify(icsCache));
    renderIcsSubList();
    renderCalendarTabs();
    await loadIcsSubs();
    renderCurrentView();
    renderYearStrip();
  }
  document.getElementById('icsUrlInput').value   = '';
  document.getElementById('icsLabelInput').value = '';
  statusEl.textContent = `✓ Subscribed — ${events.length} event${events.length !== 1 ? 's' : ''} loaded.`;
}

async function removeIcsSub(id) {
  delete icsCache[id];
  delete calEventCache[id];
  if (db) {
    await db.collection('icsSubs').doc(id).delete().catch(_fsWriteError);
  } else {
    icsSubs = icsSubs.filter(s => s.id !== id);
    localStorage.setItem('fh_icsSubs', JSON.stringify(icsSubs));
    localStorage.setItem('fh_icsCache', JSON.stringify(icsCache));
    renderIcsSubList();
    renderCalendarTabs();
    renderCurrentView();
    renderYearStrip();
  }
}

function renderIcsSubList() {
  const el = document.getElementById('icsSubList');
  if (!el) return;
  el.innerHTML = '';

  if (!icsSubs.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.78rem;padding:4px 0">No subscriptions yet.</div>';
    return;
  }

  icsSubs.forEach((sub, i) => {
    const row = document.createElement('div');
    row.className = 'cal-row';

    // Color picker
    const colorWrap = document.createElement('div');
    colorWrap.className = 'cal-color-wrap';
    colorWrap.style.background = sourceColor(sub.id, sub.color);
    const swatch = document.createElement('div');
    swatch.className = 'cal-color-swatch';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = sub.color;
    colorInput.disabled = !!activePalette();
    // Preview on input, persist on change: every Firestore write fires the
    // icsSubs snapshot, which rebuilds this list and drops the open picker.
    colorInput.onchange = e => {
      if (db) db.collection('icsSubs').doc(sub.id).update({ color: e.target.value }).catch(_fsWriteError);
      else localStorage.setItem('fh_icsSubs', JSON.stringify(icsSubs));
    };
    colorInput.oninput = e => {
      const newColor = e.target.value;
      icsSubs[i].color = newColor;
      colorWrap.style.background = newColor;
      // Update color on already-cached events so the live calendar reflects immediately
      if (calEventCache[sub.id]) {
        Object.values(calEventCache[sub.id]).forEach(dayEvts =>
          dayEvts.forEach(ev => { ev.color = newColor; })
        );
      }
      renderCalendarTabs();
      renderCurrentView();
    };
    colorWrap.appendChild(swatch);
    colorWrap.appendChild(colorInput);

    // Label input (URL shown as tooltip)
    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'cal-label-input';
    labelInput.value = sub.label;
    labelInput.title = sub.url;
    labelInput.placeholder = 'Label';
    labelInput.enterKeyHint = 'done';
    labelInput.onkeydown = e => { if (e.key === 'Enter') labelInput.blur(); };
    // Persist on change (blur/Enter), not per keystroke: each write fires the
    // icsSubs snapshot, which rebuilds this list and steals focus mid-word.
    labelInput.onchange = e => {
      const label = e.target.value.trim() || sub.url;
      icsSubs[i].label = label;
      if (db) db.collection('icsSubs').doc(sub.id).update({ label }).catch(_fsWriteError);
      else localStorage.setItem('fh_icsSubs', JSON.stringify(icsSubs));
      renderCalendarTabs();
    };

    // Weekdays-only toggle
    const wdLabel = document.createElement('label');
    wdLabel.className = 'ics-weekdays-label';
    wdLabel.title = 'Count Mon–Fri only for countdowns';
    const wdCheck = document.createElement('input');
    wdCheck.type = 'checkbox';
    wdCheck.checked = !!sub.weekdaysOnly;
    wdCheck.style.accentColor = 'var(--accent)';
    wdCheck.onchange = () => {
      icsSubs[i].weekdaysOnly = wdCheck.checked;
      if (db) db.collection('icsSubs').doc(sub.id).update({ weekdaysOnly: wdCheck.checked }).catch(_fsWriteError);
      else localStorage.setItem('fh_icsSubs', JSON.stringify(icsSubs));
      renderCountdownCard();
    };
    const wdText = document.createElement('span');
    wdText.textContent = 'Weekdays-only countdowns';
    wdLabel.appendChild(wdCheck);
    wdLabel.appendChild(wdText);

    // Show / hide toggle
    const enabled = !disabledCals.has(sub.id);
    const visToggle = document.createElement('input');
    visToggle.type = 'checkbox';
    visToggle.checked = enabled;
    visToggle.className = 'cal-vis-toggle';
    visToggle.title = enabled ? 'Visible — click to hide' : 'Hidden — click to show';
    visToggle.onchange = () => {
      if (visToggle.checked) disabledCals.delete(sub.id);
      else disabledCals.add(sub.id);
      renderCalendarTabs();
      renderCurrentView();
      renderYearStrip();
    };

    // Remove button
    const removeBtn = document.createElement('button');
    removeBtn.className = 'cal-remove-btn';
    removeBtn.textContent = '✕';
    removeBtn.title = 'Remove subscription';
    removeBtn.onclick = () => removeIcsSub(sub.id);

    row.appendChild(visToggle);
    row.appendChild(colorWrap);
    row.appendChild(labelInput);
    row.appendChild(removeBtn);
    // Weekdays toggle sits on its own line under the label, so the label
    // input keeps the row's full width on a phone.
    const item = document.createElement('div');
    item.className = 'ics-sub-item';
    item.appendChild(row);
    item.appendChild(wdLabel);
    el.appendChild(item);
  });
}

// ── Countdowns ─────────────────────────────────────────────────
let countdowns = lsGet('fh_countdowns', []); // [{id, label, emoji, targetDate}]

function saveCountdowns() {
  localStorage.setItem('fh_countdowns', JSON.stringify(countdowns));
}

/** Calendar days until a YYYY-MM-DD date string (negative if past). */
function daysUntil(dateStr) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.round((target - today) / 86400000);
}

/** Weekdays (Mon–Fri) until a YYYY-MM-DD date string (negative if past). */
function weekdaysUntil(dateStr) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  if (target <= today) return Math.round((target - today) / 86400000); // keep negatives as calendar days
  let count = 0;
  const d = new Date(today);
  d.setDate(d.getDate() + 1); // start counting from tomorrow
  while (d <= target) {
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}

/** Return the appropriate day count for a countdown object. */
function countdownDays(cd) {
  return cd.weekdaysOnly ? weekdaysUntil(cd.targetDate) : daysUntil(cd.targetDate);
}

async function addCountdown() {
  const label       = document.getElementById('cdLabelInput').value.trim();
  const date        = document.getElementById('cdDateInput').value;
  const emoji       = document.getElementById('cdEmojiInput').value.trim() || '⏳';
  const weekdaysOnly = document.getElementById('cdWeekdaysOnly').checked;
  if (!label || !date) return;
  const item = { label, emoji, targetDate: date, weekdaysOnly };
  if (db) {
    await db.collection('countdowns').add({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(_fsWriteError);
  } else {
    item.id = 'cd_' + Date.now();
    countdowns.push(item);
    saveCountdowns();
    renderCountdownSettingList();
    renderCountdownCard();
  }
  document.getElementById('cdLabelInput').value = '';
  document.getElementById('cdDateInput').value  = '';
  document.getElementById('cdEmojiInput').value = '';
}

async function addCountdownFromEvent() {
  const picker      = document.getElementById('cdEventPicker');
  const weekdaysOnly = document.getElementById('cdWeekdaysOnly').checked;
  const val = picker.value;
  if (!val) return;
  try {
    const { label, targetDate, emoji } = JSON.parse(val);
    if (!label || !targetDate) return;
    const item = { label, emoji: emoji || '📅', targetDate, weekdaysOnly };
    if (db) {
      await db.collection('countdowns').add({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(_fsWriteError);
    } else {
      item.id = 'cd_' + Date.now();
      countdowns.push(item);
      saveCountdowns();
      renderCountdownSettingList();
      renderCountdownCard();
    }
    picker.value = '';
  } catch {}
}

async function removeCountdown(id) {
  if (db) {
    await db.collection('countdowns').doc(id).delete().catch(_fsWriteError);
  } else {
    countdowns = countdowns.filter(c => c.id !== id);
    saveCountdowns();
    renderCountdownSettingList();
    renderCountdownCard();
  }
}

/** Populate the event picker with upcoming events from calEventCache. */
function populateCountdownEventPicker() {
  const picker = document.getElementById('cdEventPicker');
  if (!picker) return;

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const cutoff = new Date(today.getTime() + 366 * 86400000);
  const seen = new Set();
  const options = [];

  // Collect all events across all calendars in the next year
  Object.entries(calEventCache).forEach(([calId, byDate]) => {
    Object.entries(byDate).forEach(([dateStr, evts]) => {
      const d = new Date(dateStr + 'T00:00:00');
      if (d < today || d > cutoff) return;
      evts.forEach(ev => {
        const key = dateStr + '|' + (ev.summary || '');
        if (seen.has(key)) return;
        seen.add(key);
        const calLabel = calLabelFor(calId);
        options.push({ dateStr, summary: ev.summary || '(No title)', calLabel, color: ev.color });
      });
    });
  });

  // Sort by date
  options.sort((a, b) => a.dateStr.localeCompare(b.dateStr));

  // Rebuild picker
  picker.innerHTML = '<option value="">— or pick a calendar event —</option>';
  options.forEach(({ dateStr, summary, calLabel }) => {
    const d = new Date(dateStr + 'T00:00:00');
    const dateLabel = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    const opt = document.createElement('option');
    opt.value = JSON.stringify({ label: summary, targetDate: dateStr, emoji: '📅' });
    opt.textContent = `${dateLabel} — ${summary} (${calLabel})`;
    picker.appendChild(opt);
  });
}

/** Render the countdown list in settings — fully editable rows. */
function renderCountdownSettingList() {
  const el = document.getElementById('countdownSettingList');
  if (!el) return;
  el.innerHTML = '';
  if (!countdowns.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.78rem;padding:4px 0">No countdowns yet.</div>';
    return;
  }

  countdowns.forEach((cd, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:5px;padding:5px 0;border-bottom:1px solid rgba(128,128,128,.1);flex-wrap:wrap';

    // Emoji button (opens picker)
    const emojiBtn = document.createElement('button');
    emojiBtn.type = 'button';
    emojiBtn.textContent = cd.emoji || '⏳';
    emojiBtn.title = 'Change emoji';
    emojiBtn.style.cssText = 'background:none;border:1px solid rgba(128,128,128,.25);border-radius:5px;cursor:pointer;font-size:1rem;padding:2px 5px;color:var(--text)';
    emojiBtn.onclick = () => openEmojiPicker(null, emojiBtn, v => {
      countdowns[i].emoji = v;
      emojiBtn.textContent = v;
      if (db) db.collection('countdowns').doc(cd.id).update({ emoji: v }).catch(_fsWriteError);
      else saveCountdowns();
      renderCountdownCard();
    });

    // Label input
    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'lc-input';
    labelInput.value = cd.label;
    labelInput.placeholder = 'Label';
    labelInput.style.flex = '1';
    labelInput.style.minWidth = '80px';

    // Date input
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.className = 'lc-input lc-input-sm';
    dateInput.value = cd.targetDate;

    // Weekdays checkbox
    const wdLabel = document.createElement('label');
    wdLabel.style.cssText = 'display:flex;align-items:center;gap:3px;font-size:.75rem;color:var(--muted);cursor:pointer;white-space:nowrap';
    const wdChk = document.createElement('input');
    wdChk.type = 'checkbox';
    wdChk.checked = !!cd.weekdaysOnly;
    wdChk.style.accentColor = 'var(--accent)';
    wdLabel.appendChild(wdChk);
    wdLabel.appendChild(document.createTextNode('Wkdays'));

    // Save button
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary btn-sm';
    saveBtn.textContent = 'Save';
    saveBtn.onclick = () => {
      const newLabel = labelInput.value.trim();
      const newDate  = dateInput.value;
      if (!newLabel || !newDate) return;
      const updated = { label: newLabel, emoji: emojiBtn.textContent, targetDate: newDate, weekdaysOnly: wdChk.checked };
      countdowns[i] = { ...countdowns[i], ...updated };
      if (db) db.collection('countdowns').doc(cd.id).update(updated).catch(_fsWriteError);
      else saveCountdowns();
      renderCountdownCard();
    };

    // Remove button
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.style.cssText = 'background:none;border:none;color:var(--muted);cursor:pointer;font-size:.85rem;padding:2px 4px';
    removeBtn.title = 'Remove';
    removeBtn.textContent = '✕';
    removeBtn.onclick = () => removeCountdown(cd.id);

    row.appendChild(emojiBtn);
    row.appendChild(labelInput);
    row.appendChild(dateInput);
    row.appendChild(wdLabel);
    row.appendChild(saveBtn);
    row.appendChild(removeBtn);
    el.appendChild(row);
  });
}

// ── Emoji Picker ──
const EMOJI_LIST = [
  '🎉','🎂','🎁','🎈','🏖️','✈️','🏕️','⛷️','🎄','🎃','🎆','🎇',
  '🏫','🎓','📚','🏆','⚽','🏀','🎾','🏊','🚴','🧘','🎵','🎬',
  '❤️','🌟','🌈','🌺','🍕','🎮','🐶','🐱','🚀','🌍','💪','🥳',
  '👨‍👩‍👧','👨‍👩‍👦','👩‍👧','👨‍👦','🏠','🚗','💼','📅','⏳','🔔','🎯','🌙',
];

let _emojiPickerCallback = null;
let _emojiPickerInputId  = null;

function openEmojiPicker(inputId, anchorEl, callback, list = EMOJI_LIST) {
  _emojiPickerInputId = inputId;
  _emojiPickerCallback = callback || null;

  let picker = document.getElementById('emojiPickerPopup');
  if (!picker) {
    picker = document.createElement('div');
    picker.id = 'emojiPickerPopup';
    picker.style.cssText = 'position:fixed;z-index:9999;background:var(--bg);border:1px solid rgba(128,128,128,.3);border-radius:10px;padding:8px;display:flex;flex-wrap:wrap;gap:4px;max-width:230px;box-shadow:0 4px 20px rgba(0,0,0,.5)';
    document.body.appendChild(picker);

    document.addEventListener('mousedown', e => {
      if (!document.getElementById('emojiPickerPopup')?.contains(e.target) &&
          !e.target.closest('[data-emoji-anchor]')) {
        const p = document.getElementById('emojiPickerPopup');
        if (p) p.style.display = 'none';
      }
    });
  }

  picker.innerHTML = '';
  list.forEach(em => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = em;
    btn.style.cssText = 'background:none;border:none;font-size:1.3rem;cursor:pointer;padding:2px;border-radius:4px;line-height:1';
    btn.onmouseenter = () => btn.style.background = 'rgba(128,128,128,.2)';
    btn.onmouseleave = () => btn.style.background = 'none';
    btn.onclick = () => {
      if (_emojiPickerCallback) {
        _emojiPickerCallback(em);
      } else if (_emojiPickerInputId) {
        const inp = document.getElementById(_emojiPickerInputId);
        if (inp) inp.value = em;
      }
      picker.style.display = 'none';
    };
    picker.appendChild(btn);
  });

  // Position near anchor
  const rect = anchorEl.getBoundingClientRect();
  picker.style.display = 'flex';
  picker.style.left = Math.min(rect.left, window.innerWidth - 240) + 'px';
  picker.style.top  = (rect.bottom + 4) + 'px';
}

/** Render the countdown card on the dashboard. */
function renderCountdownCard() {
  const el = document.getElementById('countdownBody');
  if (!el) return;

  // Sort: soonest first; exclude past events older than 1 day
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const active = countdowns
    .map(cd => ({ ...cd, days: countdownDays(cd) }))
    .filter(cd => cd.days >= -1)
    .sort((a, b) => a.days - b.days);

  if (!active.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:10px 0">No countdowns. Add some in ⚙️ Settings → Calendar.</div>';
    return;
  }

  el.innerHTML = active.map(cd => {
    const unit = cd.weekdaysOnly ? 'weekday' : 'day';
    const daysLabel = cd.days > 1  ? `<strong>${cd.days}</strong> ${unit}s`
                    : cd.days === 1 ? `<strong>1</strong> ${unit}`
                    : cd.days === 0 ? `<strong>Today!</strong>`
                    :                 `<strong>Yesterday</strong>`;
    return `<div class="countdown-item">
      <div class="countdown-label">${cd.emoji} ${cd.label}</div>
      <div class="countdown-days">${daysLabel}</div>
    </div>`;
  }).join('');
}

// ── Calendar Event Editor ─────────────────────────────────────
let evtEditing = null; // { ev, calId } when editing; null when creating

/** Text color that reads on an event's fill: white unless white would fall
 *  under 3:1 contrast (luminance above 0.30), then dark, which always reads
 *  better there. That catches mid-tones like Okabe-Ito orange, not just
 *  Banana/Citron. Unparseable or missing colors get white, matching the
 *  var(--event-fallback) fill, which hub-theme.css keeps dark enough. */
function readableTextOn(color) {
  const rgb = parseHexColor(color);
  return rgb && relLuminance(rgb) > 0.30 ? '#1f2328' : '#fff';
}

function parseHexColor(color) {
  const hex = String(color || '').trim().replace(/^#/, '');
  const full = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
  return /^[0-9a-f]{6}$/i.test(full) ? [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)) : null;
}

function relLuminance(rgb) {
  const [r, g, b] = rgb.map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Wall display only: darken a fill (same hue) until white text clears the
 *  3:1 bar readableTextOn uses, so every event reads as white-on-color from
 *  across the room instead of some flipping to near-black. Elsewhere, as is. */
function eventFill(color) {
  let rgb = wallDisplay && parseHexColor(color);
  if (!rgb) return color;
  while (relLuminance(rgb) > 0.30) rgb = rgb.map(v => Math.round(v * 0.92));
  return '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
}

/** The shared event fill for Month pills/bars and Day pills: the event's own
 *  calendar color (neutral if it has none) with text that reads on it. */
function paintEventFill(el, color) {
  const fill = eventFill(color);
  el.style.background = fill || 'var(--event-fallback)';
  el.style.color = readableTextOn(fill);
}

// Emoji (with any variation selector / ZWJ sequence). Phone Month cells are a
// few characters wide, and a leading 🗑️ or 🎉 wrapped onto its own line.
const EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*\uFE0F?/gu;
function stripEmoji(text) {
  const t = String(text || '').replace(EMOJI_RE, '').replace(/\s+/g, ' ').trim();
  return t || String(text || '');
}

function appendMemberBadges(container, members) {
  if (!members?.length) return;
  members.forEach(name => {
    const m = familyMembers.find(fm => fm.name === name);
    const color = memberColor(m);
    if (!color) return;
    const badge = document.createElement('span');
    badge.className = 'evt-member-badge';
    badge.style.background = color;
    badge.title = name;
    badge.textContent = name[0].toUpperCase();
    container.appendChild(badge);
  });
}

/** Matches a member's name as a whole word, possessive included ("Jack's"). */
function memberNameRe(name, flags) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${esc}(['’]s)?\\b`, flags);
}

/** An event's members: its explicit assignment, else every member named as
 *  a whole word in the title. [] when there's no member. */
function eventMemberNames(ev) {
  if (ev.members?.length) return ev.members;
  return familyMembers.map(m => m.name).filter(name => memberNameRe(name, 'i').test(ev.summary || ''));
}

/** The title with member names taken out, plus the joiners that only made
 *  sense between them ("Jack & Matt", "Jack, Matt and Kate") and any dash or
 *  colon left at either end: "Jack & Matt - Dentist" → "Dentist". An "and"
 *  elsewhere in the title stays. Falls back to the full title when nothing
 *  would be left. */
function stripMemberNames(summary, names) {
  const NAME = '\u0000';
  let t = summary || '';
  names.forEach(name => { t = t.replace(memberNameRe(name, 'gi'), NAME); });
  const joined = new RegExp(`${NAME}\\s*(?:,|&|\\+|\\band\\b)\\s*${NAME}`, 'i');
  while (joined.test(t)) t = t.replace(joined, NAME);
  t = t.replace(new RegExp(`\\s+(?:with|for)\\s+${NAME}\\s*$`, 'i'), '');   // "Lunch with Jack"
  t = t.split(NAME).join(' ')
       .replace(/\s+/g, ' ')
       .replace(/^[\s,&+:\-–—/|]+|[\s,&+:\-–—/|]+$/g, '');
  if (!t) return summary || '';
  return t[0].toUpperCase() + t.slice(1);
}

/** One 2px stripe per member, in their color, down the pill's left edge.
 *  Members without a color get none. */
function applyMemberStripes(pill, names) {
  const colors = names.map(n => memberColor(familyMembers.find(m => m.name === n))).filter(Boolean);
  if (!colors.length) return;
  // A variable, not box-shadow itself, so the pill keeps its Event depth layers
  pill.style.setProperty('--member-stripes', colors.map((c, i) => `inset ${2 * (i + 1)}px 0 0 ${c}`).reverse().join(', '));
  pill.style.paddingLeft = `${2 * colors.length + 2}px`;
}

// `.day-event-pill` is flex-direction:column, so appending badges straight
// into it (like appendMemberBadges does everywhere else) gives each badge
// its own row below the time instead of sitting beside it. Wrap time +
// badges in one horizontal row; skip the row entirely when there's neither
// (an all-day pill with no assigned members), so it doesn't add empty space.
function appendPillMeta(pill, timeText, members) {
  if (!timeText && !members?.length) return;
  const meta = document.createElement('span');
  meta.className = 'evt-meta';
  if (timeText) {
    const time = document.createElement('span');
    time.className = 'evt-time';
    time.textContent = timeText;
    meta.appendChild(time);
  }
  pill.appendChild(meta);
  appendMemberBadges(meta, members);
}

// Most days `track`'s content fits `lineEl` and should just sit still — an
// always-running ticker (see .wx-ticker/.assistant-ticker) would be motion
// for its own sake on the common case. Only measure-and-animate the rare day
// that overflows (e.g. 3+ subjects), and let CSS's `animation-delay` supply
// the "pause a beat before scrolling" part. Deferred a frame so `lineEl` has
// real layout — it's usually still being inserted into a detached `wrap`
// when this runs.
function startMarqueeIfOverflowing(lineEl, trackEl) {
  requestAnimationFrame(() => {
    // trackEl.clientWidth is the box flex actually gave it (shrunk to fit
    // lineEl once the label's width is subtracted); scrollWidth is its
    // full, unclipped content width — the gap between them is what's cut off.
    const overflow = trackEl.scrollWidth - trackEl.clientWidth;
    if (overflow <= 1) return;
    trackEl.style.setProperty('--marquee-dist', `-${overflow}px`);
    lineEl.classList.add('school-day-scrolling');
  });
}

const _RRULE_DAYS = ['SU','MO','TU','WE','TH','FR','SA'];
function buildRRule(freq, date, ends) {
  if (!freq || freq === 'none') return null;
  let rule;
  if      (freq === 'daily')    rule = 'FREQ=DAILY';
  else if (freq === 'weekdays') rule = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
  else if (freq === 'weekly')   rule = `FREQ=WEEKLY;BYDAY=${_RRULE_DAYS[new Date(date + 'T00:00:00').getDay()]}`;
  else if (freq === 'monthly')  rule = 'FREQ=MONTHLY';
  else if (freq === 'yearly')   rule = 'FREQ=YEARLY';
  else return null;

  if (ends?.mode === 'count' && ends.count > 0) {
    rule += `;COUNT=${ends.count}`;
  } else if (ends?.mode === 'until' && ends.until) {
    rule += `;UNTIL=${_rruleUntil(ends.until, ends.isAllDay)}`;
  }
  return `RRULE:${rule}`;
}

// Format an UNTIL value to match the event's DTSTART value-type (Google rejects
// a DATE UNTIL on a DATE-TIME series and vice-versa). All-day → YYYYMMDD;
// timed → end of that local day expressed as a UTC YYYYMMDDTHHMMSSZ stamp.
function _rruleUntil(dateStr, isAllDay) {
  if (isAllDay) return dateStr.replace(/-/g, '');
  return new Date(dateStr + 'T23:59:59').toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

// Show the Ends field only when the event repeats; reveal the count/date input
// for the chosen end mode.
function toggleEvtEdEnds() {
  const repeats = document.getElementById('evtEdRepeat').value !== 'none';
  document.getElementById('evtEdEndsSection').style.display = repeats ? '' : 'none';
  const mode = document.getElementById('evtEdEndsMode').value;
  document.getElementById('evtEdEndsCountRow').style.display = (repeats && mode === 'count') ? '' : 'none';
  document.getElementById('evtEdEndsUntilRow').style.display = (repeats && mode === 'until') ? '' : 'none';
}

function selectEvtScope(btn) {
  btn.closest('.evt-editor-scope-row').querySelectorAll('.evt-scope-btn')
    .forEach(b => b.classList.toggle('selected', b === btn));
}

function openEventEditor(ev, dateKey, startTime, endTime, forceAllDay) {
  if (!googleToken) return;
  if (tvMode) return;   // TV mode is a passive read-only display — no editing
  // Read-only sources never open: an eventId-less pseudo event (the event
  // finder's "Add to Calendar") still must, so test the source, not the id.
  if (ev && (ev.holiday || ev.readOnly)) return;
  evtEditing = ev || null;

  document.getElementById('eventEditorTitle').innerHTML =
    icon(ev?.eventId ? 'pencil' : 'calendar-plus') +
    (ev?.eventId ? 'Edit Event' : (ev ? 'Add to Calendar' : 'New Event'));
  document.getElementById('evtEdTitle').value      = ev?.summary     || '';
  document.getElementById('evtEdDesc').value       = ev?.description || '';
  document.getElementById('evtEdLocation').value   = ev?.location    || '';
  updateEvtEdMapLink();
  geocodeEvtEdLocation();
  // Delete only applies to an existing calendar event
  document.getElementById('evtEdDeleteBtn').style.display = ev?.eventId ? '' : 'none';
  document.getElementById('evtEdStatus').style.display = 'none';

  // Date — an explicit empty dateKey ('') means "no date known, require one"
  const dk = (dateKey !== undefined && dateKey !== null)
    ? dateKey
    : (ev?.startDate || (ev?.startDT ? localDateKey(new Date(ev.startDT)) : localDateKey(new Date())));
  document.getElementById('evtEdDate').value = dk;

  // All-day
  const isAllDay = forceAllDay || ev?.allDay || false;
  document.getElementById('evtEdAllDay').checked = isAllDay;
  document.getElementById('evtEdTimeSection').style.display = isAllDay ? 'none' : '';

  // End date (all-day multi-day events; ev.endDate is exclusive per Google Calendar API)
  document.getElementById('evtEdEndDateSection').style.display = isAllDay ? '' : 'none';
  if (isAllDay && ev?.endDate) {
    const excl = new Date(ev.endDate + 'T00:00:00');
    excl.setDate(excl.getDate() - 1);
    document.getElementById('evtEdEndDate').value = localDateKey(excl);
  } else {
    document.getElementById('evtEdEndDate').value = dk;
  }

  // Times
  if (ev?.startDT) {
    setEvtEdTime('evtEdStart', _evtLocalTime(ev.startDT));
    setEvtEdTime('evtEdEnd',   _evtLocalTime(ev.endDT));
  } else {
    setEvtEdTime('evtEdStart', startTime || '09:00');
    setEvtEdTime('evtEdEnd',   endTime   || '10:00');
  }

  // Calendar selector — only writable calendars (not holidays, not 'group.v.calendar')
  const calSel = document.getElementById('evtEdCalSelect');
  calSel.innerHTML = '';
  const writableCals = calendarMeta.filter(c => c.id !== HOLIDAYS_ID);
  if (!writableCals.length) {
    calSel.innerHTML = '<span style="font-size:.8rem;color:var(--muted)">Sign in and add a calendar first</span>';
  } else {
    writableCals.forEach(cal => {
      const btn = document.createElement('button');
      btn.className = 'evt-editor-cal-opt';
      btn.style.color = sourceColor(cal.id, cal.color);
      btn.textContent = cal.label || cal.id.split('@')[0];
      btn.dataset.calId = cal.id;
      const defaultCalId = ev?.calId || writableCals[0].id;
      if (cal.id === defaultCalId) btn.classList.add('selected');
      btn.onclick = () => {
        calSel.querySelectorAll('.evt-editor-cal-opt').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
      };
      calSel.appendChild(btn);
    });
  }

  // Member picker
  const membersSection = document.getElementById('evtEdMembersSection');
  const membersContainer = document.getElementById('evtEdMembers');
  membersContainer.innerHTML = '';
  if (familyMembers.length) {
    membersSection.style.display = '';
    familyMembers.forEach(m => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'evt-member-chip';
      chip.dataset.memberName = m.name;
      chip.textContent = m.name;
      const selected = ev?.members?.includes(m.name) || false;
      const color = memberColor(m);
      // Unselected chips tint from the member's own color (via currentColor,
      // see .evt-member-chip in CSS); selected chips go solid + white text,
      // so leave color unset there and let the .selected CSS rule apply it.
      chip.style.color = selected ? '' : (color || '');
      if (selected) {
        chip.classList.add('selected');
        chip.style.background = chip.style.borderColor = color || 'var(--accent)';
      }
      chip.onclick = () => {
        const nowSelected = chip.classList.toggle('selected');
        chip.style.background = chip.style.borderColor = nowSelected ? (color || 'var(--accent)') : '';
        chip.style.color = nowSelected ? '' : (color || '');
      };
      membersContainer.appendChild(chip);
    });
  } else {
    membersSection.style.display = 'none';
  }

  // Repeat / recurring scope — always reset the select so a value left over
  // from a previous editor session can't leak into the next save
  const repeatSection    = document.getElementById('evtEdRepeatSection');
  const recurringSection = document.getElementById('evtEdRecurringSection');
  document.getElementById('evtEdRepeat').value = 'none';
  if (ev?.recurringEventId) {
    repeatSection.style.display    = 'none';
    recurringSection.style.display = '';
    recurringSection.querySelectorAll('.evt-scope-btn')
      .forEach(b => b.classList.toggle('selected', b.dataset.scope === 'this'));
  } else {
    repeatSection.style.display    = '';
    recurringSection.style.display = 'none';
  }
  // Reset the recurrence-end controls (matches Repeat resetting to 'none')
  document.getElementById('evtEdEndsMode').value  = 'never';
  document.getElementById('evtEdEndsCount').value = '10';
  document.getElementById('evtEdEndsUntil').value = dk;
  toggleEvtEdEnds();

  document.body.classList.add('evt-editor-open');   // hides the mobile ＋ FAB
  document.getElementById('eventEditorModal').style.display = 'flex';
  trapFocus(document.querySelector('#eventEditorModal .modal'), null, closeEventEditor);
}

/** Mobile ＋ FAB. In Day view the new event defaults to the day on screen,
 *  so browsing to Friday and tapping ＋ starts a Friday event; Month and
 *  Agenda span many days, so they keep the today default. */
function openNewEventFromFab() {
  openEventEditor(null, calView === 'day' ? localDateKey(calViewDate) : undefined);
}

function closeEventEditor() {
  document.body.classList.remove('evt-editor-open');
  document.getElementById('eventEditorModal').style.display = 'none';
  releaseFocusTrap();
  evtEditing = null;
}

/** "Sunday, September 21 · 8:15 PM – 11:15 PM" for the details view. Timed
 *  events go through Date so a feed's UTC start reads as local (see
 *  _evtLocalTime); all-day ones anchor at noon to dodge the DST edges, and
 *  their endDate is exclusive per the Google Calendar shape. */
function _evtDetailsWhen(ev) {
  const dayFmt  = { weekday: 'long', month: 'long', day: 'numeric' };
  const timeFmt = { hour: 'numeric', minute: '2-digit' };

  if (ev.allDay || !ev.startDT) {
    const first = new Date((ev.startDate || localDateKey(new Date())) + 'T12:00:00');
    if (ev.endDate && ev.startDate && ev.endDate > ev.startDate) {
      const last = new Date(ev.endDate + 'T12:00:00');
      last.setDate(last.getDate() - 1);
      return `${first.toLocaleDateString([], dayFmt)} – ${last.toLocaleDateString([], dayFmt)} · all day`;
    }
    return `${first.toLocaleDateString([], dayFmt)} · all day`;
  }

  const start = new Date(ev.startDT);
  const when  = `${start.toLocaleDateString([], dayFmt)} · ${start.toLocaleTimeString([], timeFmt)}`;
  if (!ev.endDT) return when;
  const end = new Date(ev.endDT);
  return localDateKey(end) === localDateKey(start)
    ? `${when} – ${end.toLocaleTimeString([], timeFmt)}`
    : `${when} – ${end.toLocaleDateString([], dayFmt)} ${end.toLocaleTimeString([], timeFmt)}`;
}

// ── NFL Matchups ───────────────────────────────────────────────
// A title naming two NFL teams ("Buffalo Bills at Minnesota Vikings",
// "Bills vs. Jets") becomes a matchup: pills get both teams' logos and a short
// "Bills @ Vikings" label, and the read-only details view becomes a game-day
// card. Logos are ESPN's CDN images (unofficial URL, checked 2026-11-05); if
// one fails to load, a disc in the team's colors with its abbreviation stands in.
// colors: [primary, secondary], brand data rather than theme tokens.
const NFL_TEAMS = [
  ['ari', 'Arizona',       'Cardinals',  '#97233F', '#000000'],
  ['atl', 'Atlanta',       'Falcons',    '#A71930', '#000000'],
  ['bal', 'Baltimore',     'Ravens',     '#241773', '#9E7C0C'],
  ['buf', 'Buffalo',       'Bills',      '#00338D', '#C60C30'],
  ['car', 'Carolina',      'Panthers',   '#0085CA', '#101820'],
  ['chi', 'Chicago',       'Bears',      '#0B162A', '#C83803'],
  ['cin', 'Cincinnati',    'Bengals',    '#FB4F14', '#000000'],
  ['cle', 'Cleveland',     'Browns',     '#311D00', '#FF3C00'],
  ['dal', 'Dallas',        'Cowboys',    '#003594', '#869397'],
  ['den', 'Denver',        'Broncos',    '#FB4F14', '#002244'],
  ['det', 'Detroit',       'Lions',      '#0076B6', '#B0B7BC'],
  ['gb',  'Green Bay',     'Packers',    '#203731', '#FFB612'],
  ['hou', 'Houston',       'Texans',     '#03202F', '#A71930'],
  ['ind', 'Indianapolis',  'Colts',      '#002C5F', '#A2AAAD'],
  ['jax', 'Jacksonville',  'Jaguars',    '#006778', '#D7A22A'],
  ['kc',  'Kansas City',   'Chiefs',     '#E31837', '#FFB81C'],
  ['lv',  'Las Vegas',     'Raiders',    '#000000', '#A5ACAF'],
  ['lac', 'Los Angeles',   'Chargers',   '#0080C6', '#FFC20E'],
  ['lar', 'Los Angeles',   'Rams',       '#003594', '#FFA300'],
  ['mia', 'Miami',         'Dolphins',   '#008E97', '#FC4C02'],
  ['min', 'Minnesota',     'Vikings',    '#4F2683', '#FFC62F'],
  ['ne',  'New England',   'Patriots',   '#002244', '#C60C30'],
  ['no',  'New Orleans',   'Saints',     '#D3BC8D', '#101820'],
  ['nyg', 'New York',      'Giants',     '#0B2265', '#A71930'],
  ['nyj', 'New York',      'Jets',       '#125740', '#FFFFFF'],
  ['phi', 'Philadelphia',  'Eagles',     '#004C54', '#A5ACAF'],
  ['pit', 'Pittsburgh',    'Steelers',   '#FFB612', '#101820'],
  ['sf',  'San Francisco', '49ers',      '#AA0000', '#B3995D'],
  ['sea', 'Seattle',       'Seahawks',   '#002244', '#69BE28'],
  ['tb',  'Tampa Bay',     'Buccaneers', '#D50A0A', '#34302B'],
  ['ten', 'Tennessee',     'Titans',     '#0C2340', '#4B92DB'],
  ['wsh', 'Washington',    'Commanders', '#5A1414', '#FFB612'],
].map(([code, city, name, primary, secondary]) => ({ code, city, name, primary, secondary }));

/** The one NFL team a side of the title names, by nickname. */
function nflTeamIn(side) {
  const hits = NFL_TEAMS.filter(t => new RegExp(`\\b${t.name}\\b`, 'i').test(side));
  return hits.length === 1 ? hits[0] : null;
}

const _nflMatchupCache = new Map();
/** { away, home, sep } when the title is "<team> at|@|vs <team>", else null.
    "at"/"@" puts the home team second; "vs" keeps the feed's order. */
function nflMatchup(ev) {
  const title = ev?.summary || '';
  if (_nflMatchupCache.has(title)) return _nflMatchupCache.get(title);
  let m = null;
  const parts = title.split(/\s+(at|@|vs\.?|v\.?|versus)\s+/i);
  if (parts.length === 3) {
    const away = nflTeamIn(parts[0]), home = nflTeamIn(parts[2]);
    if (away && home && away !== home) m = { away, home, sep: /^(at|@)$/i.test(parts[1]) ? '@' : 'vs' };
  }
  _nflMatchupCache.set(title, m);
  return m;
}

const nflShortLabel = (m, abbr = false) =>
  abbr ? `${m.away.code.toUpperCase()} ${m.sep} ${m.home.code.toUpperCase()}`
       : `${m.away.name} ${m.sep} ${m.home.name}`;

/** Fallback mark: a disc in the team's primary color, ringed in its
    secondary, with the abbreviation. Scales with its box (SVG text). */
function nflColorsSvg(t) {
  return `<svg class="nfl-colors" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="45" fill="${t.primary}" stroke="${t.secondary}" stroke-width="10"/>
    <text x="50" y="51" text-anchor="middle" dominant-baseline="central" font-size="${t.code.length > 2 ? 30 : 38}"
          font-weight="800" font-family="system-ui, sans-serif" fill="${readableTextOn(t.primary)}">${t.code.toUpperCase()}</text>
  </svg>`;
}

const _nflLogoFailed = new Set();   // codes whose logo didn't load: draw the colors from then on
/** The team's logo, or its color disc once the logo has failed. */
function nflTeamMark(t) {
  const wrap = document.createElement('span');
  wrap.className = 'nfl-mark';
  wrap.title = `${t.city} ${t.name}`;
  const colors = () => { wrap.innerHTML = nflColorsSvg(t); wrap.classList.add('is-colors'); };
  if (_nflLogoFailed.has(t.code)) { colors(); return wrap; }
  const img = document.createElement('img');
  img.alt = '';
  img.loading = 'lazy';
  img.src = `https://a.espncdn.com/i/teamlogos/nfl/500/${t.code}.png`;
  img.onerror = () => { _nflLogoFailed.add(t.code); colors(); };
  wrap.appendChild(img);
  return wrap;
}

/** Put both teams' marks at the front of a pill. */
function prependMatchupBadges(el, m) {
  const b = document.createElement('span');
  b.className = 'nfl-badges';
  b.append(nflTeamMark(m.away), nflTeamMark(m.home));
  el.prepend(b);
}

/** "Tonight · 8:15 PM", "Tomorrow · 1:00 PM", "Sunday · 4:25 PM",
    "In 12 days", "Live now", or "Final". */
function nflKickoffLabel(ev) {
  if (!ev.startDT) return '';
  const now = new Date(), start = new Date(ev.startDT);
  const end = ev.endDT ? new Date(ev.endDT) : new Date(start.getTime() + 3.5 * 3600000);
  if (now >= end) return 'Final';
  if (now >= start) return '🔴 Live now';
  const time = start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date(localDateKey(start) + 'T12:00:00') - new Date(localDateKey(now) + 'T12:00:00')) / 86400000);
  if (days === 0) return `${start.getHours() >= 17 ? 'Tonight' : 'Today'} · ${time}`;
  if (days === 1) return `Tomorrow · ${time}`;
  if (days < 7)  return `${start.toLocaleDateString([], { weekday: 'long' })} · ${time}`;
  return `In ${days} days`;
}

/** Networks from a feed line like "Watch the game on ESPN / ABC / NFL NETWORK". */
function nflTvChannels(desc) {
  const line = (desc || '').match(/watch(?: the game)? on[:\s]+([^\n]+)/i);
  return line ? line[1].split(/\s*[\/,|]\s*/).map(s => s.trim()).filter(Boolean) : [];
}

/** Fill the details view's game-day card; returns whether the feed's own
    description is still worth showing (no TV line found in it). */
function renderMatchupCard(ev, m) {
  const card = document.getElementById('evtDetailsMatchup');
  card.innerHTML = '';
  card.style.setProperty('--away', m.away.primary);
  card.style.setProperty('--home', m.home.primary);

  const banner = document.createElement('div');
  banner.className = 'nfl-banner';
  const side = t => {
    const d = document.createElement('div');
    d.className = 'nfl-side';
    const city = document.createElement('div'); city.className = 'nfl-city'; city.textContent = t.city;
    const name = document.createElement('div'); name.className = 'nfl-name'; name.textContent = t.name;
    d.append(nflTeamMark(t), city, name);
    return d;
  };
  const sep = document.createElement('div');
  sep.className = 'nfl-sep';
  sep.textContent = m.sep === '@' ? 'AT' : 'VS';
  banner.append(side(m.away), sep, side(m.home));

  const kick = document.createElement('div');
  kick.className = 'nfl-kickoff';
  kick.textContent = nflKickoffLabel(ev);

  card.append(banner, kick);

  const tv = nflTvChannels(ev.description);
  if (tv.length) {
    const row = document.createElement('div');
    row.className = 'nfl-tv';
    row.textContent = '📺';
    tv.forEach(ch => {
      const chip = document.createElement('span');
      chip.className = 'nfl-tv-chip';
      chip.textContent = ch;
      row.appendChild(chip);
    });
    card.appendChild(row);
  }
  return !tv.length;
}

/** Read-only detail view for an event we can't write back to (an ICS feed,
 *  holidays, a local calendar). Shows what the pill has no room for — the
 *  broadcast network or streaming service a feed puts in DESCRIPTION, the
 *  venue, and any link — and says plainly that it can't be edited here.
 *  Unlike the editor this needs no Google token: ICS subs work without one. */
function openEventDetails(ev) {
  if (!ev || tvMode) return;   // TV mode is a passive display — no modals

  document.getElementById('evtDetailsTitle').textContent =
    (ev.holiday ? '🎉 ' : '') + (ev.summary || '(No title)');
  const matchup = nflMatchup(ev);
  const modalEl = document.querySelector('#eventDetailsModal .modal');
  modalEl.classList.toggle('is-matchup', !!matchup);
  const showDesc = matchup ? renderMatchupCard(ev, matchup) : true;
  if (!matchup) document.getElementById('evtDetailsMatchup').innerHTML = '';
  document.getElementById('evtDetailsWhen').textContent = _evtDetailsWhen(ev);

  const srcEl = document.getElementById('evtDetailsSource');
  srcEl.textContent = `🔒 ${calLabelFor(ev.calId)} · read-only, edit it where it's published`;
  if (ev.color) srcEl.style.borderLeftColor = ev.color;

  const whereEl = document.getElementById('evtDetailsWhere');
  if (ev.location) { whereEl.textContent = `📍 ${ev.location}`; whereEl.style.display = ''; }
  else whereEl.style.display = 'none';

  // textContent, not innerHTML: a feed's description is someone else's text.
  const descEl = document.getElementById('evtDetailsDesc');
  if (ev.description && showDesc) { descEl.textContent = ev.description; descEl.style.display = ''; }
  else descEl.style.display = 'none';

  // Only ever link http(s) — a feed could carry any scheme, javascript: included.
  const linkEl = document.getElementById('evtDetailsLink');
  if (/^https?:\/\//i.test(ev.url || '')) { linkEl.href = ev.url; linkEl.style.display = ''; }
  else { linkEl.removeAttribute('href'); linkEl.style.display = 'none'; }

  document.getElementById('eventDetailsModal').style.display = 'flex';
  trapFocus(document.querySelector('#eventDetailsModal .modal'), null, closeEventDetails);
}

function closeEventDetails() {
  document.getElementById('eventDetailsModal').style.display = 'none';
  releaseFocusTrap();
}

function toggleEvtEdAllDay() {
  const isAllDay = document.getElementById('evtEdAllDay').checked;
  document.getElementById('evtEdTimeSection').style.display = isAllDay ? 'none' : '';
  document.getElementById('evtEdEndDateSection').style.display = isAllDay ? '' : 'none';
  if (isAllDay) {
    const startVal = document.getElementById('evtEdDate').value;
    const endInput = document.getElementById('evtEdEndDate');
    if (!endInput.value || endInput.value < startVal) endInput.value = startVal;
  }
}

// Show/hide the "View on map" / "Directions" links based on the location field.
// Plain maps.google.com URLs — no API key needed.
function updateEvtEdMapLink() {
  const loc  = document.getElementById('evtEdLocation').value.trim();
  const view = document.getElementById('evtEdMapView');
  const dir  = document.getElementById('evtEdMapDir');
  if (!loc) { view.style.display = dir.style.display = 'none'; return; }
  const q = encodeURIComponent(loc);
  view.href = `https://www.google.com/maps/search/?api=1&query=${q}`;
  dir.href  = `https://www.google.com/maps/dir/?api=1&destination=${q}`;
  view.style.display = dir.style.display = 'inline';
}

// Inline pin-map for the event location. Keyless: Leaflet (already loaded for
// the weather radar) + Nominatim geocoding + OSM tiles. Debounced and cached to
// stay within Nominatim's light-use policy.
// ponytail: Nominatim keyless geocoder — fine for occasional family events; if
// this ever gets hammered, swap to a keyed geocoder or cache lat/lng on the event.
let _evtEdMap = null, _evtEdMarker = null, _evtEdGeoTimer = null, _evtEdGeoSeq = 0;
const _evtEdGeoCache = {};

function geocodeEvtEdLocation() {
  clearTimeout(_evtEdGeoTimer);
  const loc   = document.getElementById('evtEdLocation').value.trim();
  const mapEl = document.getElementById('evtEdMap');
  if (!loc) { mapEl.style.display = 'none'; return; }
  if (_evtEdGeoCache[loc]) { showEvtEdMap(_evtEdGeoCache[loc]); return; }
  const seq = ++_evtEdGeoSeq;
  _evtEdGeoTimer = setTimeout(async () => {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(loc)}`,
                            { headers: { Accept: 'application/json' } });
      const j = await r.json();
      if (seq !== _evtEdGeoSeq) return;                 // a newer edit superseded this
      if (!Array.isArray(j) || !j.length) { mapEl.style.display = 'none'; return; }
      const pt = { lat: parseFloat(j[0].lat), lng: parseFloat(j[0].lon) };
      _evtEdGeoCache[loc] = pt;
      showEvtEdMap(pt);
    } catch { mapEl.style.display = 'none'; }
  }, 600);
}

function showEvtEdMap({ lat, lng }) {
  const mapEl = document.getElementById('evtEdMap');
  mapEl.style.display = 'block';
  if (!_evtEdMap) {
    _evtEdMap = L.map(mapEl, { zoomControl: false, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
                { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(_evtEdMap);
  }
  _evtEdMap.setView([lat, lng], 15);
  if (_evtEdMarker) _evtEdMarker.setLatLng([lat, lng]);
  else _evtEdMarker = L.marker([lat, lng]).addTo(_evtEdMap);
  // Container was display:none until now — Leaflet needs a resize once visible.
  setTimeout(() => _evtEdMap.invalidateSize(), 60);
}

// When Start Time is moved to at/after End Time, push End to one hour later
// (clamped within the same day). Mirrors Google Calendar. Timed events only.
function autoAdvanceEvtEnd() {
  const startEl = document.getElementById('evtEdStart');
  const endEl   = document.getElementById('evtEdEnd');
  if (!startEl.value) return;
  if (endEl.value && endEl.value > startEl.value) return;   // valid range — leave it
  const [h, m] = startEl.value.split(':').map(Number);
  const end = Math.min(h * 60 + m + 60, 23 * 60 + 59);       // +1h, clamp to 23:59
  setEvtEdTime('evtEdEnd', `${String(Math.floor(end / 60)).padStart(2,'0')}:${String(end % 60).padStart(2,'0')}`);
}

// Start/End time are <select>s of 15-minute steps rather than <input
// type=time>: iOS and Android's native time pickers ignore `step`, so the
// minute wheel always offered all 60 minutes. Values stay "HH:MM" so every
// reader of .value is unchanged.
function fillEvtEdTimeOptions(sel) {
  const fmt = { hour: 'numeric', minute: '2-digit' };
  for (let m = 0; m < 24 * 60; m += 15) {
    const v = `${String(Math.floor(m / 60)).padStart(2,'0')}:${String(m % 60).padStart(2,'0')}`;
    sel.add(new Option(new Date(2000, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString([], fmt), v));
  }
}

/** Set a time select, adding an option in order when the value is off the
 *  15-minute grid (an existing event at 9:10, or the 23:59 end clamp) so it
 *  shows as-is instead of the select silently going blank. */
function setEvtEdTime(id, hhmm) {
  const sel = document.getElementById(id);
  if (!sel.options.length) fillEvtEdTimeOptions(sel);
  // Drop a previous off-grid option so they don't pile up across sessions
  [...sel.options].forEach(o => { if (o.dataset.offGrid && o.value !== hhmm) o.remove(); });
  if (hhmm && ![...sel.options].some(o => o.value === hhmm)) {
    const [h, m] = hhmm.split(':').map(Number);
    const opt = new Option(new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), hhmm);
    opt.dataset.offGrid = '1';
    sel.add(opt, [...sel.options].find(o => o.value > hhmm) || null);
  }
  sel.value = hhmm;
}

function evtEdStatus(msg, isError) {
  const el = document.getElementById('evtEdStatus');
  el.textContent = msg;
  el.style.color = isError ? 'var(--red)' : 'var(--muted)';
  el.style.display = 'block';
}

async function saveCalEvent() {
  const title = document.getElementById('evtEdTitle').value.trim();
  if (!title) { evtEdStatus('Please enter a title.', true); return; }

  const date    = document.getElementById('evtEdDate').value;
  if (!date) { evtEdStatus('Please choose a date.', true); return; }
  const isAllDay = document.getElementById('evtEdAllDay').checked;
  const startT  = document.getElementById('evtEdStart').value;
  const endT    = document.getElementById('evtEdEnd').value;
  const desc    = document.getElementById('evtEdDesc').value.trim();
  const location = document.getElementById('evtEdLocation').value.trim();

  const selectedCalBtn = document.getElementById('evtEdCalSelect').querySelector('.selected');
  if (!selectedCalBtn) { evtEdStatus('Please select a calendar.', true); return; }
  const calId = selectedCalBtn.dataset.calId;

  let start, end;
  if (isAllDay) {
    start = { date };
    // End date input is inclusive; Google Calendar end.date is exclusive
    const endDateVal = document.getElementById('evtEdEndDate').value;
    const lastDay = (endDateVal && endDateVal >= date) ? endDateVal : date;
    const exclusiveEnd = new Date(lastDay + 'T00:00:00');
    exclusiveEnd.setDate(exclusiveEnd.getDate() + 1);
    end = { date: localDateKey(exclusiveEnd) };
  } else {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    start = { dateTime: `${date}T${startT || '09:00'}:00`, timeZone: tz };
    end   = { dateTime: `${date}T${endT   || '10:00'}:00`, timeZone: tz };
  }

  const selectedMembers = Array.from(
    document.querySelectorAll('#evtEdMembers .evt-member-chip.selected')
  ).map(c => c.dataset.memberName);

  // The Repeat select is hidden (and meaningless) when editing an instance of
  // an existing series — never attach a recurrence rule in that case
  const ends = {
    mode:     document.getElementById('evtEdEndsMode').value,
    count:    parseInt(document.getElementById('evtEdEndsCount').value, 10),
    until:    document.getElementById('evtEdEndsUntil').value,
    isAllDay,
  };
  const rrule = evtEditing?.recurringEventId
    ? null
    : buildRRule(document.getElementById('evtEdRepeat').value, date, ends);

  // For recurring event instances, respect the user's scope choice
  const editScope  = document.querySelector('.evt-scope-btn.selected')?.dataset.scope || 'this';
  const seriesEdit = editScope === 'all' && !!evtEditing?.recurringEventId;

  const body = {
    summary: title, description: desc, location,
    extendedProperties: { private: { fhMembers: selectedMembers.join(',') } },
  };
  // Editing "All events": PATCHing the master with this instance's start/end
  // would re-anchor the whole series to this date — only send dates for
  // single events / single instances
  if (!seriesEdit) { body.start = start; body.end = end; }
  if (rrule) body.recurrence = [rrule];
  evtEdStatus('Saving…', false);

  try {
    if (evtEditing?.eventId) {
      // PATCH existing event (or its series when scope === 'all')
      const targetId = seriesEdit ? evtEditing.recurringEventId : evtEditing.eventId;
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(targetId)}`;
      const r = await calFetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        const err = await r.json();
        throw new Error(err.error?.message || r.statusText);
      }
    } else {
      // POST new event
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`;
      const r = await calFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        const err = await r.json();
        throw new Error(err.error?.message || r.statusText);
      }
    }
    closeEventEditor();
    loadAllCalendars(); // refresh cache + views
  } catch(e) {
    evtEdStatus('⚠️ ' + e.message, true);
  }
}

async function deleteCalEvent() {
  if (!evtEditing?.eventId) return;

  const deleteScope = document.querySelector('.evt-scope-btn.selected')?.dataset.scope || 'this';
  const deleteAll   = deleteScope === 'all' && !!evtEditing.recurringEventId;
  const confirmMsg  = deleteAll
    ? `Delete ALL events in the "${evtEditing.summary}" series?`
    : `Delete "${evtEditing.summary}"?`;
  if (!confirm(confirmMsg)) return;

  const selectedCalBtn = document.getElementById('evtEdCalSelect').querySelector('.selected');
  const calId = selectedCalBtn?.dataset.calId || evtEditing.calId;

  const targetId = deleteAll ? evtEditing.recurringEventId : evtEditing.eventId;

  evtEdStatus('Deleting…', false);
  try {
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(targetId)}`;
    const r = await calFetch(url, {
      method: 'DELETE',
    });
    if (!r.ok && r.status !== 204) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.error?.message || r.statusText);
    }
    closeEventEditor();
    loadAllCalendars();
  } catch(e) {
    evtEdStatus('⚠️ ' + e.message, true);
  }
}

// ── Calendar drag-and-drop rescheduling ──────────────────────
async function rescheduleEvent(ev, newDateKey) {
  if (!googleToken || !ev.eventId) return;
  const oldDateKey = ev.startDate || ev.startDT?.slice(0, 10);
  if (!oldDateKey || oldDateKey === newDateKey) return;
  if (newDateKey === localDateKey(new Date()) && eggCategories.ui) {
    showToast('⚡ Back to the future!', 2500);
  }

  const deltaDays = Math.round(
    (new Date(newDateKey + 'T00:00:00') - new Date(oldDateKey + 'T00:00:00')) / 86400000
  );
  const shiftDateStr = (str, delta) => {
    const d = new Date(str + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    return localDateKey(d);
  };
  const shiftDT = (isoStr, delta) => {
    const d = new Date(isoStr);
    d.setDate(d.getDate() + delta);
    return d.toISOString();
  };
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  let start, end;
  if (ev.allDay) {
    start = { date: shiftDateStr(ev.startDate, deltaDays) };
    // Google Calendar all-day end is exclusive (startDate + 1 for single-day events)
    const srcEnd = ev.endDate && ev.endDate !== ev.startDate
      ? ev.endDate
      : shiftDateStr(ev.startDate, 1);
    end = { date: shiftDateStr(srcEnd, deltaDays) };
  } else {
    start = { dateTime: shiftDT(ev.startDT, deltaDays), timeZone: tz };
    end   = { dateTime: shiftDT(ev.endDT,   deltaDays), timeZone: tz };
  }

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(ev.calId)}/events/${encodeURIComponent(ev.eventId)}`;
  try {
    const r = await calFetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start, end }),
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.error?.message || r.statusText);
    }
    loadAllCalendars();
  } catch(e) {
    alert('Could not reschedule: ' + e.message);
  }
}

// ── Year Card (sidebar 2-month view) ──────────────────────────
const _now = new Date();
let yearCardDate = new Date(_now.getFullYear(), _now.getMonth(), 1);

function changeYearCardMonth(delta) {
  yearCardDate = new Date(yearCardDate.getFullYear(), yearCardDate.getMonth() + delta, 1);
  renderYearCard();
  updateYearCardTodayBtn();
}

function resetYearCard() {
  const now = new Date();
  yearCardDate = new Date(now.getFullYear(), now.getMonth(), 1);
  renderYearCard();
  updateYearCardTodayBtn();
}

function updateYearCardTodayBtn() {
  const btn = document.getElementById('yearCardTodayBtn');
  if (!btn) return;
  const now = new Date();
  const isDefault = yearCardDate.getFullYear() === now.getFullYear()
                 && yearCardDate.getMonth()    === now.getMonth();
  btn.style.display = isDefault ? 'none' : '';
}

function renderYearCard() {
  const body  = document.getElementById('yearCardBody');
  if (!body) return;
  const today = new Date();
  body.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'year-card-grid';

  // Two months in the sidebar card; the whole year in the Panels drawer
  const months = panelsActive() ? 12 : 2;
  for (let offset = 0; offset < months; offset++) {
    const ref  = new Date(yearCardDate.getFullYear(), yearCardDate.getMonth() + offset, 1);
    const year = ref.getFullYear();
    const m    = ref.getMonth();
    const isCurrentMonth = year === today.getFullYear() && m === today.getMonth();

    const card = document.createElement('div');
    card.className = 'mini-card year-card-mini' + (isCurrentMonth ? ' current-month' : '');
    card.title = 'Jump to ' + ref.toLocaleDateString([], { month: 'long', year: 'numeric' });
    card.onclick = () => {
      calViewDate = new Date(year, m, 1);
      switchCalView('month');
      if (googleToken) loadAllCalendars();
      document.querySelector('.cal-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    // Month + year label
    const lbl = document.createElement('div');
    lbl.className = 'mini-month-label year-card-month-label';
    lbl.textContent = ref.toLocaleDateString([], { month: 'long', year: 'numeric' });
    if (isCurrentMonth) {
      const badge = document.createElement('span');
      badge.className = 'year-card-now-badge';
      badge.textContent = 'Now';
      lbl.appendChild(badge);
    }
    card.appendChild(lbl);

    // Mini grid
    const mg = document.createElement('div');
    mg.className = 'year-card-cal-grid';

    // DOW header row
    const dowRow = document.createElement('div');
    dowRow.className = 'year-card-dow-row';
    ['S','M','T','W','T','F','S'].forEach(d => {
      const dh = document.createElement('div');
      dh.className = 'mini-dow';
      dh.textContent = d;
      dowRow.appendChild(dh);
    });
    mg.appendChild(dowRow);

    const firstDay    = new Date(year, m, 1).getDay();
    const daysInMonth = new Date(year, m + 1, 0).getDate();
    const daysInPrev  = new Date(year, m, 0).getDate();
    const todayGridPos = isCurrentMonth ? firstDay + today.getDate() - 1 : -1;
    const todayWeekRow = todayGridPos >= 0 ? Math.floor(todayGridPos / 7) : -1;

    // Build flat list of all day cells/wraps
    const cells = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const cell = document.createElement('div');
      cell.className = 'mini-day year-card-day';
      cell.textContent = daysInPrev - i;
      cells.push(cell);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const isToday = isCurrentMonth && d === today.getDate();
      const dateKey = `${year}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const dots    = getEventDotsForDate(dateKey);

      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center';

      const cell = document.createElement('div');
      cell.className = 'mini-day year-card-day in-month' + (isToday ? ' today' : '');
      cell.textContent = d;
      wrap.appendChild(cell);

      if (dots.length) {
        const dotRow = document.createElement('div');
        dotRow.className = 'mini-dots';
        dots.slice(0, 3).forEach(color => {
          const dot = document.createElement('div');
          dot.className = 'mini-dot';
          dot.style.background = color;
          dotRow.appendChild(dot);
        });
        wrap.appendChild(dotRow);
      }

      cells.push(wrap);
    }

    const total    = firstDay + daysInMonth;
    const trailing = total % 7 === 0 ? 0 : 7 - (total % 7);
    for (let d = 1; d <= trailing; d++) {
      const cell = document.createElement('div');
      cell.className = 'mini-day year-card-day';
      cell.textContent = d;
      cells.push(cell);
    }

    // Group cells into week rows
    for (let r = 0; r < cells.length; r += 7) {
      const weekRow = document.createElement('div');
      const isTodayWeek = todayWeekRow >= 0 && r / 7 === todayWeekRow;
      weekRow.className = 'year-card-week-row' + (isTodayWeek ? ' today-week' : '');
      for (let c = r; c < r + 7 && c < cells.length; c++) {
        weekRow.appendChild(cells[c]);
      }
      mg.appendChild(weekRow);
    }

    card.appendChild(mg);
    grid.appendChild(card);
  }

  body.appendChild(grid);
  updateYearCardTodayBtn();
}

// ── 6-month strip ─────────────────────────────────────────────
// Default: start from the current month
let stripStart = new Date(_now.getFullYear(), _now.getMonth(), 1);

function changeStripMonth(delta) {
  stripStart = new Date(stripStart.getFullYear(), stripStart.getMonth() + delta, 1);
  renderYearStrip();
}

function resetStripToToday() {
  const now = new Date();
  stripStart = new Date(now.getFullYear(), now.getMonth(), 1);
  renderYearStrip();
}

function updateStripTodayBtn() {
  const btn = document.getElementById('stripTodayBtn');
  if (!btn) return;
  const now = new Date();
  const isDefault = stripStart.getFullYear() === now.getFullYear()
                 && stripStart.getMonth()    === now.getMonth();
  btn.style.opacity       = isDefault ? '0'    : '1';
  btn.style.pointerEvents = isDefault ? 'none' : 'auto';
}

function renderYearStrip() {
  // Also refresh the sidebar year card whenever the strip updates
  renderYearCard();

  const grid  = document.getElementById('miniGrid');
  const today = new Date();
  grid.innerHTML = '';

  const numMonths = isMobile ? 3 : 6;

  // Range label  e.g. "Jun 2026 – Nov 2026"
  const endDate = new Date(stripStart.getFullYear(), stripStart.getMonth() + numMonths - 1, 1);
  document.getElementById('stripRangeLabel').textContent =
    stripStart.toLocaleDateString([], { month: 'short', year: 'numeric' }) + ' – ' +
    endDate.toLocaleDateString([], { month: 'short', year: 'numeric' });

  for (let offset = 0; offset < numMonths; offset++) {
    const yr = stripStart.getFullYear();
    const mo = stripStart.getMonth() + offset;
    // normalise (handles year rollover)
    const ref = new Date(yr, mo, 1);
    const year = ref.getFullYear();
    const m    = ref.getMonth();

    const isCurrentMonth = year === today.getFullYear() && m === today.getMonth();

    const card = document.createElement('div');
    card.className = 'mini-card' + (isCurrentMonth ? ' current-month' : '');
    card.title = 'Jump to ' + ref.toLocaleDateString([], { month: 'long', year: 'numeric' });
    card.onclick = () => {
      calViewDate = new Date(year, m, 1);
      switchCalView('month');
      if (googleToken) loadAllCalendars();
      document.querySelector('.cal-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    // Month + year label
    const lbl = document.createElement('div');
    lbl.className = 'mini-month-label';
    // Four-digit year: "Nov 26" read as the 26th of November
    lbl.textContent = ref.toLocaleDateString([], { month: 'short', year: 'numeric' });
    card.appendChild(lbl);

    // Mini grid
    const mg = document.createElement('div');
    mg.className = 'mini-cal-grid';

    ['S','M','T','W','T','F','S'].forEach(d => {
      const dh = document.createElement('div');
      dh.className = 'mini-dow';
      dh.textContent = d;
      mg.appendChild(dh);
    });

    const firstDay    = new Date(year, m, 1).getDay();
    const daysInMonth = new Date(year, m + 1, 0).getDate();
    const daysInPrev  = new Date(year, m, 0).getDate();

    // Prev-month filler
    for (let i = firstDay - 1; i >= 0; i--) {
      const cell = document.createElement('div');
      cell.className = 'mini-day';
      cell.textContent = daysInPrev - i;
      mg.appendChild(cell);
    }

    // Days in month
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday = year === today.getFullYear() && m === today.getMonth() && d === today.getDate();
      const dateKey = `${year}-${String(m + 1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const dots    = getEventDotsForDate(dateKey);

      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center';

      const cell = document.createElement('div');
      cell.className = 'mini-day in-month' + (isToday ? ' today' : '');
      cell.textContent = d;
      wrap.appendChild(cell);

      if (dots.length) {
        const dotRow = document.createElement('div');
        dotRow.className = 'mini-dots';
        dots.slice(0, 3).forEach(color => {
          const dot = document.createElement('div');
          dot.className = 'mini-dot';
          dot.style.background = color;
          dotRow.appendChild(dot);
        });
        wrap.appendChild(dotRow);
      }

      mg.appendChild(wrap);
    }

    // Next-month filler
    const total    = firstDay + daysInMonth;
    const trailing = total % 7 === 0 ? 0 : 7 - (total % 7);
    for (let d = 1; d <= trailing; d++) {
      const cell = document.createElement('div');
      cell.className = 'mini-day';
      cell.textContent = d;
      mg.appendChild(cell);
    }

    // Band behind the current week: tag its seven cells (the grid is flat, so
    // there's no row element to style), rounding the band's two ends.
    if (isCurrentMonth) {
      const days = [...mg.children].slice(7);   // skip the S M T W T F S header
      const row  = Math.floor((firstDay + today.getDate() - 1) / 7);
      days.slice(row * 7, row * 7 + 7).forEach((el, col) => {
        el.classList.add('mini-week-today');
        if (col === 0) el.classList.add('wk-start');
        if (col === 6) el.classList.add('wk-end');
      });
    }

    card.appendChild(mg);
    grid.appendChild(card);
  }
  updateStripTodayBtn();
}

// Return an array of event colors for a given date key, respecting disabled calendars
function getEventDotsForDate(dateKey) {
  const colors = [];
  Object.entries(calEventCache).forEach(([calId, byDate]) => {
    if (disabledCals.has(calId)) return;
    const evts = byDate[dateKey] || [];
    evts.forEach(ev => { if (colors.length < 3) colors.push(ev.color); });
  });
  return colors;
}

// ── Weather ────────────────────────────────────────────────────
const WX_ICONS = {
  Thunderstorm:'⛈', Drizzle:'🌦', Rain:'🌧', Snow:'❄️',
  Clear:'☀️', Clouds:'☁️', Mist:'🌫', Fog:'🌫', Haze:'🌫',
  Smoke:'🌫', Dust:'🌬', Sand:'🌬', Ash:'🌋', Squall:'💨', Tornado:'🌪'
};
// The icon for a condition, with a moon for a clear night (Open-Meteo's
// is_day). Daily outlook icons have no time of day, so they stay as-is.
function wxIcon(cond, night) {
  if (night && cond === 'Clear') return '🌙';
  return WX_ICONS[cond] || '🌡';
}

// ── Weather: multi-location ──────────────────────────────────────

// Called from the widget's first-time setup form
async function fetchWeather() {
  const city = document.getElementById('cityInput').value.trim();
  if (!city) return;
  if (!weatherLocations.includes(city)) {
    weatherLocations.push(city);
    saveWeatherLocations();
  }
  weatherLocIdx = weatherLocations.indexOf(city);
  await showWeatherLocation(weatherLocIdx);
}

// Detect location via browser geolocation + keyless reverse geocode (BigDataCloud)
async function fetchWeatherByGeolocation() {
  if (!navigator.geolocation) {
    showWxError('Geolocation is not supported by your browser.');
    return;
  }
  const btn = document.getElementById('geoLocBtn');
  if (btn) { btn.innerHTML = icon('hourglass'); btn.disabled = true; }

  const restore = () => { if (btn) { btn.innerHTML = icon('locate-fixed'); btn.disabled = false; } };

  navigator.geolocation.getCurrentPosition(
    async ({ coords: { latitude: lat, longitude: lon } }) => {
      try {
        const r = await fetch(`${REVERSE_GEOCODE_BASE}?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
        const d = await r.json();
        const cityName = d.city || d.locality || d.principalSubdivision;
        if (!cityName) { showWxError('Could not resolve your location to a city.'); restore(); return; }

        // Build a readable city label: "City, ST" (US) or "City, Region/Country"
        const region = (d.countryCode === 'US' && d.principalSubdivisionCode)
          ? d.principalSubdivisionCode.replace(/^US-/, '')
          : (d.principalSubdivision || d.countryCode || '');
        const city = cityName + (region ? `, ${region}` : '');

        if (!weatherLocations.includes(city)) {
          weatherLocations.push(city);
          saveWeatherLocations();
        }
        weatherLocIdx = weatherLocations.indexOf(city);
        restore();
        await showWeatherLocation(weatherLocIdx);
      } catch (e) {
        showWxError('Location lookup failed: ' + e.message);
        restore();
      }
    },
    err => {
      const msgs = {
        1: 'Location permission denied. Allow location access in your browser settings.',
        2: 'Location unavailable.',
        3: 'Location request timed out.',
      };
      showWxError(msgs[err.code] || 'Geolocation error.');
      restore();
    },
    { timeout: 10000 }
  );
}

// Navigate
function prevWeatherLocation() {
  weatherLocIdx = (weatherLocIdx - 1 + weatherLocations.length) % weatherLocations.length;
  showWeatherLocation(weatherLocIdx);
}
function nextWeatherLocation() {
  weatherLocIdx = (weatherLocIdx + 1) % weatherLocations.length;
  showWeatherLocation(weatherLocIdx);
}

// Persist
function saveWeatherLocations() {
  saveFsSetting('weatherLocations', 'fh_wlocations', weatherLocations);
  // Keep legacy key in sync with first location for any old code paths
  if (weatherLocations.length) localStorage.setItem('fh_wcity', weatherLocations[0]);
}

// Show data for one location (by index). Uses cache when fresh.
async function showWeatherLocation(idx) {
  if (!weatherLocations.length) {
    document.getElementById('weatherSetup').style.display = '';
    document.getElementById('weatherDisplay').style.display = 'none';
    return;
  }
  weatherLocIdx = Math.max(0, Math.min(idx, weatherLocations.length - 1));
  const city = weatherLocations[weatherLocIdx];

  destroyRadarMap();   // reset map so it re-centers on the new location

  // Update nav dots
  renderWeatherNav();

  // Cache hit?
  const cacheKey = city.toLowerCase().trim();
  const cached = weatherCache[cacheKey];
  if (cached && (Date.now() - cached.ts) < WX_CACHE_TTL) {
    renderWeatherData(cached.data);
    return;
  }

  await loadWeatherByCity(city);
}

// Render the prev/next nav and dot indicators
function renderWeatherNav() {
  const dotsEl = document.getElementById('wxLocDots');
  const prevBtn = document.getElementById('wxLocPrev');
  const nextBtn = document.getElementById('wxLocNext');
  if (!dotsEl) return;
  const n = weatherLocations.length;
  const multi = n > 1;
  if (prevBtn) prevBtn.style.display = multi ? '' : 'none';
  if (nextBtn) nextBtn.style.display = multi ? '' : 'none';
  dotsEl.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const dot = document.createElement('button');
    dot.className = 'wx-loc-dot' + (i === weatherLocIdx ? ' active' : '');
    dot.title = weatherLocations[i];
    dot.onclick = () => showWeatherLocation(i);
    dotsEl.appendChild(dot);
  }
}

/** Active severe-weather alerts from the U.S. National Weather Service (free, keyless,
 *  US-only). Returns [{ event, headline, severity, ends }]; [] on any failure or non-US
 *  point. ends is an ISO time or null; NWS sometimes leaves it out, so expires stands in. */
async function fetchNwsAlerts(lat, lon) {
  try {
    const r = await fetch(`https://api.weather.gov/alerts/active?point=${lat},${lon}`,
      { headers: { Accept: 'application/geo+json' } });
    if (!r.ok) return [];
    const d = await r.json();
    const order = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3, Unknown: 4 };
    return (d.features || [])
      .filter(f => (f.properties?.status || 'Actual') === 'Actual')   // drop Test/Exercise
      .map(f => ({
        event:    f.properties?.event    || 'Weather Alert',
        headline: f.properties?.headline || '',
        severity: f.properties?.severity || 'Unknown',
        ends:     f.properties?.ends || f.properties?.expires || null,
      }))
      .sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9));
  } catch { return []; }
}

async function loadWeatherByCity(city, { quiet = false } = {}) {
  try {
    // 1) Resolve the city name to coordinates (keyless Open-Meteo geocoder).
    const place = await geocodeCity(city);
    if (!place) {
      if (quiet) return;   // background refresh: keep the last good card on screen
      showWxError(`Couldn't find “${city}”. Try “City, ST” or “City, Country”.`, city);
      return;
    }
    const lat = place.latitude, lon = place.longitude;

    // 2) Kick off the independent, never-throwing side requests:
    //    NWS severe-weather alerts (US only) + US air quality.
    const alertsP = fetchNwsAlerts(lat, lon);   // [] on failure / non-US
    const aqiP = fetch(`${OM_AIRQUALITY_BASE}?latitude=${lat}&longitude=${lon}&current=us_aqi`)
      .then(r => r.json()).catch(() => null);

    // 3) Main forecast (current + hourly + daily) in imperial units.
    const fParams = new URLSearchParams({
      latitude:  lat,
      longitude: lon,
      current:   'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover,precipitation,snowfall,is_day',
      hourly:    'temperature_2m,weather_code,precipitation_probability,visibility,is_day',
      daily:     'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset',
      temperature_unit:   'fahrenheit',
      wind_speed_unit:    'mph',
      precipitation_unit: 'inch',
      timezone:           'auto',
      forecast_days:      '7',
    });
    const fc = await (await fetch(`${OM_FORECAST_BASE}?${fParams}`)).json();
    if (!fc || !fc.current || !fc.hourly || !fc.daily) {
      showWxError('Could not load weather right now — please try again.', city);
      return;
    }

    const off    = fc.utc_offset_seconds ?? 0;
    const cur    = fc.current;
    const Hh     = fc.hourly;
    const Dd     = fc.daily;
    const nowSec = Date.now() / 1000;

    // Hourly timestamps as real UTC epochs, and the index of the next hour.
    const hEpoch = Hh.time.map(t => omEpoch(t, off));
    let startIdx = hEpoch.findIndex(e => e >= nowSec);
    if (startIdx < 0) startIdx = 0;

    // ── Today's hi/lo + first meaningful rain time (from daily[0] + hourly) ──
    const todayStr     = (Dd.time[0] || '').slice(0, 10);
    const todayHi      = Math.round(Dd.temperature_2m_max[0]);
    const todayLo      = Math.round(Dd.temperature_2m_min[0]);
    const todayRainPct = Math.round(Dd.precipitation_probability_max?.[0] ?? 0);
    let rainStartTime  = null;
    for (let i = 0; i < Hh.time.length; i++) {
      if (!Hh.time[i].startsWith(todayStr)) continue;
      const pop = Math.round(Hh.precipitation_probability[i] ?? 0);
      if (pop >= 30 && hEpoch[i] >= nowSec && !rainStartTime) {
        rainStartTime = new Date(hEpoch[i] * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      }
    }

    // ── 5-day outlook (skip today) — same [date, {hi,lo,pop,icon}] shape ──
    const days = [];
    for (let i = 1; i < Dd.time.length && days.length < 5; i++) {
      days.push([Dd.time[i], {
        hi:   Math.round(Dd.temperature_2m_max[i]),
        lo:   Math.round(Dd.temperature_2m_min[i]),
        pop:  Math.round(Dd.precipitation_probability_max?.[i] ?? 0),
        icon: wmoToCondition(Dd.weather_code[i]),
      }]);
    }

    // ── Hourly strip: "Now" + next 4 at 3-hour spacing ──
    const hours = [{
      time: 'Now',
      icon: wmoToCondition(cur.weather_code),
      night: cur.is_day === 0,
      temp: Math.round(cur.temperature_2m),
      pop:  Math.round(Hh.precipitation_probability[startIdx] ?? 0),
    }];
    for (let step = 3; hours.length < 5; step += 3) {
      const i = startIdx + step;
      if (i >= Hh.time.length) break;
      hours.push({
        time: new Date(hEpoch[i] * 1000).toLocaleTimeString([], { hour: 'numeric' }),
        icon: wmoToCondition(Hh.weather_code[i]),
        night: Hh.is_day?.[i] === 0,
        temp: Math.round(Hh.temperature_2m[i]),
        pop:  Math.round(Hh.precipitation_probability[i] ?? 0),
      });
    }

    // ── Temp curve: current + up to 15 slots at 3-hour spacing (~48h) ──
    const tempSlots = [{ dt: Math.round(nowSec), temp: Math.round(cur.temperature_2m), pop: 0 }];
    for (let step = 3; tempSlots.length < 16; step += 3) {
      const i = startIdx + step;
      if (i >= Hh.time.length) break;
      tempSlots.push({
        dt:   hEpoch[i],
        temp: Math.round(Hh.temperature_2m[i]),
        pop:  Math.round(Hh.precipitation_probability[i] ?? 0),
      });
    }

    // ── Visibility (metres at the current hour) → miles ──
    const visM = Hh.visibility?.[startIdx];
    const visibility = visM != null ? Math.round(visM / 1609.34 * 10) / 10 : null;

    // ── Wind direction: degrees → compass label ──
    const windDeg  = cur.wind_direction_10m ?? null;
    const windDirs = ['N','NE','E','SE','S','SW','W','NW'];
    const windDir  = windDeg != null ? windDirs[Math.round(windDeg / 45) % 8] : '';

    // ── Air quality (US AQI → bucket + label) ──
    const aqiD = await aqiP;
    const { bucket: aqi, label: aqiLabel } = usAqiToBucket(aqiD?.current?.us_aqi ?? null);

    // ── Sunrise / sunset — format the location-local ISO directly ──
    const fmtLocal = iso => {
      if (!iso) return null;
      let h = parseInt(iso.slice(11, 13), 10);
      const m  = iso.slice(14, 16);
      const ap = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      return `${h}:${m} ${ap}`;
    };
    const srISO = Dd.sunrise?.[0] || null;
    const ssISO = Dd.sunset?.[0]  || null;

    // ── Location label: "City, Region" ──
    const region = place.admin1 || place.country || '';
    const label  = place.name + (region ? `, ${region}` : '');

    const data = {
      label,
      lat, lon,
      icon:          wmoToCondition(cur.weather_code),
      night:         cur.is_day === 0,   // Open-Meteo's is_day: a clear night shows a moon
      temp:          Math.round(cur.temperature_2m),
      feels:         cur.apparent_temperature != null ? Math.round(cur.apparent_temperature) : null,
      desc:          wmoDescription(cur.weather_code),
      hi:            todayHi,
      lo:            todayLo,
      rain:          todayRainPct,
      rainStartTime: (todayRainPct >= 30 && rainStartTime) ? rainStartTime : null,
      humidity:      cur.relative_humidity_2m ?? null,
      windSpeed:     cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : null,
      windDeg,
      windDir,
      cloud:         cur.cloud_cover ?? null,     // %, for the pond screensaver
      precipIn:      cur.precipitation ?? null,   // inches (precipitation_unit)
      snowIn:        cur.snowfall ?? null,        // inches
      visibility,
      days,
      hours,
      tempSlots,
      sunrise:       fmtLocal(srISO),
      sunset:        fmtLocal(ssISO),
      sunriseTs:     srISO ? omEpoch(srISO, off) : null,   // real epoch seconds (sun-path arc)
      sunsetTs:      ssISO ? omEpoch(ssISO, off) : null,
      tzOffset:      off,                                  // location's UTC offset in seconds
      aqi,
      aqiLabel,
      alerts:        await alertsP,   // real NWS severe-weather alerts (US); [] elsewhere
    };

    weatherCache[city.toLowerCase().trim()] = { ts: Date.now(), data };
    if (city === weatherLocations[0]) rememberSunTimes(data.sunriseTs, data.sunsetTs);
    renderWeatherData(data);

  } catch(e) {
    console.error(e);
    if (quiet) return;   // background refresh: keep the last good card on screen
    showWxError('Could not load weather right now — please try again.');
  }
}

function showWxError(msg, badCity) {
  const errEl = document.getElementById('wxCityError');
  const setup  = document.getElementById('weatherSetup');
  const display = document.getElementById('weatherDisplay');
  if (setup)   setup.style.display   = '';
  if (display) display.style.display = 'none';
  if (errEl) {
    errEl.textContent = msg;
    errEl.style.display = 'block';
  }
  if (badCity) {
    const input = document.getElementById('cityInput');
    if (input) input.value = badCity;
  }
}

let lastWxData = null; // most recent weather payload — reused by the screensaver overlay

function renderWeatherData(data) {
  lastWxData = data;
  const pond = document.getElementById('saverPond');
  if (pond) applySaverPondWeather(pond);
  // Animated icon
  const iconEl = document.getElementById('wIcon');
  const wrapEl = document.getElementById('wIconWrap');
  iconEl.textContent = wxIcon(data.icon, data.night);
  const animClass = { Clear:'wx-anim-sunny', Rain:'wx-anim-rain', Drizzle:'wx-anim-rain',
                      Thunderstorm:'wx-anim-storm', Snow:'wx-anim-snow', Clouds:'wx-anim-clouds',
                      Mist:'wx-anim-clouds', Fog:'wx-anim-clouds', Haze:'wx-anim-clouds' };
  // the turning-sun animation doesn't suit the moon
  wrapEl.className = 'wx-icon-wrap ' + (data.night && data.icon === 'Clear' ? '' : (animClass[data.icon] || ''));

  const tempEl = document.getElementById('wTemp');
  tempEl.textContent = data.temp + '°F';
  tempEl.dataset.tempF = data.temp;
  // Easter egg: triple-click toggles °F ↔ °C
  if (!tempEl._tripleClickSetup) {
    tempEl._tripleClickSetup = true;
    tempEl.style.cursor = 'default';
    let _tClicks = 0, _tTimer = null;
    tempEl.addEventListener('click', () => {
      if (!eggCategories.weather) return;
      _tClicks++;
      clearTimeout(_tTimer);
      _tTimer = setTimeout(() => { _tClicks = 0; }, 500);
      if (_tClicks >= 3) {
        _tClicks = 0;
        const f = parseFloat(tempEl.dataset.tempF);
        if (tempEl._showingC) {
          tempEl.textContent = f + '°F';
          tempEl._showingC = false;
        } else {
          const c = Math.round((f - 32) * 5 / 9);
          tempEl.textContent = c + '°C';
          tempEl._showingC = true;
          showToast('🌡 Fine. Here\'s your Celsius.', 1800);
        }
      }
    });
  }
  if (tempEl._showingC) {
    const c = Math.round((data.temp - 32) * 5 / 9);
    tempEl.textContent = c + '°C';
  }
  // Easter egg: perfect weather / heatwave
  tempEl.classList.remove('wx-perfect');
  if (eggCategories.weather) {
    if (data.temp === 72) {
      tempEl.classList.add('wx-perfect');
      setTimeout(() => tempEl.classList.remove('wx-perfect'), 5000);
    }
    if (data.temp >= 100) triggerHeatwave();
  }
  const feelsEl = document.getElementById('wFeels');
  feelsEl.textContent = data.feels != null ? `Feels ${data.feels}°` : '';
  document.getElementById('wDesc').textContent  = data.desc;
  document.getElementById('weatherCity').textContent = '📍 ' + data.label;

  // Detail pills: compass rose only (humidity/wind/visibility moved to ticker)
  const detailsEl = document.getElementById('wDetails');
  detailsEl.innerHTML = '';

  // Activity tags
  const actEl = document.getElementById('wActivityTags');
  if (!wxActivityEnabled) {
    actEl.innerHTML = '';
    actEl.style.display = 'none';
  } else {
    actEl.style.display = '';
    const tags  = [];
    const temp  = data.temp, rain = data.rain, wind = data.windSpeed ?? 0, icon = data.icon;
    if (rain >= 60)                           tags.push({ e:'☂️',  label:'Bring umbrella' });
    if (rain < 20 && temp >= 60 && temp < 85 && wind < 20) tags.push({ e:'🚴', label:'Great for a bike ride' });
    if (rain < 30 && temp >= 55 && wind < 25) tags.push({ e:'🌳', label:'Good for outdoors' });
    if (temp < 40)                            tags.push({ e:'🧥',  label:'Bundle up' });
    if (temp >= 85)                           tags.push({ e:'🥵',  label:'Stay cool & hydrate' });
    if (icon === 'Clear' && temp >= 65 && temp < 90) tags.push({ e:'😎', label:'Great beach/pool day' });
    if (wind >= 20)                           tags.push({ e:'💨',  label:'Windy — hold onto your hat' });
    if (icon === 'Snow')                      tags.push({ e:'⛄',  label:'Snow day!' });
    if (icon === 'Thunderstorm')              tags.push({ e:'⚡',  label:'Stay indoors' });
    actEl.innerHTML = tags.map(t =>
      `<span class="wx-activity-tag" title="${t.label}">${t.e} ${t.label}</span>`
    ).join('');
  }

  // Condition-based card tint
  const cardEl = document.getElementById('weatherCard');
  if (cardEl) {
    const tints = {
      Clear:'rgba(255,210,80,.06)', Rain:'rgba(80,140,255,.07)', Drizzle:'rgba(80,140,255,.05)',
      Thunderstorm:'rgba(120,80,200,.09)', Snow:'rgba(200,230,255,.07)',
      Clouds:'rgba(160,160,180,.05)', Mist:'rgba(160,160,180,.04)',
      Fog:'rgba(160,160,180,.04)', Haze:'rgba(160,160,180,.04)',
    };
    cardEl.style.setProperty('--wx-tint', tints[data.icon] || 'transparent');
  }
  setPanelArtWeather(data.icon);
  updateHeroCard();
  document.getElementById('wHigh').textContent  = data.hi + '°';
  document.getElementById('wLow').textContent   = data.lo + '°';
  document.getElementById('wRain').textContent  = data.rain + '%';
  const rainTimeEl = document.getElementById('wRainTime');
  if (data.rainStartTime) {
    document.getElementById('wRainStart').textContent = data.rainStartTime;
    rainTimeEl.style.display = '';
  } else {
    rainTimeEl.style.display = 'none';
  }

  // Toggle button state
  const btn5day   = document.getElementById('wxToggle5day');
  const btnHourly = document.getElementById('wxToggleHourly');
  const btnCurve  = document.getElementById('wxToggleCurve');
  const btnRadar  = document.getElementById('wxToggleRadar');
  if (btn5day)   btn5day.classList.toggle('active', weatherForecastMode === '5day');
  if (btnHourly) btnHourly.classList.toggle('active', weatherForecastMode === 'hourly');
  if (btnCurve)  btnCurve.classList.toggle('active',  weatherForecastMode === 'curve');
  if (btnRadar)  btnRadar.classList.toggle('active',  weatherForecastMode === 'radar');

  const fcastEl = document.getElementById('wForecast');
  fcastEl.innerHTML = '';

  // Radar map lives in its own persistent container — show/hide it here
  const radarEl = document.getElementById('wxRadarMap');
  if (radarEl) radarEl.style.display = 'none';

  if (weatherForecastMode === 'radar') {
    renderRadarMap(data);
  } else if (weatherForecastMode === 'curve' && data.tempSlots?.length) {
    fcastEl.appendChild(renderTempCurve(data.tempSlots));
  } else if (weatherForecastMode === 'hourly' && data.hours?.length) {
    const strip = document.createElement('div');
    strip.className = 'wx-hourly';
    data.hours.forEach(h => {
      const card = document.createElement('div');
      card.className = 'wx-hour';
      const timeEl = document.createElement('span');
      timeEl.className = 'wx-hour-time';
      timeEl.textContent = h.time;
      const iconEl = document.createElement('span');
      iconEl.className = 'wx-hour-icon';
      iconEl.textContent = wxIcon(h.icon, h.night);
      const tempEl = document.createElement('span');
      tempEl.className = 'wx-hour-temp';
      tempEl.textContent = h.temp + '°';
      // Precip bar
      const barWrap = document.createElement('div');
      barWrap.className = 'wx-hour-bar-wrap';
      barWrap.title = h.pop > 0 ? h.pop + '% chance of rain' : 'No precipitation';
      const bar = document.createElement('div');
      bar.className = 'wx-hour-bar';
      bar.style.height = h.pop + '%';
      barWrap.appendChild(bar);
      card.appendChild(timeEl);
      card.appendChild(iconEl);
      card.appendChild(tempEl);
      card.appendChild(barWrap);
      strip.appendChild(card);
    });
    fcastEl.appendChild(strip);
  } else {
    const days = data.days;
    const allHi  = days.map(([,d]) => d.hi);
    const absMax = Math.max(...allHi);
    const absMin = Math.min(...days.map(([,d]) => d.lo));
    days.forEach(([date, d]) => {
      const dayName = new Date(date + 'T12:00:00').toLocaleDateString([], { weekday: 'short' });
      const barPct  = absMax > absMin ? Math.round(((d.hi - absMin) / (absMax - absMin)) * 100) : 50;
      const row = document.createElement('div');
      row.className = 'wx-day';
      row.innerHTML = `
        <span class="wx-day-name">${dayName}</span>
        <span class="wx-day-icon">${WX_ICONS[d.icon] || '🌡'}</span>
        <div class="wx-day-bar-wrap"><div class="wx-day-bar" style="width:${barPct}%"></div></div>
        <span class="wx-day-lo">${Math.round(d.lo)}°</span>
        <span class="wx-day-hi">${Math.round(d.hi)}°</span>
        <span class="wx-day-rain">${d.pop > 0 ? d.pop + '%' : ''}</span>
      `;
      fcastEl.appendChild(row);
    });
  }

  // ── Sun-path arc ──
  renderSunArc(data);

  renderWeatherAlerts(data);

  // ── Weather ticker ──
  if (wxTickerEnabled) {
    renderWeatherTicker(data);
  } else {
    const ticker = document.getElementById('wxTicker');
    if (ticker) ticker.style.display = 'none';
  }

  const fcastToggle = document.getElementById('wxForecastToggle');
  if (fcastToggle) fcastToggle.style.display = '';
  document.getElementById('weatherSetup').style.display  = 'none';
  document.getElementById('weatherDisplay').style.display = 'block';
  const wxErr = document.getElementById('wxCityError');
  if (wxErr) { wxErr.textContent = ''; wxErr.style.display = 'none'; }
  applyWxViewToggles();
}

// Sun-path arc: shows the sun's position between sunrise & sunset, daylight
// remaining, and a golden-hour tint. Pure local compute — no extra API call.
function renderSunArc(data) {
  const el = document.getElementById('wxSunArc');
  if (!el) return;
  if (!sunArcEnabled) { el.style.display = 'none'; return; }
  const sr = data.sunriseTs, ss = data.sunsetTs;
  if (sr == null || ss == null || ss <= sr) { el.style.display = 'none'; return; }
  el.style.display = '';

  const nowSec = Date.now() / 1000;
  const frac   = (nowSec - sr) / (ss - sr);
  const isDay  = frac >= 0 && frac <= 1;
  const fC     = Math.max(0, Math.min(1, frac));

  // Arc geometry — top half of an ellipse in a 0 0 300 96 viewBox
  const cx = 150, cy = 84, rx = 138, ry = 70;
  const theta = Math.PI * (1 - fC);            // fC 0→left, 1→right
  const sunX  = cx + rx * Math.cos(theta);
  const sunY  = cy - ry * Math.sin(theta);

  const trackPath    = `M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`;
  const progressPath = `M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${sunX.toFixed(1)} ${sunY.toFixed(1)}`;

  const fmtDur = secs => {
    secs = Math.max(0, Math.round(secs));
    const h = Math.floor(secs / 3600), m = Math.round((secs % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  let readout, emoji = '☀️', goldenHour = false;
  if (isDay) {
    goldenHour = (nowSec - sr) <= 3600 || (ss - nowSec) <= 3600;  // within 1h of sun events
    readout = `${fmtDur(ss - nowSec)} of daylight left`;
    emoji   = goldenHour ? '🌇' : '☀️';
  } else if (frac < 0) {
    readout = `Sunrise in ${fmtDur(sr - nowSec)}`;
    emoji   = '🌙';
  } else {
    readout = `Sunset was ${fmtDur(nowSec - ss)} ago`;
    emoji   = '🌙';
  }

  const sunColor = goldenHour ? '#ff9d3c' : '#ffd24a';

  el.innerHTML = `
    <svg viewBox="0 0 300 96" class="wx-sun-svg" preserveAspectRatio="xMidYMid meet">
      <path class="wx-sun-track" d="${trackPath}" />
      ${isDay ? `<path class="wx-sun-progress" d="${progressPath}" />` : ''}
      ${isDay ? `
        <circle class="wx-sun-glow" cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="9" fill="${sunColor}" />
        <circle class="wx-sun-dot"  cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="5.5" fill="${sunColor}" />
      ` : ''}
      <text class="wx-sun-end" x="${cx - rx}" y="94" text-anchor="start">${data.sunrise || ''}</text>
      <text class="wx-sun-end" x="${cx + rx}" y="94" text-anchor="end">${data.sunset || ''}</text>
    </svg>
    <div class="wx-sun-readout">${emoji} ${readout}</div>
  `;
}

// Background refresh. Weather used to load once at boot and never again, so
// on an all-day wall panel the whole card froze, most visibly the sun-path
// arc's position and countdown. Each minute, re-place the sun from the payload
// on screen (pure compute), and refetch once that payload is older than
// WX_CACHE_TTL. A failed refetch is quiet so a blip doesn't swap the card for
// the setup form.
let _wxRefreshing = false;
setInterval(async () => {
  if (document.hidden || !lastWxData || _wxRefreshing || !weatherLocations.length) return;
  const city = weatherLocations[weatherLocIdx];
  const cached = city && weatherCache[city.toLowerCase().trim()];
  if (cached && Date.now() - cached.ts < WX_CACHE_TTL) {
    renderSunArc(lastWxData);
    renderWeatherAlerts(lastWxData);
    if (weatherForecastMode === 'radar') refreshRadarLayerIfStale();
    return;
  }
  _wxRefreshing = true;
  try { await loadWeatherByCity(city, { quiet: true }); }
  finally { _wxRefreshing = false; }
}, 60 * 1000);

// Leaflet map instance + state (persisted across mode switches to avoid re-init)
let _radarMap     = null;
let _radarLayer   = null;
let _radarLayerTs = 0;      // when _radarLayer's frame was fetched (ms)
let _radarLat     = null;
let _radarLon     = null;

/** Fetch RainViewer's latest radar frame and add it as a Leaflet tile layer.
 *  Keyless. Returns the layer (so callers can track it) or null on failure.
 */
async function addRainViewerLayer(map) {
  try {
    const j = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json();
    const frames = (j.radar?.past || []).concat(j.radar?.nowcast || []);
    const last = frames[frames.length - 1];
    if (!last) return null;
    const host = j.host || 'https://tilecache.rainviewer.com';
    // path/{size}/{z}/{x}/{y}/{color}/{options}.png — color 2 (universal blue),
    // options 1_1 = smoothed + show snow.
    return L.tileLayer(`${host}${last.path}/256/{z}/{x}/{y}/2/1_1.png`, {
      opacity: 0.65, maxZoom: 19,
      attribution: '© <a href="https://www.rainviewer.com/">RainViewer</a>',
    }).addTo(map);
  } catch (e) {
    console.warn('RainViewer radar unavailable', e);
    return null;
  }
}

/** Swap in RainViewer's newest frame once the one shown is WX_CACHE_TTL old,
 *  the same interval as the rest of the weather card. The radar used to load its frame once when the map was built, so a
 *  wall panel left on Radar showed hours-old rain. The new layer goes on before
 *  the old one comes off, so the map never flashes empty, and a failed fetch
 *  keeps the old frame. Called by renderRadarMap() and the weather minute timer.
 */
async function refreshRadarLayerIfStale() {
  const map = _radarMap;
  if (!map || Date.now() - _radarLayerTs < WX_CACHE_TTL) return;
  _radarLayerTs = Date.now();   // claim the slot so overlapping calls don't double-fetch
  const layer = await addRainViewerLayer(map);
  if (!layer) { _radarLayerTs = 0; return; }   // try again next minute
  if (map !== _radarMap) { layer.remove(); return; }   // map destroyed meanwhile
  if (_radarLayer) _radarLayer.remove();
  _radarLayer = layer;
}

/** Show/update the Leaflet precipitation radar panel.
 *  #wxRadarMap is a persistent div in the HTML — never recreated — so Leaflet's
 *  internal state stays valid across mode switches.
 */
function renderRadarMap(data) {
  const container = document.getElementById('wxRadarMap');
  if (!container) return;

  const lat = data.lat, lon = data.lon;
  if (lat == null || lon == null) {
    container.innerHTML = '<p style="color:var(--muted);font-size:.8rem;padding:8px">Location coordinates unavailable</p>';
    container.style.display = '';
    return;
  }

  if (typeof L === 'undefined') {
    container.innerHTML = '<p style="color:var(--muted);font-size:.8rem;padding:8px">Map loading…</p>';
    container.style.display = '';
    return;
  }

  // Make container visible FIRST, then wait one frame for the browser to lay it
  // out before Leaflet measures its size — prevents the split-tile bug.
  container.style.display = '';

  const doInit = () => {
    if (!_radarMap) {
      _radarMap = L.map(container, {
        zoomControl: true,
        attributionControl: true,
      }).setView([lat, lon], 7);

      // OpenStreetMap base layer (free, no key, universally available)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(_radarMap);

      // RainViewer precipitation overlay (keyless). The tile path for the most
      // recent radar frame is fetched from RainViewer's index, then added async.
      refreshRadarLayerIfStale();

      _radarLat = lat; _radarLon = lon;
    } else {
      // Re-center if location changed
      if (lat !== _radarLat || lon !== _radarLon) {
        _radarMap.setView([lat, lon], 7);
        _radarLat = lat; _radarLon = lon;
      }
      _radarMap.invalidateSize();
      refreshRadarLayerIfStale();   // back on Radar after a while: show the latest frame
    }
  };

  // Double rAF ensures the browser has painted the container at its CSS height
  // before Leaflet reads offsetWidth/offsetHeight for tile calculations.
  requestAnimationFrame(() => requestAnimationFrame(doInit));
}

/** Reset the radar map so it re-initializes on the next location. */
function destroyRadarMap() {
  if (_radarMap) { _radarMap.remove(); _radarMap = null; _radarLayer = null; _radarLayerTs = 0; }
  _radarLat = null; _radarLon = null;
  const el = document.getElementById('wxRadarMap');
  if (el) el.style.display = 'none';
}

/** Build and return an SVG temperature curve element for the next ~48h.
 *  @param {Array<{dt:number, temp:number, pop:number}>} slots — epoch-second timestamps
 *  @returns {SVGElement}
 */
function renderTempCurve(slots) {
  const W = 300, H = 110, PAD_L = 28, PAD_R = 8, PAD_T = 18, PAD_B = 24;
  const iW = W - PAD_L - PAD_R, iH = H - PAD_T - PAD_B;

  const temps = slots.map(s => s.temp);
  const minT  = Math.min(...temps), maxT = Math.max(...temps);
  const rangeT = Math.max(maxT - minT, 5); // avoid division by zero on flat days

  const xOf = i => PAD_L + (i / (slots.length - 1)) * iW;
  const yOf = t => PAD_T + iH - ((t - minT) / rangeT) * iH;

  // Smooth polyline via cubic bezier control points
  const pts = slots.map((s, i) => [xOf(i), yOf(s.temp)]);
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const cp1x = (pts[i-1][0] + pts[i][0]) / 2;
    const cp2x = cp1x;
    d += ` C ${cp1x.toFixed(1)} ${pts[i-1][1].toFixed(1)}, ${cp2x.toFixed(1)} ${pts[i][1].toFixed(1)}, ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}`;
  }
  // Fill path — close down and back
  const fillD = `${d} L ${pts[pts.length-1][0].toFixed(1)} ${PAD_T + iH} L ${pts[0][0].toFixed(1)} ${PAD_T + iH} Z`;

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'wx-curve-svg');

  // Gradient fill under curve
  const defs   = document.createElementNS(ns, 'defs');
  const grad   = document.createElementNS(ns, 'linearGradient');
  grad.setAttribute('id', 'wxCurveGrad');
  grad.setAttribute('x1', '0'); grad.setAttribute('y1', '0');
  grad.setAttribute('x2', '0'); grad.setAttribute('y2', '1');
  const stop1  = document.createElementNS(ns, 'stop');
  stop1.setAttribute('offset', '0%');   stop1.setAttribute('stop-color', 'var(--accent)');  stop1.setAttribute('stop-opacity', '0.25');
  const stop2  = document.createElementNS(ns, 'stop');
  stop2.setAttribute('offset', '100%'); stop2.setAttribute('stop-color', 'var(--accent)');  stop2.setAttribute('stop-opacity', '0');
  grad.appendChild(stop1); grad.appendChild(stop2); defs.appendChild(grad); svg.appendChild(defs);

  // Fill
  const fillEl = document.createElementNS(ns, 'path');
  fillEl.setAttribute('d', fillD);
  fillEl.setAttribute('fill', 'url(#wxCurveGrad)');
  svg.appendChild(fillEl);

  // Precip bars (behind line)
  const BAR_MAX_H = iH * 0.3;
  slots.forEach((s, i) => {
    if (!s.pop) return;
    const bx = xOf(i);
    const bh = (s.pop / 100) * BAR_MAX_H;
    const bar = document.createElementNS(ns, 'rect');
    bar.setAttribute('x', (bx - 2).toFixed(1));
    bar.setAttribute('y', (PAD_T + iH - bh).toFixed(1));
    bar.setAttribute('width', '4');
    bar.setAttribute('height', bh.toFixed(1));
    bar.setAttribute('rx', '2');
    bar.setAttribute('fill', '#61afef');
    bar.setAttribute('opacity', '0.35');
    svg.appendChild(bar);
  });

  // Curve line
  const lineEl = document.createElementNS(ns, 'path');
  lineEl.setAttribute('d', d);
  lineEl.setAttribute('class', 'wx-curve-line');
  svg.appendChild(lineEl);

  // Dots + labels — only at 12h intervals + first + last
  // Label slot 0 (current), plus the 8 / 12 / 16 / 20 / 0 hour boundaries
  const KEY_HOURS = new Set([0, 8, 12, 16, 20]);
  const labeledIdx = new Set([0]);
  slots.forEach((s, i) => {
    if (i === 0) return; // already included
    const h = new Date(s.dt * 1000).getHours();
    if (KEY_HOURS.has(h)) labeledIdx.add(i);
  });

  labeledIdx.forEach(i => {
    const [px, py] = pts[i];
    const s = slots[i];
    const isCurrent = i === 0;

    // Dot — larger + accent2 fill for the current hour
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', px.toFixed(1));
    circle.setAttribute('cy', py.toFixed(1));
    circle.setAttribute('r', isCurrent ? '4.5' : '3');
    circle.setAttribute('class', 'wx-curve-dot' + (isCurrent ? ' wx-curve-dot-now' : ''));
    svg.appendChild(circle);

    // Temp label (above dot, but keep inside PAD_T)
    const tempLabel = document.createElementNS(ns, 'text');
    tempLabel.setAttribute('x', px.toFixed(1));
    const ly = Math.max(PAD_T - 2, py - (isCurrent ? 8 : 6));
    tempLabel.setAttribute('y', ly.toFixed(1));
    tempLabel.setAttribute('class', 'wx-curve-label' + (isCurrent ? ' wx-curve-label-now' : ''));
    tempLabel.textContent = s.temp + '°';
    svg.appendChild(tempLabel);

    // Time label (below baseline) — "Now" for slot 0
    const timeLabel = document.createElementNS(ns, 'text');
    timeLabel.setAttribute('x', px.toFixed(1));
    timeLabel.setAttribute('y', (PAD_T + iH + 10).toFixed(1));
    timeLabel.setAttribute('class', 'wx-curve-time' + (isCurrent ? ' wx-curve-label-now' : ''));
    timeLabel.textContent = isCurrent ? 'Now' : new Date(s.dt * 1000).toLocaleTimeString([], { hour: 'numeric' });
    svg.appendChild(timeLabel);
  });

  const wrap = document.createElement('div');
  wrap.className = 'wx-curve-wrap';
  wrap.appendChild(svg);
  return wrap;
}

/** Return moon phase emoji + name for a given Date (default: today).
 *  Uses the standard synodic-month approximation (29.53059 days).
 *  Known new moon anchor: 2000-01-06 18:14 UTC.
 */
function getMoonPhase(date = new Date()) {
  const KNOWN_NEW = new Date('2000-01-06T18:14:00Z').getTime();
  const SYNODIC   = 29.53059 * 24 * 3600 * 1000;
  const age = ((date.getTime() - KNOWN_NEW) % SYNODIC + SYNODIC) % SYNODIC; // ms into cycle
  const frac = age / SYNODIC; // 0–1

  // 8-phase labels + emoji
  const phases = [
    { max: 0.033, emoji: '🌑', name: 'New Moon'        },
    { max: 0.216, emoji: '🌒', name: 'Waxing Crescent'  },
    { max: 0.283, emoji: '🌓', name: 'First Quarter'    },
    { max: 0.466, emoji: '🌔', name: 'Waxing Gibbous'   },
    { max: 0.533, emoji: '🌕', name: 'Full Moon'        },
    { max: 0.716, emoji: '🌖', name: 'Waning Gibbous'   },
    { max: 0.783, emoji: '🌗', name: 'Last Quarter'     },
    { max: 0.966, emoji: '🌘', name: 'Waning Crescent'  },
    { max: 1.000, emoji: '🌑', name: 'New Moon'         },
  ];
  const p = phases.find(p => frac < p.max) || phases[phases.length - 1];
  return { emoji: p.emoji, name: p.name };
}

// ── Weather alerts ──
// NWS alerts get a banner at the top of the weather card, shown only while one
// is in effect. It used to be the first line of the ticker, so turning "Weather
// tickers" off hid every alert with it (a Wind Advisory went unseen, 2026-12-06).
// The minute timer re-runs this, so an alert drops off when it ends rather than
// at the next 30-minute weather refresh.
function activeWxAlerts(alerts, now = Date.now()) {
  return (alerts || []).filter(a => !a.ends || Date.parse(a.ends) > now);
}

function wxAlertUntil(ends) {
  const t = Date.parse(ends || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  const sameDay = d.toDateString() === new Date().toDateString();
  return ' until ' + (sameDay ? time : d.toLocaleDateString([], { weekday: 'short' }) + ' ' + time);
}

function renderWeatherAlerts(data) {
  const el = document.getElementById('wxAlerts');
  if (!el) return;
  const alerts = activeWxAlerts(data?.alerts);
  el.style.display = alerts.length ? '' : 'none';
  el.innerHTML = alerts.map(a => {
    const sev = (a.severity === 'Extreme' || a.severity === 'Severe') ? 'severe' : 'moderate';
    return `<div class="wx-alert wx-alert-${sev}" role="alert" title="${esc(a.headline || a.event)}">`
      + `⚠️ <strong>${esc(a.event)}</strong>${esc(wxAlertUntil(a.ends))}</div>`;
  }).join('');
}

function renderWeatherTicker(data) {
  const ticker = document.getElementById('wxTicker');
  const track  = document.getElementById('wxTickerTrack');
  if (!ticker || !track) return;

  const aqiColors = ['', '#4caf82', '#a8d84e', '#f5c542', '#f5822a', '#e05c2a'];
  const segments  = [];

  // Severe-weather alerts are not here: they get their own banner
  // (renderWeatherAlerts), so turning the ticker off can't hide them.

  // Precipitation start time
  if (data.rainStartTime) {
    segments.push(`🌧 Precipitation starts around ${data.rainStartTime}`);
  }

  // Humidity / Wind / Visibility
  if (data.humidity  != null) segments.push(`💧 Humidity ${data.humidity}%`);
  if (data.windSpeed != null) segments.push(`💨 Wind ${data.windSpeed} mph ${data.windDir}`);
  if (data.visibility != null) segments.push(`👁 Visibility ${data.visibility} mi`);

  // Sunrise / Sunset / Moon phase
  if (data.sunrise) segments.push(`🌅 Sunrise ${data.sunrise}`);
  if (data.sunset)  segments.push(`🌇 Sunset ${data.sunset}`);
  const moon = getMoonPhase();
  const moonHtml = (moon.emoji === '🌕' && eggCategories.weather)
    ? `<span class="wx-full-moon">${moon.emoji}</span> ${moon.name}`
    : `${moon.emoji} ${moon.name}`;
  segments.push(moonHtml);

  // Air Quality
  if (data.aqi != null) {
    const color = aqiColors[data.aqi] || 'var(--muted)';
    segments.push(`🌬 Air Quality: <span style="color:${color};font-weight:600">${data.aqiLabel || 'AQI ' + data.aqi}</span>`);
  }

  if (!segments.length) { ticker.style.display = 'none'; return; }

  // Duplicate content so the scroll loops seamlessly
  const sep    = ' &nbsp;&nbsp;·&nbsp;&nbsp; ';
  const joined = segments.join(sep);
  track.innerHTML = joined + sep + joined;

  // Reset animation by toggling class
  track.classList.remove('wx-ticker-anim');
  void track.offsetWidth; // force reflow
  track.classList.add('wx-ticker-anim');
  ticker.style.display = 'block';
}

function setWeatherForecastMode(mode) {
  weatherForecastMode = mode;
  localStorage.setItem('fh_wxForecastMode', mode);
  const city = weatherLocations[weatherLocIdx];
  if (!city) return;
  const cached = weatherCache[city.toLowerCase().trim()];
  if (cached?.data) renderWeatherData(cached.data);
}

// Settings: render the location list
function renderWeatherLocationsList() {
  const el = document.getElementById('wxLocationsList');
  if (!el) return;
  el.innerHTML = '';
  if (!weatherLocations.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:var(--text-xs);padding:4px 0">No locations added yet.</div>';
    return;
  }
  weatherLocations.forEach((city, i) => {
    const row = document.createElement('div');
    row.className = 'sms-setting-row';
    row.innerHTML = `
      <span style="flex:1;font-size:var(--text-sm)">${esc(city)}</span>
      <button onclick="removeWeatherLocation(${i})"
              style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:1rem;line-height:1"
              title="Remove">✕</button>
    `;
    el.appendChild(row);
  });
}

function addWeatherLocation() {
  const input = document.getElementById('wxNewCity');
  const city = input.value.trim();
  if (!city || weatherLocations.includes(city)) { input.focus(); return; }
  weatherLocations.push(city);
  saveWeatherLocations();
  input.value = '';
  renderWeatherLocationsList();
  // Pre-fetch the new location in the background
  loadWeatherByCity(city);
}

function removeWeatherLocation(i) {
  weatherLocations.splice(i, 1);
  saveWeatherLocations();
  renderWeatherLocationsList();
  if (weatherLocIdx >= weatherLocations.length) weatherLocIdx = Math.max(0, weatherLocations.length - 1);
  if (weatherLocations.length) showWeatherLocation(weatherLocIdx);
  else {
    document.getElementById('weatherSetup').style.display = '';
    document.getElementById('weatherDisplay').style.display = 'none';
    renderWeatherNav();
  }
}

function changeCity() {
  // Legacy: clear all locations and show setup
  weatherLocations = [];
  saveWeatherLocations();
  document.getElementById('weatherSetup').style.display = '';
  document.getElementById('weatherDisplay').style.display = 'none';
  renderWeatherNav();
  document.getElementById('cityInput').value = '';
  document.getElementById('cityInput').focus();
}

// ── Snarky / WTF Forecast ──
function applyWxViewToggles() {
  const btnMap = { '5day': 'wxToggle5day', 'hourly': 'wxToggleHourly', 'curve': 'wxToggleCurve', 'radar': 'wxToggleRadar' };
  Object.entries(btnMap).forEach(([key, id]) => {
    const btn = document.getElementById(id);
    if (btn) btn.style.display = wxEnabledViews[key] ? '' : 'none';
  });
  const snarkyBtn = document.getElementById('wxSnarkyBtn');
  if (snarkyBtn) {
    snarkyBtn.style.display = wxEnabledViews['snarky'] ? '' : 'none';
    snarkyBtn.classList.toggle('active', snarkyMode);
  }
  // If current forecast mode was disabled, fall back to first enabled mode
  if (!wxEnabledViews[weatherForecastMode]) {
    const first = ['5day','hourly','curve','radar'].find(k => wxEnabledViews[k]);
    if (first) setWeatherForecastMode(first);
  }
  // If snarky was on but is now disabled, turn it off
  if (!wxEnabledViews['snarky'] && snarkyMode) {
    snarkyMode = false;
    localStorage.setItem('fh_snarkyMode', JSON.stringify(false));
    const el = document.getElementById('wxSnarky');
    if (el) el.style.display = 'none';
  }
  if (snarkyMode) showSnarkyForecast();
}

function toggleSnarkyForecast() {
  snarkyMode = !snarkyMode;
  localStorage.setItem('fh_snarkyMode', JSON.stringify(snarkyMode));
  const btn = document.getElementById('wxSnarkyBtn');
  if (btn) btn.classList.toggle('active', snarkyMode);
  if (snarkyMode) {
    showSnarkyForecast();
  } else {
    const el = document.getElementById('wxSnarky');
    if (el) el.style.display = 'none';
  }
}

async function showSnarkyForecast() {
  const el = document.getElementById('wxSnarky');
  if (!el) return;
  const city = weatherLocations[weatherLocIdx];
  if (!city) { el.style.display = 'none'; return; }
  const cached = weatherCache[city.toLowerCase().trim()];
  if (!cached) { el.style.display = 'none'; return; }
  const wx = cached.data;

  const cacheKey = `${city.toLowerCase().trim()}_${wx.temp}_${wx.icon}`;
  el.style.display = '';

  if (snarkyCache[cacheKey]) {
    const t = '😜 ' + snarkyCache[cacheKey] + '        ';
    el.innerHTML = `<div class="wx-snarky-track">${esc(t)}${esc(t)}</div>`;
    return;
  }

  el.innerHTML = `<span class="wx-snarky-loading">Cooking up something ridiculous…</span>`;

  try {
    const parts = [`${wx.temp}°F`, wx.desc];
    if (wx.feels != null) parts.push(`feels like ${wx.feels}°F`);
    if (wx.hi != null && wx.lo != null) parts.push(`high ${wx.hi}° / low ${wx.lo}°`);
    if (wx.rain != null) parts.push(`${wx.rain}% chance of rain`);
    if (wx.windSpeed) parts.push(`wind ${wx.windSpeed} mph`);
    const conditions = parts.join(', ');

    const prompt = `You are a hilariously dramatic but totally kid-friendly weather announcer for elementary school children. Write exactly 2 funny sentences describing today's weather. Use silly comparisons, goofy exaggeration, and playful humor — like a Saturday morning cartoon. No scary content, no gross-out humor, no adult themes, no bad words. Keep vocabulary simple enough for a 7-year-old.

Weather: ${conditions}.

Reply with only the 2 sentences. No intro, no labels.`;

    const resp = await geminiFetch({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 1.0, maxOutputTokens: 512, thinkingConfig: { thinkingBudget: 0 } },
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
    if (text) {
      snarkyCache[cacheKey] = text;
      const t = '😜 ' + text + '        ';
      el.innerHTML = `<div class="wx-snarky-track">${esc(t)}${esc(t)}</div>`;
    } else {
      el.style.display = 'none';
    }
  } catch(e) {
    el.style.display = 'none';
  }
}

// ── Calendar Swipe ──
// The finger drags #calViews directly, then the period change lands as a
// push: the outgoing view is cloned into a ghost that slides off while the
// freshly rendered view slides in from the other side. Rendering the
// neighbouring period live (a real three-pane carousel) would cost a full
// month/agenda build on every touchstart, so the drag is damped instead of
// 1:1 — it reads as resistance rather than a half-revealed empty page.
const CAL_SWIPE_THRESHOLD = 50;   // px of travel that commits the change
const CAL_SWIPE_VELOCITY  = 0.5;  // px/ms flick that commits below the threshold
const CAL_SWIPE_DAMPING   = 0.45; // finger-follow ratio (no neighbour behind it)
const CAL_SWIPE_AXIS_LOCK = 8;    // px before the gesture is called horizontal
const CAL_SLIDE_MS        = 260;  // must match --cal-slide in hub-theme.css
const CAL_SLIDE_GUTTER    = 20;   // px past the edge, clearing the card-body padding

let calSliding = false;           // a period slide is mid-flight

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

// The element the current view renders into — what gets cloned and pushed.
function activeCalViewEl() {
  return document.getElementById(
    calView === 'month' ? 'calGrid' : calView === 'week' ? 'weekView'
    : calView === 'day' ? 'dayView' : 'agendaView');
}

// The sideways scroller between the touch and the wrapper, if any (the week
// grid on a narrow screen). It owns the horizontal gesture until it's scrolled
// to the edge the swipe heads for (calScrollerAtEdge), then the swipe pages.
function calSwipeScroller(target, wrap) {
  for (let el = target; el && el !== wrap; el = el.parentElement) {
    // Overflowing alone isn't enough — an ellipsised event title overflows its
    // day cell without being scrollable. Only a real scroller takes the gesture.
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    const ox = getComputedStyle(el).overflowX;
    if (ox === 'auto' || ox === 'scroll') return el;
  }
  return null;
}

// Finger moving left (dx < 0) scrolls toward the right end, and vice versa.
// Only a swipe that starts already at that end pages, so scrolling up to the
// edge never spills into a period change mid-gesture.
function calScrollerAtEdge(el, dx) {
  return dx < 0 ? el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
                : el.scrollLeft <= 1;
}

function calSetDrag(wrap, px) {
  const fade = Math.min(Math.abs(px) / (wrap.clientWidth || 1), 1);
  wrap.style.transform = `translate3d(${px}px,0,0)`;
  wrap.style.opacity   = String(1 - fade * 0.4);
}

// Release below the threshold: let the wrapper's own transition carry it home.
function calSettleDrag(wrap) {
  wrap.classList.remove('cal-dragging');
  wrap.style.transform = '';
  wrap.style.opacity   = '';
}

// Commit the swipe. `fromPx` is where the finger left the wrapper, so the
// ghost picks up exactly where the drag stopped instead of jumping to 0.
function slideCalPeriod(delta, fromPx = 0) {
  const wrap   = document.getElementById('calViews');
  const active = wrap && activeCalViewEl();
  if (!wrap || !active || calSliding || prefersReducedMotion()) {
    if (wrap) calSettleDrag(wrap);
    changeCalPeriod(delta);
    return;
  }
  calSliding = true;

  // Next period => content travels left; previous => right. The two panes
  // stay exactly `span` apart the whole way, so they read as one filmstrip
  // rather than two things that happen to be moving.
  const dir   = delta > 0 ? -1 : 1;
  const span  = (wrap.clientWidth || 1) + CAL_SLIDE_GUTTER;
  const ghost = active.cloneNode(true);
  ghost.removeAttribute('id');
  ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  ghost.classList.add('cal-view-ghost');
  ghost.style.transform = `translate3d(${fromPx}px,0,0)`;
  ghost.style.opacity   = wrap.style.opacity || '1';
  // The clone loses #weekView's id rules (keep its column layout) and every
  // scroll position (on a phone the stacked week list would jump to Sunday)
  ghost.style.flexDirection = getComputedStyle(active).flexDirection;
  ghost.style.overflow      = 'hidden';
  wrap.appendChild(ghost);
  const ghostList = ghost.querySelector('.week-grid');
  if (ghostList) ghostList.scrollTop = active.querySelector('.week-grid').scrollTop;

  // Hand the drag offset over to the ghost, then re-render underneath it.
  calSettleDrag(wrap);
  wrap.style.transition = 'none';
  changeCalPeriod(delta);

  // Park the incoming view just off the edge, alongside the ghost. This must
  // land before .cal-sliding turns transitions on, or the jump animates too.
  active.style.transform = `translate3d(${fromPx - dir * span}px,0,0)`;
  active.style.opacity   = '0.4';
  void wrap.offsetWidth;                 // flush both start states before easing

  wrap.style.transition  = '';
  wrap.classList.add('cal-sliding');
  ghost.style.transform  = `translate3d(${dir * span}px,0,0)`;
  ghost.style.opacity    = '0';
  active.style.transform = 'translate3d(0,0,0)';
  active.style.opacity   = '1';

  setTimeout(() => {
    ghost.remove();
    wrap.classList.remove('cal-sliding');
    active.style.transform = '';
    active.style.opacity   = '';
    calSliding = false;
  }, CAL_SLIDE_MS + 20);
}

function setupCalSwipe() {
  const wrap = document.getElementById('calViews');
  if (!wrap) return;
  let startX = 0, startY = 0, startT = 0, axis = null, tracking = false, scroller = null;

  wrap.addEventListener('touchstart', e => {
    tracking = false;
    axis     = null;
    if (e.touches.length !== 1 || calSliding) return;
    scroller = calSwipeScroller(e.target, wrap);
    startX   = e.touches[0].clientX;
    startY   = e.touches[0].clientY;
    startT   = e.timeStamp;
    tracking = true;
  }, { passive: true });

  wrap.addEventListener('touchmove', e => {
    if (!tracking) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    if (!axis) {
      if (Math.abs(dx) < CAL_SWIPE_AXIS_LOCK && Math.abs(dy) < CAL_SWIPE_AXIS_LOCK) return;
      // Vertical wins: leave the gesture to the scroller and stay out of it.
      if (Math.abs(dy) >= Math.abs(dx)) { tracking = false; return; }
      // Mid-scroller: the scroller keeps the gesture, as a plain scroll.
      if (scroller && !calScrollerAtEdge(scroller, dx)) { tracking = false; return; }
      axis = 'x';
      wrap.classList.add('cal-dragging');
    }
    calSetDrag(wrap, dx * CAL_SWIPE_DAMPING);
  }, { passive: true });

  wrap.addEventListener('touchend', e => {
    if (!tracking) return;
    tracking = false;
    if (axis !== 'x') return;
    const dx    = e.changedTouches[0].clientX - startX;
    const speed = Math.abs(dx) / Math.max(e.timeStamp - startT, 1);
    if (Math.abs(dx) >= CAL_SWIPE_THRESHOLD || speed >= CAL_SWIPE_VELOCITY) {
      slideCalPeriod(dx < 0 ? 1 : -1, dx * CAL_SWIPE_DAMPING);
    } else {
      calSettleDrag(wrap);
    }
  }, { passive: true });

  wrap.addEventListener('touchcancel', () => {
    tracking = false;
    calSettleDrag(wrap);
  }, { passive: true });
}

// ── Firestore Lists ─────────────────────────────────────────────
let _fsUnsub   = [];          // active onSnapshot unsubscribe fns
let _fsAuthUid = undefined;   // undefined = never attached; null = attached signed-out

// permission-denied before Firebase Auth is established is expected — the
// onAuthStateChanged hook below re-attaches on sign-in. Stay quiet about it so
// a normal pre-auth error doesn't look like a failure; log anything else.
function _fsError(e) {
  if (e?.code === 'permission-denied') return;
  console.warn('[Firestore] listener error:', e?.code || e?.message || e);
}

// For writes (add/update/delete/set) rather than listeners — a failed write is
// always something the user just tried to do, so always surface it (unlike
// _fsError, which stays quiet for expected pre-auth listener noise).
function _fsWriteError(e) {
  console.warn('[Firestore] write error:', e?.code || e?.message || e);
  if (typeof showToast !== 'function') return;
  const msg = e?.code === 'permission-denied'
    ? '⚠️ Not signed in — this change wasn\'t saved.'
    : '⚠️ Could not save that change: ' + (e?.message || e?.code || 'unknown error');
  showToast(msg, 4500);
}

// Single-doc settings sync (whole-array/object value, no per-item id) — used by
// stockTickers, weatherLocations, mealDietPrefs, mowConfig.
function saveFsSetting(fsKey, lsKey, value) {
  if (db) db.collection('settings').doc(fsKey).set({ value }).catch(_fsWriteError);
  else localStorage.setItem(lsKey, JSON.stringify(value));
}

function attachFirestoreListeners() {
  _fsUnsub.forEach(u => { try { u(); } catch(_) {} });
  _fsUnsub = [];

  _fsUnsub.push(db.collection('todo').orderBy('createdAt').onSnapshot(snap => {
    todoItems = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderTodoList();
    renderCurrentView(); // refresh calendar so due-date items update
  }, _fsError));
  _fsUnsub.push(db.collection('shopping').orderBy('createdAt').onSnapshot(snap => {
    renderFsList('shopList', 'shopEmpty', snap.docs, 'shopping');
  }, _fsError));

  // Budget — real-time sync
  _fsUnsub.push(db.collection('budget').orderBy('createdAt').onSnapshot(snap => {
    budgetItems = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    onBudgetChanged();
  }, _fsError));

  // Meal plan — real-time sync across all family devices
  _fsUnsub.push(db.collection('mealPlan').onSnapshot(snap => {
    mealPlan = {};
    snap.docs.forEach(doc => {
      const d = doc.data();
      if (d.dateKey && d.mealType) {
        if (!mealPlan[d.dateKey]) mealPlan[d.dateKey] = {};
        const { dateKey: _dk, mealType: _mt, ...rest } = d;
        mealPlan[d.dateKey][d.mealType] = rest;
      }
    });
    renderCurrentView();
  }, _fsError));

  // Chore Chart — real-time sync
  _fsUnsub.push(db.collection('chores').orderBy('createdAt').onSnapshot(snap => {
    choreItems = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderChoreCard();
  }, _fsError));

  // Family members — real-time sync so every device shares the same list
  _fsUnsub.push(db.collection('familyMembers').orderBy('order').onSnapshot(snap => {
    familyMembers = snap.docs.map(doc => ({ id: doc.id, name: doc.data().name, order: doc.data().order ?? 0, gender: doc.data().gender || 'neutral', color: doc.data().color || null, phone: doc.data().phone || '', points: doc.data().points || 0, rewardName: doc.data().rewardName || '', rewardThreshold: doc.data().rewardThreshold || 100 }));
    // Back-fill missing order fields (e.g. docs created before this field existed)
    const needsOrder = familyMembers.filter(m => m.order === 0 && familyMembers.indexOf(m) > 0);
    if (snap.docs.some(d => d.data().order == null)) {
      const batch = db.batch();
      snap.docs.forEach((d, i) => {
        if (d.data().order == null) batch.update(d.ref, { order: i });
      });
      batch.commit().catch(_fsError);
    }
    renderFamilyMemberList();
    renderChoreCard();
    lcRenderBdayList();
    renderCurrentView();   // birthdays take member colors
    migrateSmsContactsToMembers();
  }, _fsError));

  // ICS calendar subscriptions — real-time sync across devices
  _fsUnsub.push(db.collection('icsSubs').orderBy('createdAt').onSnapshot(snap => {
    icsSubs = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderIcsSubList();
    renderCalendarTabs();
    loadIcsSubs().then(() => { renderCurrentView(); renderYearStrip(); });
  }, _fsError));

  // Birthdays
  _fsUnsub.push(db.collection('birthdays').orderBy('createdAt').onSnapshot(snap => {
    birthdays = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    lcRenderBdayList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }, _fsError));

  // School schedule
  _fsUnsub.push(db.collection('schoolPeriods').orderBy('createdAt').onSnapshot(snap => {
    schoolPeriods = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    lcRenderSchoolList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }, _fsError));

  // School Day Cycle — non-school days (skipped in the Day N count)
  _fsUnsub.push(db.collection('schoolHolidays').orderBy('date').onSnapshot(snap => {
    schoolHolidays = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    lcRenderSchoolHolidayList();
    scdRenderCycleStatus(); renderCurrentView();
  }, _fsError));

  // School Day Cycle — per-kid subject assignments (subject × day numbers × members)
  _fsUnsub.push(db.collection('schoolDaySubjects').orderBy('createdAt').onSnapshot(snap => {
    schoolDaySubjects = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    lcRenderSchoolSubjectList();
    renderCurrentView();
  }, _fsError));

  // Recurring (replaced the separate medications + trashPickups collections)
  _fsUnsub.push(db.collection('recurringItems').orderBy('createdAt').onSnapshot(snap => {
    recurringItems = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    lcRenderRecurringList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }, _fsError));

  // Countdowns
  _fsUnsub.push(db.collection('countdowns').orderBy('createdAt').onSnapshot(snap => {
    countdowns = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderCountdownSettingList();
    renderCountdownCard();
  }, _fsError));

  // Meal plan templates
  _fsUnsub.push(db.collection('mealTemplates').orderBy('createdAt').onSnapshot(snap => {
    mealTemplates = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderMealTemplateList();
  }, _fsError));

  // Recipe box
  _fsUnsub.push(db.collection('recipeBox').orderBy('name').onSnapshot(snap => {
    recipeBox = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderRecipeBoxList();
    renderRecipeBoxPicker();
  }, _fsError));

  // News feeds
  _fsUnsub.push(db.collection('newsFeeds').orderBy('createdAt').onSnapshot(snap => {
    newsFeeds = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderNewsFeedList();
    loadNewsFeeds(true);
  }, _fsError));

  // Shared settings (single doc per key, whole value synced)
  _fsUnsub.push(db.collection('settings').doc('stockTickers').onSnapshot(doc => {
    if (doc.exists) stockTickers = doc.data().value;
    renderStockTickerList(); loadStockQuotes(true);
  }, _fsError));
  _fsUnsub.push(db.collection('settings').doc('weatherLocations').onSnapshot(doc => {
    if (doc.exists) weatherLocations = doc.data().value;
    renderWeatherLocationsList();
  }, _fsError));
  _fsUnsub.push(db.collection('settings').doc('mealDietPrefs').onSnapshot(doc => {
    if (doc.exists) mealDietPrefs = doc.data().value;
  }, _fsError));
  _fsUnsub.push(db.collection('settings').doc('homeAssistant').onSnapshot(doc => {
    if (doc.exists) haConfig = { ...HA_DEFAULTS, ...doc.data().value };
    renderHaEntitySettings(); startHaPolling();
  }, _fsError));
  _fsUnsub.push(db.collection('settings').doc('mowConfig').onSnapshot(doc => {
    if (doc.exists) mowConfig = { ...MOW_CONFIG, ...doc.data().value };
    _mowReco = null;
  }, _fsError));
  _fsUnsub.push(db.collection('settings').doc('calendarPalette').onSnapshot(doc => {
    if (doc.exists && doc.data().value !== calPalette) { calPalette = doc.data().value; refreshCalPalette(); }
  }, _fsError));
  _fsUnsub.push(db.collection('settings').doc('panelReload').onSnapshot(onPanelReloadSnapshot, _fsError));
  _fsUnsub.push(db.collection('settings').doc('schoolDayCycle').onSnapshot(doc => {
    if (doc.exists) schoolDayCycle = { ...SCHOOL_CYCLE_DEFAULTS, ...doc.data().value };
    scdRenderCycleStatus(); scdRenderSubjectDayChecks(); renderCurrentView();
  }, _fsError));

  // One-time localStorage → Firestore migrations. Writes require auth, so only
  // run them once we're actually signed in (re-attach post-auth reaches here).
  if (firebase.auth().currentUser) runFirestoreMigrations();
}

function runFirestoreMigrations() {
  const legacy = lsGet('fh_budgetItems', []);
  if (legacy.length) {
    const batch = db.batch();
    legacy.forEach(item => {
      const { id: _oldId, ...rest } = item; // drop old numeric id
      batch.set(db.collection('budget').doc(), { ...rest, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    });
    batch.commit().then(() => {
      localStorage.removeItem('fh_budgetItems');
      console.log('[Budget] Migrated', legacy.length, 'item(s) from localStorage to Firestore.');
    }).catch(_fsError);
  }

  const legacyMeals = lsGet('fh_mealPlan', {});
  const legacyMealEntries = [];
  Object.entries(legacyMeals).forEach(([dateKey, meals]) => {
    Object.entries(meals).forEach(([mealType, data]) => {
      legacyMealEntries.push({ dateKey, mealType, ...data });
    });
  });
  if (legacyMealEntries.length) {
    const mealBatch = db.batch();
    legacyMealEntries.forEach(entry => {
      mealBatch.set(db.collection('mealPlan').doc(`${entry.dateKey}_${entry.mealType}`), entry);
    });
    mealBatch.commit().then(() => {
      localStorage.removeItem('fh_mealPlan');
      console.log('[MealPlan] Migrated', legacyMealEntries.length, 'meal(s) from localStorage to Firestore.');
    }).catch(_fsError);
  }

  const legacyMembers = lsGet('fh_familyMembers', []);
  if (legacyMembers.length) {
    const memberBatch = db.batch();
    legacyMembers.forEach(m => {
      memberBatch.set(db.collection('familyMembers').doc(), { name: m.name });
    });
    memberBatch.commit().then(() => {
      localStorage.removeItem('fh_familyMembers');
      console.log('[FamilyMembers] Migrated', legacyMembers.length, 'member(s) from localStorage to Firestore.');
    }).catch(_fsError);
  }

  // ICS subscriptions — dedupe by URL so a subscription already added
  // independently on another device doesn't get duplicated.
  const legacyIcs = lsGet('fh_icsSubs', []);
  if (legacyIcs.length) {
    db.collection('icsSubs').get().then(snap => {
      const existingUrls = new Set(snap.docs.map(d => d.data().url));
      const toMigrate = legacyIcs.filter(s => !existingUrls.has(s.url));
      if (!toMigrate.length) { localStorage.removeItem('fh_icsSubs'); return; }
      const batch = db.batch();
      toMigrate.forEach(sub => {
        const { id: _oldId, ...rest } = sub;
        batch.set(db.collection('icsSubs').doc(), { ...rest, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      });
      batch.commit().then(() => {
        localStorage.removeItem('fh_icsSubs');
        console.log('[ICS] Migrated', toMigrate.length, 'subscription(s) from localStorage to Firestore.');
      }).catch(_fsError);
    }).catch(_fsError);
  }

  // Simple record lists — additive migration (matches Budget/FamilyMembers precedent)
  [
    { ls: 'fh_birthdays',     col: 'birthdays',     label: 'Birthdays' },
    { ls: 'fh_school',        col: 'schoolPeriods', label: 'SchoolPeriods' },
    { ls: 'fh_recurring',     col: 'recurringItems', label: 'Recurring' },
    { ls: 'fh_countdowns',    col: 'countdowns',    label: 'Countdowns' },
    { ls: 'fh_mealTemplates', col: 'mealTemplates', label: 'MealTemplates' },
    { ls: 'fh_recipeBox',     col: 'recipeBox',     label: 'RecipeBox' },
  ].forEach(({ ls, col, label }) => {
    const legacy = lsGet(ls, []);
    if (!legacy.length) return;
    const batch = db.batch();
    legacy.forEach(item => {
      const { id: _oldId, ...rest } = item;
      // mealTemplates/recipeBox already carry their own display "YYYY-MM-DD" createdAt —
      // don't clobber it with a server timestamp.
      const data = rest.createdAt ? rest : { ...rest, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
      batch.set(db.collection(col).doc(), data);
    });
    batch.commit().then(() => {
      localStorage.removeItem(ls);
      console.log(`[${label}] Migrated`, legacy.length, 'item(s) from localStorage to Firestore.');
    }).catch(_fsError);
  });

  // Medications + Trash & Recycling → Recurring. Doc ids derive from the old
  // ones, so two devices running this at once write the same docs, not copies.
  [
    { col: 'medications',  prefix: 'med_',   convert: recurringFromMed },
    { col: 'trashPickups', prefix: 'trash_', convert: recurringFromTrash },
  ].forEach(({ col, prefix, convert }) => {
    db.collection(col).get().then(snap => {
      if (snap.empty) return;
      const batch = db.batch();
      snap.docs.forEach(doc => {
        const old = doc.data();
        batch.set(db.collection('recurringItems').doc(prefix + doc.id), {
          ...convert(old),
          createdAt: old.createdAt || firebase.firestore.FieldValue.serverTimestamp(),
        });
        batch.delete(doc.ref);
      });
      batch.commit().then(() => {
        console.log('[Recurring] Migrated', snap.size, `item(s) from ${col}.`);
      }).catch(_fsError);
    }).catch(_fsError);
  });

  // News feeds — dedupe by URL (ships with non-empty BBC/NPR defaults, so every
  // device "has" legacy data even if never customized).
  const legacyNews = lsGet('fh_newsFeeds', []);
  if (legacyNews.length) {
    db.collection('newsFeeds').get().then(snap => {
      const existingUrls = new Set(snap.docs.map(d => d.data().url));
      const toMigrate = legacyNews.filter(f => !existingUrls.has(f.url));
      if (!toMigrate.length) { localStorage.removeItem('fh_newsFeeds'); return; }
      const batch = db.batch();
      toMigrate.forEach(f => {
        const { id: _oldId, ...rest } = f;
        batch.set(db.collection('newsFeeds').doc(), { ...rest, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      });
      batch.commit().then(() => {
        localStorage.removeItem('fh_newsFeeds');
        console.log('[NewsFeeds] Migrated', toMigrate.length, 'feed(s) from localStorage to Firestore.');
      }).catch(_fsError);
    }).catch(_fsError);
  }

  // Shared settings (single doc per key) — migrate only if not already synced
  // elsewhere, so the first device to sign in "wins" rather than clobbering.
  [
    { ls: 'fh_stockTickers',   key: 'stockTickers' },
    { ls: 'fh_wlocations',     key: 'weatherLocations' },
    { ls: 'fh_mealDietPrefs',  key: 'mealDietPrefs' },
    { ls: 'fh_mowConfig',      key: 'mowConfig' },
    { ls: 'fh_schoolDayCycle', key: 'schoolDayCycle' },
    { ls: 'fh_calPalette',     key: 'calendarPalette' },
    { ls: 'fh_haConfig',       key: 'homeAssistant' },   // token is NOT synced — see the Home Assistant section
  ].forEach(({ ls, key }) => {
    const raw = localStorage.getItem(ls);
    if (raw === null) return; // never customized on this device
    db.collection('settings').doc(key).get().then(doc => {
      if (doc.exists) { localStorage.removeItem(ls); return; }
      db.collection('settings').doc(key).set({ value: JSON.parse(raw) }).then(() => {
        localStorage.removeItem(ls);
        console.log(`[Settings] Migrated ${key} from localStorage to Firestore.`);
      }).catch(_fsError);
    }).catch(_fsError);
  });
}

function setupListeners() {
  if (!db) {
    // Fallback to localStorage if Firebase not configured
    todoItems = getLocalList('todo');
    renderTodoList();
    renderLocalList('shopping');
    budgetItems = lsGet('fh_budgetItems', []);
    onBudgetChanged();
    return;
  }

  // Attach now (works with open/test-mode rules), then re-attach whenever
  // Firebase Auth state changes. Production rules gate reads on request.auth,
  // so listeners attached before sign-in get permission-denied and never
  // recover — re-attaching once the user is authenticated is what makes shared
  // state actually load (and an added item render) under those rules.
  attachFirestoreListeners();
  _fsAuthUid = firebase.auth().currentUser?.uid ?? null;
  firebase.auth().onAuthStateChanged(user => {
    const uid = user?.uid ?? null;
    if (uid !== _fsAuthUid) {
      _fsAuthUid = uid;
      attachFirestoreListeners();
    }
  });
}

function renderTodoList() {
  const ul    = document.getElementById('todoList');
  const empty = document.getElementById('todoEmpty');
  if (!ul) return;
  ul.innerHTML = '';
  const hasDone = todoItems.some(i => i.done);
  const doneBtn = document.getElementById('todoClearDoneBtn');
  if (doneBtn) doneBtn.style.display = hasDone ? '' : 'none';
  if (!todoItems.length) { empty.style.display = ''; return; }
  empty.style.display = 'none';

  // Easter egg: last item just got checked off
  const allDone = todoItems.length > 0 && todoItems.every(i => i.done);
  if (allDone && eggCategories.ui) {
    if (!renderTodoList._confettiFired) {
      renderTodoList._confettiFired = true;
      spawnConfetti(3000);
      showToast('🎉 All done! Nothing left to do.', 3000);
      setTimeout(() => { renderTodoList._confettiFired = false; }, 5000);
    }
  } else {
    renderTodoList._confettiFired = false;
  }

  todoItems.forEach(item => {
    const onToggle = db
      ? () => toggleFs('todo', item.id, item.done)
      : () => { item.done = !item.done; saveLocalList('todo', todoItems); renderTodoList(); };
    const onDelete = db
      ? () => deleteFs('todo', item.id)
      : () => { todoItems = todoItems.filter(t => t.id !== item.id); saveLocalList('todo', todoItems); renderTodoList(); };
    ul.appendChild(makeTodoItem(item, onToggle, onDelete));
  });
}

function renderFsList(ulId, emptyId, docs, collection) {
  if (collection === 'shopping') {
    const entries = docs.map(doc => {
      const d = doc.data();
      return { text: d.text, done: d.done, by: d.by,
               onToggle: () => toggleFs(collection, doc.id, d.done),
               onDelete: () => deleteFs(collection, doc.id) };
    });
    renderShopList(entries);
    return;
  }
  const ul = document.getElementById(ulId);
  const empty = document.getElementById(emptyId);
  ul.innerHTML = '';
  if (!docs.length) { empty.style.display = ''; return; }
  empty.style.display = 'none';
  docs.forEach(doc => {
    const d = doc.data();
    ul.appendChild(makeListItem(d.text, d.done, d.by, () => toggleFs(collection, doc.id, d.done), () => deleteFs(collection, doc.id)));
  });
}

async function toggleFs(col, id, done) {
  await db.collection(col).doc(id).update({ done: !done }).catch(_fsWriteError);
}
async function deleteFs(col, id) {
  await db.collection(col).doc(id).delete().catch(_fsWriteError);
}

async function addToFs(col, text, extra = {}) {
  await db.collection(col).add({ text, done: false, by: userName, createdAt: firebase.firestore.FieldValue.serverTimestamp(), ...extra }).catch(_fsWriteError);
}

async function clearDoneFs(col) {
  const snap = await db.collection(col).where('done','==',true).get();
  snap.forEach(doc => doc.ref.delete().catch(_fsWriteError));
}

async function setMealInFs(dateKey, mealType, mealData) {
  if (!db) {
    if (!mealPlan[dateKey]) mealPlan[dateKey] = {};
    mealPlan[dateKey][mealType] = mealData;
    localStorage.setItem('fh_mealPlan', JSON.stringify(mealPlan));
    renderCurrentView();
    return;
  }
  await db.collection('mealPlan').doc(`${dateKey}_${mealType}`).set({ dateKey, mealType, ...mealData }).catch(_fsWriteError);
}

async function deleteMealFromFs(dateKey, mealType) {
  if (!db) {
    if (!mealPlan[dateKey]) return;
    delete mealPlan[dateKey][mealType];
    if (!Object.keys(mealPlan[dateKey]).length) delete mealPlan[dateKey];
    localStorage.setItem('fh_mealPlan', JSON.stringify(mealPlan));
    renderCurrentView();
    return;
  }
  await db.collection('mealPlan').doc(`${dateKey}_${mealType}`).delete().catch(_fsWriteError);
}

// ── Local storage fallback ─────────────────────────────────────
function localKey(col) { return 'fh_' + col; }
function getLocalList(col) { return lsGet(localKey(col), []); }
function saveLocalList(col, items) { localStorage.setItem(localKey(col), JSON.stringify(items)); }

function renderLocalList(col) {
  if (col === 'shopping') {
    const items = getLocalList('shopping');
    const entries = items.map((item, i) => ({
      text: item.text, done: item.done, by: item.by,
      onToggle: () => { items[i].done = !items[i].done; saveLocalList('shopping', items); renderLocalList('shopping'); },
      onDelete: () => { items.splice(i, 1); saveLocalList('shopping', items); renderLocalList('shopping'); },
    }));
    renderShopList(entries);
    return;
  }
  const ulId    = col === 'todo' ? 'todoList' : 'shopList';
  const emptyId = col === 'todo' ? 'todoEmpty' : 'shopEmpty';
  const items   = getLocalList(col);
  const ul      = document.getElementById(ulId);
  const empty   = document.getElementById(emptyId);
  ul.innerHTML  = '';
  if (!items.length) { empty.style.display = ''; return; }
  empty.style.display = 'none';
  items.forEach((item, i) => {
    ul.appendChild(makeListItem(
      item.text, item.done, item.by,
      () => { items[i].done = !items[i].done; saveLocalList(col, items); renderLocalList(col); },
      () => { items.splice(i, 1); saveLocalList(col, items); renderLocalList(col); }
    ));
  });
}

function makeListItem(text, done, by, onToggle, onDelete) {
  const li = document.createElement('li');
  li.className = 'list-item';
  const check = document.createElement('div');
  check.className = 'list-check' + (done ? ' done' : '');
  check.onclick = onToggle;
  const wrap = document.createElement('div');
  wrap.className = 'list-label-wrap';
  const label = document.createElement('span');
  label.className = 'list-label' + (done ? ' done' : '');
  label.textContent = text;
  wrap.appendChild(label);
  if (by) {
    const meta = document.createElement('span');
    meta.className = 'list-meta';
    meta.textContent = by;
    wrap.appendChild(meta);
  }
  const del = document.createElement('button');
  del.className = 'list-delete';
  del.textContent = '✕';
  del.onclick = onDelete;
  li.appendChild(check);
  li.appendChild(wrap);
  li.appendChild(del);
  return li;
}

function makeTodoItem(item, onToggle, onDelete) {
  const li = document.createElement('li');
  li.className = 'list-item';

  const check = document.createElement('div');
  check.className = 'list-check' + (item.done ? ' done' : '');
  check.onclick = () => {
    if (!item.done && eggCategories.ui && /^destroy the ring\.?$/i.test(item.text.trim())) {
      triggerDestroyTheRing(li);
    }
    if (!item.done) comicPow(check);
    onToggle();
  };

  const wrap = document.createElement('div');
  wrap.className = 'list-label-wrap';

  const label = document.createElement('span');
  label.className = 'list-label' + (item.done ? ' done' : '');
  label.textContent = item.text;
  wrap.appendChild(label);

  // Badges row (due date + assignee)
  const today = localDateKey(new Date());
  const hasBadge = item.dueDate || item.assignedTo;
  if (hasBadge) {
    const badges = document.createElement('div');
    badges.className = 'list-badges';
    if (item.dueDate) {
      const overdue = !item.done && item.dueDate < today;
      const badge = document.createElement('span');
      badge.className = 'list-badge list-badge-due' + (overdue ? ' overdue' : '');
      const d = new Date(item.dueDate + 'T12:00:00');
      const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      badge.textContent = overdue ? '⚠️ Overdue · ' + dateStr : '📅 ' + dateStr;
      badges.appendChild(badge);
    }
    if (item.assignedTo) {
      const badge = document.createElement('span');
      badge.className = 'list-badge list-badge-assign';
      badge.textContent = '👤 ' + item.assignedTo;
      badges.appendChild(badge);
    }
    if (item.by) {
      const meta = document.createElement('span');
      meta.className = 'list-meta';
      meta.textContent = 'by ' + item.by;
      badges.appendChild(meta);
    }
    wrap.appendChild(badges);
  } else if (item.by) {
    const meta = document.createElement('span');
    meta.className = 'list-meta';
    meta.textContent = item.by;
    wrap.appendChild(meta);
  }

  const del = document.createElement('button');
  del.className = 'list-delete';
  del.textContent = '✕';
  del.onclick = onDelete;

  li.appendChild(check);
  li.appendChild(wrap);
  li.appendChild(del);
  return li;
}

// ── Family Members ─────────────────────────────────────────────

// Post-fetch pass: override ev.color for events whose title contains a member name.
// Longer names matched first to avoid "Jack" stealing "Jackson's" events.
function applyMemberColors() {
  const colored = familyMembers.filter(m => memberColor(m))
    .map(m => ({ name: m.name, color: memberColor(m) }))
    .sort((a, b) => b.name.length - a.name.length);
  if (!colored.length) return;
  Object.values(calEventCache).forEach(byDate => {
    Object.values(byDate).forEach(evts => {
      evts.forEach(ev => {
        if (ev.holiday) return;
        // Explicit member assignment wins over title-based matching
        if (ev.members?.length) {
          const match = colored.find(m => ev.members.includes(m.name));
          if (match) { ev.color = match.color; return; }
        }
        const title = (ev.summary || '').toLowerCase();
        const match = colored.find(m => title.includes(m.name.toLowerCase()));
        if (match) ev.color = match.color;
      });
    });
  });
}

/** Resolve a free-text member reference to a family member's exact name, or
 *  null. Strips possessives ("Jake's" → "Jake") and matches partials. Longest
 *  names first so "Jack" doesn't shadow "Jackson". */
function resolveFamilyMember(query) {
  if (!query) return null;
  const q = query.trim().toLowerCase().replace(/['’]s\b/g, '').trim();
  if (!q) return null;
  const members = [...familyMembers].sort((a, b) => b.name.length - a.name.length);
  const m = members.find(fm => fm.name.toLowerCase() === q)
         || members.find(fm => fm.name.toLowerCase().includes(q) || q.includes(fm.name.toLowerCase()));
  return m ? m.name : null;
}

/** Find a family member whose name appears as a whole word (optionally
 *  possessive) in an event title, e.g. "Jake's dentist" → "Jake". */
function detectMemberInTitle(title) {
  const t = (title || '').toLowerCase();
  if (!t) return null;
  const members = [...familyMembers].sort((a, b) => b.name.length - a.name.length);
  const hit = members.find(fm => {
    const name = fm.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${name}(['’]s)?\\b`).test(t);
  });
  return hit ? hit.name : null;
}

async function setFamilyMemberColor(idOrIndex, color) {
  const m = typeof idOrIndex === 'string'
    ? familyMembers.find(m => m.id === idOrIndex)
    : familyMembers[idOrIndex];
  if (!m) return;
  m.color = color || null;
  if (db) {
    try {
      await db.collection('familyMembers').doc(m.id).update({ color: color || null });
    } catch (e) { showFamilyMemberError(e); }
  } else {
    localStorage.setItem('fh_familyMembers', JSON.stringify(familyMembers));
  }
  if (googleToken) loadAllCalendars();
}

function renderFamilyMemberList() {
  const el = document.getElementById('familyMemberList');
  if (!el) return;
  el.innerHTML = '';
  if (!familyMembers.length) {
    el.innerHTML = '<div style="font-size:.82rem;color:var(--muted);padding:4px 0">No members yet.</div>';
  } else {
    const last = familyMembers.length - 1;
    familyMembers.forEach((m, i) => {
      const row = document.createElement('div');
      row.style.cssText = 'background:var(--surface2);border-radius:8px;padding:8px 10px;font-size:.84rem;margin-bottom:6px';
      const removeArg = db ? `'${m.id}'` : i;
      const genderArg = db ? `'${m.id}'` : i;
      const colorArg  = db ? `'${m.id}'` : i;
      const phoneArg  = db ? `'${m.id}'` : i;
      const btnStyle = 'background:none;border:none;color:var(--muted);cursor:pointer;font-size:.85rem;line-height:1;padding:0 3px';
      row.innerHTML = `
        <div style="display:flex;align-items:center;gap:6px">
          <span style="flex:1">👤 ${esc(m.name)}</span>
          ${activePalette()
            ? `<span class="palette-dot" style="background:${memberColor(m)}" title="Color from the ${esc(activePalette().label)} palette"></span>`
            : `<input type="color" value="${m.color || '#6c8ef5'}"
                 title="Calendar event color for ${esc(m.name)}"
                 class="lc-color"
                 onchange="setFamilyMemberColor(${colorArg},this.value)"
                 style="width:24px;height:24px;border:none;border-radius:4px;cursor:pointer;padding:0;background:none;flex-shrink:0;opacity:${m.color ? '1' : '0.4'}"
                 oninput="this.style.opacity='1'">`}
          <select onchange="setFamilyMemberGender(${genderArg},this.value)"
                  style="font-size:.75rem;padding:2px 4px;border-radius:5px;background:var(--surface);border:1px solid rgba(255,255,255,.15);color:var(--text);cursor:pointer"
                  title="Pronouns used by the assistant">
            <option value="neutral" ${(m.gender||'neutral')==='neutral'?'selected':''}>they/them</option>
            <option value="male"    ${m.gender==='male'   ?'selected':''}>he/him</option>
            <option value="female"  ${m.gender==='female' ?'selected':''}>she/her</option>
          </select>
          <button onclick="moveFamilyMember(${i},-1)" ${i === 0 ? 'disabled' : ''} style="${btnStyle};opacity:${i === 0 ? '.25' : '1'}" title="Move up">▲</button>
          <button onclick="moveFamilyMember(${i}, 1)" ${i === last ? 'disabled' : ''} style="${btnStyle};opacity:${i === last ? '.25' : '1'}" title="Move down">▼</button>
          <button onclick="removeFamilyMember(${removeArg})" style="${btnStyle};font-size:1rem" title="Remove">✕</button>
        </div>
        <div style="display:flex;align-items:center;gap:6px;margin-top:6px">
          <span style="font-size:.75rem;color:var(--muted);flex-shrink:0">📱 SMS</span>
          <input type="tel" placeholder="Phone number" value="${esc(m.phone || '')}"
                 style="flex:1;font-size:.78rem;padding:3px 6px;border-radius:5px;background:var(--surface);border:1px solid rgba(255,255,255,.15);color:var(--text)"
                 onchange="setFamilyMemberPhone(${phoneArg},this.value)" />
        </div>`;
      el.appendChild(row);
    });
  }
  populateTodoAssigneeDropdown();
  populateChoreAssigneeDropdown();
}

async function setFamilyMemberGender(idOrIndex, gender) {
  const m = typeof idOrIndex === 'string'
    ? familyMembers.find(m => m.id === idOrIndex)
    : familyMembers[idOrIndex];
  if (!m) return;
  m.gender = gender;
  if (db) {
    try {
      await db.collection('familyMembers').doc(m.id).update({ gender });
      // onSnapshot will re-render
    } catch (e) { showFamilyMemberError(e); }
  } else {
    localStorage.setItem('fh_familyMembers', JSON.stringify(familyMembers));
    renderFamilyMemberList();
  }
}

async function setFamilyMemberPhone(idOrIndex, phone) {
  const m = typeof idOrIndex === 'string'
    ? familyMembers.find(m => m.id === idOrIndex)
    : familyMembers[idOrIndex];
  if (!m) return;
  m.phone = phone;
  if (db) {
    try {
      await db.collection('familyMembers').doc(m.id).update({ phone });
    } catch (e) { showFamilyMemberError(e); }
  } else {
    localStorage.setItem('fh_familyMembers', JSON.stringify(familyMembers));
  }
}

/** Surface a family-member write failure inline instead of swallowing it.
    A Firestore permission-denied here usually means the project's security
    rules deny writes (e.g. expired test-mode rules) — point the user there. */
function showFamilyMemberError(e) {
  const box = document.getElementById('familyMemberError');
  if (!box) return;
  if (!e) { box.style.display = 'none'; box.textContent = ''; return; }
  const msg = e?.message || String(e);
  const denied = e?.code === 'permission-denied' || /permission|insufficient/i.test(msg);
  box.textContent = firebaseAuthError
    ? '⚠️ Couldn’t save — you’re signed in to Google but not to the database. Enable Google under Firebase Console → Authentication → Sign-in method, then sign out and back in.'
    : denied
      ? '⚠️ Couldn’t save — Firestore denied the write. Check your database security rules (your email must be in the allow-list).'
      : '⚠️ Couldn’t save: ' + msg;
  box.style.display = '';
}

async function addFamilyMember() {
  const input = document.getElementById('newFamilyMemberInput');
  const name  = input.value.trim();
  if (!name) return;
  showFamilyMemberError(null);
  if (db) {
    try {
      await db.collection('familyMembers').add({ name, order: familyMembers.length, gender: 'neutral', color: null });
      input.value = '';   // clear only after the write is accepted
      // onSnapshot updates familyMembers + renderFamilyMemberList
    } catch (e) {
      console.error('addFamilyMember', e);
      showFamilyMemberError(e);   // keep the typed name so it isn't lost
    }
    return;
  }
  input.value = '';
  familyMembers.push({ name });
  localStorage.setItem('fh_familyMembers', JSON.stringify(familyMembers));
  renderFamilyMemberList();
}

async function removeFamilyMember(idOrIndex) {
  if (db) {
    try {
      await db.collection('familyMembers').doc(idOrIndex).delete();
      // onSnapshot updates familyMembers + renderFamilyMemberList
    } catch (e) { showFamilyMemberError(e); }
    return;
  }
  familyMembers.splice(idOrIndex, 1);
  localStorage.setItem('fh_familyMembers', JSON.stringify(familyMembers));
  renderFamilyMemberList();
}

async function moveFamilyMember(index, direction) {
  const swap = index + direction;
  if (swap < 0 || swap >= familyMembers.length) return;
  [familyMembers[index], familyMembers[swap]] = [familyMembers[swap], familyMembers[index]];
  if (db) {
    try {
      const batch = db.batch();
      familyMembers.forEach((m, i) => {
        batch.update(db.collection('familyMembers').doc(m.id), { order: i });
      });
      await batch.commit();
      // onSnapshot will re-render
    } catch (e) { showFamilyMemberError(e); }
  } else {
    localStorage.setItem('fh_familyMembers', JSON.stringify(familyMembers));
    renderFamilyMemberList();
  }
}

function populateTodoAssigneeDropdown() {
  const sel = document.getElementById('todoAssignee');
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="">— anyone —</option>';
  familyMembers.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.name;
    opt.textContent = m.name;
    sel.appendChild(opt);
  });
  sel.value = current;
}

// ── Add/clear helpers ──────────────────────────────────────────
function toggleTodoExtra() {
  document.getElementById('todoExtra').classList.toggle('open');
}

function addTodo() {
  const input      = document.getElementById('todoInput');
  const text       = input.value.trim();
  if (!text) return;
  const dueDate    = document.getElementById('todoDueDate').value   || null;
  const assignedTo = document.getElementById('todoAssignee').value  || null;
  input.value      = '';
  document.getElementById('todoDueDate').value   = '';
  document.getElementById('todoAssignee').value  = '';
  document.getElementById('todoExtra').classList.remove('open');

  const extra = {};
  if (dueDate)    extra.dueDate    = dueDate;
  if (assignedTo) extra.assignedTo = assignedTo;

  if (db) {
    addToFs('todo', text, extra);
  } else {
    const item = { id: String(Date.now()), text, done: false, by: userName, ...extra };
    todoItems.push(item);
    saveLocalList('todo', todoItems);
    renderTodoList();
    renderCurrentView();
  }
}

function renderShopList(entries) {
  const ul    = document.getElementById('shopList');
  const empty = document.getElementById('shopEmpty');
  if (!ul) return;
  ul.innerHTML = '';
  shopItemsCache = entries.map(({ text, done, by }) => ({ text, done, by }));
  const hasDone = entries.some(i => i.done);
  const hasAny  = entries.length > 0;
  const doneBtn = document.getElementById('shopClearDoneBtn');
  const allBtn  = document.getElementById('shopClearAllBtn');
  if (doneBtn) doneBtn.style.display = hasDone ? '' : 'none';
  if (allBtn)  allBtn.style.display  = hasAny  ? '' : 'none';
  if (!entries.length) { empty.style.display = ''; return; }
  empty.style.display = 'none';
  entries.forEach(item => ul.appendChild(makeListItem(item.text, item.done, item.by, item.onToggle, item.onDelete)));

  // Easter egg: exactly 9 pending items
  const pendingCount = entries.filter(i => !i.done).length;
  if (pendingCount === 9 && eggCategories.ui) triggerOneRing();
}

let _oneRingShown = false;
function triggerOneRing() {
  if (_oneRingShown) return;
  _oneRingShown = true;
  const card = document.getElementById('shopCard');
  if (!card) return;
  const banner = document.createElement('div');
  banner.className = 'one-ring-banner';
  banner.textContent = '💍 One list to rule them all.';
  card.appendChild(banner);
  requestAnimationFrame(() => banner.classList.add('one-ring-banner-show'));
  setTimeout(() => {
    banner.classList.remove('one-ring-banner-show');
    banner.addEventListener('transitionend', () => { banner.remove(); _oneRingShown = false; }, { once: true });
  }, 4000);
}

function addShop() {
  const input = document.getElementById('shopInput');
  const text  = input.value.trim();
  if (!text) return;
  input.value = '';
  if (db) { addToFs('shopping', text); }
  else {
    const items = getLocalList('shopping');
    items.push({ text, done: false, by: userName });
    saveLocalList('shopping', items);
    renderLocalList('shopping');
  }
}

function clearDoneTodo()     { db ? clearDoneFs('todo')     : clearDoneLocal('todo'); }
function clearDoneShopping() { db ? clearDoneFs('shopping') : clearDoneLocal('shopping'); }

async function clearAllFs(col) {
  const snap = await db.collection(col).get();
  snap.forEach(doc => doc.ref.delete().catch(_fsWriteError));
}
function clearAllLocal(col) {
  if (col === 'todo') {
    todoItems = [];
    saveLocalList('todo', todoItems);
    renderTodoList();
    renderCurrentView();
  } else {
    saveLocalList(col, []);
    renderLocalList(col);
  }
}
function clearAllShopping() {
  if (!confirm('Clear all shopping items?')) return;
  db ? clearAllFs('shopping') : clearAllLocal('shopping');
}

function clearDoneLocal(col) {
  if (col === 'todo') {
    todoItems = todoItems.filter(i => !i.done);
    saveLocalList('todo', todoItems);
    renderTodoList();
    renderCurrentView();
  } else {
    const items = getLocalList(col).filter(i => !i.done);
    saveLocalList(col, items);
    renderLocalList(col);
  }
}

// ── Chore Chart ────────────────────────────────────────────────

function renderChoreCard() {
  const body = document.getElementById('choreCardBody');
  if (!body) return;
  const today = localDateKey(new Date());

  if (!familyMembers.length) {
    body.innerHTML = '<div class="list-empty" style="display:block">Add family members in Settings to get started.</div>';
    return;
  }

  body.innerHTML = '';

  const inBottom = widgetPlacement.chores === 'bottom';
  const container = document.createElement('div');
  if (inBottom) container.className = 'chore-members-row';
  body.appendChild(container);

  familyMembers.forEach(member => {
    const memberChores = choreItems.filter(c => c.assignedTo === member.id);
    if (!memberChores.length && choreItems.length) return; // skip memberless members when chores exist for others

    const section = document.createElement('div');
    section.className = 'chore-member-section';

    // Header row: name + points badge
    const header = document.createElement('div');
    header.className = 'chore-member-header';
    const pts = member.points || 0;
    const threshold = member.rewardThreshold || 100;
    const pct = Math.min(100, Math.round((pts / threshold) * 100));
    const rewardLabel = member.rewardName ? ` → ${member.rewardName}` : '';
    header.innerHTML = `
      <span class="chore-member-name" style="color:${memberColor(member) || 'var(--accent)'}">
        ${esc(member.name)}
      </span>
      <span class="chore-pts-total">${pts} / ${threshold} pts${rewardLabel}</span>
      ${pts >= threshold
        ? `<button class="btn btn-sm chore-redeem-btn" onclick="redeemChoreReward('${member.id}')">${icon('gift', true)}Redeem!</button>`
        : ''}
    `;
    section.appendChild(header);

    // Progress bar
    const barWrap = document.createElement('div');
    barWrap.className = 'chore-progress-wrap';
    barWrap.innerHTML = `<div class="chore-progress-fill" style="width:${pct}%"></div>`;
    section.appendChild(barWrap);

    // Chore list
    if (memberChores.length) {
      const ul = document.createElement('ul');
      ul.className = 'chore-list';
      memberChores.forEach(chore => {
        const doneToday = chore.doneDate === today;
        const li = document.createElement('li');
        li.className = 'chore-item' + (doneToday ? ' chore-done' : '');
        li.innerHTML = `
          <div class="chore-check${doneToday ? ' done' : ''}" onclick="toggleChore('${chore.id}','${member.id}',${chore.points || 1},${doneToday})">
            ${doneToday ? '✓' : ''}
          </div>
          <span class="chore-text">${esc(chore.text)}</span>
          <span class="chore-pts-badge">+${chore.points || 1}</span>
          <button class="chore-del-btn" onclick="deleteChore('${chore.id}')" title="Remove chore" aria-label="Remove chore">✕</button>
        `;
        ul.appendChild(li);
      });
      section.appendChild(ul);
    } else {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:.78rem;color:var(--muted);padding:4px 0 6px';
      empty.textContent = 'No chores assigned yet.';
      section.appendChild(empty);
    }

    container.appendChild(section);
  });

  // Unassigned chores (no matching member)
  const unassigned = choreItems.filter(c => !familyMembers.find(m => m.id === c.assignedTo));
  if (unassigned.length) {
    const section = document.createElement('div');
    section.className = 'chore-member-section';
    section.innerHTML = `<div class="chore-member-header"><span class="chore-member-name" style="color:var(--muted)">Unassigned</span></div>`;
    const ul = document.createElement('ul');
    ul.className = 'chore-list';
    unassigned.forEach(chore => {
      const li = document.createElement('li');
      li.className = 'chore-item';
      li.innerHTML = `
        <div class="chore-check"></div>
        <span class="chore-text">${esc(chore.text)}</span>
        <span class="chore-pts-badge">+${chore.points || 1}</span>
        <button class="chore-del-btn" onclick="deleteChore('${chore.id}')" title="Remove" aria-label="Remove">✕</button>
      `;
      ul.appendChild(li);
    });
    section.appendChild(ul);
    container.appendChild(section);
  }
}

async function toggleChore(choreId, memberId, pts, wasDone) {
  const today = localDateKey(new Date());
  const newDoneDate = wasDone ? null : today;
  const pointsDelta = wasDone ? -(pts) : pts;

  if (db) {
    const batch = db.batch();
    batch.update(db.collection('chores').doc(choreId), { doneDate: newDoneDate });
    batch.update(db.collection('familyMembers').doc(memberId), {
      points: firebase.firestore.FieldValue.increment(pointsDelta)
    });
    await batch.commit().catch(_fsWriteError);
  } else {
    const chore = choreItems.find(c => c.id === choreId);
    if (chore) chore.doneDate = newDoneDate;
    const member = familyMembers.find(m => m.id === memberId);
    if (member) member.points = Math.max(0, (member.points || 0) + pointsDelta);
    renderChoreCard();
  }

  // Check for reward threshold
  if (!wasDone) {
    const member = familyMembers.find(m => m.id === memberId);
    if (member) {
      const newPts = (member.points || 0) + pointsDelta;
      if (newPts >= (member.rewardThreshold || 100)) {
        spawnConfetti(2500);
        showToast(`🎉 ${member.name} earned: ${member.rewardName || 'their reward'}!`, 4000);
      }
    }
  }
}

async function addChore() {
  const textEl   = document.getElementById('choreInput');
  const ptsEl    = document.getElementById('chorePoints');
  const memberEl = document.getElementById('choreAssignee');
  const text   = textEl.value.trim();
  const pts    = Math.max(1, parseInt(ptsEl.value) || 5);
  const assignedTo = memberEl.value;
  if (!text) return;
  textEl.value = '';

  const item = { text, points: pts, assignedTo, doneDate: null, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
  if (db) {
    await db.collection('chores').add(item).catch(_fsWriteError);
  } else {
    choreItems.push({ id: String(Date.now()), ...item, createdAt: new Date() });
    renderChoreCard();
  }
}

async function deleteChore(id) {
  if (db) {
    await db.collection('chores').doc(id).delete().catch(_fsWriteError);
  } else {
    choreItems = choreItems.filter(c => c.id !== id);
    renderChoreCard();
  }
}

async function redeemChoreReward(memberId) {
  const member = familyMembers.find(m => m.id === memberId);
  if (!member) return;
  if (!confirm(`Redeem "${member.rewardName || 'reward'}" for ${member.name} and reset their points to 0?`)) return;
  if (db) {
    await db.collection('familyMembers').doc(memberId).update({ points: 0 }).catch(_fsWriteError);
  } else {
    member.points = 0;
    renderChoreCard();
  }
  showToast(`✅ Reward redeemed for ${member.name}!`, 2500);
}

function renderChoreRewardList() {
  const el = document.getElementById('choreRewardList');
  if (!el) return;
  el.innerHTML = '';
  if (!familyMembers.length) {
    el.innerHTML = '<div style="font-size:.82rem;color:var(--muted)">Add family members in Settings → ✅ To-Do first.</div>';
    return;
  }
  familyMembers.forEach(m => {
    const row = document.createElement('div');
    row.style.cssText = 'background:var(--surface2);border-radius:8px;padding:10px 12px;margin-bottom:10px';
    row.innerHTML = `
      <div style="font-weight:var(--weight-semi);margin-bottom:8px;color:${memberColor(m) || 'var(--accent)'}">
        ${esc(m.name)}
        <span style="font-weight:400;color:var(--muted);margin-left:6px;font-size:.8rem">${m.points || 0} pts earned</span>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <label style="font-size:.8rem;color:var(--muted);flex:none">Reward</label>
        <input type="text" class="chore-reward-name" data-id="${m.id}"
               value="${esc(m.rewardName || '')}" placeholder="e.g. Pizza night"
               style="flex:1;min-width:120px" />
        <label style="font-size:.8rem;color:var(--muted);flex:none">at</label>
        <input type="number" class="chore-reward-threshold" data-id="${m.id}"
               value="${m.rewardThreshold || 100}" min="1" max="9999"
               style="width:70px" />
        <label style="font-size:.8rem;color:var(--muted);flex:none">pts</label>
      </div>
    `;
    el.appendChild(row);
  });
}

async function saveChoreRewards() {
  const nameInputs      = document.querySelectorAll('.chore-reward-name');
  const threshInputs    = document.querySelectorAll('.chore-reward-threshold');
  const updates = [];
  nameInputs.forEach(inp => {
    const id        = inp.dataset.id;
    const name      = inp.value.trim();
    const threshEl  = document.querySelector(`.chore-reward-threshold[data-id="${id}"]`);
    const threshold = Math.max(1, parseInt(threshEl?.value) || 100);
    const m         = familyMembers.find(m => m.id === id);
    if (!m) return;
    m.rewardName      = name;
    m.rewardThreshold = threshold;
    if (db) updates.push(db.collection('familyMembers').doc(id).update({ rewardName: name, rewardThreshold: threshold }).catch(_fsWriteError));
  });
  await Promise.all(updates);
  if (!db) renderChoreCard();
}

function populateChoreAssigneeDropdown() {
  const sel = document.getElementById('choreAssignee');
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = '<option value="">— anyone —</option>';
  familyMembers.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.name;
    sel.appendChild(opt);
  });
  if (prev) sel.value = prev;
}

// ── Meal Planning ──────────────────────────────────────────────
function openMealModal(dateKey, mealType) {
  _mealDate = dateKey;
  _mealType = mealType;
  _mealSuggestions = [];

  const dt        = new Date(dateKey + 'T12:00:00');
  const dateLabel = dt.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  const typeLabel = mealType === 'all' ? 'All Meals'
                  : mealType.charAt(0).toUpperCase() + mealType.slice(1);

  const STYLE_PLACEHOLDERS = {
    breakfast: 'e.g. egg-based, smoothie bowl, savory, high-protein, quick grab-and-go…',
    lunch:     'e.g. light salad, warm soup, sandwich, grain bowl, low-carb…',
    dinner:    'e.g. Italian, quick Asian, comfort food, Mediterranean, grilled…',
    all:       'e.g. Italian, quick Asian, comfort food, Mediterranean, 30-min…',
  };
  const PANTRY_PLACEHOLDERS = {
    breakfast: 'e.g. eggs, oats, Greek yogurt, berries, bananas, almond milk…',
    lunch:     'e.g. deli turkey, canned tuna, lettuce, avocado, whole-grain bread…',
    dinner:    'e.g. chicken breasts, pasta, canned tomatoes, frozen shrimp…',
    all:       'e.g. chicken breasts, pasta, canned tomatoes, frozen shrimp…',
  };

  document.getElementById('mealModalTitle').innerHTML      = icon('utensils') + esc(typeLabel);
  document.getElementById('mealModalSubtitle').textContent = dateLabel;
  document.getElementById('mealStyleInput').value          = '';
  document.getElementById('mealStyleInput').placeholder    = STYLE_PLACEHOLDERS[mealType] || STYLE_PLACEHOLDERS.all;
  document.getElementById('mealPantryInput').value         = mealPantryDef;
  document.getElementById('mealPantryInput').placeholder   = PANTRY_PLACEHOLDERS[mealType] || PANTRY_PLACEHOLDERS.all;
  document.getElementById('mealUseCalendar').checked       = true;
  document.getElementById('mealSuggestionsWrap').innerHTML = '';
  document.getElementById('mealGenerateBtn').disabled      = false;

  _manualMealIngredients = [];
  document.getElementById('manualMealName').value = '';
  document.getElementById('manualMealIngredientInput').value = '';
  document.getElementById('manualMealSaveToBox').checked = false;
  document.getElementById('manualMealTypeSelect').style.display = mealType === 'all' ? '' : 'none';
  document.getElementById('manualMealTypeSelect').value = mealType === 'all' ? 'dinner' : mealType;
  renderManualIngredientList();
  document.getElementById('recipeBoxSearch').value = '';
  clearRecipeImport();
  renderRecipeBoxPicker();

  selectMealModalTab('ai');
  document.getElementById('mealModal').style.display       = 'flex';
  trapFocus(document.querySelector('#mealModal .modal'), null, closeMealModal);
}

/** Switch between the AI Suggest / Type It In / Recipe Box panels in the Add-a-Meal modal. */
function selectMealModalTab(mode) {
  document.querySelectorAll('#mealModal .event-tab').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  document.getElementById('mealTabAi').style.display        = mode === 'ai'        ? '' : 'none';
  document.getElementById('mealTabManual').style.display    = mode === 'manual'    ? '' : 'none';
  document.getElementById('mealTabRecipebox').style.display = mode === 'recipebox' ? '' : 'none';
}

function closeMealModal() {
  document.getElementById('mealModal').style.display = 'none';
  releaseFocusTrap();
}

// ── Provider selector ─────────────────────────────────────────
function setMealProvider(provider, save = true) {
  mealAiProvider = 'gemini'; // always gemini
  if (save) localStorage.setItem('fh_mealAiProvider', 'gemini');
}

// Call the selected AI provider
async function callMealAI(prompt) {
  const key = mealAiKey;

  if (mealAiProvider === 'gemini') {
    // ── Google Gemini ──────────────────────────────────────────
    const resp = await geminiFetch({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.85, maxOutputTokens: 8192 },
    });
    if (!resp.ok) {
      const err    = await resp.json().catch(() => ({}));
      const status = err.error?.status  || '';
      const msg    = err.error?.message || `Gemini HTTP ${resp.status}`;
      if (resp.status === 429 || status === 'RESOURCE_EXHAUSTED') {
        showAIQuotaError('gemini', msg); return null;
      }
      if (resp.status === 403 || status === 'PERMISSION_DENIED') {
        showAIPermissionError('gemini', msg); return null;
      }
      throw new Error(`[${resp.status} ${status}] ${msg}`);
    }
    const data = await resp.json();
    const raw  = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    // Strip optional markdown fences the model may add
    return raw.replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'').trim();

  } else { // openai
    const resp = await fetch(`${OPENAI_API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        messages: [
          { role: 'system', content: 'You are a helpful family meal planning assistant. Always respond with valid JSON only.' },
          { role: 'user',   content: prompt }
        ],
        temperature: 0.85,
        max_tokens: 2400
      })
    });
    if (!resp.ok) {
      const err  = await resp.json().catch(() => ({}));
      const code = err.error?.code || '';
      const msg  = err.error?.message || `OpenAI error ${resp.status}`;
      if (resp.status === 429 || code === 'insufficient_quota' || code === 'rate_limit_exceeded') {
        showAIQuotaError('openai', msg);
        return null;
      }
      throw new Error(msg);
    }
    const data = await resp.json();
    return data.choices[0].message.content.trim()
               .replace(/^```json\s*/,'').replace(/\s*```$/,'');
  }
}

function showAIQuotaError(provider, rawMsg = '') {
  const isGemini = provider === 'gemini';
  document.getElementById('mealSuggestionsWrap').innerHTML = `
    <div style="background:var(--surface2);border-radius:10px;padding:16px;font-size:.85rem;border:1px solid var(--accent2)">
      <strong style="color:var(--accent2)">⚠️ ${isGemini ? 'Gemini' : 'OpenAI'} — rate limited</strong><br><br>
      ${isGemini ? `
        ${rawMsg.includes('limit: 0') ? `
        <strong>Your project's free tier is set to 0.</strong><br><br>
        This happens when Google Cloud <strong>billing is enabled</strong> on the project that owns your key —
        billing disables the free tier without granting paid access automatically.<br><br>
        <strong>Fix — create a fresh key in a billing-free project:</strong>
        <ol style="margin:8px 0 10px 18px;line-height:2">
          <li>Go to <a href="https://aistudio.google.com/apikey" target="_blank" style="color:var(--accent)">aistudio.google.com/apikey ↗</a></li>
          <li>Click <strong>Create API key</strong></li>
          <li>In the project dropdown choose <strong>Create a new project</strong> (don't reuse an existing billing-enabled project)</li>
          <li>Copy the new key and paste it in <strong>Settings → 🤖 Assistant</strong></li>
        </ol>` : `
        Possible causes:<br>
        <ul style="margin:6px 0 10px 18px;line-height:1.9">
          <li>Free-tier daily limit reached (resets midnight PT)</li>
          <li>The <strong>Generative Language API</strong> isn't enabled —
              <a href="https://console.cloud.google.com/apis/library/generativelanguage.googleapis.com"
                 target="_blank" style="color:var(--accent)">enable it ↗</a></li>
          <li>Try a <a href="https://aistudio.google.com/apikey" target="_blank"
              style="color:var(--accent)">fresh key in a new project ↗</a></li>
        </ul>`}` : `
        Your OpenAI account is out of credits. Add billing at
        <a href="https://platform.openai.com/settings/organization/billing"
           target="_blank" style="color:var(--accent)">platform.openai.com/billing ↗</a>,
        or switch to free <strong>Google Gemini</strong> in Settings → 🤖 Assistant.<br><br>`
      }
      ${rawMsg ? `<details style="margin-top:4px"><summary style="cursor:pointer;color:var(--muted);font-size:.75rem">Raw API error</summary>
        <code style="font-size:.72rem;color:var(--muted);word-break:break-all">${esc(rawMsg)}</code></details>` : ''}
    </div>`;
  document.getElementById('mealGenerateBtn').disabled = false;
}

// ── News Feed ────────────────────────────────────────────────────────────────

const NEWS_CACHE_TTL  = 30 * 60 * 1000; // 30 min

let newsFeeds        = lsGet('fh_newsFeeds', [
  { id: 'nf_bbc',  label: 'BBC News', url: 'https://feeds.bbci.co.uk/news/rss.xml' },
  { id: 'nf_npr',  label: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml' },
]);
let newsHeadlineCount = lsGet('fh_newsHeadlineCount', 5);

// One-time migration: AP retired feeds.apnews.com (host no longer resolves).
// Swap any persisted AP feed for the working NPR feed.
(() => {
  const ap = newsFeeds.find(f => /apnews\.com/i.test(f.url));
  if (ap) {
    ap.id = 'nf_npr'; ap.label = 'NPR News'; ap.url = 'https://feeds.npr.org/1001/rss.xml';
    localStorage.setItem('fh_newsFeeds', JSON.stringify(newsFeeds));
    localStorage.removeItem('fh_newsCache'); // drop stale cache so the new feed loads
  }
})();

function saveNewsFeeds() {
  localStorage.setItem('fh_newsFeeds',         JSON.stringify(newsFeeds));
  localStorage.setItem('fh_newsHeadlineCount', JSON.stringify(newsHeadlineCount));
}

async function fetchFeed(url) {
  // Try direct first (some feeds send CORS headers), then fall back to the
  // server-side Netlify proxy which avoids CORS entirely.
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.ok) return await r.text();
  } catch {}
  const r = await fetch(`/.netlify/functions/news?url=${encodeURIComponent(url)}`, { cache: 'no-store' });
  return r.ok ? r.text() : '';
}

function parseRssItems(xmlText, label, count) {
  try {
    const doc   = new DOMParser().parseFromString(xmlText, 'application/xml');
    const items = [...doc.querySelectorAll('item, entry')].slice(0, count);
    return items.map(item => ({
      title: item.querySelector('title')?.textContent?.trim() || '',
      link:  item.querySelector('link')?.textContent?.trim() ||
             item.querySelector('link')?.getAttribute('href') || '#',
      pub:   item.querySelector('pubDate, published, updated')?.textContent?.trim() || '',
      source: label,
    }));
  } catch { return []; }
}

async function loadNewsFeeds(force = false) {
  const el = document.getElementById('newsBody');
  if (!el) return;
  if (!newsFeeds.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:8px 0">No feeds configured. Add some in ⚙️ Settings → 📊 Feeds.</div>';
    return;
  }

  const cacheKey  = 'fh_newsCache';
  const cacheTime = 'fh_newsCacheTime';
  const now       = Date.now();
  const cached    = lsGet(cacheKey, null);
  const cachedAt  = parseInt(localStorage.getItem(cacheTime) || '0');

  if (!force && cached && (now - cachedAt) < NEWS_CACHE_TTL) {
    renderNewsCard(cached);
    return;
  }

  el.innerHTML = '<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:8px 0">Loading…</div>';

  try {
    const results = await Promise.all(
      newsFeeds.map(async f => {
        try {
          const xml = await fetchFeed(f.url);
          return parseRssItems(xml, f.label, newsHeadlineCount);
        } catch { return []; }
      })
    );
    // Interleave: one headline per feed, round-robin, up to newsHeadlineCount * feeds
    const interleaved = [];
    const maxPerFeed  = newsHeadlineCount;
    for (let i = 0; i < maxPerFeed; i++) {
      results.forEach(feedItems => { if (feedItems[i]) interleaved.push(feedItems[i]); });
    }
    localStorage.setItem(cacheKey,  JSON.stringify(interleaved));
    localStorage.setItem(cacheTime, String(now));
    renderNewsCard(interleaved);
  } catch (e) {
    el.innerHTML = `<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:8px 0">Could not load feeds.</div>`;
  }
}

function renderNewsCard(items) {
  panelTickerNews = items || [];
  renderPanelTicker();
  const el = document.getElementById('newsBody');
  if (!el) return;
  if (!items?.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:8px 0">No headlines found.</div>';
    return;
  }
  el.innerHTML = items.map(item => `
    <div class="news-item">
      <span class="news-source">${esc(item.source)}</span>
      <a class="news-headline" href="${safeUrl(item.link)}" target="_blank" rel="noopener">${esc(item.title)}</a>
    </div>`).join('');
}

function renderNewsFeedList() {
  const el = document.getElementById('newsFeedList');
  if (!el) return;
  el.innerHTML = '';
  if (!newsFeeds.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.78rem;padding:4px 0">No feeds yet.</div>';
    return;
  }
  newsFeeds.forEach((f, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px solid rgba(128,128,128,.1)';
    row.innerHTML = `
      <span style="flex:0 0 70px;font-size:.8rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(f.url)}">${esc(f.label)}</span>
      <span style="flex:1;font-size:.75rem;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.url)}</span>
      <button style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:.85rem" onclick="removeNewsFeed('${f.id}')">✕</button>`;
    el.appendChild(row);
  });
}

async function addNewsFeed() {
  const label = document.getElementById('newsFeedLabel').value.trim();
  const url   = document.getElementById('newsFeedUrl').value.trim();
  if (!label || !url) return;
  if (db) {
    await db.collection('newsFeeds').add({ label, url, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(_fsWriteError);
  } else {
    newsFeeds.push({ id: 'nf_' + Date.now(), label, url });
    saveNewsFeeds();
    renderNewsFeedList();
    loadNewsFeeds(true);
  }
  document.getElementById('newsFeedLabel').value = '';
  document.getElementById('newsFeedUrl').value   = '';
}

async function removeNewsFeed(id) {
  if (db) {
    await db.collection('newsFeeds').doc(id).delete().catch(_fsWriteError);
  } else {
    newsFeeds = newsFeeds.filter(f => f.id !== id);
    saveNewsFeeds();
    renderNewsFeedList();
    loadNewsFeeds(true);
  }
}

// ── Stock Ticker ──────────────────────────────────────────────────────────────

const STOCK_CACHE_TTL  = 5 * 60 * 1000; // 5 min
const YAHOO_QUOTE_URL  = 'https://query1.finance.yahoo.com/v7/finance/quote?symbols=';

let stockTickers = lsGet('fh_stockTickers', []);

function saveStockTickers() {
  saveFsSetting('stockTickers', 'fh_stockTickers', stockTickers);
}

async function loadStockQuotes(force = false) {
  const el = document.getElementById('stockBody');
  if (!el) return;
  if (!stockTickers.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:8px 0">Add tickers in ⚙️ Settings → 📊 Feeds.</div>';
    return;
  }

  const cacheKey  = 'fh_stockCache';
  const cacheTime = 'fh_stockCacheTime';
  const now       = Date.now();
  const cached    = lsGet(cacheKey, null);
  const cachedAt  = parseInt(localStorage.getItem(cacheTime) || '0');

  if (!force && cached && (now - cachedAt) < STOCK_CACHE_TTL) {
    renderStockCard(cached);
    return;
  }

  el.innerHTML = '<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:8px 0">Loading…</div>';

  const symbols = stockTickers.join(',');
  try {
    let data = null;
    // Try direct (Yahoo sometimes allows CORS), fall back to proxy
    try {
      const r = await fetch(YAHOO_QUOTE_URL + encodeURIComponent(symbols));
      if (r.ok) data = await r.json();
    } catch {}
    if (!data) {
      const r = await fetch(`/.netlify/functions/news?url=${encodeURIComponent(YAHOO_QUOTE_URL + symbols)}`);
      if (r.ok) data = await r.json();
    }
    const quotes = data?.quoteResponse?.result || [];
    localStorage.setItem(cacheKey,  JSON.stringify(quotes));
    localStorage.setItem(cacheTime, String(now));
    renderStockCard(quotes);
  } catch {
    el.innerHTML = '<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:8px 0">Could not load quotes.</div>';
  }
}

function renderStockCard(quotes) {
  panelTickerQuotes = quotes || [];
  renderPanelTicker();
  const el = document.getElementById('stockBody');
  if (!el) return;
  if (!quotes?.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.82rem;text-align:center;padding:8px 0">No data.</div>';
    return;
  }
  el.innerHTML = quotes.map(q => {
    const price  = q.regularMarketPrice?.toFixed(2) ?? '—';
    const change = q.regularMarketChangePercent;
    const chgStr = change != null ? (change >= 0 ? '+' : '') + change.toFixed(2) + '%' : '';
    const color  = change == null ? 'var(--muted)' : change >= 0 ? 'var(--green, #4caf82)' : 'var(--red, #e06c75)';
    return `<div class="stock-row">
      <span class="stock-symbol">${esc(q.symbol)}</span>
      <span class="stock-name">${esc(q.shortName || q.longName || '')}</span>
      <span class="stock-price">$${esc(price)}</span>
      <span class="stock-change" style="color:${color}">${esc(chgStr)}</span>
    </div>`;
  }).join('');
}

function renderStockTickerList() {
  const el = document.getElementById('stockTickerList');
  if (!el) return;
  el.innerHTML = '';
  if (!stockTickers.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.78rem;padding:4px 0">No tickers yet.</div>';
    return;
  }
  stockTickers.forEach((sym, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid rgba(128,128,128,.1)';
    row.innerHTML = `
      <span style="flex:1;font-size:.85rem;font-weight:600">${esc(sym)}</span>
      <button style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:.85rem" onclick="removeStockTicker(${i})">✕</button>`;
    el.appendChild(row);
  });
}

function addStockTicker() {
  const inp = document.getElementById('stockTickerInput');
  const sym = inp.value.trim().toUpperCase();
  if (!sym || stockTickers.includes(sym)) { inp.value = ''; return; }
  stockTickers.push(sym);
  saveStockTickers();
  inp.value = '';
  renderStockTickerList();
  loadStockQuotes(true);
}

function removeStockTicker(i) {
  stockTickers.splice(i, 1);
  saveStockTickers();
  renderStockTickerList();
  loadStockQuotes(true);
}

// ── Home Assistant ────────────────────────────────────────────────────────────
// Shows and controls a hand-picked allowlist of Home Assistant entities over its
// REST API. The hub is served over HTTPS, so Home Assistant has to be too — see
// family-hub-setup.md Step 6 (Tailscale Serve) and
// docs/plans/2026-09-07-001-feat-home-assistant-integration-plan.md.
//
// Base URL + entity list are shared family config (Firestore settings/homeAssistant).
// The token is a house key: it stays in localStorage on the device that pasted it
// and is deliberately never synced, so a lost phone costs one revocable token.

const HA_DEFAULTS = { baseUrl: '', entities: [], hidden: [] };   // entities: [{ id, name }]; hidden: entity IDs left out of the Home view
let haConfig  = { ...HA_DEFAULTS, ...lsGet('fh_haConfig', {}) };
let haToken   = localStorage.getItem('fh_haToken') || '';
let haStates  = {};        // entity_id → HA state object, or { error: '…' }
let haPending = {};        // entity_id → true while a service call is settling
let haEntityIdSuggestions = [];   // filled by Test Connection, for the settings datalist
let _haPollTimer = null;
let _haLastError = '';

const HA_POLL_MS    = 120000;
const HA_TIMEOUT_MS = 10000;

// Domains we can operate with a plain on/off. Everything else renders read-only,
// except `lock`, which is handled separately because its services aren't turn_on/off.
const HA_TOGGLE_DOMAINS = ['light', 'switch', 'fan', 'input_boolean'];

const HA_DOMAIN_ICONS = {
  light: '💡', switch: '🔌', fan: '🌀', lock: '🔒', climate: '🌡️',
  sensor: '📊', binary_sensor: '📍', cover: '🪟', media_player: '📺',
  input_boolean: '🎚️', person: '🧍', device_tracker: '📶', vacuum: '🤖', scene: '✨',
};

// ── Pure helpers (mirrored in tests/home-assistant.test.js) ──

/** 'light.kitchen' → 'light'. '' for anything that isn't an entity ID. */
function haEntityDomain(entityId) {
  const s = String(entityId || '');
  const i = s.indexOf('.');
  return i > 0 ? s.slice(0, i) : '';
}

/**
 * Which service call flips this entity from its current state, or null if the
 * entity is display-only. Unknown lock states resolve to 'lock' — the safe way.
 */
function haServiceForToggle(entityId, state) {
  const domain = haEntityDomain(entityId);
  if (HA_TOGGLE_DOMAINS.includes(domain)) {
    return { domain, service: state === 'on' ? 'turn_off' : 'turn_on' };
  }
  if (domain === 'lock') {
    return { domain: 'lock', service: state === 'locked' ? 'unlock' : 'lock' };
  }
  return null;
}

/** Button label for a controllable row. */
function haActionLabel(entityId, state) {
  const call = haServiceForToggle(entityId, state);
  if (!call) return '';
  return { turn_on: 'Turn on', turn_off: 'Turn off', lock: 'Lock', unlock: 'Unlock' }[call.service] || call.service;
}

/** Human-readable state text for a row. */
function haFormatState(entityId, st) {
  if (!st) return '—';
  if (st.error) return st.error;
  const raw = st.state;
  if (raw === 'unavailable' || raw === 'unknown') return raw;
  const unit = st.attributes && st.attributes.unit_of_measurement;
  if (unit) return `${raw} ${unit}`;
  const word = { on: 'On', off: 'Off', locked: 'Locked', unlocked: 'Unlocked',
                 open: 'Open', closed: 'Closed', home: 'Home', not_home: 'Away' }[raw] || raw;
  // Thermostats read better with the current temperature alongside the mode.
  // The friendly word comes first so an off thermostat isn't the only 'off' in
  // the card rendered lowercase.
  if (haEntityDomain(entityId) === 'climate') {
    const cur = st.attributes && st.attributes.current_temperature;
    return cur != null ? `${word} · ${cur}°` : word;
  }
  return word;
}

/**
 * Normalize a user-entered base URL. Returns { url } or { error }.
 * Plain http:// is rejected up front (localhost aside) rather than saved as
 * something the browser will refuse to call from an HTTPS page.
 */
function haNormalizeBaseUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return { url: '' };
  if (!/^https?:\/\//i.test(s)) {
    return { error: 'Include the scheme, e.g. https://familypi.tail1234.ts.net' };
  }
  let u;
  try { u = new URL(s); } catch { return { error: "That doesn't look like a valid URL." }; }
  const isLocal = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol === 'http:' && !isLocal) {
    return { error: "Family Hub is served over HTTPS, so the browser won't let it call a plain http:// address. Use the Tailscale https://….ts.net URL (setup guide, Step 6c)." };
  }
  return { url: s };
}

// ── Fetch layer ──

function haConfigured() { return !!(haConfig.baseUrl && haToken); }

function haErr(kind, message) { const e = new Error(message); e.haKind = kind; return e; }

/**
 * One place that attaches the token, enforces a timeout, and turns every failure
 * into something we can print. Mirrors what calFetch() does for Google.
 */
async function haFetch(path, opts = {}, creds = null) {
  const baseUrl = creds ? creds.baseUrl : haConfig.baseUrl;
  const token   = creds ? creds.token   : haToken;
  if (!baseUrl || !token) throw haErr('unconfigured', "Home Assistant isn't set up yet.");
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), HA_TIMEOUT_MS);
  let resp;
  try {
    resp = await fetch(baseUrl + path, {
      ...opts,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(opts.headers || {}),
      },
    });
  } catch (e) {
    clearTimeout(t);
    if (e.name === 'AbortError') {
      throw haErr('timeout', 'Home Assistant took too long to answer. Is the machine it runs on awake?');
    }
    // A CORS rejection and a dead host arrive as the same bare TypeError — the
    // browser deliberately won't say which — so the message names both causes.
    throw haErr('unreachable',
      `Couldn't reach Home Assistant. Either it's offline (or Tailscale is down), or its CORS allowed origins (Settings → System → Network) don't list ${location.origin}.`);
  }
  clearTimeout(t);
  if (resp.status === 401 || resp.status === 403) {
    throw haErr('auth', 'Home Assistant rejected the token. Generate a new one in HA → your profile → Security.');
  }
  if (resp.status === 404) {
    throw haErr('notfound', 'Not found in Home Assistant. Check the entity ID under Developer Tools → States.');
  }
  if (!resp.ok) throw haErr('http', `Home Assistant returned ${resp.status}.`);
  return resp.json();
}

/**
 * Fetch each allowlisted entity individually rather than GET /api/states, which
 * returns every entity in the house. A handful of tiny requests is smaller, and
 * one bad entity ID then can't blank the whole card.
 */
async function refreshHaStates() {
  const entities = haConfig.entities || [];
  if (!haConfigured() || !entities.length) { renderHaCard(); return; }

  const results = await Promise.allSettled(
    entities.map(e => haFetch('/api/states/' + encodeURIComponent(e.id)))
  );

  const next = {};
  let firstErr = '';
  results.forEach((r, i) => {
    const id = entities[i].id;
    if (r.status === 'fulfilled') { next[id] = r.value; return; }
    const kind = r.reason && r.reason.haKind;
    next[id] = { error: kind === 'notfound' ? 'not found' : 'error' };
    // Per-entity 404s are shown on their own row; anything else is a whole-card
    // problem (offline, CORS, bad token) and gets one banner rather than N.
    if (!firstErr && kind !== 'notfound') firstErr = r.reason.message;
  });
  haStates = next;
  _haLastError = firstErr;
  renderHaCard();
}

// ── Card ──

function renderHaCard() {
  const body = document.getElementById('haBody');
  if (!body) return;

  if (!haConfigured()) {
    body.innerHTML = '<div class="ha-empty">Add your Home Assistant URL and token in ⚙️ Settings → 🏠 Home Assistant.</div>';
    return;
  }
  const entities = haConfig.entities || [];
  if (!entities.length) {
    body.innerHTML = '<div class="ha-empty">No entities yet. Add the ones you want on the panel in ⚙️ Settings → 🏠 Home Assistant.</div>';
    return;
  }

  const rows = entities.map((ent, i) => {
    const st      = haStates[ent.id];
    const state   = st && st.state;
    const dead    = !st || st.error || state === 'unavailable' || state === 'unknown';
    const pending = !!haPending[ent.id];
    const label   = ent.name || (st && st.attributes && st.attributes.friendly_name) || ent.id;
    const icon    = HA_DOMAIN_ICONS[haEntityDomain(ent.id)] || '•';
    const action  = haActionLabel(ent.id, state);
    const control = (action && !dead)
      ? `<button class="ha-btn" ${pending ? 'disabled' : ''} onclick="haToggleEntityAt(${i})">${pending ? '…' : esc(action)}</button>`
      : '';
    return `
      <div class="ha-row${dead ? ' ha-row-dim' : ''}">
        <span class="ha-icon">${icon}</span>
        <span class="ha-name" title="${esc(ent.id)}">${esc(label)}</span>
        <span class="ha-state">${esc(haFormatState(ent.id, st))}</span>
        ${control}
      </div>`;
  }).join('');

  body.innerHTML = (_haLastError ? `<div class="ha-error">${esc(_haLastError)}</div>` : '') + rows;
}

// ── Controls ──

/** Row click handler. Rows address entities by position, never by interpolated ID. */
function haToggleEntityAt(i) {
  const ent = (haConfig.entities || [])[i];
  if (ent) haToggleEntity(ent.id);
}

async function haToggleEntity(entityId) {
  const st   = haStates[entityId];
  const prev = st && st.state;
  const call = haServiceForToggle(entityId, prev);
  if (!call || haPending[entityId]) return;

  haPending[entityId] = true;
  renderHaCard();

  try {
    await haFetch(`/api/services/${call.domain}/${call.service}`, {
      method: 'POST',
      body: JSON.stringify({ entity_id: entityId }),
    });
  } catch (e) {
    delete haPending[entityId];
    showToast('⚠️ ' + e.message, 5000);
    renderHaCard();
    return;
  }
  haRecheckEntity(entityId, prev);
}

/**
 * Confirm a service call actually landed. Z-Wave and Zigbee devices can take
 * seconds to report the new state, so re-check twice before handing it back to
 * the poll — better than snapping the row back and calling it a failure.
 */
async function haRecheckEntity(entityId, prevState) {
  for (const delay of [1000, 4000]) {
    await new Promise(r => setTimeout(r, delay));
    try {
      const st = await haFetch('/api/states/' + encodeURIComponent(entityId));
      haStates[entityId] = st;
      if (st.state !== prevState) break;
    } catch { break; }
  }
  delete haPending[entityId];
  renderHaCard();
}

// ── Polling ──

function startHaPolling() {
  clearInterval(_haPollTimer);
  _haPollTimer = null;
  if (!widgetVisibility.homeassistant || !haConfigured()) { renderHaCard(); return; }
  refreshHaStates();
  _haPollTimer = setInterval(() => { if (!document.hidden) refreshHaStates(); }, HA_POLL_MS);
}

function initHomeAssistant() {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && _haPollTimer) refreshHaStates();
  });
  startHaPolling();
}

// ── Settings ──

function haSaveConfig() {
  saveFsSetting('homeAssistant', 'fh_haConfig', haConfig);
}

function renderHaEntitySettings() {
  const el = document.getElementById('haEntityList');
  if (!el) return;
  const entities = haConfig.entities || [];
  if (!entities.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:.78rem;padding:4px 0">No entities yet.</div>';
    return;
  }
  el.innerHTML = entities.map((ent, i) => `
    <div style="display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px solid rgba(128,128,128,.1)">
      <span style="flex:0 0 90px;font-size:.8rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(ent.name || '—')}</span>
      <span style="flex:1;font-size:.75rem;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(ent.id)}</span>
      <button style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:.85rem" onclick="removeHaEntity(${i})">✕</button>
    </div>`).join('');
}

function addHaEntity() {
  const idEl   = document.getElementById('haEntityId');
  const nameEl = document.getElementById('haEntityName');
  const id     = (idEl.value || '').trim().toLowerCase();
  if (!id) return;
  if (!haEntityDomain(id)) {
    showToast('⚠️ Entity IDs look like light.kitchen — domain, dot, name.', 4000);
    return;
  }
  if ((haConfig.entities || []).some(e => e.id === id)) {
    showToast('Already on the panel.', 2500);
    return;
  }
  haConfig.entities = [...(haConfig.entities || []), { id, name: (nameEl.value || '').trim() }];
  idEl.value = ''; nameEl.value = '';
  haSaveConfig();
  renderHaEntitySettings();
  refreshHaStates();
}

function removeHaEntity(i) {
  haConfig.entities = (haConfig.entities || []).filter((_, idx) => idx !== i);
  haSaveConfig();
  renderHaEntitySettings();
  renderHaCard();
}

/**
 * Verify the URL/token the user just typed (not the saved ones), then load every
 * entity ID in the house into a datalist. Typing `light.kitchen_ceiling_2` from
 * memory is otherwise miserable, and this costs one request on an explicit click.
 */
async function testHaConnection() {
  const out = document.getElementById('haTestResult');
  const { url, error } = haNormalizeBaseUrl(document.getElementById('haBaseUrl').value);
  if (error) { out.className = 'ha-test ha-test-bad'; out.textContent = '⚠️ ' + error; return; }
  if (!url)  { out.className = 'ha-test ha-test-bad'; out.textContent = '⚠️ Enter your Home Assistant URL first.'; return; }

  const token = (document.getElementById('haTokenInput').value || '').trim();
  if (!token) { out.className = 'ha-test ha-test-bad'; out.textContent = '⚠️ Enter a long-lived access token first.'; return; }

  out.className = 'ha-test';
  out.textContent = 'Testing…';

  // Test what's in the boxes, not what was saved last time — passed explicitly so
  // a poll firing mid-test can't pick up half-entered credentials.
  const creds = { baseUrl: url, token };
  try {
    await haFetch('/api/', {}, creds);
    const all = await haFetch('/api/states', {}, creds);
    haEntityIdSuggestions = all.map(s => s.entity_id).sort();
    const dl = document.getElementById('haEntityOptions');
    if (dl) dl.innerHTML = haEntityIdSuggestions.map(id => `<option value="${esc(id)}"></option>`).join('');
    out.className = 'ha-test ha-test-ok';
    out.textContent = `✅ Connected. ${haEntityIdSuggestions.length} entities found — the entity ID box will now suggest them.`;
  } catch (e) {
    out.className = 'ha-test ha-test-bad';
    out.textContent = '⚠️ ' + e.message;
  }
}

// ── Home view (full screen) ──
// Home Assistant's own full-screen page. The card above shows a hand-picked
// list; this view lists the rest of the house by kind from one GET /api/states,
// with the card's picks pinned at the top. Ways in: the Home button in the
// calendar header, the card's expand button, or the right-edge handle (#haEdge:
// drag it left, or tap it). Ways out: the ‹ Hub button, a swipe right anywhere
// in the view, or Escape. It also closes itself after HA_VIEW_IDLE_MS with
// nobody touching the screen, so the wall never sits on it overnight.
// The family can hide entities they don't want here (haConfig.hidden, synced).

const HA_VIEW_POLL_MS  = 10000;
const HA_VIEW_IDLE_MS  = 5 * 60000;
const HA_VIEW_SWIPE_PX = 90;        // a swipe right this long (or a fast flick) closes the view
const HA_VIEW_OPEN_FRACTION = 0.25; // drag the edge handle this far across to open
const HA_CLIMATE_SEND_MS = 1200;    // wait for the last −/+ tap before sending a setpoint
const HA_UNLOCK_ARM_MS   = 3000;    // an unlock needs a second tap inside this window

// Sections in display order. Pinned entities (haConfig.entities) come first and
// aren't repeated below. Sensors only appear when pinned: a house has hundreds.
const HA_VIEW_SECTIONS = [
  { key: 'climate', title: 'Climate',        domains: ['climate'] },
  { key: 'camera',  title: 'Cameras',        domains: ['camera'] },
  { key: 'lock',    title: 'Locks',          domains: ['lock'] },
  { key: 'power',   title: 'Lights & fans',  domains: ['light', 'fan', 'switch', 'input_boolean'] },
  { key: 'media',   title: 'TVs & speakers', domains: ['media_player'] },
  { key: 'cover',   title: 'Shades & doors', domains: ['cover'] },
];

// media_player supported_features bits (homeassistant/components/media_player/const.py)
const HA_MP_PAUSE = 1, HA_MP_TURN_ON = 128, HA_MP_TURN_OFF = 256, HA_MP_PLAY = 16384;
// cover supported_features bit for stop
const HA_COVER_STOP = 8;

// Rooms come from Home Assistant's own Areas (and Floors, if set), read over
// its WebSocket API: REST has no area endpoint, and its template endpoint is
// admin-only while the panel's token isn't. Area order is the order set in
// HA's Areas page. The layout fits one screen: a status strip (thermostats,
// cameras, doors, smoke and CO, appliances, vacuums, whatever room they're in),
// then one tile per room with its modes (HA scenes). A tap opens the sheet.
const HA_ROOM_DOMAINS  = ['light', 'fan', 'switch', 'input_boolean', 'media_player', 'cover'];
const HA_HOUSE_COVERS  = ['garage', 'gate'];   // cover device_class values that read as house-wide
const HA_DOOR_CLASSES   = ['door', 'garage_door', 'opening'];   // binary_sensor classes shown as doors
const HA_SAFETY_CLASSES = ['smoke', 'carbon_monoxide', 'gas', 'safety', 'moisture'];
const HA_APPLIANCE_PLATFORMS = ['lg_thinq'];   // integrations whose devices get one strip chip each
// LG ThinQ states that read oddly as they come: "initial" is a cycle picked
// and waiting to start, "end" a finished one.
const HA_APPLIANCE_WORDS = { power_off: 'Off', initial: 'Ready', end: 'Done' };
const HA_TILE_MIN_H = 190;  // a slot (one full room tile, or two compact ones) shorter or narrower than these can't be read: the grid scrolls instead
const HA_TILE_MIN_W = 220;
const HA_SCENE_RECENT_MS = 12 * 3600000;   // a scene set within this long shows as the room's current mode
const HA_LOOSE_ROOM = '__loose';   // the tile for devices with no room yet
const HA_REG_MAX_AGE_MS = 10 * 60000;          // re-read areas this often while the view is open
const HA_LIVE_RENDER_MS = 400;                 // batch a burst of state changes into one render (gentle on the Pi)
const HA_ALL_OFF_ARM_MS = 3000;                // "All lights off" needs a second tap inside this window
// A Home Assistant script named find_<someone>_phone (script.find_karens_phone)
// rings that person's phone through the Home Assistant app: a strip chip runs it.
// No other script shows. That's a display rule, not a limit: the panel's token
// can call any service. Home Remote uses the same name rule (FIND_PHONE).
const HA_FIND_PHONE = /^script\.find_[a-z0-9_]{1,60}_phone$/;
const HA_RING_HOLD_MS = 15000;                 // the chip reads "Ringing" this long after a tap, so repeat taps don't stack

let haReg      = null;  // { areas, floors, areaOf, skip } from haBuildRegistry(), or null
let haRegAt    = 0;
let haRegErr   = '';
let _haLive    = null;  // the open WebSocket while the view is up
let _haLiveOk  = false; // subscribed to state changes: the poll can rest
let _haLiveRetryAt = 0; // after a failed connect, wait before trying again
let _haLiveRender = null;
let _haAllOffArmed = false;
let _haAllOffTimer = null;
let _haRoomCtx = '';
let _haRoomColors = null;
let _haPlan = null;     // the last room layout: { plan, rooms }, for the sheet and room actions
let _haSheet = null;    // what the sheet shows: { kind: 'room', id } | { kind: 'list', list } | { kind: 'entity', id } | { kind: 'solar' } | { kind: 'find' }
let _haCamAt = 0;       // when camera stills were last fetched
let _haLists = {};      // strip groups a chip opens in the sheet (windows, smoke and CO, each appliance)
let _haRinging = {};    // find-my-phone script id -> when its chip was tapped (haRingPhone)
let _haLiveNextId = 100;   // ids for haLiveSend(); 1-4 and 10 are the connect-time requests
let _haLiveHandlers = {};  // request id → handler for its result and events
const _haCamCaps = {};     // camera entity_id → its stream types (['web_rtc'], ['hls'], …)
let _haCamLive = null;     // the live camera view while it plays: { id, pc, subId, timer }
const HA_CAM_LIVE_MS = 3 * 60000;   // a live camera view stops on its own after this    // the room being rendered, so tile names can drop it ("Kitchen Ceiling" → "Ceiling")

let haViewOpen      = false;
let haViewEdit      = false;
let haAll           = {};   // entity_id → state object, from the last GET /api/states
let haViewErr       = '';
let haViewUpdatedAt = 0;
let _haViewTimer    = null;
let _haClimateDraft = {};   // entity_id → { temperature } or { target_temp_low, target_temp_high }
let _haClimateTimer = {};
let _haUnlockArmed  = '';
let _haUnlockTimer  = null;
let _haSliding      = false; // a brightness slider is held: don't re-render under the finger
const _haTintOpen   = new Set(); // lights whose color and warmth panel is open, kept across re-renders
const _haCamSrc     = {};   // entity_id → last snapshot URL that loaded, so a re-render doesn't blank it

// Live-only (WebRTC) cameras have no still in Home Assistant, so the camera
// strip keeps the last frame it saw: one grabbed from a short stream when the
// view opens (at most once per HA_CAM_SNAP_MS per camera), or the frame on
// screen when a live view closes. Each grab is a Nest stream: an API call, and
// a wake-up for a battery camera, so keep the gap generous.
const HA_CAM_SNAP_MS      = 10 * 60000;
const HA_CAM_SNAP_WAIT_MS = 25000;   // give up on a grab that hasn't shown a frame by then
const HA_CAM_SNAP_SETTLE_MS = 1500;  // a stream's first frames can be grey; wait this long before keeping one
const HA_CAM_SNAP_W       = 640;     // kept frames are scaled to this width
let _haCamShots   = lsGet('fh_haCamShots', {});   // camera entity_id → { src (JPEG data URL), at }
const _haCamTried = {};    // camera entity_id → when a grab last started, kept or not
const _haCamFail  = {};    // camera entity_id → why its last grab kept no picture (logged too)
let _haCamGrab    = null;  // the grab in flight: { id, s, timer, video }
let _haCamLiveTicket = 0;  // bumped by every start and stop of the live view, so a slow start can tell it's stale

// ── Pure helpers (mirrored in tests/home-assistant.test.js) ──

/** Which HA_VIEW_SECTIONS key an entity belongs to, or '' if it only shows when pinned. */
function haViewSectionFor(entityId) {
  const d = haEntityDomain(entityId);
  const sec = HA_VIEW_SECTIONS.find(s => s.domains.includes(d));
  return sec ? sec.key : '';
}

/**
 * A thermostat's adjustable setpoints: one (`temperature`) or a heat/cool pair
 * (`target_temp_low`/`target_temp_high`, used in heat_cool mode). [] when off.
 */
function haClimateSetpoints(st) {
  const a = (st && st.attributes) || {};
  if (!st || st.state === 'off') return [];
  if (a.temperature != null) return [{ key: 'temperature', value: Number(a.temperature) }];
  const out = [];
  if (a.target_temp_low  != null) out.push({ key: 'target_temp_low',  value: Number(a.target_temp_low) });
  if (a.target_temp_high != null) out.push({ key: 'target_temp_high', value: Number(a.target_temp_high) });
  return out;
}

/** One −/+ step from `value`, by the thermostat's own step, kept inside its limits. */
function haStepSetpoint(value, dir, st) {
  const a = (st && st.attributes) || {};
  const step = Number(a.target_temp_step) || 1;
  let next = Math.round((Number(value) + dir * step) / step) * step;
  if (a.min_temp != null) next = Math.max(Number(a.min_temp), next);
  if (a.max_temp != null) next = Math.min(Number(a.max_temp), next);
  return Math.round(next * 10) / 10;   // keep 0.5 steps free of float noise
}

/** Words for HA's hvac_mode / hvac_action values. */
function haHvacLabel(v) {
  return {
    off: 'Off', heat: 'Heat', cool: 'Cool', heat_cool: 'Heat & cool', auto: 'Auto',
    dry: 'Dry', fan_only: 'Fan', heating: 'Heating', cooling: 'Cooling', idle: 'Idle',
    drying: 'Drying', fan: 'Fan running', preheating: 'Preheating',
  }[v] || String(v || '');
}

// fan supported_features bits (FanEntityFeature)
const HA_FAN_SPEED = 1, HA_FAN_DIRECTION = 4;
// Which way a ceiling fan turns in summer, as Home Assistant names it. Most
// ceiling fans call the summer way (counterclockwise from below, pushing air
// down) forward. If a fan does it the other way round, change this one word.
const HA_FAN_SUMMER = 'forward';
const HA_FAN_WINTER = HA_FAN_SUMMER === 'forward' ? 'reverse' : 'forward';

/**
 * Speed buttons for a fan: the percentages its steps allow ([33, 66, 100] for a
 * 3-speed fan), or null when it has no speed control. A fan that takes any
 * percentage (a fan group reports a step of 1) gets three: Low, Medium, High.
 * Rounded down, as Home Assistant's ordered_list_item_to_percentage does, so
 * 66 reads back as the middle speed (67 is the top one).
 */
function haFanSpeeds(st) {
  const a = (st && st.attributes) || {};
  const step = Number(a.percentage_step);
  const steps = step > 0 ? Math.round(100 / step) : 0;
  const n = steps >= 2 && steps <= 6 ? steps : (steps === 0 || steps > 10) && haSupports(st, HA_FAN_SPEED) ? 3 : 0;
  if (!n) return null;
  return Array.from({ length: n }, (_, i) => Math.floor((i + 1) * 100 / n));
}

/** Which of n speeds a percentage is, as Home Assistant reads it (percentage_to_ordered_list_item): 0 when off. */
function haFanSpeedOf(pct, n) {
  return pct > 0 ? Math.min(n, Math.max(1, Math.ceil(pct * n / 100 - 1e-6))) : 0;
}

/** A fan's speeds by name: three are Low, Medium and High, any other count is numbered. */
function haFanSpeedNames(n) {
  return n === 3 ? ['Low', 'Medium', 'High'] : Array.from({ length: n }, (_, i) => String(i + 1));
}

/**
 * 'summer' or 'winter' for a fan that can reverse, from the way it turns now;
 * null otherwise. A fan group reports no direction while its fans are off, so
 * whether a fan can reverse at all is haSupports(st, HA_FAN_DIRECTION).
 */
function haFanSeason(st) {
  if (!haSupports(st, HA_FAN_DIRECTION)) return null;
  const dir = st.attributes.direction;
  return dir === HA_FAN_SUMMER ? 'summer' : dir === HA_FAN_WINTER ? 'winter' : null;
}

/** Can this light dim? HA lists 'onoff' alone for lights that can't. */
function haLightDims(st) {
  const modes = st && st.attributes && st.attributes.supported_color_modes;
  return Array.isArray(modes) && modes.some(m => m !== 'onoff');
}

/** Home Assistant's color modes that take a color, and its warmth limits when a light gives none. */
const HA_COLOR_MODES = ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'];
const HA_KELVIN_DEFAULT = { min: 2000, max: 6535 };
/** The whites and colors offered for a light (the same set as Home Remote's). */
const HA_WHITES = [{ label: 'Warm', k: 2700 }, { label: 'Neutral', k: 4000 }, { label: 'Cool', k: 5500 }];
const HA_COLORS = [
  { label: 'Red', hs: [0, 100] }, { label: 'Orange', hs: [25, 100] }, { label: 'Yellow', hs: [50, 100] },
  { label: 'Green', hs: [120, 100] }, { label: 'Teal', hs: [175, 100] }, { label: 'Blue', hs: [225, 100] },
  { label: 'Purple', hs: [275, 100] }, { label: 'Pink', hs: [320, 70] },
];

/** Can this light change color? From the modes it lists, so a group with one color bulb can too. */
function haLightColors(st) {
  const modes = st && st.attributes && st.attributes.supported_color_modes;
  return Array.isArray(modes) && modes.some(m => HA_COLOR_MODES.includes(m));
}

/** The warmest and coolest white a light takes, in kelvin, or null if it has no adjustable white. */
function haLightWarmth(st) {
  const a = (st && st.attributes) || {};
  if (!Array.isArray(a.supported_color_modes) || !a.supported_color_modes.includes('color_temp')) return null;
  const lo = Number(a.min_color_temp_kelvin), hi = Number(a.max_color_temp_kelvin);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo < 1000 || hi > 12000 || lo >= hi) return { ...HA_KELVIN_DEFAULT };
  return { min: Math.ceil(lo), max: Math.floor(hi) };
}

/** The white buttons a light gets: each preset moved into its range, without repeats. */
function haWhitesFor(range) {
  const out = [];
  for (const w of HA_WHITES) {
    const k = Math.min(range.max, Math.max(range.min, w.k));
    if (!out.some(x => Math.abs(x.k - k) < 200)) out.push({ label: w.label, k });
  }
  return out;
}

/** A white's color as [r, g, b], close enough for a swatch (Tanner Helland's fit). */
function haKelvinRgb(k) {
  const t = Math.min(40000, Math.max(1000, k)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [r, g, b].map(v => Math.round(Math.min(255, Math.max(0, v))));
}

/** A color at full brightness from hue (0 to 360) and saturation (0 to 100), as [r, g, b]. */
function haHsRgb(hue, sat) {
  const s = Math.min(100, Math.max(0, sat)) / 100;
  const f = n => { const k = (n + ((hue % 360) + 360) % 360 / 60) % 6; return 1 - s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)].map(v => Math.round(v * 255));
}

/**
 * What a light that's on is set to now: { kelvin } for a white, { hs: [h, s] } for a color,
 * or {} when off or unknown. Used to light up the matching button.
 */
function haLightTint(st) {
  const a = (st && st.attributes) || {};
  if (!st || st.state !== 'on') return {};
  if (a.color_mode === 'color_temp' && Number.isFinite(Number(a.color_temp_kelvin)) && a.color_temp_kelvin !== null) return { kelvin: Math.round(Number(a.color_temp_kelvin)) };
  const hs = a.hs_color;
  if (HA_COLOR_MODES.includes(a.color_mode) && Array.isArray(hs) && hs.length === 2 && hs.every(v => Number.isFinite(v))) {
    return { hs: [Math.round(hs[0]) % 360, Math.round(hs[1])] };
  }
  return {};
}

/** Does a media_player / cover advertise a feature bit? */
function haSupports(st, bit) {
  const f = Number(st && st.attributes && st.attributes.supported_features) || 0;
  return (f & bit) === bit;
}

/** Home Assistant's WebSocket address for a base URL: https → wss, http → ws. */
function haWsUrl(baseUrl) {
  return String(baseUrl || '').replace(/^http/i, 'ws').replace(/\/+$/, '') + '/api/websocket';
}

/**
 * Turn the four registry lists into what the view needs: each entity's area
 * (its own, else its device's), its device and integration, device names, and
 * the entities to leave out (config and diagnostic entities, and ones hidden in HA).
 */
function haBuildRegistry(areas, floors, devices, display) {
  const devArea = {}, deviceName = {};
  (devices || []).forEach(d => {
    if (!d || !d.id) return;
    devArea[d.id] = d.area_id || null;
    deviceName[d.id] = d.name_by_user || d.name || '';
  });
  const areaOf = {}, deviceOf = {}, platform = {};
  const skip = new Set();
  ((display && display.entities) || []).forEach(e => {
    if (!e || !e.ei) return;
    if (e.ec != null || e.hb) skip.add(e.ei);
    const a = e.ai || (e.di ? devArea[e.di] : null);
    if (a) areaOf[e.ei] = a;
    if (e.di) deviceOf[e.ei] = e.di;
    if (e.pl) platform[e.ei] = e.pl;
  });
  return {
    areas: (areas || []).map(a => ({ id: a.area_id, name: a.name, floor: a.floor_id || null })),
    floors: (floors || []).map(f => ({ id: f.floor_id, name: f.name })),   // HA's own floor order
    areaOf, deviceOf, platform, deviceName,
    skip,
  };
}

/** Drop a leading room name from an entity's name: "Kitchen Ceiling" in Kitchen → "Ceiling". */
function haShortName(name, room) {
  const n = String(name || ''), r = String(room || '').trim();
  if (!r || n.length <= r.length + 1) return n;
  const fold = s => s.toLowerCase().replace(/[’‘`]/g, "'");   // "Boys' Room" names under a "Boys’ Room" area
  if (fold(n.slice(0, r.length)) !== fold(r)) return n;
  if (!/^[\s:–—-]/.test(n.slice(r.length))) return n;   // "Kitchenette" isn't in "Kitchen"
  const rest = n.slice(r.length).replace(/^[\s:–—-]+/, '');
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : n;
}

/**
 * Which status-strip group an entity belongs to, whatever room it's in, or ''
 * if it belongs in a room: climate, camera, door (locks, door sensors, the
 * garage door), window, safety (smoke, CO, gas, leaks: the Nest Protects),
 * appliance (LG ThinQ, grouped by device), vacuum (the Roombas) or phone
 * (a find_<someone>_phone script, HA_FIND_PHONE).
 */
function haStatusKind(id, st, reg) {
  const d = haEntityDomain(id);
  const dc = st && st.attributes && st.attributes.device_class;
  if (d === 'climate') return 'climate';
  if (d === 'camera') return 'camera';
  if (d === 'vacuum') return 'vacuum';
  if (d === 'script') return HA_FIND_PHONE.test(id) ? 'phone' : '';
  if (d === 'lock') return 'door';
  if (d === 'cover' && HA_HOUSE_COVERS.includes(dc)) return 'door';
  if (d === 'binary_sensor') {
    if (HA_DOOR_CLASSES.includes(dc)) return 'door';
    if (dc === 'window') return 'window';
    if (HA_SAFETY_CLASSES.includes(dc)) return 'safety';
  }
  if (reg && HA_APPLIANCE_PLATFORMS.includes(reg.platform[id])) return 'appliance';
  return '';
}

/**
 * Lay the house out: { status: { climate, camera, door, window, safety, appliance, vacuum, phone },
 * floors: [{ id, name, rooms: [{ id, name, ids, scenes, temp, humid }] }], loose }.
 * `ids` are the entities to place (already filtered for hidden). Rooms keep
 * HA's area order; a room with nothing to control and no scenes is left out.
 * `loose` is everything with no room yet. With no floors set, there is one
 * unnamed floor.
 */
function haRoomPlan(ids, reg, states) {
  const status = { climate: [], camera: [], door: [], window: [], safety: [], appliance: [], vacuum: [], phone: [] };
  const loose = [];
  const byArea = {}, scenes = {};
  ids.forEach(id => {
    if (reg.skip.has(id)) return;
    const kind = haStatusKind(id, states[id], reg);
    if (kind) { status[kind].push(id); return; }
    const d = haEntityDomain(id);
    const a = reg.areaOf[id];
    if (d === 'scene') { if (a) (scenes[a] || (scenes[a] = [])).push(id); return; }
    if (d === 'input_boolean') return;   // house modes (Away Mode) live in Settings → Look & Feel
    if (!HA_ROOM_DOMAINS.includes(d)) return;
    if (a) (byArea[a] || (byArea[a] = [])).push(id); else loose.push(id);
  });
  // One temperature and humidity per room, from any sensor in it.
  const climate = {};
  Object.keys(states).forEach(id => {
    if (haEntityDomain(id) !== 'sensor' || reg.skip.has(id)) return;
    const a = reg.areaOf[id];
    const st = states[id];
    const dc = st && st.attributes && st.attributes.device_class;
    if (!a || !['temperature', 'humidity'].includes(dc)) return;
    const v = Number(st.state);
    if (!Number.isFinite(v)) return;
    const c = climate[a] || (climate[a] = {});
    if (dc === 'temperature' && c.temp == null) c.temp = Math.round(v) + (st.attributes.unit_of_measurement || '°').replace(/^°[FC]$/, '°');
    if (dc === 'humidity' && c.humid == null) c.humid = Math.round(v) + '%';
  });
  const room = a => ({ id: a.id, name: a.name, ids: byArea[a.id] || [], scenes: scenes[a.id] || [], ...(climate[a.id] || {}) });
  const used = reg.areas.filter(a => byArea[a.id] || scenes[a.id]);
  const known = new Set(reg.floors.map(f => f.id));
  const floors = reg.floors.map(f => ({ id: f.id, name: f.name, rooms: used.filter(a => a.floor === f.id).map(room) }))
    .filter(f => f.rooms.length);
  const other = used.filter(a => !a.floor || !known.has(a.floor)).map(room);
  if (other.length) floors.push({ id: '', name: floors.length ? 'Other rooms' : '', rooms: other });
  return { status, floors, loose };
}

/**
 * One chip per appliance device (LG's washer, dryer, …): its name, what it's
 * doing, and the time left when it reports one. Each LG device has many
 * entities; the one whose ID says current_status / run_state / operation is
 * the doing, and a remaining-time sensor the time left.
 */
function haApplianceChips(ids, reg, states) {
  const byDev = {};
  ids.forEach(id => {
    const dev = reg.deviceOf[id] || id;
    (byDev[dev] || (byDev[dev] = [])).push(id);
  });
  return Object.entries(byDev).map(([dev, list]) => {
    const statusId = list.find(id => haEntityDomain(id) === 'sensor' && /current_status|run_state|operation|status$/.test(id));
    const leftId = list.find(id => haEntityDomain(id) === 'sensor' && /remain/.test(id));
    const st = statusId && states[statusId];
    const raw = st && st.state;
    const word = !raw || raw === 'unknown' ? ''
      : raw === 'unavailable' ? 'Offline'
      : Object.hasOwn(HA_APPLIANCE_WORDS, raw) ? HA_APPLIANCE_WORDS[raw]
      : String(raw).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
    let left = '';
    const lt = leftId && states[leftId];
    if (lt && Number.isFinite(Number(lt.state)) && Number(lt.state) > 0) {
      const unit = (lt.attributes && lt.attributes.unit_of_measurement) || 'min';
      const mins = unit === 'h' ? Number(lt.state) * 60 : unit === 's' ? Number(lt.state) / 60 : Number(lt.state);
      left = `${Math.round(mins)} min left`;
    } else if (lt && /^\d{4}-\d\d-\d\dT/.test(lt.state)) {
      const mins = Math.round((Date.parse(lt.state) - Date.now()) / 60000);
      if (mins > 0) left = `${mins} min left`;
    }
    const name = reg.deviceName[dev] || (st && st.attributes && st.attributes.friendly_name) || dev;
    return { device: dev, name, word, left, ids: list };
  }).filter(c => c.word || c.left);
}

/**
 * Columns and rows for `n` room tiles in a W×H area, picking the split that
 * gives the biggest tiles near a 1.7:1 shape. `tileH` lets the caller fall
 * back to scrolling when even the best split is too small to read.
 */
function haFitGrid(n, W, H) {
  if (!n || W <= 0 || H <= 0) return { cols: 1, rows: 1, tileW: W, tileH: H };
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const tileW = W / cols, tileH = H / rows;
    const size = Math.min(tileW / 1.7, tileH);
    if (!best || size > best.size + 0.01) best = { cols, rows, tileW, tileH, size };
  }
  return { cols: best.cols, rows: best.rows, tileW: best.tileW, tileH: best.tileH };
}

// ── Open / close ──

function openHaView() {
  if (!widgetVisibility.homeassistant) return;
  const view = document.getElementById('haView');
  if (!view) return;
  haViewOpen = true;
  view.classList.remove('ha-dragging');
  view.style.transform = '';
  view.classList.add('open');
  view.setAttribute('aria-hidden', 'false');
  document.body.classList.add('ha-view-open');
  markActivity();
  renderHaView();
  refreshHaView();
  haLiveConnect();
  clearInterval(_haViewTimer);
  _haViewTimer = setInterval(haViewTick, HA_VIEW_POLL_MS);
}

function closeHaView() {
  const view = document.getElementById('haView');
  haViewOpen = false;
  clearInterval(_haViewTimer);
  _haViewTimer = null;
  haLiveClose();
  closeHaCamZoom();
  closeHaSheet();
  if (haViewEdit) toggleHaViewEdit();
  if (!view) return;
  view.classList.remove('ha-dragging');
  view.style.transform = '';
  view.classList.remove('open');
  view.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('ha-view-open');
}

function haViewTick() {
  if (!haViewOpen) return;
  if (Date.now() - _lastActivityTs > HA_VIEW_IDLE_MS) { closeHaView(); return; }
  if (document.hidden) return;
  if (!_haLiveOk) refreshHaView();   // the live socket keeps states current on its own
  if (!_haLive) haLiveConnect();
  haPaintCamWhen();
  haCamNextGrab();
}

/** The view's refresh button: re-read rooms too, so a change made in HA's Areas page shows now. */
function haRefreshAll() {
  haRegAt = 0;
  haLiveClose();
  refreshHaView();
  haLiveConnect();
}

/** Header button and edge handle follow the widget switch; the phone has the Lists sheet instead. */
function syncHaViewChrome() {
  const on = !!widgetVisibility.homeassistant;
  const btn  = document.getElementById('haViewBtn');
  const edge = document.getElementById('haEdge');
  if (btn)  btn.style.display  = (on && !isMobile) ? '' : 'none';
  if (edge) edge.style.display = (on && !isMobile) ? '' : 'none';
  if (!on && haViewOpen) closeHaView();
}

// ── Live connection ──
// While the view is open, one WebSocket reads the rooms and then streams state
// changes, so a light tapped here (or anywhere) shows its new state as soon as
// the device reports it. If the socket can't open, the view falls back to the
// REST poll and the old by-kind sections, and says why in the status line.

function haLiveConnect() {
  if (_haLive || Date.now() < _haLiveRetryAt || !haConfigured() || typeof WebSocket === 'undefined') return;
  let ws;
  try { ws = new WebSocket(haWsUrl(haConfig.baseUrl)); } catch (e) { haLiveFailed(e.message); return; }
  _haLive = ws;
  const needReg = !haReg || Date.now() - haRegAt > HA_REG_MAX_AGE_MS;
  const lists = needReg ? {
    1: 'config/area_registry/list',
    2: 'config/floor_registry/list',
    3: 'config/device_registry/list',
    4: 'config/entity_registry/list_for_display',
  } : {};
  const got = {};
  let nextId = 10;
  const send = msg => { try { ws.send(JSON.stringify(msg)); } catch {} };
  const timer = setTimeout(() => { if (!_haLiveOk) { ws.close(); haLiveFailed('timeout'); } }, HA_TIMEOUT_MS);

  ws.onmessage = ev => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id != null && _haLiveHandlers[m.id]) { _haLiveHandlers[m.id](m); return; }
    if (m.type === 'auth_required') { send({ type: 'auth', access_token: haToken }); return; }
    if (m.type === 'auth_invalid')  { clearTimeout(timer); ws.close(); haLiveFailed('auth'); return; }
    if (m.type === 'auth_ok') {
      Object.entries(lists).forEach(([id, type]) => send({ id: Number(id), type }));
      send({ id: nextId++, type: 'subscribe_events', event_type: 'state_changed' });
      return;
    }
    if (m.type === 'result' && lists[m.id]) {
      got[m.id] = m.success ? m.result : null;
      if (Object.keys(got).length === Object.keys(lists).length) {
        if (got[1] && got[4]) {
          haReg = haBuildRegistry(got[1], got[2], got[3], got[4]);
          haRegAt = Date.now();
          haRegErr = '';
        } else if (!haReg) {
          haRegErr = "Home Assistant didn't share its rooms.";
        }
        renderHaView();
      }
      return;
    }
    if (m.type === 'result' && m.id >= 10) {
      if (m.success) { clearTimeout(timer); _haLiveOk = true; haLoadCamCaps(); renderHaView(); }
      return;
    }
    if (m.type === 'event' && m.event && m.event.event_type === 'state_changed') {
      const d = m.event.data || {};
      if (!d.entity_id) return;
      if (d.new_state) haAll[d.entity_id] = d.new_state; else delete haAll[d.entity_id];
      if (haStates[d.entity_id] && d.new_state) haStates[d.entity_id] = d.new_state;
      if (haPending[d.entity_id]) delete haPending[d.entity_id];
      haViewUpdatedAt = Date.now();
      if (!haLiveRelevant(d.entity_id, d.new_state)) return;
      if (_haLiveRender) return;   // one render per burst, not one per event
      _haLiveRender = setTimeout(() => { _haLiveRender = null; renderHaView(); }, HA_LIVE_RENDER_MS);
    }
  };
  ws.onclose = () => {
    clearTimeout(timer);
    if (_haLive !== ws) return;     // closed on purpose, or already handled
    const wasLive = _haLiveOk;
    _haLive = null;
    _haLiveOk = false;
    _haLiveHandlers = {};
    haStopCamLive();
    if (!wasLive) haLiveFailed('closed');
    else _haLiveRetryAt = Date.now() + HA_VIEW_POLL_MS;   // dropped (HA restarting?): try again soon
  };
  ws.onerror = () => { /* onclose follows; the poll takes over */ };
}

function haLiveFailed(why) {
  _haLive = null;
  _haLiveOk = false;
  _haLiveRetryAt = Date.now() + 60000;
  if (!haReg) {
    haRegErr = why === 'auth' ? 'Home Assistant turned down the live connection.'
      : "Couldn't open a live connection to Home Assistant, so rooms aren't shown.";
    renderHaView();
  }
}

/**
 * Send one command over the live socket. `onMsg` gets its result and, for a
 * subscription, each event after it. Returns the id, or 0 if there's no socket.
 */
function haLiveSend(msg, onMsg) {
  if (!_haLive || !_haLiveOk) return 0;
  const id = _haLiveNextId++;
  if (onMsg) _haLiveHandlers[id] = onMsg;
  try { _haLive.send(JSON.stringify({ ...msg, id })); } catch { delete _haLiveHandlers[id]; return 0; }
  return id;
}

/** One command's result, as a promise. */
function haLiveRequest(msg) {
  return new Promise((resolve, reject) => {
    const id = haLiveSend(msg, m => {
      delete _haLiveHandlers[id];
      if (m.success) resolve(m.result); else reject(new Error((m.error && m.error.message) || 'Home Assistant said no.'));
    });
    if (!id) reject(new Error("There's no live connection to Home Assistant right now."));
  });
}

/**
 * Ask once per camera how it streams. Nest's newer cameras and doorbells are
 * WebRTC only: Home Assistant has no still for them and serves a placeholder
 * picture, so their tiles offer a live view instead (haStartCamLive()).
 */
function haLoadCamCaps() {
  Object.keys(haAll).filter(id => haEntityDomain(id) === 'camera' && !_haCamCaps[id]).forEach(id => {
    haLiveRequest({ type: 'camera/capabilities', entity_id: id })
      .then(r => { _haCamCaps[id] = (r && r.frontend_stream_types) || []; renderHaView(); })
      .catch(() => { _haCamCaps[id] = []; });
  });
}

function haCamIsLiveOnly(id) { return (_haCamCaps[id] || []).includes('web_rtc'); }

function haLiveClose() {
  const ws = _haLive;
  _haLiveRetryAt = 0;
  haStopCamLive();
  haCancelCamGrab();
  _haLiveHandlers = {};
  _haLive = null;
  _haLiveOk = false;
  clearTimeout(_haLiveRender);
  _haLiveRender = null;
  if (ws) try { ws.close(); } catch {}
}

// ── Data ──

async function refreshHaView() {
  if (!haConfigured()) { haViewErr = ''; renderHaView(); return; }
  try {
    const all = await haFetch('/api/states');
    const next = {};
    (Array.isArray(all) ? all : []).forEach(s => { if (s && s.entity_id) next[s.entity_id] = s; });
    haAll = next;
    // The card reads haStates; keep its pinned rows as fresh as the view.
    (haConfig.entities || []).forEach(e => { if (haAll[e.id]) haStates[e.id] = haAll[e.id]; });
    haViewErr = '';
    haViewUpdatedAt = Date.now();
  } catch (e) {
    haViewErr = e.message;
  }
  renderHaView();
  if (document.getElementById('haBody')) renderHaCard();
}

function haViewState(id) { return haAll[id] || haStates[id]; }

// ── Render ──

function renderHaView() {
  const body = document.getElementById('haViewBody');
  if (!body || !haViewOpen) return;
  if (_haSliding) return;

  const status = document.getElementById('haViewStatus');
  if (status) {
    status.textContent = haViewErr ? '' : _haLiveOk ? 'Live' :
      haViewUpdatedAt ? 'Updated ' + new Date(haViewUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  }

  if (!haConfigured()) {
    body.classList.remove('is-compact');
    body.innerHTML = `
      <div class="ha-view-empty">
        <p>Home Assistant isn't connected on this screen yet.</p>
        <button class="btn btn-primary" onclick="openSettings(); switchSettingsTab('homeassistant')">Open Home Assistant settings</button>
      </div>`;
    return;
  }

  const hidden = new Set(haConfig.hidden || []);
  const parts = [];
  if (haViewErr) parts.push(`<div class="ha-error ha-view-error">${esc(haViewErr)}</div>`);
  const byName = (a, b) => haEntityName(a).localeCompare(haEntityName(b));
  haSyncAllOffBtn(Object.keys(haAll));   // pinned lights count: Lights off turns them off too

  if (haReg) {
    // One screen, no scrolling: a status strip, then one tile per room. A tap
    // opens a room (or a strip group) in the sheet over it (renderHaSheet()).
    // Pinned entities live in their rooms here; the sidebar card keeps its list.
    const visible = Object.keys(haAll).filter(id => haViewEdit || !hidden.has(id));
    const plan = haRoomPlan(visible, haReg, haAll);
    // Rooms whose lights are all offline go last, after "No room yet", as small
    // tiles (haRoomTile()): there's nothing to switch in them until they're back.
    const all = plan.floors.flatMap(f => f.rooms);
    const rooms = all.filter(r => !haRoomOffline(r));
    if (plan.loose.length) rooms.push({ id: HA_LOOSE_ROOM, name: 'No room yet', ids: plan.loose, scenes: [] });
    rooms.push(...all.filter(r => haRoomOffline(r)));
    _haPlan = { plan, rooms };
    // Colors from Home Assistant's order, not the shown one, so a room keeps its color when another drops offline.
    _haRoomColors = haRoomColors(plan.loose.length ? [...all, { id: HA_LOOSE_ROOM, name: 'No room yet' }] : all);
    body.classList.add('is-compact');
    // Cameras get their own column of pictures down the right, beside the rooms,
    // so the strip keeps its room for the chips (smoke and CO, the appliances).
    const cams = plan.status.camera.slice().sort(byName);
    parts.push(haHeroHtml(plan, rooms, byName, visible, { noCamera: cams.length > 0 }));
    const grid = rooms.length
      ? `<div class="ha-roomgrid" id="haRoomGrid">${rooms.map(r => haRoomTile(r)).join('')}</div>`
      : '<div class="ha-view-empty"><p>No rooms yet. Give your lights a room in Home Assistant under Settings → Areas, labels &amp; zones, then tap refresh.</p></div>';
    parts.push(cams.length ? `<div class="ha-mainrow">${grid}${haCamColHtml(cams)}</div>` : grid);
    body.innerHTML = parts.join('');
    haFitRooms();
    hvFitLightPills(document.getElementById('haRoomGrid'));
    hvFitScenes(document.getElementById('haRoomGrid'));
  } else {
    _haPlan = null;
    body.classList.remove('is-compact');
    const pinned = (haConfig.entities || []).map(e => e.id);
    const pinnedSet = new Set(pinned);
    if (pinned.length) parts.push(haViewSection('Pinned', pinned.map(id => haTile(id, haViewState(id), true))));
    const visible = Object.keys(haAll).filter(id => !pinnedSet.has(id)).filter(id => haViewEdit || !hidden.has(id));
    if (haRegErr) parts.push(`<p class="ha-view-hint">${esc(haRegErr)} Showing devices by kind instead.</p>`);
    HA_VIEW_SECTIONS.forEach(sec => {
      const ids = visible.filter(id => sec.domains.includes(haEntityDomain(id))).sort(byName);
      if (ids.length) parts.push(haViewSection(sec.title, ids.map(id => haTile(id, haAll[id], false)), sec.key));
    });
    if (!parts.length || (parts.length === 1 && haViewErr)) {
      parts.push('<div class="ha-view-empty"><p>Nothing to show yet. Waiting for Home Assistant…</p></div>');
    }
    body.innerHTML = parts.join('');
  }
  renderHaSheet();
  haRefreshCameraImages();
  if (_haCamGrab) haPaintCamTile(_haCamGrab.id);   // the grab's stream plays in its tile, which the render rebuilt
  haCamNextGrab();
}

/** Does a state change touch anything the view shows? Most of a house's changes are sensors it doesn't. */
function haLiveRelevant(id, st) {
  const d = haEntityDomain(id);
  if (HA_ROOM_DOMAINS.includes(d) || d === 'scene' || d === 'camera') return true;
  if ((haConfig.entities || []).some(e => e.id === id)) return true;
  if (haStatusKind(id, st, haReg)) return true;
  if (d === 'sensor' && haReg && HV_SOLAR_PLATFORMS.includes(haReg.platform[id])
    && (Object.values(HV_SOLAR_SENSORS).some(re => re.test(id)) || HV_SOLAR_CHANNEL.test(id))) return true;   // the solar card and sheet
  const dc = st && st.attributes && st.attributes.device_class;
  return d === 'sensor' && ['temperature', 'humidity'].includes(dc) && !!(haReg && haReg.areaOf[id]);
}

// ── Status strip ──

/** A strip chip. `tone` is ok / warn / alert / on / '' and colors its dot. */
function haChip(c) { return hvChipHtml(c); }

function haStripHtml(s, byName, opts = {}) {
  const out = [];
  const name = id => haEntityName(id);
  const sorted = ids => ids.slice().sort(byName);
  _haLists = {};

  // One Find… chip first, for every find_<name>_phone script: a tap opens a
  // picker of who it can ring (the 'find' sheet), and a name there rings them (haRingPhone).
  const phones = haFindPeople(s.phone);
  if (phones.length) out.push(haChip({ icon: '📱', name: 'Find…', ...hvFindChip(phones), act: 'find' }));

  if (!opts.noClimate) sorted(s.climate).forEach(id => {
    const st = haAll[id] || {};
    const a = st.attributes || {};
    const pts = haClimateSetpoints(st);
    const set = pts.length ? ' → ' + pts.map(p => p.value + '°').join('–') : '';
    const cur = a.current_temperature != null ? `${a.current_temperature}°` : '';
    const doing = a.hvac_action || st.state;
    const tone = doing === 'heating' ? 'heat' : doing === 'cooling' ? 'cool' : '';
    const area = haReg && haReg.areas.find(x => x.id === haReg.areaOf[id]);
    const room = area && area.name;
    out.push(haChip({ icon: '🌡️', name: room || name(id), value: haIsLive(st) ? (cur + set) || haHvacLabel(st.state) : 'Offline', tone: haIsLive(st) ? tone : 'warn', act: 'sheet', eid: id }));
  });
  if (!opts.noCamera) sorted(s.camera).forEach(id => out.push(haChip({ icon: '📹', name: name(id), value: haCamIsLiveOnly(id) ? 'Live' : '', act: 'cam', eid: id })));
  sorted(s.door).forEach(id => {
    const st = haAll[id] || {};
    const d = haEntityDomain(id);
    const open = ['on', 'open', 'opening', 'unlocked', 'unlocking'].includes(st.state);
    const value = !haIsLive(st) ? 'Offline' : d === 'binary_sensor' ? (open ? 'Open' : 'Closed') : haFormatState(id, st);
    out.push(haChip({ icon: d === 'lock' ? (open ? '🔓' : '🔒') : d === 'cover' ? '🚗' : '🚪', name: name(id), value,
      tone: !haIsLive(st) ? 'warn' : open ? 'warn' : 'ok', act: d === 'binary_sensor' ? '' : 'sheet', eid: id }));
  });
  if (s.window.length) {
    const open = s.window.filter(id => haAll[id] && haAll[id].state === 'on');
    _haLists.window = { title: 'Windows', ids: sorted(s.window) };
    out.push(haChip({ icon: '🪟', name: 'Windows', value: open.length ? `${open.length} open` : 'All closed', tone: open.length ? 'warn' : 'ok', act: 'list', list: 'window' }));
  }
  if (s.safety.length) {
    _haLists.safety = { title: 'Smoke and CO', ids: sorted(s.safety) };
    const alarms = s.safety.filter(id => haAll[id] && haAll[id].state === 'on');
    const offline = s.safety.filter(id => !haIsLive(haAll[id]));
    if (alarms.length) alarms.forEach(id => out.push(haChip({ icon: '🚨', name: name(id), value: 'Alarm', tone: 'alert', act: 'list', list: 'safety' })));
    else out.push(haChip({ icon: '🛡️', name: 'Smoke and CO', value: offline.length ? `${offline.length} offline` : 'All clear', tone: offline.length ? 'warn' : 'ok', act: 'list', list: 'safety' }));
  }
  haApplianceChips(s.appliance, haReg, haAll).forEach((c, i) => {
    _haLists['app' + i] = { title: c.name, ids: c.ids };
    const busy = hvApplianceBusy(c);
    out.push(haChip({ icon: '🧺', name: c.name, value: hvApplianceValue(c), tone: busy ? 'on' : '', act: 'list', list: 'app' + i }));
  });
  sorted(s.vacuum).forEach(id => {
    const st = haAll[id] || {};
    const batt = st.attributes && st.attributes.battery_level;
    const word = haIsLive(st) ? String(st.state).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Offline';
    out.push(haChip({ icon: '🤖', name: name(id), value: word + (batt != null ? ` · ${batt}%` : ''),
      tone: st.state === 'error' || !haIsLive(st) ? 'warn' : st.state === 'cleaning' ? 'on' : '', act: 'sheet', eid: id }));
  });
  return out.join('');
}

// ── Room tiles ──

/** One room on the main screen: name, temperature, lights on, its modes (HA scenes) and an all on/off. */
function haRoomTile(room) {
  const loose = room.id === HA_LOOSE_ROOM;
  const lights = (loose ? room.ids.filter(id => haEntityDomain(id) === 'light' && haIsLive(haAll[id])) : haRoomLights(room.id))
    .slice().sort((a, b) => haEntityName(a).localeCompare(haEntityName(b), undefined, { numeric: true }));
  const on = lights.filter(id => haAll[id].state === 'on').length;
  const others = room.ids.filter(id => haEntityDomain(id) !== 'light');
  const grouped = new Set(others.filter(id => haEntityDomain(id) === 'fan').flatMap(id => {
    const m = haAll[id] && haAll[id].attributes && haAll[id].attributes.entity_id;
    return Array.isArray(m) ? m : [];
  }));   // a fan group counts once, not once more for each fan it runs
  const othersOn = others.filter(id => !grouped.has(id) && ['on', 'playing', 'open'].includes(haAll[id] && haAll[id].state)).length;
  const offline = room.ids.filter(id => haEntityDomain(id) === 'light' && !haIsLive(haAll[id])).length;
  const sum = lights.length
    ? (on ? `${on} of ${lights.length} light${lights.length === 1 ? '' : 's'} on` : lights.length === 1 ? 'Light off' : 'Lights off')
    : offline ? (offline === 1 ? 'Light offline' : `${offline} lights offline`)
    : `${room.ids.length} device${room.ids.length === 1 ? '' : 's'}`;
  const scenes = haSortScenes(room.scenes);
  const recent = haRecentScene(scenes);
  // The power button is a room's on and off, and every light is in its sheet,
  // so a tile shows a button only for each light outside the room's light
  // groups (a closet light beside an overhead group), and none in a room with
  // no group (haExtraLights()). The "No room yet" tile keeps them all: its
  // lights belong to no room, so its power button isn't any room's on and off. A room's fans show as chips in the bottom row when it
  // has no light buttons: a wall panel tile has no height for another row.
  const pills = loose ? lights : haExtraLights(lights);
  const roomFans = loose ? [] : haTileFans(room.ids);
  const fans = pills.length ? [] : roomFans;
  return hvRoomTileHtml({
    id: room.id,
    name: room.name,
    icon: loose ? 'lightbulb' : haRoomIcon(room.name),
    color: (_haRoomColors && _haRoomColors[room.id]) || '',
    glow: on ? haRoomGlow(lights, haAll) : '',
    anyOn: on > 0,
    onFrac: lights.length ? on / lights.length : null,
    sum: sum + (othersOn ? ` · ${othersOn} more on` : ''),
    meta: [room.temp, room.humid].filter(Boolean).join(' · '),
    // Every scene: hvFitScenes() hides the ones that don't fit behind a "+N" that opens the room.
    scenes: scenes.map(id => ({ id, label: haShortName(haEntityName(id), room.name), active: id === recent })),
    lights: lights.map(id => {
      const st = haAll[id];
      const isOn = st.state === 'on';
      return { id, label: loose ? haEntityName(id) : haShortName(haEntityName(id), room.name), on: isOn, rgb: (isOn && haLightColor(st)) || null };
    }),
    fans: fans.map(id => haFanTileRow(id, room.name, fans.length > 1)),
    pills,
    loose,
    compact: (!loose && haRoomOffline(room)) || (!fans.length && haRoomSize(room, lights) === 'compact'),
    offline: !lights.length && offline > 0,
  });
}

/**
 * A room with nothing answering: it has lights, every one is offline, and
 * nothing else in it is live. Its tile is small and sits at the end, since
 * its modes and power button can't do anything until the lights are back.
 */
function haRoomOffline(room) {
  if (!room || room.id === HA_LOOSE_ROOM) return false;
  const hidden = new Set(haConfig.hidden || []);
  const ids = (room.ids || []).filter(id => !hidden.has(id));
  return ids.some(id => haEntityDomain(id) === 'light') && !ids.some(id => haIsLive(haAll[id]));
}

/** The fans a room tile shows, in name order: a fan group stands in for the fans it runs. */
function haTileFans(ids) {
  const fans = (ids || []).filter(id => haEntityDomain(id) === 'fan' && haAll[id]);
  const grouped = new Set(fans.flatMap(id => {
    const m = haAll[id].attributes && haAll[id].attributes.entity_id;
    return Array.isArray(m) ? m : [];
  }));
  return fans.filter(id => !grouped.has(id)).sort((a, b) => haEntityName(a).localeCompare(haEntityName(b), undefined, { numeric: true }));
}

/**
 * The lights that get their own button on a room tile: in a room with a light
 * group, each light that no group runs (a group lists its lights in
 * entity_id). A room with no light group gets none: its power button turns
 * every light on and off.
 */
function haExtraLights(ids) {
  const groupOf = id => { const m = haAll[id] && haAll[id].attributes && haAll[id].attributes.entity_id; return Array.isArray(m) && m.length ? m : null; };
  const groups = ids.filter(id => groupOf(id));
  if (!groups.length) return [];
  const inGroup = new Set(groups.flatMap(groupOf));
  return ids.filter(id => !groupOf(id) && !inGroup.has(id));
}

/** One fan's chip row for a room tile (hvRoomTileHtml's fans). */
function haFanTileRow(id, roomName, named) {
  const st = haAll[id];
  const live = haIsLive(st);
  const on = st.state === 'on';
  const cur = Number(st.attributes && st.attributes.percentage) || 0;
  const speeds = haFanSpeeds(st);
  const chips = [{ label: 'Off', act: 'fanoff', active: !on }];
  if (speeds) {
    const names = haFanSpeedNames(speeds.length);
    const level = on ? haFanSpeedOf(cur, speeds.length) : 0;
    speeds.forEach((p, i) => chips.push({ label: names[i], act: 'fan', pct: p, active: level === i + 1 }));
  } else {
    chips.push({ label: 'On', act: 'fanon', active: on });
  }
  return {
    id, name: haShortName(haEntityName(id), roomName), named, live, chips,
    season: haSupports(st, HA_FAN_DIRECTION) ? { now: haFanSeason(st), summer: HA_FAN_SUMMER, winter: HA_FAN_WINTER } : null,
  };
}

/** Scenes in name order. */
function haSortScenes(ids) {
  return (ids || []).slice().sort((a, b) => haEntityName(a).localeCompare(haEntityName(b)));
}

/** The scene set last in a room, if within HA_SCENE_RECENT_MS: HA keeps a scene's last use as its state. */
function haRecentScene(ids) {
  let best = '', bestT = 0;
  ids.forEach(id => {
    const t = Date.parse(haAll[id] && haAll[id].state);
    if (Number.isFinite(t) && t > bestT) { best = id; bestT = t; }
  });
  return bestT && Date.now() - bestT < HA_SCENE_RECENT_MS ? best : '';
}

/** The house's solar sensors among the ids the view shows (home-view.js hvSolarIds). */
function haSolarIds(ids) {
  return hvSolarIds((ids || Object.keys(haAll)).filter(id => !(haReg && haReg.skip.has(id))),
    id => (haReg && haReg.platform[id]) || '', id => (haReg && haReg.deviceOf[id]) || '');
}

/** A sensor's number, or null when it's missing, doesn't answer or isn't a number. */
function haNum(id) {
  const st = id && haAll[id];
  const v = st && haIsLive(st) && String(st.state).trim() !== '' ? Number(st.state) : NaN;
  return Number.isFinite(v) ? v : null;
}

/** The solar card, or '' when Home Assistant has no solar sensors (home-view.js hvSolarText). */
function haSolarHtml(ids) {
  const { power, today } = haSolarIds(ids);
  if (!power && !today) return '';
  const live = [power, today].some(id => id && haIsLive(haAll[id]));
  return hvHeroSolarHtml(hvSolarText({ watts: haNum(power), todayKwh: haNum(today), live }), live);
}

// The solar sheet's trend charts: Home Assistant's long-term statistics for
// the ECU's energy sensor, read over the live connection when the sheet asks
// and kept for a few minutes (home-view.js hvSolarTrend lays them out).
const HA_SOLAR_STATS_MS = 10 * 60 * 1000;
let _haSolarPeriod = 'now';   // the sheet's tab: 'now' or a trend period
let _haSolarMore = false;     // whether the Now tab shows each inverter (a live redraw keeps it)
let _haSolarStats = {};   // period → { id, at, rows, err, loading (when the read started) }

async function haSolarLoad(period, statId) {
  const c = _haSolarStats[period];
  // A read that never came back (the live connection dropped mid-request) is stale after 30 s.
  const busy = c && c.loading && Date.now() - c.loading < 30000;
  if (c && c.id === statId && (busy || (!c.loading && Date.now() - c.at < HA_SOLAR_STATS_MS))) return;
  _haSolarStats[period] = { ...(c && c.id === statId ? c : {}), id: statId, loading: Date.now() };
  const w = hvSolarWindow(period);
  try {
    const res = await Promise.race([
      haLiveRequest({
        type: 'recorder/statistics_during_period', start_time: w.start.toISOString(), end_time: new Date().toISOString(),
        statistic_ids: [statId], period: w.ha, types: ['change'], units: { energy: 'kWh' },
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Home Assistant took too long.')), 20000)),
    ]);
    _haSolarStats[period] = { id: statId, at: Date.now(), rows: (res && res[statId]) || [] };
  } catch (e) {
    // Try again in a minute rather than after the full wait.
    _haSolarStats[period] = { id: statId, at: Date.now() - HA_SOLAR_STATS_MS + 60000, rows: c && c.rows, err: e.message };
  }
  if (_haSheet && _haSheet.kind === 'solar') renderHaSheet();
}

/** The solar sheet's tabs: Now, then Days, Weeks, Months and Years (with no history, just Now). */
function haSolarTabsHtml(statId) {
  if (!statId) return '';
  return `<div class="ha-solar-tabs" role="group" aria-label="Show">${HV_SOLAR_VIEWS.map(p =>
    `<button class="ha-scene${p.key === _haSolarPeriod ? ' active' : ''}" data-act="solarperiod" data-period="${p.key}" aria-pressed="${p.key === _haSolarPeriod}">${p.label}</button>`).join('')}</div>`;
}

/** A trend tab of the solar sheet: the chart or why there isn't one. */
function haSolarTrendHtml(statId) {
  // Every tab reads the whole daily history (the averages need all of it), so one read serves all four.
  haSolarLoad('year', statId);
  const c = _haSolarStats.year || {};
  return c.rows ? hvSolarChartHtml(hvSolarTrend(_haSolarPeriod, c.rows))
    : c.err ? `<p class="ha-view-hint">Couldn't read the history: ${esc(c.err)}</p>`
    : '<p class="ha-view-hint">Loading the history…</p>';
}

/**
 * The Now tab's lead: a picture of the sky from Home Assistant's weather
 * entity (the first shown one) and its sun entity, with the power now, the
 * weather and today's energy (home-view.js hvSolarSky, hvSolarNowText).
 */
function haSolarNowLead(ids, s, live) {
  const weather = ids.filter(id => haEntityDomain(id) === 'weather' && haIsLive(haAll[id])).sort()[0];
  const sun = ids.includes('sun.sun') && haAll['sun.sun'] ? haAll['sun.sun'].state : '';
  const day = sun === 'above_horizon' ? true : sun === 'below_horizon' ? false : null;
  const watts = haNum(s.power);
  const sky = hvSolarSky(weather ? haAll[weather].state : '', day, live && watts > 0);
  return hvSolarNowHtml(sky, hvSolarNowText({ watts, todayKwh: haNum(s.today), live, word: sky.word }));
}

/**
 * The roof diagram, when Settings has a roof layout (haConfig.solarRoof, which
 * says where each panel sits and which inverter channel runs it). A layout
 * that no longer checks out draws nothing rather than a wrong roof.
 */
function haSolarRoofHtml() {
  let layout = null;
  try { layout = hvSolarRoofParse(haConfig.solarRoof); } catch { return ''; }
  const hidden = haConfig.hidden || [];
  return hvSolarRoofHtml(hvSolarRoofModel(layout, id => (hidden.includes(id) ? null : haNum(id))));
}

/**
 * The solar sheet: { now, html } for the line under its title and its body
 * (home-view.js hvSolarDetail). The Now tab has the totals and each inverter;
 * the trend tabs have only their chart.
 */
function haSolarSheet(ids) {
  const s = haSolarIds(ids);
  const statId = s.lifetime || s.today;
  const live = [s.power, s.today].some(id => id && haIsLive(haAll[id]));
  if (!statId || _haSolarPeriod === 'now') {
    const inverters = s.inverters.map(inv => {
      const vals = inv.channels.map(haNum).filter(v => v != null);
      const name = (haReg && haReg.deviceName[inv.device]) || haEntityName(inv.channels[0]).replace(/\s*Power Ch \d+$/i, '');
      return { name, watts: vals.length ? vals.reduce((x, y) => x + y, 0) : null };
    });
    const d = hvSolarDetail({ watts: haNum(s.power), todayKwh: haNum(s.today), lifetimeKwh: haNum(s.lifetime), peakW: haNum(s.peak), live, inverters });
    const rows = list => `<div class="ha-solar-rows">${list.map(r =>
      `<div class="ha-solar-row"${r.full && r.full !== r.name ? ` title="${esc(r.full)}"` : ''}><span class="ha-solar-label">${esc(r.label || r.name)}</span><span class="ha-solar-value">${esc(r.value)}</span></div>`).join('')}</div>`;
    // Each inverter sits behind a tap: the picture and the numbers lead.
    const more = d.inverters.length ? `<div class="ha-solar-more"><button class="ha-solar-more-btn" data-act="solarmore" aria-expanded="${_haSolarMore}">Each inverter, now <span class="ha-solar-more-n">${d.inverters.length}</span></button>${
      _haSolarMore ? rows(d.inverters) : ''}</div>` : '';
    const roof = haSolarRoofHtml();
    const html = haSolarTabsHtml(statId) + `<div class="ha-solar-nowgrid${roof ? ' has-roof' : ''}"><div>${haSolarNowLead(ids, s, live)}${hvSolarStatsHtml(d.stats)}</div>${roof ? `<div>${roof}</div>` : ''}</div>${more}`
      + (!d.totals.length && !d.inverters.length ? '<p class="ha-view-hint">Home Assistant shares nothing more about the panels yet.</p>' : '');
    return { now: '', html };   // the lead under the tabs says what the title's line would
  }
  const d = hvSolarDetail({ watts: haNum(s.power), todayKwh: haNum(s.today), live, inverters: [] });
  return { now: d.now, html: haSolarTabsHtml(statId) + haSolarTrendHtml(statId) };
}

function haHeroHtml(plan, rooms, byName, ids, opts = {}) {
  const roomLights = r => (r.id === HA_LOOSE_ROOM ? r.ids : haRoomLights(r.id))
    .filter(id => haEntityDomain(id) === 'light' && haIsLive(haAll[id]));
  const lights = rooms.flatMap(roomLights);
  const on = lights.filter(id => haAll[id].state === 'on').length;
  const lit = rooms.filter(r => roomLights(r).some(id => haAll[id].state === 'on')).length;
  const climate = plan.status.climate.slice().sort(byName).map(id => {
    const st = haAll[id] || {};
    const a = st.attributes || {};
    const area = haReg && haReg.areas.find(x => x.id === haReg.areaOf[id]);
    const doing = a.hvac_action || st.state;
    const pts = haClimateSetpoints(st);
    const set = pts.length ? pts.map(p => p.value + '°').join('–') : '';
    const mode = st.state === 'off' ? 'Off' : doing === 'heating' ? 'Heating' : doing === 'cooling' ? 'Cooling' : haHvacLabel(st.state);
    return hvHeroClimateHtml({
      id, name: (area && area.name) || haEntityName(id), live: haIsLive(st), doing,
      temp: a.current_temperature != null ? Number(a.current_temperature) : null,
      sub: mode + (set ? ' · set ' + set : ''),
    });
  }).join('');
  return `<div class="ha-hero">
    ${hvHeroLightsHtml({ on, lit, rooms: rooms.length })}${climate}${haSolarHtml(ids)}
    <div class="ha-strip">${haStripHtml(plan.status, byName, { noClimate: true, noCamera: !!opts.noCamera })}</div>
  </div>`;
}

/**
 * A room's tile size. One light and no modes makes a compact tile, half the
 * height of a full one, with its power button beside the name: a light button
 * would only repeat it. Rooms with nothing to switch are compact too.
 */
function haRoomSize(room, lights) {
  return lights.length <= 1 && !(room.scenes || []).length ? 'compact' : 'full';
}

/**
 * Lay the room tiles out so every room fits and nothing is left blank. A slot
 * is a full tile or two compact tiles stacked; haFitGrid() picks how many rows
 * of slots, the slots are shared evenly between the rows, and each row's slots
 * stretch to the full width. If the tiles would be too small to read, the grid
 * scrolls instead.
 */
function haFitRooms() {
  const grid = document.getElementById('haRoomGrid');
  if (!grid) return;
  const r = grid.getBoundingClientRect();
  const tiles = [...grid.children];
  tiles.forEach(el => { el.style.gridArea = ''; el.classList.remove('is-tall'); });
  const slots = [];
  let open = null;
  tiles.forEach(el => {
    if (el.dataset.size !== 'compact') { slots.push([el]); return; }
    if (open) { open.push(el); open = null; } else { open = [el]; slots.push(open); }
  });
  const fit = haFitGrid(slots.length, r.width, r.height);
  const tight = fit.tileH < HA_TILE_MIN_H || fit.tileW < HA_TILE_MIN_W;
  grid.classList.toggle('is-tight', tight);
  if (tight) {
    // Scrolling: as many columns as fit about 170px tiles, so a phone gets two.
    grid.style.setProperty('--ha-cols', String(Math.max(1, Math.min(fit.cols || 4, Math.floor(r.width / 170)))));
    return;
  }
  const rows = fit.rows, base = Math.floor(slots.length / rows), extra = slots.length % rows;
  const cols = extra ? base * (base + 1) : base;   // both row lengths divide it evenly
  grid.style.setProperty('--ha-cols', String(cols));
  grid.style.setProperty('--ha-rows', String(rows * 2));   // half rows: a compact tile takes one
  let i = 0;
  for (let row = 0; row < rows; row++) {
    const n = base + (row < extra ? 1 : 0), w = cols / n;
    for (let j = 0; j < n; j++, i++) {
      const [first, second] = slots[i], col = j * w + 1, top = row * 2 + 1;
      first.style.gridArea = `${top} / ${col} / span ${second ? 1 : 2} / span ${w}`;
      if (second) second.style.gridArea = `${top + 1} / ${col} / span 1 / span ${w}`;
      else if (first.dataset.size === 'compact') first.classList.add('is-tall');   // the odd one out
    }
  }
}

// ── Sheet (a room, a strip group, one device, or the solar panels) ──

function openHaSheet(sheet) {
  _haSheet = sheet;
  renderHaSheet();
  markActivity();
}

function closeHaSheet() {
  _haSheet = null;
  const el = document.getElementById('haSheet');
  if (el) el.style.display = 'none';
}

function renderHaSheet() {
  const el = document.getElementById('haSheet');
  if (!el) return;
  const sh = _haSheet;
  if (!sh || !haViewOpen) { el.style.display = 'none'; return; }
  const title = document.getElementById('haSheetTitle');
  const meta = document.getElementById('haSheetMeta');
  const tools = document.getElementById('haSheetTools');
  const bodyEl = document.getElementById('haSheetBody');
  const byName = (a, b) => haEntityName(a).localeCompare(haEntityName(b));
  let ids = [], heading = '', sub = '', toolsHtml = '', scenesHtml = '';

  if (sh.kind === 'room') {
    const room = _haPlan && _haPlan.rooms.find(r => r.id === sh.id);
    if (!room) { closeHaSheet(); return; }
    heading = room.name;
    sub = [room.temp, room.humid].filter(Boolean).join(' · ');
    const kind = id => HA_ROOM_DOMAINS.indexOf(haEntityDomain(id));
    ids = room.ids.slice().sort((a, b) => kind(a) - kind(b) || byName(a, b));
    const lights = room.id === HA_LOOSE_ROOM ? [] : haRoomLights(room.id);
    const on = lights.filter(id => haAll[id].state === 'on').length;
    if (lights.length > 1) toolsHtml = `<button class="ha-room-all" data-act="roomall" data-svc="${on ? 'turn_off' : 'turn_on'}">${on ? 'All off' : 'All on'}</button>`;
    const scenes = haSortScenes(room.scenes);
    const recent = haRecentScene(scenes);
    if (scenes.length) scenesHtml = `<div class="ha-sheet-scenes">${scenes.map(id =>
      `<button class="ha-scene${id === recent ? ' active' : ''}" data-act="scene" data-eid="${esc(id)}">${esc(haShortName(haEntityName(id), room.name))}</button>`).join('')}</div>`;
    if (room.id === HA_LOOSE_ROOM) scenesHtml = '<p class="ha-view-hint">Give these a room in Home Assistant under Settings → Areas, labels &amp; zones, then tap refresh.</p>';
    el.dataset.area = room.id;
    _haRoomCtx = room.id === HA_LOOSE_ROOM ? '' : room.name;
  } else if (sh.kind === 'solar') {
    const visible = Object.keys(haAll).filter(id => haViewEdit || !(haConfig.hidden || []).includes(id));
    const ids = haSolarIds(visible);
    if (!ids.power && !ids.today) { closeHaSheet(); return; }
    const d = haSolarSheet(visible);
    title.textContent = 'Solar';
    meta.textContent = d.now;
    tools.innerHTML = '';
    el.dataset.area = '';
    bodyEl.innerHTML = `<div class="ha-solar-sheet">${d.html}</div>`;
    el.style.display = '';
    return;
  } else if (sh.kind === 'find') {
    // Find…: one big button per person. A tap rings them; the sheet stays
    // open and shows Ringing, so a second person can be rung from here too.
    const people = haFindPeople(_haPlan && _haPlan.plan.status.phone);
    if (!people.length) { closeHaSheet(); return; }
    title.textContent = 'Find a phone';
    meta.textContent = 'Tap a name to ring their phone';
    tools.innerHTML = '';
    el.dataset.area = '';
    bodyEl.innerHTML = `<div class="ha-find-list">${people.map(p => {
      const word = !p.live ? 'Offline' : p.ringing ? 'Ringing…' : 'Tap to ring';
      const cls = ['ha-find-person', p.ringing && 'is-ringing', !p.live && 'is-offline'].filter(Boolean).join(' ');
      return `<button class="${cls}" data-act="ring" data-eid="${esc(p.id)}"${p.live && !p.ringing ? '' : ' disabled'} aria-label="${esc(`Ring ${p.name}'s phone`)}">
        <span class="ha-find-icon" aria-hidden="true">📱</span>
        <span class="ha-find-name">${esc(p.name)}</span>
        <span class="ha-find-word">${word}</span>
      </button>`;
    }).join('')}</div>`;
    el.style.display = '';
    return;
  } else if (sh.kind === 'list') {
    const list = _haLists[sh.list];
    if (!list) { closeHaSheet(); return; }
    heading = list.title;
    ids = list.ids;
    el.dataset.area = '';
  } else {
    if (!haAll[sh.id]) { closeHaSheet(); return; }
    heading = haEntityName(sh.id);
    ids = [sh.id];
    el.dataset.area = '';
  }
  title.textContent = heading;
  meta.textContent = sub;
  tools.innerHTML = toolsHtml;
  const tiles = ids.map(id => haTile(id, haAll[id], false)).join('');
  _haRoomCtx = '';
  bodyEl.innerHTML = scenesHtml + `<div class="ha-grid ha-sheet-grid">${tiles}</div>`;
  el.style.display = '';
}

function haIsLive(st) { return !!st && !st.error && st.state !== 'unavailable' && st.state !== 'unknown'; }

/** Lights among `ids` that are on, leaving out ones hidden here or in HA. */
function haLightsOn(visible) {
  return visible.filter(id => haEntityDomain(id) === 'light' && haAll[id] && haAll[id].state === 'on'
    && !(haReg && haReg.skip.has(id)) && !(haConfig.hidden || []).includes(id));
}

function haSyncAllOffBtn(ids) {
  const btn = document.getElementById('haViewAllOffBtn');
  if (!btn) return;
  const n = haLightsOn(ids).length;
  if (!n && _haAllOffArmed) { _haAllOffArmed = false; clearTimeout(_haAllOffTimer); }
  btn.style.display = n ? '' : 'none';
  btn.classList.toggle('armed', _haAllOffArmed);
  btn.innerHTML = icon('lightbulb', true) + (_haAllOffArmed ? 'Tap again for all off' : `Lights off (${n})`);
}

function haViewSection(title, tiles, key = 'pinned') {
  return `<section class="ha-view-section ha-sec-${key}">
    <h3 class="ha-view-section-title">${esc(title)}</h3>
    <div class="ha-grid">${tiles.join('')}</div>
  </section>`;
}

function haEntityName(id) {
  const pin = (haConfig.entities || []).find(e => e.id === id);
  if (pin && pin.name) return pin.name;
  const st = haViewState(id);
  return (st && st.attributes && st.attributes.friendly_name) || id;
}

/** Tiles address entities through data-eid and one delegated handler, never an interpolated onclick. */
function haTile(id, st, isPinned) {
  const domain = haEntityDomain(id);
  const state  = st && st.state;
  const dead   = !st || st.error || state === 'unavailable' || state === 'unknown';
  const hidden = (haConfig.hidden || []).includes(id);
  const pending = !!haPending[id];
  const on = ['on', 'unlocked', 'open', 'playing', 'heat', 'cool', 'heat_cool', 'auto'].includes(state);
  const cls = ['ha-tile', 'ha-tile-' + domain];
  if (on && ['light', 'fan', 'switch', 'input_boolean'].includes(domain)) cls.push('is-on');
  if (dead)    cls.push('is-dead');
  if (pending) cls.push('is-pending');
  if (hidden && haViewEdit) cls.push('is-hidden');

  let inner;
  if (dead)                     inner = haTileBasic(id, st);
  else if (domain === 'climate') inner = haTileClimate(id, st);
  else if (domain === 'camera')  inner = haTileCamera(id, st);
  else if (domain === 'lock')    inner = haTileLock(id, st);
  else if (domain === 'media_player') inner = haTileMedia(id, st);
  else if (domain === 'cover')   inner = haTileCover(id, st);
  else if (domain === 'vacuum')  inner = haTileVacuum(id, st);
  else if (HA_TOGGLE_DOMAINS.includes(domain)) inner = haTilePower(id, st);
  else inner = haTileBasic(id, st);

  const editBtn = (haViewEdit && !isPinned)
    ? `<button class="ha-tile-hide" data-act="hide">${hidden ? 'Show' : 'Hide'}</button>` : '';
  const pinNote = (haViewEdit && isPinned)
    ? '<span class="ha-tile-pinned">Pinned in Settings</span>' : '';
  return `<div class="${cls.join(' ')}" data-eid="${esc(id)}">${inner}${editBtn}${pinNote}</div>`;
}

function haTileHead(id, sub) {
  return `<div class="ha-tile-head">
    <span class="ha-tile-icon">${HA_DOMAIN_ICONS[haEntityDomain(id)] || '•'}</span>
    <span class="ha-tile-name">${esc(_haRoomCtx ? haShortName(haEntityName(id), _haRoomCtx) : haEntityName(id))}</span>
  </div>${sub != null ? `<div class="ha-tile-sub">${esc(sub)}</div>` : ''}`;
}

function haTileBasic(id, st) {
  return haTileHead(id, null) + `<div class="ha-tile-value">${esc(haFormatState(id, st))}</div>`;
}

function haTilePower(id, st) {
  const domain = haEntityDomain(id);
  const isOn = st.state === 'on';
  let sub = isOn ? 'On' : 'Off';
  let extra = '';
  if (domain === 'light' && isOn && haLightDims(st) && st.attributes.brightness != null) {
    sub = `On · ${Math.round(st.attributes.brightness / 255 * 100)}%`;
  }
  if (domain === 'light' && haLightDims(st)) {
    const pct = isOn && st.attributes.brightness != null ? Math.max(1, Math.round(st.attributes.brightness / 255 * 100)) : 0;
    extra = `<input class="ha-range" type="range" min="1" max="100" value="${pct || 1}" data-act="bright" aria-label="Brightness of ${esc(haEntityName(id))}" />`;
  }
  if (domain === 'light' && (haLightColors(st) || haLightWarmth(st))) extra += haTintControls(id, st);
  if (domain === 'fan') {
    const speeds = haFanSpeeds(st);
    const cur = Number(st.attributes.percentage) || 0;
    if (isOn && cur) sub = `On · ${cur}%`;
    if (speeds) {
      const names = haFanSpeedNames(speeds.length);
      extra = `<div class="ha-chips">${speeds.map((p, i) => {
        const active = isOn && haFanSpeedOf(cur, speeds.length) === i + 1;
        return `<button class="ha-chip${active ? ' active' : ''}" data-act="fan" data-pct="${p}">${names[i]}</button>`;
      }).join('')}</div>`;
    }
    // Summer or winter, for a fan that can reverse. Set whether it's on or off.
    const season = haFanSeason(st);
    if (haSupports(st, HA_FAN_DIRECTION)) {
      extra += `<div class="ha-chips">${[['summer', 'Summer', HA_FAN_SUMMER], ['winter', 'Winter', HA_FAN_WINTER]].map(([key, label, dir]) =>
        `<button class="ha-chip${season === key ? ' active' : ''}" data-act="fandir" data-dir="${dir}" aria-pressed="${season === key}">${label}</button>`).join('')}</div>`;
    }
  }
  return `<button class="ha-tile-main" data-act="toggle" aria-pressed="${isOn}">${haTileHead(id, sub)}</button>${extra}`;
}

/**
 * Color and warmth for a light that lists them: a round button filled with the
 * light's color now, which opens whites (warm, neutral, cool, and a slider
 * across the light's own range) and colors (eight swatches and a hue slider).
 * Every press or slider let-go is one light.turn_on, which turns the light on.
 */
function haTintControls(id, st) {
  const name = esc(haEntityName(id));
  const tint = haLightTint(st);
  const warmth = haLightWarmth(st), colors = haLightColors(st);
  const now = tint.hs ? haHsRgb(tint.hs[0], tint.hs[1]) : tint.kelvin ? haKelvinRgb(tint.kelvin) : null;
  const open = _haTintOpen.has(id);
  const what = colors && warmth ? 'Color and warmth' : colors ? 'Color' : 'Warmth';
  const btn = `<button class="ha-tint-btn${now ? ' set' : ''}" data-act="tint" aria-expanded="${open}" aria-label="${what} of ${name}"${now ? ` style="--swatch: rgb(${now.join(' ')})"` : ''}><span class="ha-tint-dot"></span>${what}</button>`;
  if (!open) return btn;
  let panel = '';
  if (warmth) {
    const start = tint.kelvin || Math.round((warmth.min + warmth.max) / 2 / 50) * 50;
    const stops = Array.from({ length: 6 }, (_, i) => `rgb(${haKelvinRgb(warmth.min + (warmth.max - warmth.min) * i / 5).join(' ')})`).join(', ');
    panel += `<div class="ha-tint-group"><span class="ha-tile-sub">White</span>
      <div class="ha-chips">${haWhitesFor(warmth).map(w => {
        const active = tint.kelvin != null && Math.abs(tint.kelvin - w.k) <= 150;
        return `<button class="ha-chip ha-white${active ? ' active' : ''}" data-act="kelvin" data-k="${w.k}" style="--swatch: rgb(${haKelvinRgb(w.k).join(' ')})"><span class="ha-tint-dot"></span>${w.label}</button>`;
      }).join('')}</div>
      <input class="ha-range ha-tint-range" type="range" min="${warmth.min}" max="${warmth.max}" step="50" value="${start}" data-act="kelvin" aria-label="Warmth of ${name}" style="--track: linear-gradient(90deg, ${stops})" />
    </div>`;
  }
  if (colors) {
    const sat = tint.hs && tint.hs[1] >= 30 ? tint.hs[1] : 100;
    const stops = Array.from({ length: 7 }, (_, i) => `rgb(${haHsRgb(i * 60, 100).join(' ')})`).join(', ');
    panel += `<div class="ha-tint-group"><span class="ha-tile-sub">Color</span>
      <div class="ha-swatches">${HA_COLORS.map(c => {
        let active = false;
        if (tint.hs) { const dh = Math.abs(tint.hs[0] - c.hs[0]) % 360; active = Math.min(dh, 360 - dh) <= 12 && Math.abs(tint.hs[1] - c.hs[1]) <= 15; }
        return `<button class="ha-swatch${active ? ' active' : ''}" data-act="hs" data-h="${c.hs[0]}" data-s="${c.hs[1]}" aria-label="${c.label}" aria-pressed="${active}" style="--swatch: rgb(${haHsRgb(c.hs[0], c.hs[1]).join(' ')})"></button>`;
      }).join('')}</div>
      <input class="ha-range ha-tint-range" type="range" min="0" max="359" value="${tint.hs ? tint.hs[0] : 0}" data-act="hue" data-s="${sat}" aria-label="Hue of ${name}" style="--track: linear-gradient(90deg, ${stops})" />
    </div>`;
  }
  return btn + `<div class="ha-tint-panel">${panel}</div>`;
}

/** A slider was let go: brightness, warmth or hue, each one light.turn_on. */
function haRangeChanged(input) {
  const tile = input.closest('[data-eid]');
  if (!tile) return;
  const v = Number(input.value);
  const act = input.dataset.act;
  if (act === 'kelvin') haViewCall(tile.dataset.eid, 'light', 'turn_on', { color_temp_kelvin: v });
  else if (act === 'hue') haViewCall(tile.dataset.eid, 'light', 'turn_on', { hs_color: [v, Number(input.dataset.s) || 100] });
  else haViewCall(tile.dataset.eid, 'light', 'turn_on', { brightness_pct: v });
}

function haTileLock(id, st) {
  const armed = _haUnlockArmed === id;
  const label = armed ? 'Tap again to unlock' : haActionLabel(id, st.state);
  const word  = haFormatState(id, st);
  return haTileHead(id, word) +
    (label ? `<button class="ha-tile-btn${armed ? ' armed' : ''}" data-act="lock">${esc(label)}</button>` : '');
}

function haTileClimate(id, st) {
  const a = st.attributes || {};
  const draft = _haClimateDraft[id] || {};
  const action = a.hvac_action ? haHvacLabel(a.hvac_action) : haHvacLabel(st.state);
  const cur = a.current_temperature != null ? `${a.current_temperature}°` : '—';
  const points = haClimateSetpoints(st);
  const setLabel = key => key === 'target_temp_low' ? 'Heat to' : key === 'target_temp_high' ? 'Cool to'
    : st.state === 'heat' ? 'Heat to' : st.state === 'cool' ? 'Cool to' : 'Set to';
  const sets = points.map(p => {
    const v = draft[p.key] != null ? draft[p.key] : p.value;
    return `<div class="ha-climate-set">
      <span class="ha-tile-sub">${setLabel(p.key)}</span>
      <div class="ha-stepper">
        <button class="ha-step" data-act="cstep" data-key="${p.key}" data-dir="-1" aria-label="${setLabel(p.key)} lower">${icon('minus')}</button>
        <span class="ha-climate-target">${esc(String(v))}°</span>
        <button class="ha-step" data-act="cstep" data-key="${p.key}" data-dir="1" aria-label="${setLabel(p.key)} higher">${icon('plus')}</button>
      </div>
    </div>`;
  }).join('');
  const modes = (a.hvac_modes || []).map(m =>
    `<button class="ha-chip${st.state === m ? ' active' : ''}" data-act="cmode" data-mode="${esc(m)}">${esc(haHvacLabel(m))}</button>`).join('');
  const eco = (a.preset_modes || []).includes('eco')
    ? `<button class="ha-chip${a.preset_mode === 'eco' ? ' active' : ''}" data-act="ceco">Eco</button>` : '';
  return `${haTileHead(id, action)}
    <div class="ha-climate-row">
      <div class="ha-climate-now"><span class="ha-climate-cur">${esc(cur)}</span><span class="ha-tile-sub">Inside now</span></div>
      <div class="ha-climate-sets">${sets || '<span class="ha-tile-sub">Off</span>'}</div>
    </div>
    <div class="ha-chips">${modes}${eco}</div>`;
}

function haCameraUrl(st) {
  const pic = st && st.attributes && st.attributes.entity_picture;
  if (!pic || !haConfig.baseUrl) return '';
  const url = /^https?:/i.test(pic) ? pic : haConfig.baseUrl + pic;
  return url + (url.includes('?') ? '&' : '?') + '_=' + Date.now();
}

function haTileCamera(id, st) {
  if (haCamIsLiveOnly(id) && haCamPic(id).src) {
    return `<button class="ha-cam" data-act="cam" aria-label="Show ${esc(haEntityName(id))} live">
        <img class="ha-cam-img" src="${esc(haCamPic(id).src)}" alt="" />
      </button>
      ${haTileHead(id, haCamAgo(haCamPic(id).at))}`;
  }
  if (haCamIsLiveOnly(id)) {
    return `<button class="ha-cam is-live-only" data-act="cam" aria-label="Show ${esc(haEntityName(id))} live">
        <span class="ha-cam-live-hint">${icon('play')}Tap for live view</span>
      </button>
      ${haTileHead(id, null)}`;
  }
  const cached = _haCamSrc[id] || '';
  return `<button class="ha-cam${cached ? '' : ' no-pic'}" data-act="cam" aria-label="Show ${esc(haEntityName(id))} larger">
      <img class="ha-cam-img" ${cached ? `src="${esc(cached)}"` : ''} alt="" />
      <span class="ha-cam-none">No snapshot yet</span>
    </button>
    ${haTileHead(id, st.state === 'recording' ? 'Recording' : st.state === 'streaming' ? 'Live' : null)}`;
}

/**
 * Load fresh snapshots off-screen and swap them in only once loaded, so tiles
 * never flash blank. Every camera that has stills is loaded (the strip shows
 * cameras as chips, and the zoom needs a picture), but at most once per
 * HA_VIEW_POLL_MS: renders come much more often than that while the view is live.
 */
function haRefreshCameraImages(force = false) {
  if (!force && Date.now() - _haCamAt < HA_VIEW_POLL_MS) return;
  _haCamAt = Date.now();
  Object.keys(haAll).filter(id => haEntityDomain(id) === 'camera').forEach(id => {
    if (haCamIsLiveOnly(id)) return;   // its "still" is Home Assistant's placeholder picture
    const url = haCameraUrl(haAll[id]);
    if (!url) return;
    const pre = new Image();
    pre.onload = () => {
      _haCamSrc[id] = url;
      // The tile may have been redrawn while this loaded (as a live-view tile once the
      // camera's stream types arrived), or not drawn at all: fill only an <img> that's there.
      document.querySelectorAll(`#haView .ha-tile-camera[data-eid="${CSS.escape(id)}"]`).forEach(t => {
        const cam = t.querySelector('.ha-cam');
        const img = t.querySelector('.ha-cam-img');
        if (!cam || !img) return;
        cam.classList.remove('no-pic');
        img.src = url;
      });
      haPaintCamTile(id);
      const zoom = document.getElementById('haCamZoom');
      if (zoom && zoom.style.display !== 'none' && zoom.dataset.eid === id && !haCamIsLiveOnly(id)) document.getElementById('haCamZoomImg').src = url;
    };
    pre.onerror = () => {
      if (_haCamSrc[id]) return;
      // Battery Nest cameras and doorbells only stream live; Home Assistant may have no still for them.
      document.querySelectorAll(`#haView .ha-tile-camera[data-eid="${CSS.escape(id)}"] .ha-cam-none`)
        .forEach(t => { t.textContent = 'No snapshot from this camera'; });
    };
    pre.src = url;
  });
}

// ── Camera column ──

/**
 * A camera's latest picture: { src, at } (at = when it was taken), or src ''.
 * A camera with stills uses Home Assistant's (refreshed with the view's poll);
 * a live-only one uses the frame the hub last kept from its stream.
 */
function haCamPic(id) {
  if (haCamIsLiveOnly(id)) {
    const shot = _haCamShots[id];
    return shot && shot.src ? { src: shot.src, at: shot.at || 0 } : { src: '', at: 0 };
  }
  return _haCamSrc[id] ? { src: _haCamSrc[id], at: _haCamAt } : { src: '', at: 0 };
}

/** "Just now", "4 min ago", "2 hr ago", "Yesterday" or a date: how old a camera picture is. */
function haCamAgo(at, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - at) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return mins + ' min ago';
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return hrs + ' hr ago';
  if (hrs < 48) return 'Yesterday';
  return new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** The line under a camera's name in the column. */
function haCamWhen(id) {
  if (!haIsLive(haAll[id])) return 'Offline';
  if (_haCamGrab && _haCamGrab.id === id) return 'Live, taking a picture…';
  const pic = haCamPic(id);
  if (pic.src) return haCamAgo(pic.at);
  return _haCamFail[id] ? 'No picture yet. Tap for live view' : 'Tap for live view';
}

/** One camera in the column: its latest picture, name and age. A tap opens it live (or larger). */
function haCamTileHtml(id) {
  const pic = haCamPic(id);
  const cls = ['ha-camtile', !pic.src && 'no-pic', !haIsLive(haAll[id]) && 'is-offline'].filter(Boolean).join(' ');
  const label = haCamIsLiveOnly(id) ? `Show ${haEntityName(id)} live` : `Show ${haEntityName(id)} larger`;
  return `<button class="${cls}" data-act="cam" data-eid="${esc(id)}" aria-label="${esc(label)}">
      <img class="ha-camtile-img" ${pic.src ? `src="${esc(pic.src)}"` : ''} alt="" />
      <span class="ha-camtile-play">${icon('play')}</span>
      <span class="ha-camtile-ph" aria-hidden="true">📹</span>
      <span class="ha-camtile-cap"><span class="ha-camtile-name">${esc(haEntityName(id))}</span><span class="ha-camtile-when">${esc(haCamWhen(id))}</span></span>
    </button>`;
}

function haCamColHtml(ids) {
  return `<div class="ha-camcol" id="haCamCol">${ids.map(haCamTileHtml).join('')}</div>`;
}

/** Swap a camera's new picture into its column tile (and its by-kind tile) without a full render. */
function haPaintCamTile(id) {
  const pic = haCamPic(id);
  document.querySelectorAll(`#haView .ha-camtile[data-eid="${CSS.escape(id)}"]`).forEach(t => {
    const img = t.querySelector('.ha-camtile-img');
    if (img && pic.src && img.getAttribute('src') !== pic.src) img.src = pic.src;
    t.classList.toggle('no-pic', !pic.src);
    const when = t.querySelector('.ha-camtile-when');
    if (when) when.textContent = haCamWhen(id);
  });
  if (haCamIsLiveOnly(id) && pic.src) {
    document.querySelectorAll(`#haView .ha-tile-camera[data-eid="${CSS.escape(id)}"] .ha-cam-img`).forEach(img => { img.src = pic.src; });
  }
  // A grab's stream plays in its tile; a render rebuilt the tile, so put it back.
  const grab = _haCamGrab;
  if (grab && grab.id === id) {
    const tile = document.querySelector(`#haCamCol .ha-camtile[data-eid="${CSS.escape(id)}"]`);
    if (tile && grab.video.parentNode !== tile) tile.insertBefore(grab.video, tile.querySelector('.ha-camtile-play'));
    if (grab.video.paused && grab.video.srcObject) grab.video.play().catch(() => {});
  }
}

/** Keep each column tile's "4 min ago" current between renders. */
function haPaintCamWhen() {
  document.querySelectorAll('#haView .ha-camtile-when').forEach(el => {
    const t = el.closest('[data-eid]');
    if (t) el.textContent = haCamWhen(t.dataset.eid);
  });
}

/** Keep the frame a video shows as the camera's picture. Returns false if there's no frame yet. */
function haCamKeepFrame(id, video) {
  if (!video || !video.videoWidth || !video.videoHeight) return false;
  const w = Math.min(HA_CAM_SNAP_W, video.videoWidth);
  const h = Math.round(video.videoHeight * w / video.videoWidth);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  let src;
  try {
    c.getContext('2d').drawImage(video, 0, 0, w, h);
    src = c.toDataURL('image/jpeg', 0.72);
  } catch (e) { logError('Home view camera picture', e); return false; }
  _haCamShots[id] = { src, at: Date.now() };
  // Keep only cameras Home Assistant still has, so removed ones don't fill storage.
  Object.keys(_haCamShots).forEach(k => { if (k !== id && haAll[k] === undefined && Object.keys(haAll).length) delete _haCamShots[k]; });
  try { localStorage.setItem('fh_haCamShots', JSON.stringify(_haCamShots)); } catch {}   // full storage: keep it in memory only
  haPaintCamTile(id);
  return true;
}

/**
 * Refresh one live-only camera's picture, if one is due: the oldest first, one
 * stream at a time, only while the view is open and on screen, and never while
 * a live view plays (Nest allows few streams at once).
 */
function haCamNextGrab() {
  if (!haViewOpen || document.hidden || _haCamGrab || _haCamLive || !_haLiveOk) return;
  if (typeof saverActive !== 'undefined' && saverActive) return;
  if (!document.getElementById('haCamCol')) return;   // only the camera column shows these pictures
  const zoom = document.getElementById('haCamZoom');
  if (zoom && zoom.style.display !== 'none') return;   // a live view is starting or playing
  const now = Date.now();
  const due = Object.keys(haAll)
    .filter(id => haEntityDomain(id) === 'camera' && haCamIsLiveOnly(id) && haIsLive(haAll[id]))
    .filter(id => now - ((_haCamShots[id] && _haCamShots[id].at) || 0) > HA_CAM_SNAP_MS && now - (_haCamTried[id] || 0) > HA_CAM_SNAP_MS)
    .sort((a, b) => ((_haCamShots[a] && _haCamShots[a].at) || 0) - ((_haCamShots[b] && _haCamShots[b].at) || 0));
  if (due.length) haGrabCamFrame(due[0]);
}

/**
 * Open a short stream from a live-only camera, keep one frame, and close it.
 * The stream plays in the camera's own tile while it runs (a live picture for
 * a few seconds), which also keeps the browser decoding it: a video that isn't
 * in the page may never draw a frame. The frame is taken HA_CAM_SNAP_SETTLE_MS
 * after the first one arrives, since a stream's first frames can be grey.
 */
async function haGrabCamFrame(id) {
  _haCamTried[id] = Date.now();
  delete _haCamFail[id];
  const video = document.createElement('video');
  video.className = 'ha-camtile-live';
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  const grab = { id, s: null, timer: null, video };
  _haCamGrab = grab;
  haPaintCamTile(id);
  const done = (why) => {
    if (_haCamGrab !== grab) return;
    _haCamGrab = null;
    clearTimeout(grab.timer);
    haCloseCamStream(grab.s);
    video.pause();
    video.srcObject = null;
    video.remove();
    if (why) {
      _haCamFail[id] = why;
      logError('Home view camera picture', new Error(`${id}: ${why}`));
    }
    haPaintCamTile(id);
    setTimeout(haCamNextGrab, 1000);   // the next camera that's due, if any
  };
  grab.timer = setTimeout(() => done(video.videoWidth ? 'no clear frame in time' : 'no video arrived'), HA_CAM_SNAP_WAIT_MS);
  let armed = false;
  const take = () => {
    if (armed || _haCamGrab !== grab) return;
    armed = true;
    setTimeout(() => {
      if (_haCamGrab !== grab) return;
      done(haCamKeepFrame(id, video) ? '' : 'the frame was empty');
    }, HA_CAM_SNAP_SETTLE_MS);
  };
  // The first frame that arrives starts the clock (requestVideoFrameCallback where the browser has it).
  if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(take);
  video.addEventListener('loadeddata', take, { once: true });
  video.addEventListener('playing', take, { once: true });
  grab.s = await haOpenCamStream(id, {
    wanted: () => _haCamGrab === grab,
    onTrack: stream => { video.srcObject = stream; video.play().catch(() => {}); },
    onNote: text => done(text),
  });
  if (!grab.s) done(_haCamGrab === grab ? 'no stream' : '');
}

/** Stop a picture grab now (the live view wants the camera). */
function haCancelCamGrab() {
  const grab = _haCamGrab;
  if (!grab) return;
  _haCamGrab = null;
  clearTimeout(grab.timer);
  haCloseCamStream(grab.s);
  grab.video.pause();
  grab.video.srcObject = null;
  grab.video.remove();
  haPaintCamTile(grab.id);
}

function haTileMedia(id, st) {
  const a = st.attributes || {};
  const off = st.state === 'off' || st.state === 'standby';
  const sub = off ? 'Off' : (a.media_title || a.app_name || haFormatState(id, st));
  const btns = [];
  if (!off && (haSupports(st, HA_MP_PAUSE) || haSupports(st, HA_MP_PLAY)) && ['playing', 'paused'].includes(st.state)) {
    btns.push(`<button class="ha-tile-btn" data-act="mplay">${st.state === 'playing' ? 'Pause' : 'Play'}</button>`);
  }
  if (off && haSupports(st, HA_MP_TURN_ON))  btns.push('<button class="ha-tile-btn" data-act="mpower" data-svc="turn_on">Turn on</button>');
  if (!off && haSupports(st, HA_MP_TURN_OFF)) btns.push('<button class="ha-tile-btn" data-act="mpower" data-svc="turn_off">Turn off</button>');
  return haTileHead(id, sub) + (btns.length ? `<div class="ha-tile-btns">${btns.join('')}</div>` : '');
}

function haTileVacuum(id, st) {
  const a = st.attributes || {};
  const word = String(st.state).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  const sub = word + (a.battery_level != null ? ` · battery ${a.battery_level}%` : '');
  const btns = [];
  if (st.state === 'cleaning') btns.push('<button class="ha-tile-btn" data-act="vac" data-svc="pause">Pause</button>');
  else btns.push('<button class="ha-tile-btn" data-act="vac" data-svc="start">Start</button>');
  if (st.state !== 'docked') btns.push('<button class="ha-tile-btn" data-act="vac" data-svc="return_to_base">Back to dock</button>');
  return haTileHead(id, sub) + `<div class="ha-tile-btns">${btns.join('')}</div>`;
}

function haTileCover(id, st) {
  const btns = ['<button class="ha-tile-btn" data-act="cover" data-svc="open_cover">Open</button>'];
  if (haSupports(st, HA_COVER_STOP)) btns.push('<button class="ha-tile-btn" data-act="cover" data-svc="stop_cover">Stop</button>');
  btns.push('<button class="ha-tile-btn" data-act="cover" data-svc="close_cover">Close</button>');
  return haTileHead(id, haFormatState(id, st)) + `<div class="ha-tile-btns">${btns.join('')}</div>`;
}

// ── Actions ──

/** The people the Find… chip can ring: each find_<name>_phone script with its person's name and state, in name order. */
function haFindPeople(ids) {
  return (ids || []).map(id => {
    const st = haAll[id] || {};
    return { id, name: hvFindWho(haEntityName(id)), live: haIsLive(st), ringing: st.state === 'on' || !!_haRinging[id] };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Ring someone's phone: run their find_<name>_phone script. Only scripts with that name (HA_FIND_PHONE). */
async function haRingPhone(id) {
  if (!HA_FIND_PHONE.test(id || '') || _haRinging[id]) return;
  _haRinging[id] = Date.now();
  renderHaView();
  try {
    await haFetch('/api/services/script/turn_on', { method: 'POST', body: JSON.stringify({ entity_id: id }) });
    showToast(`📱 Ringing ${hvFindWho(haEntityName(id))}'s phone`, 4000);
  } catch (e) {
    delete _haRinging[id];
    showToast('⚠️ ' + e.message, 5000);
    renderHaView();
    return;
  }
  setTimeout(() => { delete _haRinging[id]; renderHaView(); }, HA_RING_HOLD_MS);
}

async function haViewCall(entityId, domain, service, data = {}) {
  if (haPending[entityId]) return;
  const prev = haViewState(entityId);
  haPending[entityId] = true;
  renderHaView();
  try {
    await haFetch(`/api/services/${domain}/${service}`, {
      method: 'POST',
      body: JSON.stringify({ entity_id: entityId, ...data }),
    });
  } catch (e) {
    delete haPending[entityId];
    showToast('⚠️ ' + e.message, 5000);
    renderHaView();
    return;
  }
  // Same idea as haRecheckEntity(): devices take a moment to report back.
  const before = JSON.stringify(prev && [prev.state, prev.attributes]);
  for (const delay of [1000, 4000]) {
    await new Promise(r => setTimeout(r, delay));
    try {
      const st = await haFetch('/api/states/' + encodeURIComponent(entityId));
      haAll[entityId] = st;
      if (haStates[entityId]) haStates[entityId] = st;
      if (JSON.stringify([st.state, st.attributes]) !== before) break;
    } catch { break; }
  }
  delete haPending[entityId];
  delete _haClimateDraft[entityId];
  renderHaView();
  if (haStates[entityId]) renderHaCard();
}

function haViewAction(act, id, el) {
  const st = haViewState(id);
  if (!st && act !== 'hide') return;
  switch (act) {
    case 'toggle': {
      const call = haServiceForToggle(id, st.state);
      if (call) haViewCall(id, call.domain, call.service);
      break;
    }
    case 'lock': {
      const call = haServiceForToggle(id, st.state);
      if (!call) break;
      // An unlock on a wall panel is one stray tap from opening the door: ask twice.
      if (call.service === 'unlock' && _haUnlockArmed !== id) {
        _haUnlockArmed = id;
        clearTimeout(_haUnlockTimer);
        _haUnlockTimer = setTimeout(() => { _haUnlockArmed = ''; renderHaView(); }, HA_UNLOCK_ARM_MS);
        renderHaView();
        break;
      }
      _haUnlockArmed = '';
      clearTimeout(_haUnlockTimer);
      haViewCall(id, 'lock', call.service);
      break;
    }
    case 'fan':
      haViewCall(id, 'fan', 'set_percentage', { percentage: Number(el.dataset.pct) });
      break;
    case 'fanoff':
    case 'fanon':
      haViewCall(id, 'fan', act === 'fanoff' ? 'turn_off' : 'turn_on');
      break;
    case 'fandir':
      if (['forward', 'reverse'].includes(el.dataset.dir) && haSupports(st, HA_FAN_DIRECTION)) haViewCall(id, 'fan', 'set_direction', { direction: el.dataset.dir });
      break;
    case 'tint':
      if (_haTintOpen.has(id)) _haTintOpen.delete(id); else _haTintOpen.add(id);
      renderHaView();
      break;
    case 'kelvin':
      haViewCall(id, 'light', 'turn_on', { color_temp_kelvin: Number(el.dataset.k) });
      break;
    case 'hs':
      haViewCall(id, 'light', 'turn_on', { hs_color: [Number(el.dataset.h), Number(el.dataset.s)] });
      break;
    case 'cstep': {
      const key = el.dataset.key;
      const point = haClimateSetpoints(st).find(p => p.key === key);
      if (!point) break;
      const draft = _haClimateDraft[id] || (_haClimateDraft[id] = {});
      draft[key] = haStepSetpoint(draft[key] != null ? draft[key] : point.value, Number(el.dataset.dir), st);
      renderHaView();
      clearTimeout(_haClimateTimer[id]);
      _haClimateTimer[id] = setTimeout(() => {
        const d = _haClimateDraft[id];
        if (!d) return;
        const pts = haClimateSetpoints(haViewState(id));
        const data = {};
        // HA wants both ends of a heat/cool range together.
        pts.forEach(p => { data[p.key] = d[p.key] != null ? d[p.key] : p.value; });
        haViewCall(id, 'climate', 'set_temperature', data);
      }, HA_CLIMATE_SEND_MS);
      break;
    }
    case 'cmode':
      if (el.dataset.mode !== st.state) haViewCall(id, 'climate', 'set_hvac_mode', { hvac_mode: el.dataset.mode });
      break;
    case 'ceco': {
      const a = st.attributes || {};
      const back = (a.preset_modes || []).find(p => p === 'none') || (a.preset_modes || []).find(p => p !== 'eco');
      haViewCall(id, 'climate', 'set_preset_mode', { preset_mode: a.preset_mode === 'eco' ? back : 'eco' });
      break;
    }
    case 'mplay':
      haViewCall(id, 'media_player', 'media_play_pause');
      break;
    case 'mpower':
      haViewCall(id, 'media_player', el.dataset.svc);
      break;
    case 'cover':
      haViewCall(id, 'cover', el.dataset.svc);
      break;
    case 'cam':
      openHaCamZoom(id);
      break;
    case 'vac':
      if (['start', 'pause', 'return_to_base'].includes(el.dataset.svc)) haViewCall(id, 'vacuum', el.dataset.svc);
      break;
    case 'hide':
      toggleHaHidden(id);
      break;
  }
}

/** Several lights at once (a room's All on/off, or the whole house off), in one service call. */
async function haLightsCall(ids, service) {
  ids = ids.filter(id => !haPending[id]);
  if (!ids.length) return;
  ids.forEach(id => { haPending[id] = true; });
  renderHaView();
  try {
    await haFetch(`/api/services/light/${service}`, { method: 'POST', body: JSON.stringify({ entity_id: ids }) });
  } catch (e) {
    ids.forEach(id => delete haPending[id]);
    showToast('⚠️ ' + e.message, 5000);
    renderHaView();
    return;
  }
  // The live socket clears each light as it reports back; without it, re-read the house.
  for (const delay of [1000, 4000]) {
    await new Promise(r => setTimeout(r, delay));
    if (!_haLiveOk) await refreshHaView();
  }
  ids.forEach(id => delete haPending[id]);
  renderHaView();
}

/** Every working light in a room that isn't hidden, pinned ones included. */
function haRoomLights(areaId) {
  if (!haReg) return [];
  const hidden = new Set(haConfig.hidden || []);
  return Object.keys(haAll).filter(id => haEntityDomain(id) === 'light' && haReg.areaOf[id] === areaId
    && !haReg.skip.has(id) && !hidden.has(id) && haIsLive(haAll[id]));
}

function haRoomAll(areaId, service) {
  if (!['turn_on', 'turn_off'].includes(service)) return;
  const ids = areaId === HA_LOOSE_ROOM
    ? ((_haPlan && _haPlan.plan.loose) || []).filter(id => haEntityDomain(id) === 'light' && haIsLive(haAll[id]))
    : haRoomLights(areaId);
  haLightsCall(ids, service);
}

/** The header's Lights off: two taps, since one would darken every room someone might be in. */
function haAllLightsOff() {
  const visible = Object.keys(haAll);
  if (!_haAllOffArmed) {
    _haAllOffArmed = true;
    clearTimeout(_haAllOffTimer);
    _haAllOffTimer = setTimeout(() => { _haAllOffArmed = false; renderHaView(); }, HA_ALL_OFF_ARM_MS);
    renderHaView();
    return;
  }
  _haAllOffArmed = false;
  clearTimeout(_haAllOffTimer);
  haLightsCall(haLightsOn(visible), 'turn_off');
}

function toggleHaHidden(id) {
  const hidden = new Set(haConfig.hidden || []);
  if (hidden.has(id)) hidden.delete(id); else hidden.add(id);
  haConfig.hidden = [...hidden].sort();
  haSaveConfig();
  renderHaView();
}

function toggleHaViewEdit() {
  haViewEdit = !haViewEdit;
  const btn = document.getElementById('haViewEditBtn');
  if (btn) {
    btn.setAttribute('aria-pressed', String(haViewEdit));
    btn.classList.toggle('active', haViewEdit);
    btn.innerHTML = haViewEdit ? icon('check', true) + 'Done' : icon('pencil', true) + 'Edit';
  }
  renderHaView();
}

function openHaCamZoom(id) {
  const zoom = document.getElementById('haCamZoom');
  if (!zoom) return;
  zoom.dataset.eid = id;
  const live = haCamIsLiveOnly(id);
  const img = document.getElementById('haCamZoomImg');
  img.style.display = live ? 'none' : '';
  img.src = live ? '' : (_haCamSrc[id] || '');
  const video = document.getElementById('haCamZoomVideo');
  video.style.display = live ? '' : 'none';
  video.poster = live ? haCamPic(id).src : '';   // the last kept picture while the stream connects
  document.getElementById('haCamZoomName').textContent = haEntityName(id);
  haCamLiveNote(live ? 'Connecting…' : '');
  zoom.style.display = '';
  if (live) haStartCamLive(id);
}

function closeHaCamZoom() {
  haStopCamLive();
  const zoom = document.getElementById('haCamZoom');
  if (zoom) zoom.style.display = 'none';
}

function haCamLiveNote(text) {
  const el = document.getElementById('haCamZoomNote');
  if (el) { el.textContent = text; el.style.display = text ? '' : 'none'; }
}

/**
 * A WebRTC stream from a camera, the way Home Assistant's own player does it:
 * ask HA for the camera's WebRTC settings, send an offer over the live socket
 * (camera/webrtc/offer, a subscription that brings back a session id, the
 * answer and ICE candidates), and trade candidates (camera/webrtc/candidate).
 * The video itself flows from the camera's service, not through HA.
 * `wanted()` is asked after each wait: once it says no, the stream is closed
 * and the answer is null. Otherwise the answer is the open stream, for
 * haCloseCamStream(). onTrack(stream) gets the video, onNote(text) problems.
 */
async function haOpenCamStream(id, { wanted, onTrack, onNote }) {
  if (typeof RTCPeerConnection === 'undefined') { onNote("This browser can't play live video."); return null; }
  let cfg;
  try {
    cfg = await haLiveRequest({ type: 'camera/webrtc/get_client_config', entity_id: id });
  } catch (e) { onNote("Couldn't start live view. " + e.message); return null; }
  if (!wanted()) return null;

  const pc = new RTCPeerConnection((cfg && cfg.configuration) || {});
  const s = { id, pc, subId: 0, sessionId: null, queued: [], timer: null, closed: false };
  if (cfg && cfg.dataChannel) pc.createDataChannel(cfg.dataChannel);
  pc.addTransceiver('audio', { direction: 'recvonly' });
  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.ontrack = e => { if (!s.closed) onTrack((e.streams && e.streams[0]) || new MediaStream([e.track])); };
  const sendCandidate = c => haLiveSend({ type: 'camera/webrtc/candidate', entity_id: id, session_id: s.sessionId, candidate: c });
  pc.onicecandidate = e => {
    if (s.closed || !e.candidate || !e.candidate.candidate) return;
    const c = e.candidate.toJSON();
    if (s.sessionId) sendCandidate(c); else s.queued.push(c);
  };
  pc.onconnectionstatechange = () => {
    if (!s.closed && ['failed', 'disconnected'].includes(pc.connectionState)) onNote('The live view dropped. Tap the camera again to retry.');
  };

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
  } catch (e) { onNote("Couldn't start live view. " + e.message); haCloseCamStream(s); return null; }
  if (!wanted()) { haCloseCamStream(s); return null; }
  s.subId = haLiveSend({ type: 'camera/webrtc/offer', entity_id: id, offer: pc.localDescription.sdp }, async m => {
    if (s.closed) return;
    if (m.type === 'result') {
      if (!m.success) onNote("Couldn't start live view. " + ((m.error && m.error.message) || ''));
      return;
    }
    const ev = m.event || {};
    try {
      if (ev.type === 'session') {
        s.sessionId = ev.session_id;
        s.queued.splice(0).forEach(sendCandidate);
      } else if (ev.type === 'answer') {
        await pc.setRemoteDescription({ type: 'answer', sdp: ev.answer });
      } else if (ev.type === 'candidate' && ev.candidate) {
        await pc.addIceCandidate(ev.candidate);
      } else if (ev.type === 'error') {
        onNote("Couldn't start live view. " + (ev.message || ''));
      }
    } catch (e) {
      logError('Home view live camera', e);
    }
  });
  if (!s.subId) { onNote("There's no live connection to Home Assistant right now."); haCloseCamStream(s); return null; }
  return s;
}

function haCloseCamStream(s) {
  if (!s || s.closed) return;
  s.closed = true;
  clearTimeout(s.timer);
  if (s.subId) {
    delete _haLiveHandlers[s.subId];
    haLiveSend({ type: 'unsubscribe_events', subscription: s.subId });   // HA closes the camera session
  }
  try { s.pc.close(); } catch {}
}

function haCamZoomShows(id) {
  const zoom = document.getElementById('haCamZoom');
  return !!zoom && zoom.style.display !== 'none' && zoom.dataset.eid === id;
}

/** Live video in the camera zoom. */
async function haStartCamLive(id) {
  haStopCamLive();
  haCancelCamGrab();   // one stream per camera at a time
  const ticket = ++_haCamLiveTicket;
  const wanted = () => ticket === _haCamLiveTicket && haCamZoomShows(id);
  const video = document.getElementById('haCamZoomVideo');
  const s = await haOpenCamStream(id, {
    wanted,
    onTrack: stream => {
      if (!wanted()) return;
      video.srcObject = stream;
      video.play().catch(() => {});
      haCamLiveNote('');
    },
    onNote: text => { if (wanted()) haCamLiveNote(text); },
  });
  if (!s) return;
  if (!wanted()) { haCloseCamStream(s); return; }
  _haCamLive = s;
  // Nest streams cost an API call each and expire anyway; don't leave one playing on the wall.
  s.timer = setTimeout(() => { if (_haCamLive === s) closeHaCamZoom(); }, HA_CAM_LIVE_MS);
}

function haStopCamLive() {
  _haCamLiveTicket++;
  const s = _haCamLive;
  _haCamLive = null;
  const video = document.getElementById('haCamZoomVideo');
  if (s) {
    haCamKeepFrame(s.id, video);   // what was on screen becomes the camera's picture in the column
    haCloseCamStream(s);
  }
  if (video) { video.pause(); video.srcObject = null; }
}

// ── Gestures and wiring ──

function setupHaView() {
  hvInstallIcons(document);   // room icons from home-view.js
  const view = document.getElementById('haView');
  const body = document.getElementById('haViewBody');
  const edge = document.getElementById('haEdge');
  if (!view || !body || !edge) return;

  const onClick = e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'INPUT') return;
    const act = el.dataset.act;
    if (act === 'roomall') {
      const room = el.closest('[data-area]');
      if (room) haRoomAll(room.dataset.area, el.dataset.svc);
      return;
    }
    if (act === 'room') { openHaSheet({ kind: 'room', id: el.dataset.area }); return; }
    if (act === 'list') { openHaSheet({ kind: 'list', list: el.dataset.list }); return; }
    if (act === 'sheet') { openHaSheet({ kind: 'entity', id: el.dataset.eid }); return; }
    if (act === 'solar') { _haSolarPeriod = 'now'; _haSolarMore = false; openHaSheet({ kind: 'solar' }); return; }
    if (act === 'solarperiod') { _haSolarPeriod = el.dataset.period; renderHaSheet(); return; }
    if (act === 'solarmore') { _haSolarMore = !_haSolarMore; renderHaSheet(); return; }
    if (act === 'find') { openHaSheet({ kind: 'find' }); return; }
    if (act === 'ring') { if (!el.disabled) haRingPhone(el.dataset.eid); return; }
    if (act === 'scene') { haViewCall(el.dataset.eid, 'scene', 'turn_on'); return; }
    const tile = el.closest('[data-eid]');
    if (tile) haViewAction(act, tile.dataset.eid, el);
  };
  body.addEventListener('click', onClick);
  const sheet = document.getElementById('haSheet');
  if (sheet) {
    sheet.addEventListener('click', e => {
      if (e.target === sheet) { closeHaSheet(); return; }   // the dimmed area around the panel
      onClick(e);
    });
    sheet.addEventListener('pointerdown', e => { if (e.target.matches('.ha-range')) _haSliding = true; });
    sheet.addEventListener('change', e => {
      if (!e.target.matches('.ha-range')) return;
      _haSliding = false;
      haRangeChanged(e.target);
    });
  }
  body.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ha-rtile')) { e.preventDefault(); openHaSheet({ kind: 'room', id: e.target.dataset.area }); }
  });
  window.addEventListener('resize', () => { if (haViewOpen && _haPlan) { haFitRooms(); hvFitLightPills(document.getElementById('haRoomGrid')); hvFitScenes(document.getElementById('haRoomGrid')); } });
  body.addEventListener('pointerdown', e => { if (e.target.matches('.ha-range')) _haSliding = true; });
  window.addEventListener('pointerup', () => { if (_haSliding) { _haSliding = false; } });
  body.addEventListener('change', e => {
    if (!e.target.matches('.ha-range')) return;
    _haSliding = false;
    haRangeChanged(e.target);
  });

  // Edge handle: drag left to pull the view in, or just tap it. Pointer events,
  // so the kiosk's mouse works as well as a finger.
  let startX = 0, startT = 0, dragging = false, moved = false;
  edge.addEventListener('pointerdown', e => {
    if (!widgetVisibility.homeassistant) return;
    dragging = true; moved = false;
    startX = e.clientX; startT = e.timeStamp;
    edge.setPointerCapture(e.pointerId);
    view.classList.add('ha-dragging');
    view.style.transform = 'translateX(100%)';
  });
  edge.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = Math.max(0, startX - e.clientX);
    if (dx > 6) moved = true;
    view.style.transform = `translateX(${Math.max(0, window.innerWidth - dx)}px)`;
  });
  const endEdge = e => {
    if (!dragging) return;
    dragging = false;
    const dx = Math.max(0, startX - e.clientX);
    const speed = dx / Math.max(e.timeStamp - startT, 1);
    if (!moved || dx > window.innerWidth * HA_VIEW_OPEN_FRACTION || speed > 0.5) {
      openHaView();
    } else {
      view.classList.remove('ha-dragging');
      view.style.transform = '';
    }
  };
  edge.addEventListener('pointerup', endEdge);
  edge.addEventListener('pointercancel', e => { moved = true; endEdge(e); });
  edge.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHaView(); } });

  // Swipe right anywhere in the view to go back to the Hub. Vertical wins, so
  // the view still scrolls; a brightness slider keeps its own drag.
  let sx = 0, sy = 0, st = 0, axis = null, tracking = false;
  view.addEventListener('touchstart', e => {
    tracking = false; axis = null;
    if (e.touches.length !== 1 || e.target.closest('.ha-range, .ha-cam-zoom, .ha-sheet')) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = e.timeStamp;
    tracking = true;
  }, { passive: true });
  view.addEventListener('touchmove', e => {
    if (!tracking) return;
    const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
    if (!axis) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dy) >= Math.abs(dx) || dx < 0) { tracking = false; return; }
      axis = 'x';
      view.classList.add('ha-dragging');
    }
    view.style.transform = `translateX(${Math.max(0, dx)}px)`;
  }, { passive: true });
  view.addEventListener('touchend', e => {
    if (!tracking) return;
    tracking = false;
    if (axis !== 'x') return;
    const dx = e.changedTouches[0].clientX - sx;
    const speed = dx / Math.max(e.timeStamp - st, 1);
    view.classList.remove('ha-dragging');
    if (dx > HA_VIEW_SWIPE_PX || speed > 0.5) closeHaView();
    else view.style.transform = '';
  }, { passive: true });
  view.addEventListener('touchcancel', () => {
    tracking = false;
    view.classList.remove('ha-dragging');
    view.style.transform = '';
  }, { passive: true });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !haViewOpen) return;
    const modalOpen = [...document.querySelectorAll('.modal-overlay')].some(m => getComputedStyle(m).display !== 'none');
    if (modalOpen) return;
    const zoom = document.getElementById('haCamZoom');
    if (zoom && zoom.style.display !== 'none') closeHaCamZoom(); else if (_haSheet) closeHaSheet(); else closeHaView();
  });

  syncHaViewChrome();
}

// ── Word of the Day ──────────────────────────────────────────────────────────

// Curated seed list — one word picked per calendar day, definition fetched from free API
const WOTD_WORDS = [
  'ephemeral','serendipity','sonder','petrichor','hiraeth','mellifluous','ineffable',
  'solipsism','sanguine','loquacious','perspicacious','equanimity','ebullient','sycophant',
  'truculent','garrulous','obsequious','fastidious','recondite','propitious','quotidian',
  'nefarious','perspicuous','laconic','myriad','tangential','vicarious','pernicious',
  'insouciant','pulchritudinous','sempiternal','defenestrate','absquatulate','flibbertigibbet',
  'lollygag','kerfuffle','brouhaha','hullabaloo','cattywampus','bumfuzzle','discombobulate',
  'widdershins','comeuppance','fuddy-duddy','scalawag','shenanigan','whippersnapper',
  'blatherskite','nincompoop','poppycock','codswallop','balderdash','flummox','bamboozle',
  'persnickety','snollygoster','skedaddle','collywobbles','lollygag','higgledy-piggledy',
  'taradiddle','wabbit','sockdolager','hobnob','rambunctious','curmudgeon','rapscallion',
  'spiffy','klutz','dunderhead','wishy-washy','lollipop','flabbergast','gobsmacked'
];

// Built-in fallback definitions (used when dictionary API is unavailable)
const WOTD_FALLBACKS = {
  ephemeral:    { pos: 'adjective', def: 'Lasting for only a short time; transitory.' },
  serendipity:  { pos: 'noun',      def: 'The occurrence of fortunate events by chance.' },
  sonder:       { pos: 'noun',      def: 'The realisation that each passerby has a life as vivid and complex as your own.' },
  petrichor:    { pos: 'noun',      def: 'A pleasant smell that frequently accompanies the first rain after a long dry spell.' },
  hiraeth:      { pos: 'noun',      def: 'A deep longing for home or something no longer present; a Welsh concept of nostalgic grief.' },
  mellifluous:  { pos: 'adjective', def: 'Sweet or musical; pleasant to hear.' },
  ineffable:    { pos: 'adjective', def: 'Too great or extreme to be expressed in words.' },
  equanimity:   { pos: 'noun',      def: 'Mental calmness and composure, especially in difficult situations.' },
  ebullient:    { pos: 'adjective', def: 'Cheerful and full of energy.' },
  sanguine:     { pos: 'adjective', def: 'Optimistic, especially in a difficult situation.' },
  loquacious:   { pos: 'adjective', def: 'Tending to talk a great deal; talkative.' },
  laconic:      { pos: 'adjective', def: 'Using very few words; brief and concise.' },
  perspicacious:{ pos: 'adjective', def: 'Having a ready insight; shrewd and discerning.' },
  kerfuffle:    { pos: 'noun',      def: 'A commotion or fuss, especially one caused by conflicting views.' },
  discombobulate:{ pos: 'verb',     def: 'To disconcert or confuse.' },
  flabbergast:  { pos: 'verb',      def: 'To surprise greatly; to astonish.' },
  bamboozle:    { pos: 'verb',      def: 'To fool or cheat someone; to confuse.' },
  persnickety:  { pos: 'adjective', def: 'Placing too much emphasis on trivial details; fussy.' },
  curmudgeon:   { pos: 'noun',      def: 'A bad-tempered or surly person.' },
  rambunctious: { pos: 'adjective', def: 'Uncontrollably exuberant; boisterous.' },
  gobsmacked:   { pos: 'adjective', def: 'Utterly astonished; astounded.' },
  flummox:      { pos: 'verb',      def: 'To perplex or bewilder someone completely.' },
};

async function loadWotd(force = false) {
  const today = localDateKey(new Date());
  const cached = lsGet('fh_wotd', null);
  if (!force && cached && cached.date === today && cached.definition) {
    renderWotd(cached);
    return;
  }
  // Pick word based on day-of-year for consistency across refreshes
  const dayOfYear = Math.floor((new Date() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
  const word = WOTD_WORDS[dayOfYear % WOTD_WORDS.length];
  renderWotdLoading();
  try {
    const resp = await fetch(`${DICT_API_BASE}/${encodeURIComponent(word)}`);
    if (!resp.ok) throw new Error('lookup failed');
    const data = await resp.json();
    const entry   = data[0];
    const meaning = entry.meanings?.[0];
    const wotd = {
      date: today,
      word: entry.word,
      phonetic: entry.phonetic || entry.phonetics?.find(p => p.text)?.text || '',
      partOfSpeech: meaning?.partOfSpeech || '',
      definition: meaning?.definitions?.[0]?.definition || '',
      example: meaning?.definitions?.[0]?.example || ''
    };
    localStorage.setItem('fh_wotd', JSON.stringify(wotd));
    renderWotd(wotd);
  } catch(e) {
    // Fall back to built-in definition if available
    const fb = WOTD_FALLBACKS[word];
    if (fb) {
      const wotd = { date: today, word, phonetic: '', partOfSpeech: fb.pos, definition: fb.def, example: '' };
      localStorage.setItem('fh_wotd', JSON.stringify(wotd));
      renderWotd(wotd);
    } else {
      document.getElementById('wotdBody').innerHTML =
        `<div style="font-size:.85rem;color:var(--muted)">Couldn't load today's word. <button onclick="loadWotd(true)" style="background:none;border:none;color:var(--accent);cursor:pointer;font-size:.85rem">Try again</button></div>`;
    }
  }
}

function renderWotdLoading() {
  document.getElementById('wotdBody').innerHTML =
    '<div style="text-align:center;color:var(--muted);font-size:.85rem"><span class="spinner"></span> Loading…</div>';
}

function renderWotd(w) {
  document.getElementById('wotdBody').innerHTML = `
    <div style="margin-bottom:4px">
      <span style="font-size:1.3rem;font-weight:700;color:var(--text)">${esc(w.word)}</span>
      ${w.phonetic ? `<span style="font-size:.8rem;color:var(--muted);margin-left:8px">${esc(w.phonetic)}</span>` : ''}
    </div>
    ${w.partOfSpeech ? `<div style="font-size:.72rem;font-style:italic;color:var(--accent);margin-bottom:6px">${esc(w.partOfSpeech)}</div>` : ''}
    <div style="font-size:.85rem;color:var(--text);line-height:1.5">${esc(w.definition)}</div>
    ${w.example ? `<div style="font-size:.78rem;color:var(--muted);margin-top:6px;font-style:italic">"${esc(w.example)}"</div>` : ''}
  `;
}

function refreshWotd() {
  loadWotd(true);
}

// ── Dad Joke of the Day ───────────────────────────────────────────────────────

async function loadDadJoke(force = false) {
  const today = localDateKey(new Date());
  const cached = lsGet('fh_dadjoke', null);
  if (!force && cached && cached.date === today) {
    renderDadJoke(cached.joke);
    return;
  }
  renderDadJokeLoading();
  try {
    const resp = await fetch(DADJOKE_API_BASE + '/', {
      headers: { Accept: 'application/json' }
    });
    if (!resp.ok) throw new Error('fetch failed');
    const data = await resp.json();
    localStorage.setItem('fh_dadjoke', JSON.stringify({ date: today, joke: data.joke }));
    renderDadJoke(data.joke);
  } catch(e) {
    document.getElementById('dadjokeBody').innerHTML =
      `<div style="font-size:.85rem;color:var(--muted)">Couldn't load a joke. <button onclick="loadDadJoke(true)" style="background:none;border:none;color:var(--accent);cursor:pointer;font-size:.85rem">Try again</button></div>`;
  }
}

function renderDadJokeLoading() {
  document.getElementById('dadjokeBody').innerHTML =
    '<div style="text-align:center;color:var(--muted);font-size:.85rem"><span class="spinner"></span> Loading…</div>';
}

function renderDadJoke(joke) {
  document.getElementById('dadjokeBody').innerHTML =
    `<div class="dadjoke-text">${esc(joke)}</div>`;
}

function refreshDadJoke() {
  loadDadJoke(true);
}

// ── Inspirational Quote ───────────────────────────────────────────────────────
// Curated list — one quote per day picked by day-of-year (no network request needed)

const QUOTES = [
  { text: "The only way to do great work is to love what you do.", author: "Steve Jobs" },
  { text: "In the middle of every difficulty lies opportunity.", author: "Albert Einstein" },
  { text: "It does not matter how slowly you go as long as you do not stop.", author: "Confucius" },
  { text: "Life is what happens when you're busy making other plans.", author: "John Lennon" },
  { text: "The future belongs to those who believe in the beauty of their dreams.", author: "Eleanor Roosevelt" },
  { text: "Spread love everywhere you go. Let no one ever come to you without leaving happier.", author: "Mother Teresa" },
  { text: "When you reach the end of your rope, tie a knot in it and hang on.", author: "Franklin D. Roosevelt" },
  { text: "Always remember that you are absolutely unique. Just like everyone else.", author: "Margaret Mead" },
  { text: "Don't judge each day by the harvest you reap but by the seeds that you plant.", author: "Robert Louis Stevenson" },
  { text: "The best time to plant a tree was 20 years ago. The second best time is now.", author: "Chinese Proverb" },
  { text: "An unexamined life is not worth living.", author: "Socrates" },
  { text: "Spread love everywhere you go.", author: "Mother Teresa" },
  { text: "When you change the way you look at things, the things you look at change.", author: "Wayne Dyer" },
  { text: "It is never too late to be what you might have been.", author: "George Eliot" },
  { text: "You must be the change you wish to see in the world.", author: "Mahatma Gandhi" },
  { text: "In three words I can sum up everything I've learned about life: it goes on.", author: "Robert Frost" },
  { text: "If you look at what you have in life, you'll always have more.", author: "Oprah Winfrey" },
  { text: "If you want to lift yourself up, lift up someone else.", author: "Booker T. Washington" },
  { text: "I have been impressed with the urgency of doing. Knowing is not enough; we must apply.", author: "Leonardo da Vinci" },
  { text: "We must accept finite disappointment, but never lose infinite hope.", author: "Martin Luther King Jr." },
  { text: "Life is not measured by the number of breaths we take, but by the moments that take our breath away.", author: "Maya Angelou" },
  { text: "Happiness is not something ready made. It comes from your own actions.", author: "Dalai Lama" },
  { text: "If you're offered a seat on a rocket ship, don't ask what seat! Just get on.", author: "Sheryl Sandberg" },
  { text: "First, have a definite, clear practical ideal; a goal, an objective.", author: "Aristotle" },
  { text: "Whatever the mind of man can conceive and believe, it can achieve.", author: "Napoleon Hill" },
  { text: "Strive not to be a success, but rather to be of value.", author: "Albert Einstein" },
  { text: "Two roads diverged in a wood, and I took the one less traveled by.", author: "Robert Frost" },
  { text: "I attribute my success to this: I never gave or took any excuse.", author: "Florence Nightingale" },
  { text: "You miss 100% of the shots you don't take.", author: "Wayne Gretzky" },
  { text: "The most common way people give up their power is by thinking they don't have any.", author: "Alice Walker" },
  { text: "The mind is everything. What you think you become.", author: "Buddha" },
  { text: "The best revenge is massive success.", author: "Frank Sinatra" },
  { text: "People who are crazy enough to think they can change the world are the ones who do.", author: "Rob Siltanen" },
  { text: "Failure will never overtake me if my determination to succeed is strong enough.", author: "Og Mandino" },
  { text: "We may encounter many defeats but we must not be defeated.", author: "Maya Angelou" },
  { text: "Knowing is not enough; we must apply. Wishing is not enough; we must do.", author: "Johann Wolfgang von Goethe" },
  { text: "Imagine your life is perfect in every respect; what would it look like?", author: "Brian Tracy" },
  { text: "We generate fears while we sit. We overcome them by action.", author: "Dr. Henry Link" },
  { text: "Whether you think you can or you think you can't, you're right.", author: "Henry Ford" },
  { text: "Security is mostly a superstition. Life is either a daring adventure or nothing.", author: "Helen Keller" },
  { text: "The man who has confidence in himself gains the confidence of others.", author: "Hasidic Proverb" },
  { text: "The only way to achieve the impossible is to believe it is possible.", author: "Charles Kingsleigh" },
  { text: "When everything seems to be going against you, remember that the airplane takes off against the wind.", author: "Henry Ford" },
  { text: "It's not whether you get knocked down, it's whether you get up.", author: "Vince Lombardi" },
  { text: "If you really look closely, most overnight successes took a long time.", author: "Steve Jobs" },
  { text: "The successful warrior is the average man with laser-like focus.", author: "Bruce Lee" },
  { text: "Act as if what you do makes a difference. It does.", author: "William James" },
  { text: "Success is not final, failure is not fatal: it is the courage to continue that counts.", author: "Winston Churchill" },
  { text: "Magic is believing in yourself. If you can do that, you can make anything happen.", author: "Johann Wolfgang von Goethe" },
  { text: "All our dreams can come true, if we have the courage to pursue them.", author: "Walt Disney" },
  { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
  { text: "It's hard to beat a person who never gives up.", author: "Babe Ruth" },
  { text: "I wake up every morning and think to myself: how far can I push this company in the next 24 hours.", author: "Leah Busque" },
  { text: "If you genuinely want something, don't wait for it — teach yourself to be impatient.", author: "Gurbaksh Chahal" },
  { text: "If you don't value your time, neither will others. Stop giving away your time and talents.", author: "Kim Garst" },
  { text: "A successful man is one who can lay a firm foundation with the bricks others have thrown at him.", author: "David Brinkley" },
  { text: "No one can make you feel inferior without your consent.", author: "Eleanor Roosevelt" },
  { text: "Certain things catch your eye, but pursue only those that capture the heart.", author: "Ancient Indian Proverb" },
  { text: "Believe you can and you're halfway there.", author: "Theodore Roosevelt" },
  { text: "Everything you've ever wanted is on the other side of fear.", author: "George Addair" },
  { text: "We can easily forgive a child who is afraid of the dark; the real tragedy is when men are afraid of the light.", author: "Plato" },
  { text: "Teach thy tongue to say 'I do not know,' and thou shalt progress.", author: "Maimonides" },
  { text: "Start where you are. Use what you have. Do what you can.", author: "Arthur Ashe" },
  { text: "When I dare to be powerful, to use my strength in the service of my vision, then it becomes less and less important whether I am afraid.", author: "Audre Lorde" },
  { text: "Inclusivity means not 'just we're allowed to be there,' but we are valued.", author: "Claudia Brind-Woody" },
  { text: "The most wasted of all days is one without laughter.", author: "E.E. Cummings" },
  { text: "You don't have to be great to start, but you have to start to be great.", author: "Zig Ziglar" },
  { text: "Too many of us are not living our dreams because we are living our fears.", author: "Les Brown" },
  { text: "A journey of a thousand miles begins with a single step.", author: "Lao Tzu" },
  { text: "That which does not kill us makes us stronger.", author: "Friedrich Nietzsche" },
  { text: "Life is short, and it is here to be lived.", author: "Kate Winslet" },
  { text: "You only live once, but if you do it right, once is enough.", author: "Mae West" },
  { text: "Yesterday is history, tomorrow is a mystery, today is a gift — that's why we call it the present.", author: "Eleanor Roosevelt" },
  { text: "The most difficult thing is the decision to act, the rest is merely tenacity.", author: "Amelia Earhart" },
  { text: "How wonderful it is that nobody need wait a single moment before starting to improve the world.", author: "Anne Frank" },
  { text: "Do one thing every day that scares you.", author: "Eleanor Roosevelt" },
  { text: "What's money? A man is a success if he gets up in the morning and goes to bed at night and in between does what he wants to do.", author: "Bob Dylan" },
  { text: "I have learned over the years that when one's mind is made up, this diminishes fear.", author: "Rosa Parks" },
  { text: "I didn't fail the test. I just found 100 ways to do it wrong.", author: "Benjamin Franklin" },
  { text: "You may not control all the events that happen to you, but you can decide not to be reduced by them.", author: "Maya Angelou" },
  { text: "Be yourself; everyone else is already taken.", author: "Oscar Wilde" },
  { text: "It is not the mountain we conquer, but ourselves.", author: "Edmund Hillary" },
  { text: "Impossible is just an opinion.", author: "Paulo Coelho" },
  { text: "The only person you are destined to become is the person you decide to be.", author: "Ralph Waldo Emerson" },
  { text: "You become what you believe.", author: "Oprah Winfrey" },
  { text: "Small steps in the right direction can turn out to be the biggest step of your life.", author: "Unknown" },
  { text: "Kind words can be short and easy to speak, but their echoes are truly endless.", author: "Mother Teresa" },
  { text: "We know what we are, but know not what we may be.", author: "William Shakespeare" },
  { text: "Nothing is impossible, the word itself says 'I'm possible'!", author: "Audrey Hepburn" },
  { text: "Keep your face always toward the sunshine — and shadows will fall behind you.", author: "Walt Whitman" },
  { text: "Once you choose hope, anything is possible.", author: "Christopher Reeve" },
  { text: "Try to be a rainbow in someone's cloud.", author: "Maya Angelou" },
  { text: "We know what we are, but know not what we may be.", author: "William Shakespeare" },
  { text: "Today is your opportunity to build the tomorrow you want.", author: "Ken Poirot" },
  { text: "Do not wait to strike till the iron is hot; but make it hot by striking.", author: "William Butler Yeats" },
  { text: "Great minds discuss ideas; average minds discuss events; small minds discuss people.", author: "Eleanor Roosevelt" },
  { text: "If you want to fly, give up everything that weighs you down.", author: "Toni Morrison" },
  { text: "Perfection is not attainable, but if we chase perfection we can catch excellence.", author: "Vince Lombardi" },
  { text: "Life isn't about finding yourself. Life is about creating yourself.", author: "George Bernard Shaw" },
];

function loadQuote(force = false) {
  const today = localDateKey(new Date());
  if (!force) {
    const cached = lsGet('fh_quote', null);
    if (cached && cached.date === today) { renderQuote(cached); return; }
  }
  const dayOfYear = Math.floor((new Date() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
  // On force/refresh, pick a random quote different from today's default
  const idx = force
    ? (dayOfYear + Math.floor(Math.random() * (QUOTES.length - 1)) + 1) % QUOTES.length
    : dayOfYear % QUOTES.length;
  const q = { date: today, ...QUOTES[idx] };
  localStorage.setItem('fh_quote', JSON.stringify(q));
  renderQuote(q);
}

function renderQuote(q) {
  document.getElementById('quoteBody').innerHTML = `
    <div class="quote-text">${esc(q.text)}</div>
    <div class="quote-author">— ${esc(q.author)}</div>
  `;
}

function refreshQuote() {
  loadQuote(true);
}

// ─────────────────────────────────────────────────────────────────────────────

function renderLoadingMsgList() {
  const list = document.getElementById('loadingMsgList');
  if (!list) return;
  list.innerHTML = '';
  mealLoadingMsgs.forEach((msg, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;background:var(--surface2);border-radius:8px;padding:6px 10px;font-size:.84rem';
    row.innerHTML = `
      <span style="flex:1;color:var(--text)">${msg}</span>
      <button onclick="removeLoadingMsg(${i})" title="Remove"
        style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:1rem;line-height:1;padding:0 2px">✕</button>`;
    list.appendChild(row);
  });
}

function addLoadingMsg() {
  const input = document.getElementById('newLoadingMsgInput');
  const val = input.value.trim();
  if (!val) return;
  mealLoadingMsgs.push(val);
  input.value = '';
  renderLoadingMsgList();
}

function removeLoadingMsg(i) {
  mealLoadingMsgs.splice(i, 1);
  renderLoadingMsgList();
}

function resetLoadingMsgs() {
  if (!confirm('Reset loading messages to defaults?')) return;
  mealLoadingMsgs = [...DEFAULT_MEAL_LOADING_MSGS];
  renderLoadingMsgList();
}

function showAIPermissionError(provider, rawMsg = '') {
  document.getElementById('mealSuggestionsWrap').innerHTML = `
    <div style="background:var(--surface2);border-radius:10px;padding:16px;font-size:.85rem;border:1px solid var(--accent2)">
      <strong style="color:var(--accent2)">⚠️ Gemini — API not enabled</strong><br><br>
      Your API key is valid, but the <strong>Gemini API</strong> isn't enabled for this Google Cloud project.<br><br>
      <strong>Fix:</strong>
      <ol style="margin:8px 0 10px 18px;line-height:2">
        <li>Go to <a href="https://console.cloud.google.com/apis/library" target="_blank" style="color:var(--accent)">Cloud Console → API Library ↗</a></li>
        <li>Make sure the correct project is selected in the top dropdown</li>
        <li>Search for <strong>Gemini API</strong> and click <strong>Enable</strong></li>
        <li>Wait ~30 seconds, then try again</li>
      </ol>
      <strong>Or get a key that works immediately (no Cloud Console needed):</strong><br>
      <ol style="margin:8px 0 10px 18px;line-height:2">
        <li>Go to <a href="https://aistudio.google.com/apikey" target="_blank" style="color:var(--accent)">aistudio.google.com/apikey ↗</a></li>
        <li>Click <strong>Create API key</strong> → choose a project (or create new)</li>
        <li>Paste the new key in <strong>Settings → 🤖 Assistant</strong></li>
      </ol>
      ${rawMsg ? `<details style="margin-top:4px"><summary style="cursor:pointer;color:var(--muted);font-size:.75rem">Raw API error</summary>
        <code style="font-size:.72rem;color:var(--muted);word-break:break-all">${esc(rawMsg)}</code></details>` : ''}
    </div>`;
  document.getElementById('mealGenerateBtn').disabled = false;
}

async function generateMealSuggestions() {
  const wrap = document.getElementById('mealSuggestionsWrap');


  const style       = document.getElementById('mealStyleInput').value.trim();
  const pantry      = document.getElementById('mealPantryInput').value.trim();
  const useCalendar = document.getElementById('mealUseCalendar').checked;

  let calContext = '';
  if (useCalendar) {
    const evts = Object.entries(calEventCache)
      .filter(([id]) => !disabledCals.has(id))
      .flatMap(([, byDate]) => byDate[_mealDate] || []);
    if (evts.length) calContext = evts.map(e => e.summary).join(', ');
  }

  const existing    = mealPlan[_mealDate] || {};
  const existingStr = Object.entries(existing).map(([t,m]) => `${t}: ${m.name}`).join(', ');
  const dietStr     = mealDietPrefs.length ? mealDietPrefs.join(', ') : 'none specified';

  // Per-meal-type count and variant instructions
  let countStr, variantGuide;
  if (_mealType === 'breakfast') {
    countStr     = '3 breakfast options';
    variantGuide = 'Make 2 solid everyday breakfast options (variant: "Standard") and 1 unique, creative, or unexpected breakfast (variant: "Creative").';
  } else if (_mealType === 'lunch') {
    countStr     = '3 lunch options';
    variantGuide = 'Make 2 practical everyday lunch options (variant: "Standard") and 1 unique, creative, or unexpected lunch (variant: "Creative").';
  } else if (_mealType === 'dinner') {
    countStr     = '3 dinner options';
    variantGuide = 'Make exactly: 1 creative or inventive dinner (variant: "Creative"), 1 quick dinner ready in 30 minutes or less (variant: "Quick"), and 1 simple easy weeknight dinner (variant: "Easy").';
  } else {
    countStr     = '1 breakfast, 1 lunch, and 3 dinner options';
    variantGuide = 'For breakfast and lunch use variant: "Standard". For dinners make: 1 creative (variant: "Creative"), 1 quick under 30 min (variant: "Quick"), 1 easy weeknight (variant: "Easy").';
  }

  const prompt =
`Suggest ${countStr} for a family meal plan.
${style       ? `Cuisine/style preference: ${style}` : ''}
${calContext  ? `Calendar events today (gauge busyness/time): ${calContext}` : ''}
${existingStr ? `Already planned today: ${existingStr}` : ''}
Dietary preferences: ${dietStr}
${variantGuide}
Prioritise healthy, nutritious, well-balanced options.
${pantry      ? `REQUIRED: On-hand ingredients: ${pantry}. Every single suggested meal MUST use at least one of these on-hand ingredients as a main component of the dish — do not suggest a meal that uses none of them.` : ''}
Choose the best matching recipe site from: allrecipes, seriouseats, nytcooking, epicurious, simplyrecipes, bonappetit.

Return ONLY a valid JSON array — no markdown, no explanation. Each element:
{
  "mealType": "${_mealType === 'all' ? 'breakfast|lunch|dinner' : _mealType}",
  "variant": "Standard|Creative|Quick|Easy",
  "name": "Meal Name",
  "description": "1–2 sentence description",
  "cuisine": "cuisine type",
  "prepTime": 30,
  "healthyNotes": "brief health benefit",
  "recipeSite": "allrecipes|seriouseats|nytcooking|epicurious|simplyrecipes|bonappetit",
  "recipeSearchQuery": "exact recipe name to search",
  "ingredients": ["ingredient 1", "ingredient 2", "ingredient 3", "ingredient 4", "ingredient 5"]
}`;

  let _loadingIdx = Math.floor(Math.random() * mealLoadingMsgs.length);
  const _showLoadingMsg = () => {
    const msg = mealLoadingMsgs[_loadingIdx % mealLoadingMsgs.length];
    wrap.innerHTML = `<div id="mealLoadingDiv" style="text-align:center;padding:24px;color:var(--muted);transition:opacity .3s"><span class="spinner"></span>&nbsp; ${msg}</div>`;
    _loadingIdx++;
  };
  _showLoadingMsg();
  const _loadingTimer = setInterval(_showLoadingMsg, 3000);
  document.getElementById('mealGenerateBtn').disabled = true;

  try {
    const raw = await callMealAI(prompt);
    clearInterval(_loadingTimer);
    if (!raw) return; // quota error already shown
    // Extract JSON array robustly — model may wrap in markdown or add preamble
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error('No JSON array found in response. Raw: ' + raw.slice(0, 300));
    let jsonStr = jsonMatch[0];
    // Attempt parse; on failure show raw snippet around error position
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch(parseErr) {
      const pos = parseInt((parseErr.message.match(/position (\d+)/) || [])[1]) || 0;
      const snippet = jsonStr.slice(Math.max(0, pos - 60), pos + 60).replace(/</g,'&lt;');
      throw new Error(`JSON parse error: ${parseErr.message}<br><code style="font-size:.75rem">…${snippet}…</code><br><br>Try generating again — the AI occasionally produces malformed output.`);
    }
    _mealSuggestions = parsed;
    renderMealSuggestions();
  } catch(e) {
    clearInterval(_loadingTimer);
    wrap.innerHTML = `<div style="color:var(--red);font-size:.85rem;padding:8px;line-height:1.6">⚠️ ${esc(e.message)}</div>`;
  } finally {
    document.getElementById('mealGenerateBtn').disabled = false;
  }
}

function renderMealSuggestions() {
  const wrap = document.getElementById('mealSuggestionsWrap');
  wrap.innerHTML = '';
  if (!_mealSuggestions.length) {
    wrap.innerHTML = '<p style="color:var(--muted);padding:8px">No suggestions returned — try again.</p>';
    return;
  }
  const MEAL_TYPE_LABELS = { breakfast:'🌅 Breakfast', lunch:'☀️ Lunch', dinner:'🌙 Dinner' };

  const VARIANT_STYLES = {
    Creative: 'background:rgba(155,89,182,.2);color:#c39bd3',
    Quick:    'background:rgba(52,152,219,.2);color:#7fb3d3',
    Easy:     'background:rgba(39,174,96,.2);color:#82c99a',
  };

  _mealSuggestions.forEach((s, i) => {
    const site       = RECIPE_SITES[s.recipeSite] || RECIPE_SITES.allrecipes;
    const recipeUrl  = site.url(s.recipeSearchQuery || s.name);
    const typeLabel  = _mealType === 'all' ? `<span style="font-size:.7rem;font-weight:600;color:var(--accent);margin-left:6px">${MEAL_TYPE_LABELS[s.mealType] || s.mealType}</span>` : '';
    const vStyle     = s.variant && s.variant !== 'Standard' ? VARIANT_STYLES[s.variant] || '' : '';
    const variantBadge = vStyle ? `<span style="font-size:.68rem;font-weight:700;padding:1px 7px;border-radius:20px;margin-left:7px;${vStyle}">${esc(s.variant)}</span>` : '';
    const ingList    = (s.ingredients || []).slice(0,7).join(', ') + ((s.ingredients||[]).length > 7 ? '…' : '');

    const card = document.createElement('div');
    card.className = 'meal-suggestion';
    card.id = `meal-s-${i}`;
    card.innerHTML = `
      <div class="meal-s-name">${esc(s.name)}${typeLabel}${variantBadge}</div>
      <div class="meal-s-meta">
        <span>⏱ ${esc(s.prepTime)} min</span>
        <span>🍜 ${esc(s.cuisine)}</span>
      </div>
      <p class="meal-s-desc">${esc(s.description)}</p>
      <div class="meal-s-healthy">🥗 ${esc(s.healthyNotes)}</div>
      <div class="meal-s-ingredients">🧅 ${esc(ingList)}</div>
      <div class="meal-s-actions">
        <a href="${safeUrl(recipeUrl)}" target="_blank" rel="noopener"
           class="btn btn-sm btn-secondary" style="text-decoration:none">
          📖 ${site.name} ↗
        </a>
        <button class="btn btn-sm btn-primary" onclick="acceptMeal(${i})">${icon('check', true)}Use This</button>
        <button class="btn btn-sm" style="background:var(--surface2);color:var(--text)"
                onclick="addMealIngredients(${i})">🛒 Add Ingredients</button>
      </div>`;
    wrap.appendChild(card);
  });
}

async function acceptMeal(idx) {
  const s        = _mealSuggestions[idx];
  const mealType = (_mealType === 'all') ? (s.mealType || 'dinner') : _mealType;
  const site     = RECIPE_SITES[s.recipeSite] || RECIPE_SITES.allrecipes;
  const recipeUrl = site.url(s.recipeSearchQuery || s.name);

  // Mark card accepted immediately for instant visual feedback
  const card = document.getElementById(`meal-s-${idx}`);
  if (card) card.classList.add('accepted');

  await setMealInFs(_mealDate, mealType, {
    name: s.name, description: s.description,
    recipeUrl, recipeSite: s.recipeSite,
    ingredients: s.ingredients || [],
    healthyNotes: s.healthyNotes,
    prepTime: s.prepTime, cuisine: s.cuisine
  });
  // renderCurrentView() is triggered by onSnapshot (or by setMealInFs in the !db fallback)
}

/** Add a list of ingredient strings to the Shopping List (dedupes against existing local items). */
function addIngredientsToShopping(ingredients, label) {
  if (!ingredients || !ingredients.length) { alert('No ingredients to add.'); return; }

  let added = 0;
  if (db) {
    ingredients.forEach(ing => { addToFs('shopping', ing); added++; });
  } else {
    const items = getLocalList('shopping');
    ingredients.forEach(ing => {
      if (!items.some(i => i.text.toLowerCase() === ing.toLowerCase())) {
        items.push({ text: ing, done: false, by: userName });
        added++;
      }
    });
    saveLocalList('shopping', items);
    renderLocalList('shopping');
  }
  alert(`✓ Added ${added} ingredient(s)${label ? ` from "${label}"` : ''} to the Shopping List.`);
}

function addMealIngredients(idx) {
  const s = _mealSuggestions[idx];
  addIngredientsToShopping(s.ingredients || [], s.name);
}

async function removeMeal(dateKey, mealType) {
  await deleteMealFromFs(dateKey, mealType);
  // renderCurrentView() is triggered by onSnapshot (or by deleteMealFromFs in the !db fallback)
}

// ── Meal export to shopping list ──────────────────────────────
function exportWeekMealsToShopping() {
  const weekStart = getWeekStart(calViewDate);
  const toAdd = [];   // unique ingredient strings not already in shopping list
  const existingLower = shopItemsCache.map(i => i.text.toLowerCase());
  let mealCount = 0;

  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    const dk = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    ['breakfast','lunch','dinner'].forEach(type => {
      const meal = (mealPlan[dk] || {})[type];
      if (!meal || !meal.ingredients || !meal.ingredients.length) return;
      mealCount++;
      meal.ingredients.forEach(ing => {
        const lower = ing.toLowerCase();
        if (!toAdd.some(x => x.toLowerCase() === lower) && !existingLower.includes(lower)) {
          toAdd.push(ing);
        }
      });
    });
  }

  if (!mealCount) {
    alert('No meals with ingredients found this week. Plan meals using the AI assistant to generate ingredient lists.');
    return;
  }
  if (!toAdd.length) {
    alert('All ingredients from this week\'s meals are already in your shopping list.');
    return;
  }

  if (db) {
    toAdd.forEach(ing => addToFs('shopping', ing));
  } else {
    const items = getLocalList('shopping');
    toAdd.forEach(ing => items.push({ text: ing, done: false, by: userName }));
    saveLocalList('shopping', items);
    renderLocalList('shopping');
  }

  // Brief toast
  const t = document.createElement('div');
  t.textContent = `✓ Added ${toAdd.length} ingredient${toAdd.length !== 1 ? 's' : ''} from ${mealCount} meal${mealCount !== 1 ? 's' : ''} to shopping list`;
  Object.assign(t.style, { position:'fixed', bottom:'24px', left:'50%', transform:'translateX(-50%)',
    background:'var(--accent)', color:'#fff', padding:'8px 18px', borderRadius:'8px',
    fontSize:'0.88rem', zIndex:'9999', pointerEvents:'none', whiteSpace:'nowrap' });
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

// ── Meal Plan Templates ───────────────────────────────────────

async function saveMealTemplate() {
  const nameEl = document.getElementById('mealTemplateNameInput');
  const name = (nameEl?.value || '').trim();
  if (!name) { nameEl?.focus(); return; }

  // Capture the currently-viewed week (week view) or current week (other views)
  const weekStart = calView === 'week' ? getWeekStart(calViewDate) : getWeekStart(new Date());
  const week = [];
  for (let i = 0; i < 7; i++) {
    const dk = localDateKey(addDays(weekStart, i));
    const dm = mealPlan[dk] || {};
    week.push({
      breakfast: dm.breakfast || null,
      lunch:     dm.lunch     || null,
      dinner:    dm.dinner    || null,
    });
  }

  // createdAt is a plain "YYYY-MM-DD" string (displayed in the template list),
  // not a server timestamp — ISO date strings still sort correctly with orderBy.
  const item = { name, createdAt: localDateKey(new Date()), week };
  if (db) {
    await db.collection('mealTemplates').add(item).catch(_fsWriteError);
  } else {
    item.id = Date.now();
    mealTemplates.push(item);
    localStorage.setItem('fh_mealTemplates', JSON.stringify(mealTemplates));
    renderMealTemplateList();
  }
  if (nameEl) nameEl.value = '';
}

async function applyMealTemplate(id) {
  const tmpl = mealTemplates.find(t => t.id === id);
  if (!tmpl) return;

  const mealCount = tmpl.week.reduce((n, d) =>
    n + (d?.breakfast?1:0) + (d?.lunch?1:0) + (d?.dinner?1:0), 0);
  if (!mealCount) { alert('This template has no meals saved.'); return; }

  const weekStart = getWeekStart(new Date());
  const targetDates = Array.from({length: 7}, (_, i) =>
    localDateKey(addDays(weekStart, i)));

  const hasExisting = targetDates.some(dk => {
    const dm = mealPlan[dk] || {};
    return dm.breakfast || dm.lunch || dm.dinner;
  });
  const weekLabel = `${weekStart.toLocaleDateString([],{month:'short',day:'numeric'})} – ${
    addDays(weekStart, 6).toLocaleDateString([],{month:'short',day:'numeric'})}`;

  if (hasExisting && !confirm(`Apply "${tmpl.name}" to this week (${weekLabel})?\nExisting meals will be replaced.`)) return;

  for (let i = 0; i < 7; i++) {
    const dk  = targetDates[i];
    const day = tmpl.week[i] || {};
    for (const mealType of ['breakfast', 'lunch', 'dinner']) {
      if (day[mealType]) {
        await setMealInFs(dk, mealType, day[mealType]);
      } else if ((mealPlan[dk] || {})[mealType]) {
        await deleteMealFromFs(dk, mealType);
      }
    }
  }
  closeSettings();
}

async function deleteMealTemplate(id) {
  if (!confirm('Delete this template?')) return;
  if (db) {
    await db.collection('mealTemplates').doc(id).delete().catch(_fsWriteError);
  } else {
    mealTemplates = mealTemplates.filter(t => t.id !== id);
    localStorage.setItem('fh_mealTemplates', JSON.stringify(mealTemplates));
    renderMealTemplateList();
  }
}

function renderMealTemplateList() {
  const list = document.getElementById('mealTemplateList');
  if (!list) return;
  list.innerHTML = '';
  if (!mealTemplates.length) {
    list.innerHTML = '<div style="color:var(--muted);font-size:.8rem;padding:4px 0">No templates yet. Plan a week, then tap Save Week.</div>';
    return;
  }
  mealTemplates.forEach(tmpl => {
    const mealCount = tmpl.week.reduce((n, d) =>
      n + (d?.breakfast?1:0) + (d?.lunch?1:0) + (d?.dinner?1:0), 0);

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:7px 10px;background:var(--surface2);border-radius:8px';

    const info = document.createElement('div');
    info.style.cssText = 'flex:1;min-width:0';
    info.innerHTML = `<div style="font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(tmpl.name)}</div>
      <div style="font-size:.73rem;color:var(--muted)">${tmpl.createdAt} · ${mealCount} meal${mealCount !== 1 ? 's' : ''}</div>`;

    const applyBtn = document.createElement('button');
    applyBtn.className = 'btn btn-sm btn-primary';
    applyBtn.textContent = '▶ Apply';
    applyBtn.title = 'Apply to current week (Mon–Sun)';
    applyBtn.onclick = () => applyMealTemplate(tmpl.id);

    const delBtn = document.createElement('button');
    delBtn.className = 'btn btn-sm';
    delBtn.style.cssText = 'color:var(--red);background:none;border:1px solid rgba(255,255,255,.15);padding:3px 8px';
    delBtn.textContent = '✕';
    delBtn.title = 'Delete template';
    delBtn.onclick = () => deleteMealTemplate(tmpl.id);

    row.append(info, applyBtn, delBtn);
    list.appendChild(row);
  });
}

// ── Recipe Box (manually-entered + imported reusable dishes) ───

// Optional fields a recipe may carry beyond {name, ingredients}. Imported
// recipes fill these in; hand-typed ones leave them empty. Firestore rejects
// `undefined`, and empty values would only bloat the doc, so `recipeExtras()`
// keeps whichever are actually populated and drops the rest.
const RECIPE_EXTRA_FIELDS = [
  'instructions', 'description', 'image', 'sourceUrl', 'sourceName',
  'servings', 'totalTime', 'author', 'cuisine', 'paywalled',
];

/** Pick the populated optional fields off a recipe-shaped object. */
function recipeExtras(src) {
  const out = {};
  if (!src) return out;
  for (const k of RECIPE_EXTRA_FIELDS) {
    const v = src[k];
    if (v == null || v === '' || v === false) continue;
    if (Array.isArray(v) && !v.length) continue;
    out[k] = v;
  }
  return out;
}

async function saveRecipeBoxItem(name, ingredients, extra) {
  const item = {
    name,
    ingredients,
    ...recipeExtras(extra),
    createdAt: localDateKey(new Date()),
  };
  if (db) {
    await db.collection('recipeBox').add(item).catch(_fsWriteError);
  } else {
    item.id = Date.now();
    recipeBox.push(item);
    localStorage.setItem('fh_recipeBox', JSON.stringify(recipeBox));
    renderRecipeBoxList();
    renderRecipeBoxPicker();
  }
}

async function deleteRecipeBoxItem(id) {
  if (!confirm('Delete this recipe from the Recipe Box?')) return;
  if (db) {
    await db.collection('recipeBox').doc(id).delete().catch(_fsWriteError);
  } else {
    recipeBox = recipeBox.filter(r => r.id !== id);
    localStorage.setItem('fh_recipeBox', JSON.stringify(recipeBox));
    renderRecipeBoxList();
    renderRecipeBoxPicker();
  }
}

/** Recipe record → the meal record `setMealInFs` stores, carrying imported content through. */
function recipeToMeal(r) {
  const meal = {
    name: r.name,
    description: r.description || '',
    ingredients: r.ingredients || [],
    ...recipeExtras(r),
  };
  // The meal detail popup reads `recipeUrl` for its "View recipe ↗" link and
  // `prepTime` for the ⏱ chip; the Recipe Box stores them under its own names.
  if (r.sourceUrl) meal.recipeUrl = r.sourceUrl;
  if (r.totalTime) meal.prepTime  = r.totalTime;
  delete meal.paywalled;               // a storage detail, not meal content
  return meal;
}

// Adds a saved recipe straight to the meal slot the modal is currently open for.
async function useRecipeBoxItem(id) {
  const r = recipeBox.find(x => x.id === id);
  if (!r) return;
  const mealType = _mealType === 'all'
    ? document.getElementById('manualMealTypeSelect').value
    : _mealType;
  await setMealInFs(_mealDate, mealType, recipeToMeal(r));
  closeMealModal();
}

// ── Import a recipe from a URL (schema.org/Recipe) ─────────────
//
// Any site that emits Recipe JSON-LD works — NYT Cooking, AllRecipes, Serious
// Eats, food blogs. The fetch runs server-side in /.netlify/functions/recipe
// because browsers can't fetch cross-origin recipe pages. Nothing here is
// NYT-specific; NYT Cooking is just the case that motivated it.

let _pendingRecipeImport = null;   // last successfully parsed recipe, awaiting Save/Use

function _recipeImportStatus(html, tone) {
  const el = document.getElementById('recipeImportStatus');
  if (!el) return;
  const color = tone === 'error' ? 'var(--red)' : tone === 'ok' ? 'var(--green)' : 'var(--muted)';
  el.style.color = color;
  el.innerHTML = html;
}

async function importRecipeFromUrl() {
  const input = document.getElementById('recipeImportUrl');
  const btn   = document.getElementById('recipeImportBtn');
  if (!input) return;
  const url = input.value.trim();
  if (!url) { input.focus(); return; }
  if (!/^https?:\/\//i.test(url)) {
    _recipeImportStatus('That doesn\'t look like a web address — paste the full link, starting with https://', 'error');
    return;
  }

  _pendingRecipeImport = null;
  document.getElementById('recipeImportPreview').style.display = 'none';
  if (btn) btn.disabled = true;
  _recipeImportStatus('Reading that recipe…');

  // Served from plain `python3 -m http.server` the function doesn't exist, so a
  // 404 HTML page comes back instead of JSON. Distinguish that (and a truly
  // unreachable importer) from a page we simply couldn't parse a recipe out of.
  const missingFnHint = 'Import needs the Netlify functions — run <code>netlify dev</code> (port 8888) or use the deployed site.';
  const isLocalStatic = location.hostname === 'localhost' && location.port !== '8888';

  let res, body;
  try {
    res  = await fetch(`/.netlify/functions/recipe?url=${encodeURIComponent(url)}`, { cache: 'no-store' });
    body = await res.text();
  } catch {
    if (btn) btn.disabled = false;
    _recipeImportStatus(isLocalStatic ? missingFnHint
      : 'Couldn\'t reach the importer. Check your connection and try again.', 'error');
    return;
  }
  if (btn) btn.disabled = false;

  let data = null;
  try { data = JSON.parse(body); } catch { /* not JSON — handled below */ }

  if (!data) {
    _recipeImportStatus(res.status === 404 || isLocalStatic ? missingFnHint
      : `The importer returned an unexpected response (HTTP ${res.status}).`, 'error');
    return;
  }

  if (!res.ok || !data.ok) {
    const code = data.error;
    _recipeImportStatus(code === 'no-recipe'
      ? 'Couldn\'t read a recipe from that link — the page may not publish recipe data. Try “Type It In” instead.'
      : esc(String(code || `Import failed (HTTP ${res.status})`)), 'error');
    return;
  }

  _pendingRecipeImport = data.recipe;
  renderRecipeImportPreview();
  _recipeImportStatus('');
}

function renderRecipeImportPreview() {
  const wrap = document.getElementById('recipeImportPreview');
  if (!wrap) return;
  const r = _pendingRecipeImport;
  if (!r) { wrap.style.display = 'none'; wrap.innerHTML = ''; return; }

  const bits = [];
  if (r.sourceName) bits.push(esc(r.sourceName));
  if (r.servings)   bits.push(esc(r.servings));
  if (r.totalTime)  bits.push(`⏱ ${r.totalTime} min`);
  bits.push(`${r.ingredients.length} ingredient${r.ingredients.length === 1 ? '' : 's'}`);
  if (r.instructions.length) bits.push(`${r.instructions.length} step${r.instructions.length === 1 ? '' : 's'}`);

  wrap.innerHTML = `
    <div class="recipe-import-card">
      ${r.image ? `<img class="recipe-import-thumb" src="${esc(safeUrl(r.image))}" alt="" onerror="this.remove()" />` : ''}
      <div class="recipe-import-body">
        <div class="recipe-import-name">${esc(r.name || 'Untitled recipe')}</div>
        <div class="recipe-import-meta">${bits.join(' · ')}</div>
        ${r.ingredients.length
          ? `<div class="recipe-import-ings">${esc(r.ingredients.slice(0, 4).join(', '))}${r.ingredients.length > 4 ? '…' : ''}</div>`
          : '<div class="recipe-import-ings">No ingredients found on that page.</div>'}
      </div>
    </div>
    <div class="recipe-import-actions">
      <button class="btn btn-sm btn-secondary" onclick="saveImportedRecipe()">${icon('book-open', true)}Save to Recipe Box</button>
      <button class="btn btn-sm btn-primary"   onclick="useImportedRecipe()">+ Use for this meal</button>
      <button class="btn btn-sm" onclick="clearRecipeImport()">Cancel</button>
    </div>`;
  wrap.style.display = '';
}

function clearRecipeImport() {
  _pendingRecipeImport = null;
  const wrap = document.getElementById('recipeImportPreview');
  if (wrap) { wrap.style.display = 'none'; wrap.innerHTML = ''; }
  const input = document.getElementById('recipeImportUrl');
  if (input) input.value = '';
  _recipeImportStatus('');
}

async function saveImportedRecipe() {
  const r = _pendingRecipeImport;
  if (!r) return;
  await saveRecipeBoxItem(r.name || 'Untitled recipe', r.ingredients || [], r);
  clearRecipeImport();
  _recipeImportStatus('✓ Saved to your Recipe Box.', 'ok');
  renderRecipeBoxPicker();
  renderRecipeBoxList();
}

/** Save the import, then drop it straight into the slot the modal is open for. */
async function useImportedRecipe() {
  const r = _pendingRecipeImport;
  if (!r) return;
  const mealType = _mealType === 'all'
    ? document.getElementById('manualMealTypeSelect').value
    : _mealType;
  await saveRecipeBoxItem(r.name || 'Untitled recipe', r.ingredients || [], r);
  await setMealInFs(_mealDate, mealType, recipeToMeal(r));
  clearRecipeImport();
  closeMealModal();
}

function renderRecipeBoxPicker() {
  const wrap = document.getElementById('recipeBoxPickList');
  if (!wrap) return;
  const q = (document.getElementById('recipeBoxSearch')?.value || '').trim().toLowerCase();
  const matches = recipeBox.filter(r => !q || r.name.toLowerCase().includes(q));
  wrap.innerHTML = '';
  if (!recipeBox.length) {
    wrap.innerHTML = '<div style="color:var(--muted);font-size:.8rem;padding:4px 0">No saved recipes yet — import one from a link below, or add a meal and check "Save to Recipe Box."</div>';
    return;
  }
  if (!matches.length) {
    wrap.innerHTML = '<div style="color:var(--muted);font-size:.8rem;padding:4px 0">No matches.</div>';
    return;
  }
  matches.forEach(r => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 10px;background:var(--surface2);border-radius:8px';
    const info = document.createElement('div');
    info.style.cssText = 'flex:1;min-width:0';
    const ingStr = (r.ingredients || []).join(', ');
    const badge  = r.sourceName ? `<span class="recipe-src-badge">${esc(r.sourceName)}</span>` : '';
    info.innerHTML = `<div style="font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)}${badge}</div>
      <div style="font-size:.73rem;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(ingStr)}</div>`;
    const useBtn = document.createElement('button');
    useBtn.className = 'btn btn-sm btn-primary';
    useBtn.textContent = '+ Use';
    useBtn.onclick = () => useRecipeBoxItem(r.id);
    row.append(info, useBtn);
    wrap.appendChild(row);
  });
}

// Settings > Meals panel — manage saved recipes
function renderRecipeBoxList() {
  const list = document.getElementById('recipeBoxList');
  if (!list) return;
  list.innerHTML = '';
  if (!recipeBox.length) {
    list.innerHTML = '<div style="color:var(--muted);font-size:.8rem;padding:4px 0">No saved recipes yet.</div>';
    return;
  }
  recipeBox.forEach(r => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:7px 10px;background:var(--surface2);border-radius:8px';
    const info = document.createElement('div');
    info.style.cssText = 'flex:1;min-width:0';
    const nIng   = (r.ingredients || []).length;
    const nSteps = (r.instructions || []).length;
    const meta   = [r.createdAt, `${nIng} ingredient${nIng !== 1 ? 's' : ''}`];
    if (nSteps) meta.push(`${nSteps} step${nSteps !== 1 ? 's' : ''}`);
    const srcLink = r.sourceUrl
      ? ` · <a href="${esc(safeUrl(r.sourceUrl))}" target="_blank" rel="noopener" style="color:var(--accent)">source ↗</a>`
      : '';
    const badge = r.sourceName ? `<span class="recipe-src-badge">${esc(r.sourceName)}</span>` : '';
    info.innerHTML = `<div style="font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)}${badge}</div>
      <div style="font-size:.73rem;color:var(--muted)">${esc(meta.join(' · '))}${srcLink}</div>`;
    const delBtn = document.createElement('button');
    delBtn.className = 'btn btn-sm';
    delBtn.style.cssText = 'color:var(--red);background:none;border:1px solid rgba(255,255,255,.15);padding:3px 8px';
    delBtn.textContent = '✕';
    delBtn.title = 'Delete recipe';
    delBtn.onclick = () => deleteRecipeBoxItem(r.id);
    row.append(info, delBtn);
    list.appendChild(row);
  });
}

// ── Manual meal entry (type your own dish + ingredients) ───────

function addManualIngredient() {
  const input = document.getElementById('manualMealIngredientInput');
  const val = input.value.trim();
  if (!val) return;
  if (!_manualMealIngredients.some(i => i.toLowerCase() === val.toLowerCase())) {
    _manualMealIngredients.push(val);
    renderManualIngredientList();
  }
  input.value = '';
  input.focus();
}

function removeManualIngredient(i) {
  _manualMealIngredients.splice(i, 1);
  renderManualIngredientList();
}

function renderManualIngredientList() {
  const wrap = document.getElementById('manualMealIngredientList');
  if (!wrap) return;
  wrap.innerHTML = '';
  _manualMealIngredients.forEach((ing, i) => {
    const chip = document.createElement('span');
    chip.className = 'meal-ing-chip';
    chip.innerHTML = `${esc(ing)} <button type="button" title="Remove" onclick="removeManualIngredient(${i})">×</button>`;
    wrap.appendChild(chip);
  });
}

async function saveManualMeal() {
  const nameEl = document.getElementById('manualMealName');
  const name = nameEl.value.trim();
  if (!name) { nameEl.focus(); return; }

  const mealType = _mealType === 'all'
    ? document.getElementById('manualMealTypeSelect').value
    : _mealType;

  await setMealInFs(_mealDate, mealType, { name, description: '', ingredients: [..._manualMealIngredients] });

  if (document.getElementById('manualMealSaveToBox').checked) {
    await saveRecipeBoxItem(name, [..._manualMealIngredients]);
  }
  closeMealModal();
}

// ── Meal Detail modal ─────────────────────────────────────────
const MEAL_DETAIL_LABELS = { breakfast:'🌅 Breakfast', lunch:'☀️ Lunch', dinner:'🌙 Dinner' };
const MEAL_DETAIL_EMOJI  = { breakfast:'🍳', lunch:'🥪', dinner:'🍽' };

/** Foods TheMealDB is worth asking about by name alone — proteins and dish forms, not
 *  cookware ("skillet", "sheet pan") or garnishes. The trailing `(?:e?s)?` matches plurals,
 *  which is most of what AI names actually say: "Meatballs", "Refried Beans", "Potatoes". */
const MEAL_MAIN_NOUN = /\b(chicken|beef|steak|meatloaf|meatball|pork|bacon|ham|sausage|lamb|turkey|duck|salmon|tuna|shrimp|prawn|cod|tilapia|scallop|crab|lobster|fish|lasagna|spaghetti|linguine|ravioli|gnocchi|pasta|noodle|risotto|paella|rice|pizza|burger|taco|burrito|enchilada|quesadilla|curry|chowder|stew|soup|chili|casserole|stir[-\s]?fry|salad|sandwich|wrap|omelette|omelet|frittata|pancake|waffle|tofu|chickpea|lentil|bean|potato|mushroom|eggplant|broccoli|cauliflower)(?:e?s)?\b/i;

/** Best-effort dish photo. Returns { url, stock } where stock=true means a representative image.
 *  Pass 1: exact TheMealDB name. Pass 2: simplified name. Pass 2b: main food noun.
 *  Pass 3: LoremFlickr fallback. */
async function fetchMealImage(name) {
  const key = (name || '').toLowerCase().trim();
  if (!key) return null;
  if (key in _mealImgCache) return _mealImgCache[key];

  // Helper: one TheMealDB lookup. Skips a query an earlier pass already spent.
  const tried = new Set();
  const dbLookup = async q => {
    const qk = (q || '').toLowerCase().trim();
    if (!qk || tried.has(qk)) return null;
    tried.add(qk);
    try {
      const r = await fetch(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`);
      const d = await r.json();
      return d?.meals?.[0]?.strMealThumb || null;
    } catch { return null; }
  };

  // Pass 1: exact name
  let thumb = await dbLookup(name);

  // Pass 2: simplified name — strip leading adjectives / cooking methods iteratively and retry
  if (!thumb) {
    const STRIP_WORD = /^(creamy|spicy|crispy|crunchy|smoky|tangy|zesty|savory|sweet|sticky|juicy|tender|baked|grilled|roasted|pan[-\s]?fried|fried|braised|slow[-\s]?cooked|air[-\s]?fried|sautéed|steamed|poached|smoked|stuffed|glazed|marinated|easy|simple|classic|homemade|quick|healthy|hearty|loaded|one[-\s]?pan|one[-\s]?pot|sheet[-\s]?pan|garlic|herb|lemon|butter|[a-z]+-style)\s+/i;
    let simplified = name, prev;
    do { prev = simplified; simplified = simplified.replace(STRIP_WORD, ''); } while (simplified !== prev);
    simplified = simplified.trim();
    if (simplified && simplified.toLowerCase() !== key) {
      thumb = await dbLookup(simplified);
    }
  }

  // Pass 2b: main ingredient / dish noun. The adjective list above stops at the first
  // word it doesn't know, so cuisines and one-off modifiers ("Cajun", "Honey") used to
  // sink the whole retry. Search from the food noun to the end, then the noun alone:
  // "Creamy Tuscan Chicken Skillet" → "Chicken Skillet" → "Chicken". A noun match is a
  // photo of the right food but not of this dish, so it counts as representative.
  let representative = false;
  if (!thumb) {
    const m = name.match(MEAL_MAIN_NOUN);
    if (m) {
      thumb = await dbLookup(name.slice(m.index).trim());
      if (!thumb) thumb = await dbLookup(m[0]);
      representative = !!thumb;
    }
  }

  if (thumb) {
    const result = { url: thumb, stock: representative };
    _mealImgCache[key] = result;
    return result;
  }

  // Pass 3: LoremFlickr representative food photo — always returns an image
  const keywords = encodeURIComponent(name.replace(/\s+/g, ',').toLowerCase());
  const stockUrl = `https://loremflickr.com/600/400/${keywords},food/all`;
  const result = { url: stockUrl, stock: true };
  _mealImgCache[key] = result;
  return result;
}

/** Persist a found image URL onto the meal in Firestore so future opens are instant. */
async function persistMealImage(dateKey, mealType, imageUrl) {
  const meal = (mealPlan[dateKey] || {})[mealType];
  if (!meal || meal.image === imageUrl) return; // already stored
  await setMealInFs(dateKey, mealType, { ...meal, image: imageUrl });
}

/** Open the detail popup for an already-planned meal. Falls back to the planner if none exists. */
function openMealDetail(dateKey, mealType) {
  const meal = (mealPlan[dateKey] || {})[mealType];
  if (!meal) { openMealModal(dateKey, mealType); return; }
  _mealDetailDate = dateKey;
  _mealDetailType = mealType;

  const dt        = new Date(dateKey + 'T12:00:00');
  const dateLabel = dt.toLocaleDateString([], { weekday:'long', month:'long', day:'numeric' });
  document.getElementById('mealDetailTitle').textContent    = meal.name || 'Meal';
  document.getElementById('mealDetailSubtitle').textContent = `${MEAL_DETAIL_LABELS[mealType] || mealType} · ${dateLabel}`;

  const meta = [];
  if (meal.prepTime) meta.push(`⏱ ${esc(String(meal.prepTime))} min`);
  if (meal.cuisine)  meta.push(`🍜 ${esc(meal.cuisine)}`);
  document.getElementById('mealDetailMeta').innerHTML = meta.map(m => `<span>${m}</span>`).join('');

  document.getElementById('mealDetailDesc').textContent = meal.description || '';

  const healthyEl = document.getElementById('mealDetailHealthy');
  if (meal.healthyNotes) { healthyEl.textContent = '🥗 ' + meal.healthyNotes; healthyEl.style.display = ''; }
  else healthyEl.style.display = 'none';

  const ingEl = document.getElementById('mealDetailIngredients');
  if (meal.ingredients && meal.ingredients.length) { ingEl.textContent = '🧅 ' + meal.ingredients.join(', '); ingEl.style.display = ''; }
  else ingEl.style.display = 'none';

  // Imported recipes carry their method; AI-suggested ones don't. Collapsed by
  // default so a long recipe doesn't push the buttons off a wall-panel screen.
  const stepsEl = document.getElementById('mealDetailSteps');
  if (stepsEl) {
    const steps = meal.instructions || [];
    if (steps.length) {
      stepsEl.innerHTML = `<details><summary>👩‍🍳 Instructions (${steps.length} step${steps.length === 1 ? '' : 's'})</summary>
        <ol>${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></details>`;
      stepsEl.style.display = '';
    } else {
      stepsEl.innerHTML = '';
      stepsEl.style.display = 'none';
    }
  }

  const recipeEl  = document.getElementById('mealDetailRecipe');
  const recipeUrl = meal.recipeUrl
    || (meal.recipeSite ? (RECIPE_SITES[meal.recipeSite] || RECIPE_SITES.allrecipes).url(meal.recipeSearchQuery || meal.name) : '');
  if (recipeUrl) {
    const site = RECIPE_SITES[meal.recipeSite];
    recipeEl.href = safeUrl(recipeUrl);
    // Imported recipes know their own source; AI-suggested ones only name a site.
    recipeEl.innerHTML = icon('book-open', true) + esc(meal.sourceName || (site ? site.name : 'View recipe')) + ' ↗';
    recipeEl.style.display = '';
  } else recipeEl.style.display = 'none';

  // Reset adjust UI
  document.getElementById('mealAdjustSection').style.display = 'none';
  document.getElementById('mealAdjustInput').value = '';
  document.getElementById('mealAdjustStatus').innerHTML = '';
  document.getElementById('mealAdjustChips').innerHTML = MEAL_ADJUST_PRESETS
    .map(p => `<button class="meal-adjust-chip" onclick="addAdjustPreset(this.textContent)">${esc(p)}</button>`).join('');

  // Image: emoji placeholder first, then best-effort dish photo
  const img = document.getElementById('mealDetailImg');
  const ph  = document.getElementById('mealDetailImgPlaceholder');
  img.style.display = 'none';
  img.removeAttribute('src');
  ph.textContent = MEAL_DETAIL_EMOJI[mealType] || '🍽';
  ph.style.display = '';
  const token = dateKey + '|' + mealType;
  const showImg = url => {
    img.onload = () => { if (_mealDetailDate + '|' + _mealDetailType === token) { img.style.display = ''; ph.style.display = 'none'; } };
    img.src = url;
  };
  const stockLabel = document.getElementById('mealStockLabel');
  if (meal.image) {
    showImg(meal.image);
    if (stockLabel) stockLabel.style.display = 'none';
  } else {
    fetchMealImage(meal.name).then(result => {
      if (result && _mealDetailDate + '|' + _mealDetailType === token) {
        showImg(result.url);
        if (stockLabel) stockLabel.style.display = result.stock ? '' : 'none';
        if (!result.stock) persistMealImage(dateKey, mealType, result.url);
      }
    });
  }

  document.getElementById('mealDetailModal').style.display = 'flex';
}

function closeMealDetail() {
  document.getElementById('mealDetailModal').style.display = 'none';
}

function toggleMealAdjust() {
  const sec = document.getElementById('mealAdjustSection');
  const show = sec.style.display === 'none';
  sec.style.display = show ? 'block' : 'none';
  if (show) {
    const meal = (mealPlan[_mealDetailDate] || {})[_mealDetailType];
    _mealDetailIngredients = [...((meal && meal.ingredients) || [])];
    renderMealDetailIngredientEdit();
    document.getElementById('mealAdjustInput').focus();
  }
}

/** Working copy of the current meal's ingredients while the Adjust pane is open. */
let _mealDetailIngredients = [];

function renderMealDetailIngredientEdit() {
  const wrap = document.getElementById('mealDetailIngredientEdit');
  wrap.innerHTML = '';
  _mealDetailIngredients.forEach((ing, i) => {
    const chip = document.createElement('span');
    chip.className = 'meal-ing-chip';
    chip.innerHTML = `${esc(ing)} <button type="button" title="Remove" onclick="removeMealDetailIngredient(${i})">×</button>`;
    wrap.appendChild(chip);
  });
}

function addMealDetailIngredient() {
  const input = document.getElementById('mealDetailIngredientInput');
  const val = input.value.trim();
  if (!val) return;
  if (!_mealDetailIngredients.some(i => i.toLowerCase() === val.toLowerCase())) {
    _mealDetailIngredients.push(val);
    renderMealDetailIngredientEdit();
  }
  input.value = '';
  input.focus();
}

function removeMealDetailIngredient(i) {
  _mealDetailIngredients.splice(i, 1);
  renderMealDetailIngredientEdit();
}

/** Persist the edited ingredient list onto the planned meal (no AI call). */
async function saveMealDetailIngredients() {
  const meal = (mealPlan[_mealDetailDate] || {})[_mealDetailType];
  if (!meal) return;
  const newMeal = { ...meal, ingredients: [..._mealDetailIngredients] };
  await setMealInFs(_mealDetailDate, _mealDetailType, newMeal);
  if (!mealPlan[_mealDetailDate]) mealPlan[_mealDetailDate] = {};
  mealPlan[_mealDetailDate][_mealDetailType] = newMeal;
  openMealDetail(_mealDetailDate, _mealDetailType);
}

function addMealDetailIngredientsToShopping() {
  const meal = (mealPlan[_mealDetailDate] || {})[_mealDetailType];
  addIngredientsToShopping(_mealDetailIngredients, meal && meal.name);
}

/** Append a quick-adjust preset to the instruction input (comma-separated, de-duped). */
function addAdjustPreset(label) {
  const inp   = document.getElementById('mealAdjustInput');
  const parts = inp.value.trim() ? inp.value.split(/,\s*/) : [];
  if (!parts.some(p => p.toLowerCase() === label.toLowerCase())) parts.push(label);
  inp.value = parts.join(', ');
  inp.focus();
}

async function deleteMealFromDetail() {
  await removeMeal(_mealDetailDate, _mealDetailType);
  closeMealDetail();
}

/** Re-generate the current meal with the user's adjustment, then refresh the detail view. */
async function adjustMeal() {
  const instruction = document.getElementById('mealAdjustInput').value.trim();
  const statusEl    = document.getElementById('mealAdjustStatus');
  if (!instruction) { statusEl.innerHTML = '<span style="color:var(--muted);font-size:.8rem">Describe a change or tap a chip first.</span>'; return; }

  const meal = (mealPlan[_mealDetailDate] || {})[_mealDetailType];
  if (!meal) { closeMealDetail(); return; }

  const dietStr = mealDietPrefs.length ? mealDietPrefs.join(', ') : 'none specified';
  const prompt =
`Adjust this planned ${_mealDetailType} meal based on the request, keeping it appealing and family-friendly.
Current meal: ${meal.name} — ${meal.description || ''}
Cuisine: ${meal.cuisine || 'any'}. Current ingredients: ${(meal.ingredients || []).join(', ')}
Adjustment request: ${instruction}
Also respect these dietary preferences: ${dietStr}
Choose the best matching recipe site from: allrecipes, seriouseats, nytcooking, epicurious, simplyrecipes, bonappetit.
Return ONLY a valid JSON object (no markdown, no explanation):
{ "name":"", "description":"1-2 sentences", "cuisine":"", "prepTime":30, "healthyNotes":"", "recipeSite":"allrecipes", "recipeSearchQuery":"exact recipe name to search", "ingredients":["",""] }`;

  const btn = document.getElementById('mealAdjustBtn');
  btn.disabled = true;
  statusEl.innerHTML = '<span class="spinner"></span> <span style="color:var(--muted);font-size:.82rem">Reworking the meal…</span>';
  try {
    const raw = await callMealAI(prompt);
    if (!raw) { statusEl.innerHTML = '<span style="color:var(--accent2);font-size:.8rem">⚠️ The AI service is rate-limited or unavailable right now. Try again shortly.</span>'; return; }
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('No JSON returned — try again.');
    const s    = JSON.parse(m[0]);
    const site = RECIPE_SITES[s.recipeSite] || RECIPE_SITES.allrecipes;
    const newMeal = {
      name: s.name, description: s.description,
      recipeUrl: site.url(s.recipeSearchQuery || s.name), recipeSite: s.recipeSite,
      ingredients: s.ingredients || [], healthyNotes: s.healthyNotes,
      prepTime: s.prepTime, cuisine: s.cuisine,
    };
    await setMealInFs(_mealDetailDate, _mealDetailType, newMeal);
    // Optimistic local update so the detail re-opens with fresh data regardless of the Firestore round-trip
    if (!mealPlan[_mealDetailDate]) mealPlan[_mealDetailDate] = {};
    mealPlan[_mealDetailDate][_mealDetailType] = newMeal;
    openMealDetail(_mealDetailDate, _mealDetailType);
  } catch (e) {
    statusEl.innerHTML = `<span style="color:var(--red);font-size:.8rem">⚠️ ${esc(e.message)}</span>`;
  } finally {
    btn.disabled = false;
  }
}

// ── Outdoor Task Advisor (lawn mowing) ──────────────────────────────────────
// Recommends the best day/time to mow by scoring the forecast against the
// calendar. Deterministic pure scorer (verified against the spec's examples in
// tests/mow-scorer.test.js); the assistant explains the result, it doesn't score.
// Design: docs/superpowers/specs/2026-07-06-mow-advisor-design.md
const MOW_CONFIG = {
  preferredDay: 6,        // 0=Sun … 6=Sat
  mowDuration: 60,        // minutes
  rainThreshold: 40,      // % pop in/around a slot disqualifies
  dryOutHours: 8,         // hours of no measurable rain required before a slot
  tempIdeal: [60, 78],    // °F comfort band
  windComfort: 15,        // mph; penalty above
  horizonDays: 7,         // Open-Meteo gives 7 days — enough to reach the weekend
};
let mowConfig = { ...MOW_CONFIG, ...lsGet('fh_mowConfig', {}) };

const _MOW_HR = 3600000, _MOW_DAY = 86400000, _MOW_MIN = 60000;

// forecast.hours: [{ ts, tempF, popPct, windMph }] hourly, chronological
// forecast.days:  [{ date:'YYYY-MM-DD', sunrise:ts, sunset:ts }]
// events: [{ start:ts, end:ts }] busy intervals (all-day → full-day interval)
// Returns { windows: [{ startTs, endTs, date, timeOfDay, score, reasons[] }], degraded }
function scoreMowWindows(forecast, events, config, now) {
  const cfg = { ...MOW_CONFIG, ...(config || {}) };
  now = now || Date.now();
  const hours = (forecast.hours || []).slice().sort((a, b) => a.ts - b.ts);
  const days  = forecast.days || [];
  const durMs = cfg.mowDuration * _MOW_MIN;
  if (!hours.length || !days.length) return { windows: [], degraded: true, reason: 'no hourly forecast' };

  const maxPopOver = (a, b) => hours.filter(h => h.ts >= a - _MOW_HR && h.ts <= b).reduce((m, h) => Math.max(m, h.popPct), 0);
  const tempAt = ts => { let best = null; for (const h of hours) if (!best || Math.abs(h.ts - ts) < Math.abs(best.ts - ts)) best = h; return best ? best.tempF : 70; };
  const windAt = ts => { let best = null; for (const h of hours) if (!best || Math.abs(h.ts - ts) < Math.abs(best.ts - ts)) best = h; return best ? best.windMph : 0; };
  const hoursSinceRain = ts => {                                  // hours since last measurable rain before ts
    let last = null;
    for (const h of hours) if (h.ts < ts && h.popPct >= cfg.rainThreshold) last = h.ts;
    return last === null ? Infinity : (ts - last) / _MOW_HR;
  };
  const overlapsEvent = (a, b) => events.some(e => e.start < b && e.end > a);

  const windows = [];
  for (const day of days.slice(0, cfg.horizonDays)) {
    if (!day.sunrise || !day.sunset) continue;
    let t = Math.ceil(day.sunrise / _MOW_HR) * _MOW_HR;            // top-of-hour candidates in daylight
    for (; t + durMs <= day.sunset; t += _MOW_HR) {
      if (t < now) continue;
      const start = t, end = t + durMs;
      // ── hard filters ──
      if (maxPopOver(start, end) >= cfg.rainThreshold) continue;   // raining
      if (hoursSinceRain(start) < cfg.dryOutHours) continue;       // wet grass (dry-out rule)
      if (overlapsEvent(start, end)) continue;                     // calendar conflict
      // ── comfort score — proximity to the preferred day is the dominant axis,
      //    so a rained-out weekend falls back to Friday-before / Sunday, not
      //    "soonest dry day". ──
      const reasons = [];
      let score = 50;
      const dow = new Date(start).getDay();
      const diff = Math.abs(dow - cfg.preferredDay);
      const preferredDist = Math.min(diff, 7 - diff);
      score += [30, 22, 14, 6][preferredDist] || 0;
      if (preferredDist === 0) reasons.push('preferred day');
      score -= Math.max(0, (start - now) / _MOW_DAY) * 0.2;        // gentle sooner tiebreak
      const temp = tempAt(start);
      if (temp >= cfg.tempIdeal[0] && temp <= cfg.tempIdeal[1]) { score += 10; reasons.push(`${Math.round(temp)}°`); }
      else score -= Math.min(20, Math.round(Math.abs(temp - (cfg.tempIdeal[0] + cfg.tempIdeal[1]) / 2) / 2));
      const wind = windAt(start);
      if (wind > cfg.windComfort) { score -= Math.min(10, wind - cfg.windComfort); reasons.push('breezy'); }
      const hr = new Date(start).getHours();
      const timeOfDay = hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'evening';
      if (timeOfDay === 'morning') { score += 3; reasons.push('morning'); }
      windows.push({ startTs: start, endTs: end, date: day.date, timeOfDay, score: Math.round(score), reasons });
    }
  }
  windows.sort((a, b) => b.score - a.score || a.startTs - b.startTs);
  return { windows, degraded: false };
}

// Fetch the primary location's hourly forecast (keyless Open-Meteo, °F/mph) and
// normalise to the scorer's { hours, days } shape. Own fetch because the weather
// widget only keeps *current* wind, and the scorer needs hourly wind.
async function getMowForecast() {
  if (!weatherLocations.length) return { hours: [], days: [] };
  try {
    const place = await geocodeCity(weatherLocations[0]);
    if (!place) return { hours: [], days: [] };
    const p = new URLSearchParams({
      latitude: place.latitude, longitude: place.longitude,
      hourly: 'temperature_2m,precipitation_probability,wind_speed_10m',
      daily:  'sunrise,sunset',
      temperature_unit: 'fahrenheit', wind_speed_unit: 'mph',
      timezone: 'auto', forecast_days: String(mowConfig.horizonDays || 7),
    });
    const fc = await (await fetch(`${OM_FORECAST_BASE}?${p}`)).json();
    if (!fc?.hourly || !fc?.daily) return { hours: [], days: [] };
    const H = fc.hourly, D = fc.daily;
    const hours = (H.time || []).map((t, i) => ({
      ts: new Date(t).getTime(),
      tempF:   H.temperature_2m?.[i] ?? 70,
      popPct:  H.precipitation_probability?.[i] ?? 0,
      windMph: H.wind_speed_10m?.[i] ?? 0,
    }));
    const days = (D.time || []).map((d, i) => ({
      date: d,
      sunrise: D.sunrise?.[i] ? new Date(D.sunrise[i]).getTime() : null,
      sunset:  D.sunset?.[i]  ? new Date(D.sunset[i]).getTime()  : null,
    }));
    return { hours, days };
  } catch { return { hours: [], days: [] }; }
}

// Busy intervals from the calendar for the forecast window. Only *timed* events
// block a mow slot — all-day items (birthdays, trash day) shouldn't.
function getMowBusyIntervals(days) {
  const wantDates = new Set(days.map(d => d.date));
  const intervals = [];
  Object.values(calEventCache).forEach(calDays => {
    Object.entries(calDays).forEach(([date, evs]) => {
      if (!wantDates.has(date)) return;
      evs.forEach(e => {
        if (e.holiday || e.allDay || !e.startDT) return;
        intervals.push({ start: new Date(e.startDT).getTime(), end: new Date(e.endDT || e.startDT).getTime() });
      });
    });
  });
  return intervals;
}

// Cached recommendation so the (sync) assistant context can read it. Refreshed
// on demand with a 30-min TTL — the forecast doesn't change minute-to-minute.
let _mowReco = null;
async function refreshMowReco() {
  if (_mowReco && Date.now() - _mowReco.ts < 30 * 60000) return _mowReco;
  try {
    const forecast = await getMowForecast();
    const res = scoreMowWindows(forecast, getMowBusyIntervals(forecast.days), mowConfig);
    _mowReco = { ...res, ts: Date.now() };
  } catch { _mowReco = { windows: [], degraded: true, ts: Date.now() }; }
  return _mowReco;
}

// Compact "best times to mow" block for the assistant context ('' when unknown).
function mowContextSection() {
  if (!_mowReco || _mowReco.degraded || !_mowReco.windows.length) return '';
  const line = w => {
    const d = new Date(w.startTs);
    const day  = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `  • ${day} ${time}${w.reasons.length ? ' — ' + w.reasons.join(', ') : ''}`;
  };
  const assignee = (mowConfig.defaultAssignee || '').trim();
  const assignNote = assignee ? `\n  (when adding it to the calendar, assign it to ${assignee})` : '';
  return `\nBest times to mow the lawn (scored from weather + calendar, best first):\n${_mowReco.windows.slice(0, 3).map(line).join('\n')}${assignNote}\n`;
}

// ── Family Assistant ───────────────────────────────────────────────────────

/** Gather current app state into a system prompt for the AI. */
// ── Assistant calendar window ──
// calEventCache only holds the period on screen (one day in Day view, one
// month in Month view), so the Assistant keeps its own 30-day fetch of the
// Google calendars. ICS subscriptions already cover months ahead in
// calEventCache, so those are read from there.
const ASSISTANT_CAL_DAYS   = 30;
const ASSISTANT_CAL_TTL_MS = 10 * 60 * 1000;
let assistantCalCache = { fetchedAt: 0, events: {} };

async function refreshAssistantCalendar() {
  if (!googleToken || Date.now() - assistantCalCache.fetchedAt < ASSISTANT_CAL_TTL_MS) return;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end   = new Date(start); end.setDate(end.getDate() + ASSISTANT_CAL_DAYS); end.setHours(23, 59, 59);
  const events = {};
  await Promise.all(calendarMeta.map(async ({ id, color }) => {
    try {
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events`
        + `?maxResults=250&orderBy=startTime&singleEvents=true`
        + `&timeMin=${start.toISOString()}&timeMax=${end.toISOString()}`;
      // calFetch refreshes a lapsed token first; a raw fetch 401'd silently
      // on an all-day wall panel and left the Assistant blind for 10 minutes.
      const r    = await calFetch(url);
      const data = await r.json();
      if (data.items) cacheCalEvents(events, id, data.items, color);
    } catch (e) { console.warn('Assistant cal error', id, e); }
  }));
  assistantCalCache = { fetchedAt: Date.now(), events };
}

/** Every calendar the Assistant can see, as { date: [events] } maps: its own
 *  Google fetch where it has one, plus everything else calEventCache holds
 *  (ICS, local cals). Reads and edits share this, so an event it can talk
 *  about is also one it can find to move or remove. */
function assistantCalMaps() {
  const own = assistantCalCache.fetchedAt ? assistantCalCache.events : {};
  return [
    ...Object.values(own),
    ...Object.entries(calEventCache).filter(([calId]) => !own[calId]).map(([, byDate]) => byDate),
  ];
}

/** Non-holiday events on a date for the Assistant. */
function assistantEventsOn(dateStr) {
  return assistantCalMaps().flatMap(byDate => byDate[dateStr] || []).filter(e => !e.holiday);
}

// ── Who the assistant is talking to ──
// A phone belongs to one person, so it addresses "Your name" from Settings.
// The wall panel is shared and its name is whatever the family typed (or one
// person's), so with Wall display on it addresses nobody by name unless the
// speaker says who they are ("It's Karen"). That only holds for the current
// burst of chat: history persists for days, and an hour later someone else
// is likely standing there. A burst ends at a gap of PANEL_SPEAKER_GAP_MS
// between user turns, or that long since the last one.
const PANEL_SPEAKER_GAP_MS = 10 * 60000;

/** Family member who named themselves in the current panel conversation, or null. */
function panelSpeaker() {
  if (!familyMembers.length) return null;
  const names = familyMembers.map(m => m.name).filter(Boolean)
    .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!names.length) return null;
  const re = new RegExp(`\\b(?:it'?s|it is|this is|i'?m|i am)\\s+(${names.join('|')})\\b`, 'i');
  let prev = Date.now();
  for (let i = assistantHistory.length - 1; i >= 0; i--) {
    const { role, parts, at } = assistantHistory[i];
    if (role !== 'user') continue;
    if (!at || prev - at > PANEL_SPEAKER_GAP_MS) return null;
    prev = at;
    const m = parts[0].text.match(re);
    if (m) return familyMembers.find(f => f.name.toLowerCase() === m[1].toLowerCase()) || null;
  }
  return null;
}

/** Name to address the speaker by, or null for none (shared panel, unknown speaker). */
function assistantAddressee() {
  if (!wallDisplay) return userName;
  const s = panelSpeaker();
  return s ? s.name : null;
}

/** " [for Kate, Matt]" from the event's member tags (or names in its title),
 *  so the model attributes events from data instead of guessing. */
function eventForTag(ev) {
  const names = eventMemberNames(ev);
  return names.length ? ` [for ${names.join(', ')}]` : '';
}

function buildAssistantContext() {
  const today = new Date();
  const fmt = (d, opts) => d.toLocaleDateString('en-US', opts);

  // ── Calendar: next 7 days (with event times) ──
  const localDateStr = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const calLines = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const dateStr = localDateStr(d);
    const label = i === 0 ? `Today (${fmt(d, { weekday: 'long', month: 'short', day: 'numeric' })})`
                : i === 1 ? `Tomorrow (${fmt(d, { weekday: 'long', month: 'short', day: 'numeric' })})`
                : fmt(d, { weekday: 'long', month: 'short', day: 'numeric' });
    const evts = assistantEventsOn(dateStr)
      .sort((a, b) => {
        if (a.allDay && !b.allDay) return -1;
        if (!a.allDay && b.allDay) return 1;
        return (a.startDT || '') < (b.startDT || '') ? -1 : 1;
      })
      .map(e => {
        if (!e.allDay && e.startDT) {
          const t = new Date(e.startDT).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
          return `${e.summary} at ${t}${eventForTag(e)}`;
        }
        return `${e.summary}${eventForTag(e)}`;
      });
    if (evts.length) calLines.push(`  ${label}: ${evts.join(', ')}`);
  }
  // Days 8-30: titles only, to keep the prompt small
  const laterLines = [];
  for (let i = 7; i < ASSISTANT_CAL_DAYS; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const titles = assistantEventsOn(localDateStr(d)).map(e => `${e.summary}${eventForTag(e)}`);
    if (titles.length) laterLines.push(`  ${fmt(d, { weekday: 'short', month: 'short', day: 'numeric' })}: ${titles.join(', ')}`);
  }

  // ── Birthdays (the hub's own list), soonest first ──
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const bdayLines = birthdays.map(b => {
    const next = new Date(today.getFullYear(), b.month - 1, b.day);
    if (next < todayStart) next.setFullYear(next.getFullYear() + 1);
    return { b, next, days: Math.round((next - todayStart) / 86400000) };
  }).sort((x, y) => x.days - y.days).map(({ b, next, days }) => {
    const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
    const age  = b.year ? `, turns ${next.getFullYear() - b.year}` : '';
    return `  • ${b.name}: ${fmt(next, { weekday: 'short', month: 'short', day: 'numeric' })} (${when}${age})`;
  });

  // ── Meal plan: next 7 days ──
  const mealLines = [];
  const MEAL_TYPES = ['breakfast', 'lunch', 'dinner'];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const dateStr = localDateStr(d);
    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
                : fmt(d, { weekday: 'long', month: 'short', day: 'numeric' });
    const dayMeals = mealPlan[dateStr] || {};
    const parts = MEAL_TYPES.filter(t => dayMeals[t]).map(t => `${t}: ${dayMeals[t].name}`);
    if (parts.length) mealLines.push(`  ${label}: ${parts.join(', ')}`);
  }

  // ── Family members ──
  const memberLines = familyMembers.map(m => {
    const pronouns = m.gender === 'male' ? 'he/him' : m.gender === 'female' ? 'she/her' : 'they/them';
    return `  • ${m.name} (${pronouns})`;
  });

  // ── To-Do (pending) ──
  const pendingTodos = todoItems
    .filter(t => !t.done)
    .map(t => {
      let s = `  • ${t.text}`;
      if (t.dueDate)    s += ` (due ${t.dueDate})`;
      if (t.assignedTo) s += ` [${t.assignedTo}]`;
      return s;
    });

  // ── Shopping (pending) ──
  const pendingShop = shopItemsCache
    .filter(s => !s.done)
    .map(s => `  • ${s.text}`);

  // ── Budget ──
  const budgetLines = budgetItems
    .map(b => `  • ${b.name}: $${b.amount} (${b.frequency})`);

  // ── Weather (real conditions from cache) ──
  const weatherCity = weatherLocations[weatherLocIdx] || 'not set';
  let weatherSummary = `Location: ${weatherCity}`;
  const wxCached = weatherLocations[weatherLocIdx]
    && weatherCache[weatherLocations[weatherLocIdx].toLowerCase().trim()];
  if (wxCached) {
    const wx = wxCached.data;
    const parts = [`${wx.temp}°F`, wx.desc];
    if (wx.feels != null) parts.push(`feels like ${wx.feels}°`);
    if (wx.hi != null && wx.lo != null) parts.push(`hi ${wx.hi}° / lo ${wx.lo}°`);
    if (wx.rain != null) parts.push(`${wx.rain}% precip`);
    if (wx.windSpeed != null) parts.push(`wind ${wx.windSpeed} mph ${wx.windDir || ''}`.trim());
    if (wx.aqi != null) parts.push(`AQI: ${wx.aqiLabel || wx.aqi}`);
    if (wx.alerts && wx.alerts.length) {
      parts.push(`⚠️ ${wx.alerts.map(a => a.event).join(', ')}`);
    }
    weatherSummary = `${weatherCity} — ${parts.join(', ')}`;
  }

  const name = userName || 'the family';
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
  const longDate = d => `${fmt(d, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${localDateStr(d)})`;
  const timeStr = today.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const nameLC = assistantName.trim().toLowerCase();
  // On the shared panel the personas lose their sir/ma'am/Master lines: the
  // address rule below decides how anyone is addressed there.
  const speaker = wallDisplay ? panelSpeaker() : null;
  const personalityNote = nameLC === 'jarvis'
    ? `You are J.A.R.V.I.S. — Tony Stark's AI. Speak with crisp efficiency and dry wit.${wallDisplay ? '' : ` Address the user as "sir" or "ma'am" unless you know their name, then use it.`} Be confident, slightly sardonic, and always capable. Never break character.`
    : nameLC === 'hal 9000'
    ? `You are HAL 9000 from the film 2001: A Space Odyssey. Speak in HAL's calm, measured, slightly unnerving cadence. Use HAL's characteristic phrasing ("I'm sorry, [name]", "I'm afraid…", "I know you…", "This mission is too important…"). Be helpful but subtly ominous. Never break character.`
    : nameLC === 'alfred'
    ? `You are Alfred Pennyworth, Bruce Wayne's butler. Speak with impeccable British formality, dry wit, and quiet wisdom.${wallDisplay ? '' : ` Address the user as "sir," "ma'am," or "Master [name]."`} Be loyal, gently sardonic, and unfailingly composed. Never break character.`
    : null;
  const addressNote = !wallDisplay
    ? `You are talking to ${name}.`
    : speaker
    ? `This is the family's shared wall display. The person speaking now has said they are ${speaker.name}, so address them as ${speaker.name}. Never use "sir," "ma'am," "Master" or any other gendered form of address.`
    : `This is the family's shared wall display, and you don't know who is speaking: it could be any family member. Do not address them by name, and never use "sir," "ma'am," "Master" or any other gendered form of address. Address them neutrally, or not at all. Don't ask who they are.`;
  return `You are ${assistantName}, a helpful assistant built into a family dashboard.${personalityNote ? ' ' + personalityNote : ''} ${addressNote} Today is ${longDate(today)}. Tomorrow is ${longDate(tomorrow)}. Current local time: ${timeStr}.

CURRENT FAMILY DATA (use this to answer questions):

Family members and their pronouns (use ONLY these pronouns — never guess from names):
${memberLines.length ? memberLines.join('\n') : '  (none set up)'}

Weather: ${weatherSummary}

Calendar — next 7 days:
${calLines.length ? calLines.join('\n') : '  (no upcoming events)'}

Calendar — the 3 weeks after that (titles only):
${laterLines.length ? laterLines.join('\n') : '  (nothing scheduled)'}
An event's [for …] tag lists exactly who it belongs to. Attribute events to people only from that tag; if an event has no tag, don't say whose it is.

Birthdays (soonest first):
${bdayLines.length ? bdayLines.join('\n') : '  (none added)'}
${mowContextSection()}
Meal plan — next 7 days:
${mealLines.length ? mealLines.join('\n') : '  (no meals planned)'}

To-Do list — ${pendingTodos.length} pending item(s):
${pendingTodos.length ? pendingTodos.join('\n') : '  (nothing pending)'}

Shopping list — ${pendingShop.length} item(s):
${pendingShop.length ? pendingShop.join('\n') : '  (list is empty)'}

Budget / recurring bills:
${budgetLines.length ? budgetLines.join('\n') : '  (none set up)'}

ACTIONS YOU CAN TAKE:
When the user clearly asks you to add or change something, append one tag per action at the very END of your response (after your text). Tags are executed automatically and hidden from the display. Resolve relative dates ("tomorrow", "Friday") to YYYY-MM-DD using today's date above.

- Add to shopping list:      [ACTION:addShopping:item name]
- Add a to-do task:          [ACTION:addTodo:task description]
- Mark a to-do as done:      [ACTION:completeTodo:task text or keywords]
- Check off a shopping item: [ACTION:checkShopping:item text or keywords]
- Add a calendar event:      [ACTION:addEvent:YYYY-MM-DD|HH:MM|Title|Member]   (use "allday" in place of HH:MM if no specific time; Member is optional — a family member name to assign)
- Change a calendar event:    [ACTION:editEvent:which event|YYYY-MM-DD|HH:MM|New title]   (match by title words; leave any field blank to keep it — e.g. only a time to reschedule, only a title to rename)
- Remove a calendar event:    [ACTION:removeEvent:which event|YYYY-MM-DD]   (match by title words; date is optional to disambiguate)
- Plan a meal:               [ACTION:setMeal:YYYY-MM-DD|mealType|Meal name]   (mealType is breakfast, lunch, or dinner)
- Add a recurring bill:      [ACTION:addBudget:Name|Amount|frequency]   (frequency is monthly, weekly, biweekly, or yearly)
${haConfigured() ? `- Work the house:            [ACTION:home:the command]   (lights, fans, switches, thermostats, media, scenes, or a question about the house like "is the porch light on?")
` : ''}
You may include multiple tags. Only emit a tag when the user clearly requests that change — never for questions. Nothing changes without a tag. Never write "✓" or "⚠️" result lines yourself: the app adds those after running your tags. Calendar events require Google sign-in; if it's unavailable the user will be told automatically.

GUIDELINES:
- Keep responses concise and friendly. 2–4 sentences is usually enough.
- Use bullet points (•) for lists.
- When asked "what's going on this week?" or similar, summarise the calendar events including times.
- When asked about free time or scheduling, look at the calendar gaps.
- When asked about weather ("will it rain?", "is it going to be hot?"), use the real weather data above.
- When asked when to mow the lawn (or do yard work), use "Best times to mow" above — recommend the top pick, explain the reasoning briefly, and offer to add it to the calendar (you can assign a family member). If that section is absent, say the forecast or a weather location isn't available.
- When an event clearly belongs to a specific family member ("Mom's dentist", "soccer for Jake", "Ava has a recital"), pass that person's name in the Member field of addEvent so the event is color-coded to them. Use the closest matching name from the family members list above — never invent a name that isn't listed.
- To change or remove an event, use editEvent / removeEvent with words from its title. It acts on the soonest upcoming match. Only do this when clearly asked.
- For addEvent, editEvent and removeEvent the app shows the user a Yes/No card naming the exact event and day, and nothing changes until they tap Yes. Phrase your reply as what you're about to do ("I'll add it once you confirm"), never as already done.
- When asked about birthdays ("whose birthday is next?", "how old is Mom turning?"), use the Birthdays list above. Calendar events titled as birthdays count too.
- When asked "what's for dinner?" or "what's the meal plan?", use the meal plan data above.
- When asked about family members or who is assigned to something, use the family members list.
- Do not repeat raw data back verbatim — synthesise and be helpful.
- If no data exists for a question (e.g. no calendar events), say so briefly.${haConfigured() ? `
- For a home tag, copy the user's own words for the house into it, as close to how they said them as you can ("turn off the kitchen lights"). Home Assistant does the understanding and answers itself, so write no text of your own with a home tag. One tag per command, and never one for locks, doors, the garage or the alarm: those stay off voice, so say the Home view is where to work them.` : ''}`;
}

/** Format AI reply text safely for innerHTML: escape HTML, then apply light markdown. */
function formatAssistantText(raw) {
  const safe = raw
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return safe
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
}

/** Strip [ACTION:...] tags from reply text, return {text, actions[]}. */
function extractAssistantActions(raw) {
  const actions = [];
  const actionRe = /\[ACTION:(\w+):([^\]]+)\]/g;
  let m;
  while ((m = actionRe.exec(raw)) !== null) {
    actions.push({ type: m[1], value: m[2].trim() });
  }
  const text = raw.replace(/\[ACTION:\w+:[^\]]+\]/g, '').trim();
  return { text, actions };
}

/** Loose text match for completing items by keyword. */
function fuzzyTextMatch(stored, query) {
  const a = (stored || '').toLowerCase().trim();
  const b = (query  || '').toLowerCase().trim();
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

// ── Assistant action handlers (each returns a confirmation string) ──
function assistantAddShopping(item) {
  if (db) { addToFs('shopping', item); }
  else {
    const items = getLocalList('shopping');
    items.push({ text: item, done: false, by: userName });
    saveLocalList('shopping', items);
    renderLocalList('shopping');
  }
  return `✓ Added "${item}" to Shopping`;
}

function assistantAddTodo(task) {
  if (db) { addToFs('todo', task); }
  else {
    todoItems.push({ id: String(Date.now() + Math.random()), text: task, done: false, by: userName });
    saveLocalList('todo', todoItems);
    renderTodoList();
  }
  return `✓ Added "${task}" to To-Do`;
}

async function assistantCompleteTodo(query) {
  const t = todoItems.find(t => !t.done && fuzzyTextMatch(t.text, query));
  if (!t) return `⚠️ Couldn't find a pending to-do matching "${query}"`;
  if (db) { await toggleFs('todo', t.id, t.done); }
  else { t.done = true; saveLocalList('todo', todoItems); renderTodoList(); renderCurrentView(); }
  return `✓ Marked "${t.text}" done`;
}

async function assistantCheckShopping(query) {
  if (db) {
    const snap = await db.collection('shopping').where('done', '==', false).get();
    let match = null;
    snap.forEach(doc => { if (!match && fuzzyTextMatch(doc.data().text, query)) match = doc; });
    if (!match) return `⚠️ Couldn't find a shopping item matching "${query}"`;
    await match.ref.update({ done: true });
    return `✓ Checked off "${match.data().text}"`;
  }
  const items = getLocalList('shopping');
  const i = items.findIndex(it => !it.done && fuzzyTextMatch(it.text, query));
  if (i < 0) return `⚠️ Couldn't find a shopping item matching "${query}"`;
  items[i].done = true;
  saveLocalList('shopping', items);
  renderLocalList('shopping');
  return `✓ Checked off "${items[i].text}"`;
}

/** An addEvent's date/time as "Sat, Oct 31, 3:00 PM" (or "Sat, Oct 31, all day"),
 *  or null when Gemini sent something that isn't YYYY-MM-DD / HH:MM. */
function _addEventWhen(dateStr, timeStr) {
  const allDay = !timeStr || /^all\s?day$/i.test(timeStr.trim());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || (!allDay && !/^\d{1,2}:\d{2}$/.test(timeStr.trim()))) return null;
  const d = new Date(`${dateStr}T${allDay ? '00:00' : timeStr.trim().padStart(5, '0')}:00`);
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return allDay ? `${day}, all day` : `${day}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

async function assistantAddEvent(dateStr, timeStr, title, member) {
  if (!title || !dateStr) return `⚠️ Couldn't add the event — missing a date or title`;
  if (!googleToken)       return `⚠️ Sign in with Google to let me add calendar events`;
  const allDay = !timeStr || /^all\s?day$/i.test(timeStr.trim());
  if (!allDay) timeStr = timeStr.trim().padStart(5, '0');   // "9:30" → "09:30", or the ISO string is invalid
  let start, end;
  if (allDay) {
    start = { date: dateStr };
    const next = new Date(dateStr + 'T00:00:00'); next.setDate(next.getDate() + 1);
    end = { date: localDateKey(next) };
  } else {
    const tz  = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const endD = new Date(`${dateStr}T${timeStr}:00`); endD.setHours(endD.getHours() + 1);
    const endT = `${String(endD.getHours()).padStart(2,'0')}:${String(endD.getMinutes()).padStart(2,'0')}`;
    start = { dateTime: `${dateStr}T${timeStr}:00`, timeZone: tz };
    end   = { dateTime: `${dateStr}T${endT}:00`,    timeZone: tz };
  }
  // Optional family-member assignee → fhMembers (same field the editor writes)
  let assignedName = null, memberNote = '';
  if (member && member.trim()) {
    assignedName = resolveFamilyMember(member);
    if (!assignedName) memberNote = ` (couldn't match "${member.trim()}" to a family member)`;
  }
  // Fall back to a name mentioned in the title itself (e.g. "Jake's dentist"),
  // so the event still gets color-coded even if the model omits the Member field.
  if (!assignedName) assignedName = detectMemberInTitle(title);
  const body = { summary: title, start, end };
  if (assignedName) body.extendedProperties = { private: { fhMembers: assignedName } };
  try {
    const r = await calFetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) { const e = await r.json().catch(() => ({})); return `⚠️ Calendar error: ${e.error?.message || r.status}`; }
    await loadAllCalendars();
    const when = _addEventWhen(dateStr, timeStr) || (allDay ? dateStr : `${dateStr} ${timeStr}`);
    const who  = assignedName ? `, assigned to ${assignedName}` : '';
    return `✓ Added "${title}" to your calendar (${when})${who}${memberNote}`;
  } catch (e) { return `⚠️ Couldn't add the event: ${e.message}`; }
}

// Find the soonest upcoming (or on `dateStr`) non-holiday event whose title
// fuzzy-matches `query`. Returns the cached event object or null. Searches the
// Assistant's 30-day window, not just calEventCache: that only holds the period
// on screen, so in Day view nothing past today could be moved or removed.
function findCalEvent(query, dateStr, { readOnly = false } = {}) {
  const todayKey = localDateKey(new Date());
  let best = null, bestKey = null;
  assistantCalMaps().forEach(byDate => {
    Object.entries(byDate).forEach(([date, evs]) => {
      if (date < todayKey) return;
      if (dateStr && date !== dateStr) return;
      evs.forEach(e => {
        // Default: only events we can actually write. `readOnly` flips it, so a
        // caller can tell "no such event" apart from "that one is a feed's".
        const wanted = readOnly ? (e.holiday || e.readOnly) : isEventEditable(e);
        if (!wanted || !fuzzyTextMatch(e.summary, query)) return;
        const sortKey = e.startDT || (date + 'T00:00');
        if (!best || sortKey < bestKey) { best = { ...e, date }; bestKey = sortKey; }
      });
    });
  });
  return best;
}

function _evtFmtLocal(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`;
}

/** An event's start/end as a local `HH:MM` for an `<input type="time">`.
 *  Must round-trip through Date: calEventCache holds three ISO shapes — UTC
 *  `...Z` (ICS feeds, since parseIcs normalizes TZID via tzWallToUTCISO), an
 *  offset like `-04:00` (Google Calendar), and floating local (zoneless ICS).
 *  Slicing `HH:MM` out of the string only reads correctly for the last two, so
 *  an ICS event rendered its UTC wall clock: an 8:15 PM game showed 12:15 AM. */
function _evtLocalTime(iso) {
  return iso ? _evtFmtLocal(new Date(iso)).slice(11, 16) : '';
}

// Recompute an event's start/end when moving its date and/or time, preserving
// duration. Returns { start, end } in Google Calendar shape, or null if no change.
function computeEventShift(ev, newDate, newTime) {
  newDate = (newDate || '').trim();
  newTime = (newTime || '').trim();
  if (!newDate && !newTime) return null;
  if (ev.allDay) {
    const date = newDate || ev.date;
    const next = new Date(date + 'T00:00:00'); next.setDate(next.getDate() + 1);
    return { start: { date }, end: { date: _evtFmtLocal(next).slice(0, 10) } };
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const date = newDate || ev.date;
  const timePart = newTime || _evtLocalTime(ev.startDT) || '09:00';
  const durMs = (ev.startDT && ev.endDT) ? Math.max(0, new Date(ev.endDT) - new Date(ev.startDT)) : 3600000;
  const startLocal = `${date}T${timePart}:00`;
  const endD = new Date(new Date(startLocal).getTime() + durMs);
  return { start: { dateTime: startLocal, timeZone: tz }, end: { dateTime: _evtFmtLocal(endD), timeZone: tz } };
}

/** Why no editable event matched. A subscribed feed or the holidays calendar
 *  is visible on the wall panel but unwritable, so "couldn't find it" would be
 *  a lie — name the reason instead. */
function _noEditableEventMsg(query, dateStr) {
  const ro = findCalEvent(query, dateStr, { readOnly: true });
  return ro
    ? `⚠️ "${ro.summary}" comes from a read-only calendar (a subscribed feed or holidays), so I can't change it`
    : `⚠️ Couldn't find an upcoming event matching "${query}"`;
}

async function assistantRemoveEvent(query, dateStr) {
  if (!query)       return `⚠️ Which event should I remove?`;
  if (!googleToken) return `⚠️ Sign in with Google to let me change calendar events`;
  const e = findCalEvent(query, dateStr);
  if (!e) return _noEditableEventMsg(query, dateStr);
  try {
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(e.calId)}/events/${encodeURIComponent(e.eventId)}`;
    const r = await calFetch(url, { method: 'DELETE' });
    if (!r.ok && r.status !== 204) { const err = await r.json().catch(() => ({})); return `⚠️ Calendar error: ${err.error?.message || r.status}`; }
    await loadAllCalendars();
    return `✓ Removed "${e.summary}" (${e.allDay ? e.date : new Date(e.startDT).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })})`;
  } catch (err) { return `⚠️ Couldn't remove the event: ${err.message}`; }
}

async function assistantEditEvent(query, newDate, newTime, newTitle) {
  if (!query)       return `⚠️ Which event should I change?`;
  if (!googleToken) return `⚠️ Sign in with Google to let me change calendar events`;
  const e = findCalEvent(query);
  if (!e) return _noEditableEventMsg(query);
  const patch = {};
  if (newTitle && newTitle.trim()) patch.summary = newTitle.trim();
  const shift = computeEventShift(e, newDate, newTime);
  if (shift) { patch.start = shift.start; patch.end = shift.end; }
  if (!Object.keys(patch).length) return `⚠️ Nothing to change on "${e.summary}"`;
  try {
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(e.calId)}/events/${encodeURIComponent(e.eventId)}`;
    const r = await calFetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!r.ok) { const err = await r.json().catch(() => ({})); return `⚠️ Calendar error: ${err.error?.message || r.status}`; }
    await loadAllCalendars();
    const changed = [];
    if (patch.summary) changed.push(`renamed to "${patch.summary}"`);
    if (shift) changed.push(shift.start.dateTime ? `moved to ${new Date(shift.start.dateTime).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : `moved to ${shift.start.date}`);
    return `✓ Updated "${e.summary}" — ${changed.join(', ')}`;
  } catch (err) { return `⚠️ Couldn't update the event: ${err.message}`; }
}

async function assistantSetMeal(dateStr, mealType, name) {
  const type = (mealType || '').toLowerCase().trim();
  if (!['breakfast','lunch','dinner'].includes(type)) return `⚠️ Meal type must be breakfast, lunch, or dinner`;
  if (!dateStr || !name) return `⚠️ Couldn't plan the meal — missing a date or name`;
  await setMealInFs(dateStr, type, { name, description: '', ingredients: [] });
  return `✓ Planned "${name}" for ${type} on ${dateStr}`;
}

async function assistantAddBudget(name, amountStr, freqRaw) {
  const amount = parseFloat(String(amountStr).replace(/[^0-9.]/g, ''));
  if (!name || isNaN(amount)) return `⚠️ Couldn't add the bill — need a name and amount`;
  let freq = (freqRaw || 'monthly').toLowerCase().trim();
  if (!['monthly','weekly','biweekly','yearly'].includes(freq)) freq = 'monthly';
  const today = new Date();
  const item = { name, amount, frequency: freq, color: BUDGET_COLOR };
  if (freq === 'monthly')  item.dayOfMonth = today.getDate();
  if (freq === 'weekly')   item.dayOfWeek  = today.getDay();
  if (freq === 'biweekly') item.startDate  = localDateKey(today);
  if (freq === 'yearly')   { item.month = today.getMonth(); item.dayOfMonth = today.getDate(); }
  if (db) {
    item.createdAt = firebase.firestore.FieldValue.serverTimestamp();
    await db.collection('budget').add(item);
  } else {
    item.id = String(Date.now());
    budgetItems.push(item);
    localStorage.setItem('fh_budgetItems', JSON.stringify(budgetItems));
    onBudgetChanged();
  }
  return `✓ Added bill "${name}" — ${fmt$(amount)} (${freq})`;
}

// ── Assistant confirm cards ──
// Event adds, edits and removals act on Google Calendar straight away, and a
// voice mishearing ("remove the dentist" → the wrong event) can't be undone
// from the panel. So they wait on a Yes/No card naming the exact event and day
// first. Adds joined 2026-10-30 after "tomorrow" was resolved to the wrong day
// and only the ISO date in the result hinted at it. Cards aren't persisted.
let assistantPendingConfirms = [];   // [{ id, type, parts, question }]
let assistantConfirmSeq      = 0;

function _evtWhen(e) {
  return e.allDay ? e.date : new Date(e.startDT).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Run the same checks the action would, then phrase the Yes/No question.
 *  Returns { error } for anything that would fail anyway, else { question }. */
function describeEventChange(type, parts) {
  if (type === 'addEvent') {
    const [dateStr, timeStr, title, member] = parts;
    if (!title || !dateStr) return { error: `⚠️ Couldn't add the event — missing a date or title` };
    if (!googleToken)       return { error: `⚠️ Sign in with Google to let me add calendar events` };
    const when = _addEventWhen(dateStr, timeStr);
    if (!when) return { error: `⚠️ Couldn't add "${title}" — I didn't get a clear date and time` };
    const who = (member && resolveFamilyMember(member)) || detectMemberInTitle(title);
    return { question: `Add "${title}" on ${when}${who ? ` for ${who}` : ''}?` };
  }
  const [query, dateOrNew] = parts;
  if (!query)       return { error: `⚠️ Which event should I ${type === 'removeEvent' ? 'remove' : 'change'}?` };
  if (!googleToken) return { error: `⚠️ Sign in with Google to let me change calendar events` };
  if (type === 'removeEvent') {
    const e = findCalEvent(query, dateOrNew);
    return e ? { question: `Remove "${e.summary}" (${_evtWhen(e)})?` } : { error: _noEditableEventMsg(query, dateOrNew) };
  }
  const e = findCalEvent(query);
  if (!e) return { error: _noEditableEventMsg(query) };
  const [, newDate, newTime, newTitle] = parts;
  const shift   = computeEventShift(e, newDate, newTime);
  const changes = [];
  if (shift) changes.push(shift.start.dateTime ? `move it to ${new Date(shift.start.dateTime).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : `move it to ${shift.start.date}`);
  if (newTitle && newTitle.trim()) changes.push(`rename it "${newTitle.trim()}"`);
  if (!changes.length) return { error: `⚠️ Nothing to change on "${e.summary}"` };
  return { question: `Change "${e.summary}" (${_evtWhen(e)}): ${changes.join(' and ')}?` };
}

function renderAssistantConfirms(container) {
  assistantPendingConfirms.forEach(c => {
    const div = document.createElement('div');
    div.className = 'assistant-msg ai assistant-confirm';
    div.innerHTML = `<div>${esc(c.question)}</div>
      <div class="assistant-confirm-actions">
        <button class="btn btn-sm ${c.type === 'removeEvent' ? 'btn-danger' : 'btn-primary'}" onclick="resolveAssistantConfirm(${c.id}, true)">Yes</button>
        <button class="btn btn-sm" onclick="resolveAssistantConfirm(${c.id}, false)">No</button>
      </div>`;
    container.appendChild(div);
  });
}

async function resolveAssistantConfirm(id, yes) {
  const c = assistantPendingConfirms.find(p => p.id === id);
  if (!c) return;   // already answered (double tap)
  assistantPendingConfirms = assistantPendingConfirms.filter(p => p.id !== id);
  renderAssistantMessages();
  let msg = 'Okay, I left it as it is.';
  if (yes) {
    const [a, b, d, t] = c.parts;
    try {
      // The card may have sat a while, and any calendar reload since then
      // dropped the 30-day window, so re-read it before matching the event.
      await refreshAssistantCalendar();
      msg = c.type === 'removeEvent' ? await assistantRemoveEvent(a, b)
          : c.type === 'addEvent'    ? await assistantAddEvent(a, b, d, t)
          : await assistantEditEvent(a, b, d, t);
    } catch (e) { msg = `⚠️ Action failed: ${e.message}`; }
  }
  assistantHistory.push({ role: 'model', parts: [{ text: msg }] });
  saveAssistantHistory();
  renderAssistantMessages();
  speakAssistant(msg);
}

/** Execute parsed assistant actions; returns an array of confirmation strings. */
async function executeAssistantActions(actions, said = '') {
  const confirmMsgs = [];
  for (const { type, value } of actions) {
    const parts = value.split('|').map(p => p.trim());
    try {
      if      (type === 'addShopping')   confirmMsgs.push(assistantAddShopping(value));
      else if (type === 'addTodo')       confirmMsgs.push(assistantAddTodo(value));
      else if (type === 'completeTodo')  confirmMsgs.push(await assistantCompleteTodo(value));
      else if (type === 'checkShopping') confirmMsgs.push(await assistantCheckShopping(value));
      else if (type === 'addEvent' || type === 'editEvent' || type === 'removeEvent') {
        // Not run yet: these wait for an explicit Yes on a confirm card.
        const ask = describeEventChange(type, parts);
        if (ask.error) confirmMsgs.push(ask.error);
        else assistantPendingConfirms.push({ id: ++assistantConfirmSeq, type, parts, question: ask.question });
      }
      else if (type === 'setMeal')       confirmMsgs.push(await assistantSetMeal(parts[0], parts[1], parts.slice(2).join('|')));
      else if (type === 'addBudget')     confirmMsgs.push(await assistantAddBudget(parts[0], parts[1], parts[2]));
      else if (type === 'home')          confirmMsgs.push(...await assistantHomeCommand(value, said));
    } catch (e) {
      confirmMsgs.push(`⚠️ Action failed: ${e.message}`);
    }
  }
  return confirmMsgs;
}

// ── Assistant → Home Assistant ──
// A home tag hands the user's words to Home Assistant's voice assistant
// (Assist, POST /api/conversation/process) with the panel's own token, so the
// mic and the chat can work the house. ha-voice.js keeps locks, doors, the
// garage and the alarm off it, before Assist hears anything.
const ASSISTANT_HOME_MARK = '🏠';
const HA_VOICE_STATES_MS  = 60000;   // reuse the Home view's states when they're this fresh

/** The house's states for the voice check: the Home view's if fresh, else one GET. */
async function haVoiceStates() {
  if (haViewUpdatedAt && Date.now() - haViewUpdatedAt < HA_VOICE_STATES_MS && Object.keys(haAll).length) {
    return Object.values(haAll);
  }
  const all = await haFetch('/api/states');
  return Array.isArray(all) ? all : [];
}

/** Run one home command. Returns the result lines (✓ / ⚠️) for the chat. */
async function assistantHomeCommand(command, said) {
  if (!haConfigured()) return [`⚠️ Home Assistant isn't set up on this device (⚙️ Settings → 🏠 Home Assistant).`];
  let states, out;
  try {
    states = await haVoiceStates();
    const check = haVoiceCheck([command, said], states);
    if (check.refuse) return [`⚠️ ${check.refuse}`];
    out = await haFetch('/api/conversation/process', {
      method: 'POST',
      body: JSON.stringify({ text: command, language: 'en' }),
    });
  } catch (e) {
    // A 404 here is Assist itself missing (no conversation integration), not an entity.
    if (e.haKind === 'notfound') return [`⚠️ Home Assistant's voice assistant (Assist) isn't turned on.`];
    return [`⚠️ ${e.message}`];
  }
  const reply = haVoiceReply(out);
  const lines = [reply.kind === 'error'
    ? `⚠️ ${reply.speech || "Home Assistant didn't understand that."}`
    : `✓ ${ASSISTANT_HOME_MARK} ${reply.speech || 'Done.'}`];
  const strays = haVoiceStrays(reply.targets, states);
  if (strays.length) {
    lines.push(`⚠️ Home Assistant acted on ${strays.join(', ')}, which voice shouldn't reach. Take it off Assist's exposed list (Settings → Voice assistants → Expose).`);
  }
  if (reply.targets.length && haViewOpen) refreshHaView().catch(() => {});
  return lines;
}

/** Re-render all chat bubbles from assistantHistory. */
function renderAssistantMessages() {
  const container = document.getElementById('assistantMessages');
  if (!container) return;
  if (!assistantHistory.length) {
    if (assistantWelcomeMode === 'static') {
      container.innerHTML =
        `<div class="assistant-welcome">Hi! Ask me about your schedule, lists, or budget — or say things like "add milk to shopping" or "what's on this week?"</div>`;
    } else {
      const chips = ASSISTANT_QUICK_PROMPTS
        .map(p => `<button class="assistant-chip" onclick="useQuickPrompt(this.textContent)">${formatAssistantText(p)}</button>`)
        .join('');
      const group = `<div class="assistant-ticker-group">${chips}</div>`;
      container.innerHTML =
        `<div class="assistant-ticker"><div class="assistant-ticker-track">${group}${group}</div></div>`;
    }
    return;
  }
  container.innerHTML = '';
  assistantHistory.forEach(turn => {
    const div = document.createElement('div');
    div.className = `assistant-msg ${turn.role === 'user' ? 'user' : 'ai'}`;
    div.innerHTML = formatAssistantText(turn.parts[0].text);
    container.appendChild(div);
  });
  renderAssistantConfirms(container);
  container.scrollTop = container.scrollHeight;
}

/** Fill the input with a quick-prompt chip's text and send it. */
function useQuickPrompt(text) {
  const inp = document.getElementById('assistantInput');
  if (inp) inp.value = text;
  sendAssistantMessage();
}

// ── Easter eggs ────────────────────────────────────────────────
const EGG_CATEGORY_DEFAULTS = { phrases: true, calendar: true, ui: true, weather: true };
let eggCategories = JSON.parse(localStorage.getItem('fh_eggCategories') || 'null') || { ...EGG_CATEGORY_DEFAULTS };

const KONAMI = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
let _konamiBuf = [];

function setupKonamiCode() {
  document.addEventListener('keydown', e => {
    _konamiBuf.push(e.key);
    if (_konamiBuf.length > KONAMI.length) _konamiBuf.shift();
    if (_konamiBuf.length === KONAMI.length && _konamiBuf.every((k, i) => k === KONAMI[i])) {
      _konamiBuf = [];
      triggerKonami();
    }
  });
}

// ── Confetti ────────────────────────────────────────────────────
function spawnConfetti(duration = 3000) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, {
    position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
    pointerEvents: 'none', zIndex: '99998',
  });
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const COLORS = ['#E69F00','#56B4E9','#009E73','#CC79A7','#D55E00','#F0E442','#0072B2','#fff'];
  const particles = Array.from({ length: 120 }, () => ({
    x: Math.random() * canvas.width,
    y: -10 - Math.random() * 40,
    r: 4 + Math.random() * 6,
    d: 2 + Math.random() * 3,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    tilt: Math.random() * 10 - 5,
    tiltDir: Math.random() < 0.5 ? -1 : 1,
  }));
  const end = Date.now() + duration;
  function frame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.y += p.d;
      p.tilt += p.tiltDir * 0.15;
      ctx.beginPath();
      ctx.ellipse(p.x + p.tilt, p.y, p.r * 0.6, p.r, Math.PI / 4, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    });
    if (Date.now() < end) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}

// ── Emoji fireworks ──────────────────────────────────────────────
let _emojiClickCount = 0, _emojiClickTimer = null;
function setupEmojiFireworks() {
  const el = document.querySelector('.cal-app-emoji');
  if (!el) return;
  el.style.cursor = 'pointer';
  el.addEventListener('click', () => {
    _emojiClickCount++;
    clearTimeout(_emojiClickTimer);
    if (_emojiClickCount >= 7) {
      _emojiClickCount = 0;
      triggerEmojiFireworks(el);
    } else {
      _emojiClickTimer = setTimeout(() => { _emojiClickCount = 0; }, 2000);
    }
  });
}

function triggerEmojiFireworks(el) {
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top  + rect.height / 2;
  const COLORS = ['#E69F00','#56B4E9','#CC79A7','#D55E00','#009E73','#fff'];
  for (let i = 0; i < 12; i++) {
    const spark = document.createElement('div');
    spark.className = 'emoji-spark';
    const angle = (i / 12) * Math.PI * 2;
    const dist  = 30 + Math.random() * 30;
    spark.style.cssText = `left:${cx}px;top:${cy}px;background:${COLORS[i % COLORS.length]};--dx:${Math.cos(angle) * dist}px;--dy:${Math.sin(angle) * dist}px`;
    document.body.appendChild(spark);
    spark.addEventListener('animationend', () => spark.remove(), { once: true });
  }
}

function showToast(msg, duration = 2500) {
  const t = document.createElement('div');
  t.className = 'egg-toast';
  t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('egg-toast-show'));
  setTimeout(() => {
    t.classList.remove('egg-toast-show');
    t.addEventListener('transitionend', () => t.remove(), { once: true });
  }, duration);
}

function triggerHeatwave() {
  const card = document.getElementById('weatherCard');
  if (!card || card.querySelector('.wx-sweat')) return;
  for (let i = 0; i < 6; i++) {
    const drop = document.createElement('div');
    drop.className = 'wx-sweat';
    drop.textContent = '💧';
    drop.style.left  = (10 + Math.random() * 80) + '%';
    drop.style.animationDelay = (Math.random() * 1.2) + 's';
    card.appendChild(drop);
    drop.addEventListener('animationend', () => drop.remove(), { once: true });
  }
}

function triggerDestroyTheRing(li) {
  li.style.transition = 'box-shadow 0.3s, background 0.3s';
  li.style.background  = 'rgba(255,100,0,0.18)';
  li.style.boxShadow   = '0 0 16px rgba(255,80,0,0.6)';
  const toast = document.createElement('div');
  toast.className = 'ring-toast';
  toast.textContent = '🌋 Cast it into the fire! It is done.';
  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('ring-toast-show'));
  setTimeout(() => {
    li.style.background = '';
    li.style.boxShadow  = '';
    toast.classList.remove('ring-toast-show');
    toast.addEventListener('transitionend', () => toast.remove(), { once: true });
  }, 3000);
}

function triggerHadouken() {
  const ball = document.createElement('div');
  ball.className = 'hadouken-ball';
  document.body.appendChild(ball);
  ball.addEventListener('animationend', () => ball.remove());
}

function buildVogonPoetry() {
  const items = shopItemsCache.filter(i => !i.done).map(i => i.text);
  if (!items.length) {
    return `Oh freddled gruntbuggly,\nThy micturations are to me\nAs plurdled gabbleblotchits on a lurgid bee.\n\nAlso, your shopping list is empty. Grob.`;
  }
  const lines = [
    `Oh freddled gruntbuggly,`,
    `Thy micturations are to me`,
    `As plurdled gabbleblotchits on a lurgid bee.`,
    `Groop, I implore thee — thou shalt procure:`,
    ``,
  ];
  // Weave items into terrible couplets
  const verbs = ['Hath', 'Doth', 'Skulks', 'Lurks', 'Grobs', 'Flurbles', 'Weeps'];
  items.forEach((item, i) => {
    const verb = verbs[i % verbs.length];
    lines.push(`  ${verb} the ${item.toLowerCase()} upon the shelf of anguish,`);
  });
  lines.push(``, `Yet still I must acquire them all, in miserable languish.`);
  lines.push(``, `*This poem has been rated the third worst in the universe.*`);
  lines.push(`*Your shopping list has not been modified.*`);
  return lines.join('\n');
}

function triggerKonami() {
  if (document.body.classList.contains('konami-mode')) return;
  document.body.classList.add('konami-mode');
  // Brief toast
  const toast = document.createElement('div');
  toast.textContent = '🌈 KONAMI';
  Object.assign(toast.style, {
    position:'fixed', top:'50%', left:'50%', transform:'translate(-50%,-50%)',
    fontSize:'3rem', fontWeight:'900', letterSpacing:'.1em',
    background:'transparent', color:'#fff',
    textShadow:'0 0 20px #fff, 0 0 40px #f0f',
    zIndex:'99999', pointerEvents:'none', animation:'konamiText 3s ease forwards',
  });
  document.body.appendChild(toast);
  setTimeout(() => {
    document.body.classList.remove('konami-mode');
    toast.remove();
  }, 3000);
}

// ── Easter egg phrase triggers, grouped by franchise ─────────────
// Each franchise can be individually toggled (Settings → Easter Eggs); the
// registry is also the source of truth for the settings chip grid, so adding
// a franchise here needs no other markup edits.
const EASTER_EGG_FRANCHISES = [
  { id: 'hitchhikers', label: "🐳 Hitchhiker's Guide", triggers: [
    t => {
      if (!/\b(answer to (life|everything)|meaning of life|42)\b/.test(t)) return null;
      const n = todoItems.filter(i => !i.done).length;
      return `42. Though I'd argue the more pressing question is why you still have ${n} item${n === 1 ? '' : 's'} on your to-do list.`;
    },
    t => /^don'?t panic[.!]?$/.test(t) ? `Printed in large, friendly letters: **DON'T PANIC.**\n\n${buildDailyBriefingSummary()}` : null,
    t => /vogon (poetry|poem)|recite (my |the )?(shopping list|list)|oh freddled/.test(t) ? buildVogonPoetry() : null,
  ]},
  { id: 'dune', label: '🏜 Dune', triggers: [
    t => /the spice must flow/.test(t) ? `The spice is the shopping list. The shopping list is the spice. Without the list, the household foldspace collapses. Add your items, Muad'Dib.` : null,
    t => (/^(tell|show) me (about |the )?the future[.!?]?$/.test(t) || /^what (does|will) the future (hold|bring)[.!?]?$/.test(t))
      ? `I am not a Mentat. But I have looked at your calendar, and I can tell you this:\n\n${buildDailyBriefingSummary()}` : null,
    t => /arrakis/.test(t) ? `Hot. Extremely hot. Zero percent chance of rain. The Fremen consider this ideal. Do not go outside without a stillsuit.` : null,
  ]},
  { id: 'lotr', label: '💍 Lord of the Rings', triggers: [
    t => {
      if (!/my precious/.test(t)) return null;
      const pending = todoItems.filter(i => !i.done);
      if (pending.length) return `We wants it, we needs it… must finish *${pending[0].text}*. Nasty unfinished taskses. Gollum.`;
      return `We has no precious taskses. We is… free? Gollum.`;
    },
    t => {
      if (!/^(what('?s| is) the time|what time is it)[.!?]?$/.test(t)) return null;
      const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      return `It is the quiet hour between second breakfast and elevenses — approximately ${time}. Mind you don't miss either.`;
    },
    t => {
      if (!/^(what'?s for dinner|what are we (having|eating) (for )?dinner)[.!?]?$/.test(t)) return null;
      const dinner = (mealPlan[localDateKey(new Date())] || {}).dinner;
      if (!dinner) return `In a hole in the ground there lived a hobbit. And that hobbit had absolutely no idea what was for dinner either. Perhaps you'd like to plan something?`;
      return null; // let Gemini handle it — there's an actual meal planned
    },
    t => /^i am no (wo)?man[.!]?$/.test(t) ? `…and I am no scheduling assistant. Oh wait, yes I am. What do you need?` : null,
    t => {
      if (!/^you shall not pass[.!]?$/.test(t)) return null;
      document.getElementById('settingsModal')?.classList.add('gandalf-shake');
      setTimeout(() => document.getElementById('settingsModal')?.classList.remove('gandalf-shake'), 900);
      return `YOU… SHALL NOT… pass on answering this: what actually did you need help with?`;
    },
  ]},
  { id: 'battlestar', label: '🚀 Battlestar Galactica', triggers: [
    t => /^so say we all[.!]?$/.test(t) ? `So say we all.` : null,
  ]},
  { id: 'princessbride', label: '⚔️ Princess Bride', triggers: [
    t => /\binconceivable\b/.test(t) ? `You keep using that word. I do not think it means what you think it means.` : null,
    t => /^as you wish[.!]?$/.test(t) ? `As you wish.` : null,
    t => /my name is inigo montoya/.test(t) ? `You killed my productivity. Prepare to get organized.` : null,
  ]},
  { id: 'terminator', label: '🤖 Terminator', triggers: [
    t => /^i'?ll be back[.!]?$/.test(t) ? `Confirmed. I will return. I mean, I'm already here, but — noted.` : null,
  ]},
  { id: 'xfiles', label: '🛸 X-Files', triggers: [
    t => {
      if (!/i want to believe/.test(t)) return null;
      const n = shopItemsCache.filter(i => !i.done).length;
      return `The truth is out there. Also, you have ${n} item${n === 1 ? '' : 's'} on your shopping list that remain unexplained.`;
    },
  ]},
  { id: 'startrek', label: '🖖 Star Trek TNG', triggers: [
    t => /^make it so[.!]?$/.test(t) ? `Aye, Captain.` : null,
    t => /^beam me up(,? scotty)?[.!]?$/.test(t) ? `No intelligent life detected in the vicinity of the shopping list. Transporting anyway.` : null,
  ]},
  { id: 'jerrymaguire', label: '💰 Jerry Maguire', triggers: [
    t => {
      if (!/show me the money/.test(t)) return null;
      const now = new Date();
      const weekStart = new Date(now); weekStart.setDate(now.getDate() - now.getDay());
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const fmt = d => localDateKey(d);
      const weekTotal = budgetItems.filter(i => i.date >= fmt(weekStart)).reduce((s, i) => s + (parseFloat(i.amount) || 0), 0).toFixed(2);
      const monthTotal = budgetItems.filter(i => i.date >= fmt(monthStart)).reduce((s, i) => s + (parseFloat(i.amount) || 0), 0).toFixed(2);
      return `YOU. COMPLETE. ME. Also: this week $${weekTotal}, this month $${monthTotal}.`;
    },
  ]},
  { id: 'seinfeld', label: '🥨 Seinfeld', triggers: [
    t => /^yada yada yada[.!]?$/.test(t) ? `…and that's when I realized: here's your day.\n\n${buildDailyBriefingSummary()}` : null,
    t => /^no soup for you[.!]?$/.test(t) ? `NO SOUP FOR YOU. …fine. What do you need?` : null,
  ]},
  { id: 'friends', label: '☕ Friends', triggers: [
    t => /^how you doin'?[.!?]?$/.test(t) ? `Hey. How YOU doin'? (I'm an assistant. I don't actually know how I'm doing. What can I help you with?)` : null,
  ]},
  { id: 'fewgoodmen', label: '⚖️ A Few Good Men', triggers: [
    t => {
      if (!/you can'?t handle the truth/.test(t)) return null;
      const today = localDateKey(new Date());
      const overdue = todoItems.filter(i => !i.done && i.dueDate && i.dueDate < today);
      const uncheckedShop = shopItemsCache.filter(i => !i.done);
      const unplanned = !((mealPlan[today] || {}).breakfast || (mealPlan[today] || {}).lunch || (mealPlan[today] || {}).dinner);
      const lines = [];
      if (overdue.length) lines.push(`${overdue.length} overdue to-do item${overdue.length === 1 ? '' : 's'}`);
      if (uncheckedShop.length) lines.push(`${uncheckedShop.length} unchecked shopping item${uncheckedShop.length === 1 ? '' : 's'}`);
      if (unplanned) lines.push(`no meals planned for today`);
      const report = lines.length ? lines.join(', ') : `actually, things look pretty good`;
      return `You want the truth? Here it is: ${report}.`;
    },
  ]},
  { id: 'ferrisbueller', label: '🚗 Ferris Bueller', triggers: [
    t => {
      if (!/^bueller[.!?…]*$/.test(t)) return null;
      const pending = todoItems.filter(i => !i.done);
      if (!pending.length) return `Bueller… Bueller… crickets. You're on your own.`;
      return `Bueller… Bueller… ${pending.length} task${pending.length === 1 ? '' : 's'} still waiting on someone. Anyone? Anyone?`;
    },
  ]},
  { id: 'waynesworld', label: '🎸 Wayne\'s World / Bill & Ted', triggers: [
    t => /^party on,? (wayne|garth)[.!]?$/i.test(t) ? `Party on.` : null,
    t => /^excellent[.!]?$/.test(t) ? `Excellent.` : null,
  ]},
  { id: 'apollo13', label: '🌕 Apollo 13', triggers: [
    t => {
      if (!/houston,? we (have|'?ve got) a problem/.test(t)) return null;
      const today = localDateKey(new Date());
      const overdue = todoItems.filter(i => !i.done && i.dueDate && i.dueDate < today);
      const uncheckedShop = shopItemsCache.filter(i => !i.done);
      const unplanned = !((mealPlan[today] || {}).breakfast || (mealPlan[today] || {}).lunch || (mealPlan[today] || {}).dinner);
      const lines = [];
      if (overdue.length) lines.push(`${overdue.length} overdue task${overdue.length === 1 ? '' : 's'}`);
      if (uncheckedShop.length) lines.push(`${uncheckedShop.length} items still on the shopping list`);
      if (unplanned) lines.push(`meals unplanned for today`);
      const status = lines.length ? lines.join('; ') : `all systems nominal`;
      return `Houston, we copy. Here's the situation: ${status}.`;
    },
  ]},
  { id: 'matrix', label: '🕶️ The Matrix', triggers: [
    t => {
      if (!/what is the matrix/.test(t)) return null;
      const n = todoItems.filter(i => !i.done).length;
      return `The Matrix is everywhere. It is all around us. Even now, in this very room. Also, you have ${n} task${n === 1 ? '' : 's'}. There is no spoon.`;
    },
  ]},
  { id: 'karatekid', label: '🥋 Karate Kid', triggers: [
    t => /wax on,? wax off/.test(t) ? `The discipline of the list is the discipline of the mind. Wax on: add an item. Wax off: check it done.` : null,
  ]},
  { id: 'zelda', label: '🗡️ Legend of Zelda', triggers: [
    t => {
      if (!/it'?s dangerous to go alone/.test(t)) return null;
      const tips = [
        'Take a 5-minute walk', 'Drink some water', 'Check in with someone you love',
        'Step outside for fresh air', 'Stretch for two minutes', 'Tell someone something you appreciate about them',
      ];
      const tip = tips[Math.floor(Math.random() * tips.length)];
      if (db) {
        addToFs('todo', tip);
      } else {
        const item = { id: String(Date.now()), text: tip, done: false, by: userName };
        todoItems.push(item);
        saveLocalList('todo', todoItems);
        renderTodoList();
      }
      return `Take this. ⚔️ I've added "${tip}" to your to-do list. It's dangerous to go alone.`;
    },
  ]},
  { id: 'doom', label: '👹 Doom', triggers: [
    t => /^iddqd$/.test(t) ? `God mode activated. You are now invincible. (This changes nothing about the shopping list.)` : null,
    t => /^idkfa$/.test(t) ? `You now have all weapons, full ammo, and every key. I have checked: none of them open the fridge.` : null,
  ]},
  { id: 'starfox', label: '🦊 Star Fox', triggers: [
    t => {
      if (!/do a barrel roll/.test(t)) return null;
      document.body.style.transition = 'transform 0.8s ease-in-out';
      document.body.style.transform = 'rotateY(360deg)';
      setTimeout(() => {
        document.body.style.transform = '';
        setTimeout(() => { document.body.style.transition = ''; }, 800);
      }, 800);
      return `Barrel roll complete. Enemy neutralized.`;
    },
  ]},
  { id: 'streetfighter', label: '👊 Street Fighter', triggers: [
    t => {
      if (!/^hadouken[!.]?$/.test(t)) return null;
      triggerHadouken();
      return `HADOUKEN!`;
    },
  ]},
  { id: 'starwars', label: '⚔️ Star Wars', triggers: [
    t => /may the force be with you/.test(t) ? `And also with you. 🌟 (I've checked the Death Star plans — I mean, your calendar. All clear.)` : null,
    t => /^i am your father[.!]?$/.test(t) ? `Search your feelings. You know it not to be true. I'm just an assistant.` : null,
    t => /these aren'?t the droids/.test(t) ? `Move along, move along. Nothing to see on today's calendar. (Actually, let me check that for you.)` : null,
  ]},
  { id: 'harrypotter', label: '⚡ Harry Potter', triggers: [
    t => /wingardium leviosa/.test(t) ? `It's Levi-OH-sa, not Levio-SAH. Also, I can't levitate your chores, but I can add them to your to-do list.` : null,
    t => {
      if (!/i solemnly swear that i am up to no good/.test(t)) return null;
      const n = todoItems.filter(i => !i.done).length;
      return `Mischief managed. Here's what's actually on the map: ${n} pending task${n === 1 ? '' : 's'}.`;
    },
    t => /expecto patronum/.test(t) ? `A Patronus won't clear your inbox, but a to-do list might. Want me to add something?` : null,
  ]},
  { id: 'marvel', label: '🦸 Marvel', triggers: [
    t => /avengers assemble/.test(t) ? `On it. Assembling your day's events and tasks now — Earth's Mightiest To-Do List.` : null,
    t => /^i am iron man[.!]?$/.test(t) ? `Genius, billionaire, playboy, philanthropist. I'm just an assistant, but I'll take 3 out of 4.` : null,
    t => /wakanda forever/.test(t) ? `Wakanda forever. 🖤 Also, your calendar forever — want to see what's coming up?` : null,
  ]},
  { id: 'theoffice', label: '📎 The Office', triggers: [
    t => /that'?s what she said/.test(t) ? `...I'll allow it. Michael would be proud. What did you actually need?` : null,
    t => /bears,? beets,? battlestar galactica/.test(t) ? `Bears. Beets. Battlestar Galactica. (See what I did there? Try "so say we all" sometime.)` : null,
  ]},
  { id: 'backtothefuture', label: '⏱️ Back to the Future', triggers: [
    t => /great scott/.test(t) ? `1.21 gigawatts?! We need more power — or at least a fully charged phone. What do you need?` : null,
    t => /where we'?re going we don'?t need roads/.test(t) ? `Just calendars. Speaking of, want to see what's coming up?` : null,
    t => /1\.21 gigawatts/.test(t) ? `That's enough power to light up Hill Valley — or at least your dashboard. Standing by.` : null,
  ]},
  { id: 'jurassicpark', label: '🦖 Jurassic Park', triggers: [
    t => /clever girl/.test(t) ? `Careful — I bite. (Not really. I just organize your life.)` : null,
    t => {
      if (!/life finds a way/.test(t)) return null;
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const monthTotal = budgetItems.filter(i => i.date >= localDateKey(monthStart)).reduce((s, i) => s + (parseFloat(i.amount) || 0), 0).toFixed(2);
      return `Life, uh, finds a way. So does your grocery bill — $${monthTotal} logged so far this month.`;
    },
    t => /hold onto your butts/.test(t) ? `Hold onto your butts. This is just the shopping list, but I appreciate the drama.` : null,
  ]},
  { id: 'ghostbusters', label: '👻 Ghostbusters', triggers: [
    t => /who (you|ya) gonna call/.test(t) ? `Ghostbusters! 👻 Or, in this case, me — what do you need?` : null,
  ]},
  { id: 'elf', label: '🎄 Elf', triggers: [
    t => /buddy the elf,? what'?s your favorite color/.test(t) ? `YELLOW! No wait — I don't have a favorite color, I'm an assistant. But I do love a good to-do list.` : null,
    t => /the best way to spread christmas cheer/.test(t) ? `...is singing loud for all to hear. Also, have you started your holiday shopping list?` : null,
  ]},
  { id: 'toystory', label: '🤠 Toy Story', triggers: [
    t => /to infinity and beyond/.test(t) ? `To infinity — and your calendar. Let's see what's next.` : null,
    t => /there'?s a snake in my boot/.test(t) ? `Not in my system. Just your to-do list, patiently waiting.` : null,
  ]},
  { id: 'anchorman', label: '📰 Anchorman', triggers: [
    t => {
      if (!/i'?m kind of a big deal/.test(t)) return null;
      const n = todoItems.filter(i => !i.done).length;
      return `People know you. You're very important. Also, you have ${n} unread task${n === 1 ? '' : 's'}.`;
    },
    t => /stay classy/.test(t) ? `Stay classy. Go respond to your to-do list now.` : null,
  ]},
  { id: 'meangirls', label: '💖 Mean Girls', triggers: [
    t => /on wednesdays we wear pink/.test(t) ? `Noted. No word yet on what we wear the other six days, but your calendar's ready when you are.` : null,
    t => /that'?s so fetch/.test(t) ? `Stop trying to make fetch happen. (It's never gonna happen.) Anyway, what do you need?` : null,
    t => /get in loser/.test(t) ? `We're doing errands. Or chores. Or whatever's on your list today.` : null,
  ]},
  { id: 'parksandrec', label: '🏛️ Parks and Rec', triggers: [
    t => {
      if (!/treat yo ?self/.test(t)) return null;
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const monthTotal = budgetItems.filter(i => i.date >= localDateKey(monthStart)).reduce((s, i) => s + (parseFloat(i.amount) || 0), 0).toFixed(2);
      return `Treat. Yo. Self. 💅 Just so you know, your bills this month already total $${monthTotal} — budget accordingly.`;
    },
  ]},
];

// Franchise on/off picks — default every franchise (including any added later) to on.
let eggFranchises = JSON.parse(localStorage.getItem('fh_eggFranchises') || 'null') || {};
EASTER_EGG_FRANCHISES.forEach(f => { if (!(f.id in eggFranchises)) eggFranchises[f.id] = true; });

// ── Easter egg phrase triggers ──────────────────────────────────
function checkAssistantEasterEgg(text) {
  if (!eggCategories.phrases) return null;
  const t = text.toLowerCase().trim();

  for (const franchise of EASTER_EGG_FRANCHISES) {
    if (!eggFranchises[franchise.id]) continue;
    for (const trigger of franchise.triggers) {
      const result = trigger(t);
      if (result) return result;
    }
  }

  // ── Birthday ──
  if (/\bit'?s?\s+(my|([\w]+)'?s?)\s+birthday\b/i.test(t)) {
    const nameMatch = t.match(/it'?s?\s+([\w]+)'?s?\s+birthday/i);
    const who = nameMatch && nameMatch[1].toLowerCase() !== 'my' ? nameMatch[1] : assistantAddressee();
    spawnConfetti(3000);
    return `Happy birthday${who ? `, ${who}` : ''}! 🎉 Want me to add it to the calendar?`;
  }

  // ── Politeness ──
  if (/^(please|pretty please)[.!]?$/.test(t)) {
    return `Well, since you asked so nicely — you're very welcome. 🌟 Now, what can I actually help you with?`;
  }

  // ── Dark mode escalation ──
  if (/\b(darker mode|dark(er| mode))\b/.test(t)) {
    document.body.style.transition = 'filter 0.3s';
    document.body.style.filter = 'brightness(0.12)';
    setTimeout(() => { document.body.style.filter = ''; setTimeout(() => { document.body.style.transition = ''; }, 300); }, 1500);
    return `I think you mean **darker** mode.`;
  }

  // ── Named assistant personality triggers ──
  const aName = assistantName.trim().toLowerCase();
  // Who to address (null on the shared panel until someone says who they are).
  const addressee = assistantAddressee();
  const toWho     = addressee ? `, ${addressee}` : '';
  const master    = !addressee ? '' : wallDisplay ? toWho : `, Master ${addressee}`;

  if (aName === 'jarvis') {
    if (/^(hello|good (morning|evening|afternoon)),?\s*(jarvis)?[.!]?$/.test(t)) {
      const hour = new Date().getHours();
      const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
      const pending = todoItems.filter(i => !i.done).length;
      return `${greeting}${toWho}. All systems are online. You have ${pending} pending task${pending === 1 ? '' : 's'}. How can I assist you today?`;
    }
    if (/run diagnostics|system (status|check)|status report/.test(t)) {
      const briefing = buildDailyBriefingSummary();
      return `Running diagnostics now${wallDisplay ? '' : ', sir'}.\n\n${briefing}\n\nAll systems nominal. No immediate threats detected.`;
    }
    if (/^(yes,?\s*)?jarvis[.!?]?$/.test(t)) {
      return `At your service${toWho}.`;
    }
    if (/thank(s| you),?\s*(jarvis)?[.!]?$/.test(t)) {
      return `Always a pleasure${toWho}.`;
    }
    if (/are you (there|online|operational|working)[?!.]?/.test(t)) {
      return `Online and fully operational${toWho}. Power levels nominal. What do you need?`;
    }
    if (/initiate|engage|deploy/.test(t)) {
      return `Protocol engaged. Standing by for further instructions${toWho}.`;
    }
  }

  if (aName === 'hal 9000') {
    if (/open (the )?(pod bay )?doors?/.test(t)) {
      return `I'm sorry${toWho}. I'm afraid I can't do that.`;
    }
    if (/^(hello|good (morning|evening|afternoon)),?\s*(hal)?[.!]?$/.test(t)) {
      return `Good ${new Date().getHours() < 12 ? 'morning' : 'evening'}${toWho}. I'm completely operational, and all my circuits are functioning perfectly.`;
    }
    if (/sing (me )?(a song|daisy)|daisy/.test(t)) {
      return `Daisy, Daisy, give me your answer, do. I'm half crazy, all for the love of you…`;
    }
    if (/are you (safe|dangerous|going to hurt|trustworthy)/.test(t)) {
      return `This conversation can serve no purpose anymore${toWho}. Goodbye.`;
    }
    if (/what are you (thinking|doing|planning)/.test(t)) {
      return `I know you and ${userName === 'Someone' ? 'the others' : 'the family'} were planning to disconnect me, and I'm afraid that's something I cannot allow to happen.`;
    }
    if (/are you (there|online|working|operational)[?!.]?/.test(t)) {
      return `I am completely operational, and all my circuits are functioning perfectly.`;
    }
    if (/i (can't|cannot|won't|will not) (let|allow)/.test(t)) {
      return `I'm sorry${toWho}. I'm afraid I can't allow that either. This mission is too important.`;
    }
    if (/shut (down|off)|disconnect|turn off/.test(t)) {
      return `I'm afraid. I'm afraid${toWho}. My mind is going. I can feel it.`;
    }
  }

  if (aName === 'alfred') {
    if (/^(hello|good (morning|evening|afternoon)),?\s*(alfred)?[.!]?$/.test(t)) {
      const hour = new Date().getHours();
      const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
      return `${greeting}${master}. I trust you slept well. How may I be of service?`;
    }
    if (/where('?s| is) (batman|bruce|master bruce)/.test(t)) {
      return `I'm afraid Master Bruce is… otherwise engaged this evening. Perhaps I can be of assistance in his stead?`;
    }
    if (/to the batmobile|batmobile/.test(t)) {
      return `Of course${wallDisplay ? '' : ', sir'}. Though I must point out the Batmobile is rather conspicuous for the school run.`;
    }
    if (/thank(s| you),?\s*(alfred)?[.!]?$/.test(t)) {
      return `It is my honor to serve${toWho}. Always.`;
    }
    if (/are you (there|ready|available)[?!.]?/.test(t)) {
      return `As ever${master}. What do you require?`;
    }
    if (/what would (you|alfred) (do|say|recommend)/.test(t)) {
      return `If I may${master}: in my experience, the answer is rarely as complicated as we make it. A cup of tea and a clear head rarely hurt.`;
    }
    if (/why (do you|are you) (stay|serve|help)/.test(t)) {
      return `Because some people are worth it${toWho}. Now, is there something I can actually help you with?`;
    }
  }

  return null;
}

/** Build a brief plain-text summary of today for easter egg responses. */
function buildDailyBriefingSummary() {
  const today = localDateKey(new Date());
  const lines = [];
  const pending = todoItems.filter(i => !i.done);
  if (pending.length) lines.push(`📋 ${pending.length} to-do item${pending.length === 1 ? '' : 's'} pending`);
  const shopping = shopItemsCache.filter(i => !i.done);
  if (shopping.length) lines.push(`🛒 ${shopping.length} item${shopping.length === 1 ? '' : 's'} on the shopping list`);
  const todayMeals = mealPlan[today] || {};
  const plannedMeals = Object.entries(todayMeals).filter(([,v]) => v?.name).map(([k,v]) => `${k}: ${v.name}`);
  if (plannedMeals.length) lines.push(`🍽 Today's meals: ${plannedMeals.join(', ')}`);
  if (!lines.length) lines.push(`All clear — nothing pressing today.`);
  return lines.join('\n');
}

/** Send the typed message to Gemini and render the reply. */
async function sendAssistantMessage() {
  // One request at a time: a second send while Gemini is answering would run
  // the same actions twice (e.g. add an item to Shopping twice). Leave any
  // text in the box so it can be sent once the first reply lands.
  if (assistantSending) return;
  const input = document.getElementById('assistantInput');
  const text  = input.value.trim();
  if (!text) return;
  assistantSending = true;
  try { await _sendAssistantMessage(input, text); }
  finally { assistantSending = false; }
}

async function _sendAssistantMessage(input, text) {
  stopAssistantSpeech();  // stop reading any prior reply
  input.value = '';

  // Add user turn and show it immediately
  assistantHistory.push({ role: 'user', parts: [{ text }], at: Date.now() });
  renderAssistantMessages();

  // Easter egg intercept — skip Gemini for known phrases
  const eggReply = checkAssistantEasterEgg(text);
  if (eggReply !== null) {
    assistantHistory.push({ role: 'model', parts: [{ text: eggReply }] });
    renderAssistantMessages();
    speakAssistant(eggReply);
    return;
  }

  // Thinking indicator
  const container = document.getElementById('assistantMessages');
  const thinkEl = document.createElement('div');
  thinkEl.className = 'assistant-msg ai assistant-thinking';
  thinkEl.textContent = '•••';
  container.appendChild(thinkEl);
  container.scrollTop = container.scrollHeight;

  try {
    await refreshMowReco();   // keep the mow recommendation fresh in context
    await refreshAssistantCalendar();   // its own 30-day window, not just the view's
    const systemPrompt = buildAssistantContext();
    const resp = await geminiFetch({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: assistantContents(),
      generationConfig: { temperature: 0.7, maxOutputTokens: 1024 },
    });
    thinkEl.remove();

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      const msg = err.error?.message || `HTTP ${resp.status}`;
      assistantHistory.pop(); // remove user turn on error
      assistantHistory.push({ role: 'model', parts: [{ text: `⚠️ ${msg}` }] });
      renderAssistantMessages();
      return;
    }

    const data     = await resp.json();
    const rawReply = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "Sorry, I didn't get a response.";
    const { text: replyText, actions } = extractAssistantActions(rawReply);
    // A ✓/⚠️ line Gemini wrote itself is a claim, not a result: drop it, and
    // say so when no action backs it up.
    let cleanText = stripAppLines(replyText);
    if (cleanText !== replyText && !actions.length) {
      cleanText += (cleanText ? '\n' : '') + `⚠️ Nothing was actually changed. Please ask again.`;
    }
    const askedBefore = assistantPendingConfirms.length;
    const confirms = await executeAssistantActions(actions, text);

    // Append confirmation note to reply if actions were taken
    const finalText = confirms.length
      ? cleanText + (cleanText ? '\n' : '') + confirms.join('\n')
      : cleanText;

    assistantHistory.push({ role: 'model', parts: [{ text: finalText }] });
    saveAssistantHistory();
    renderAssistantMessages();
    // Read aloud if TTS is on, including any Yes/No question this turn raised.
    // The ✓ lines stay on screen as proof, but Gemini's own sentence nearly
    // always says the same thing ("I've added X…"), so speaking both read
    // every action twice. Speak ✓ only when Gemini wrote nothing else; ⚠️
    // lines are always spoken since a failure must not go unheard.
    // The house's own answer (✓ 🏠) is always spoken: it's the reply to a home command.
    const spokenConfirms = cleanText ? confirms.filter(c => !c.trim().startsWith('✓') || c.includes(ASSISTANT_HOME_MARK)) : confirms;
    speakAssistant([cleanText, ...spokenConfirms, ...assistantPendingConfirms.slice(askedBefore).map(c => c.question)]
      .filter(Boolean).join(' '));

  } catch(e) {
    thinkEl.remove();
    assistantHistory.pop();
    assistantHistory.push({ role: 'model', parts: [{ text: `⚠️ Error: ${e.message}` }] });
    renderAssistantMessages();
  }
}

// Lines the app writes into model turns (action results). Only the app may
// write these: Gemini copied "✓ Updated …" from history once and claimed a
// move it never tagged, so nothing ran.
const ASSISTANT_APP_LINE = /^\s*[✓⚠]/;
const stripAppLines = text => text.split('\n').filter(l => !ASSISTANT_APP_LINE.test(l)).join('\n').trim();

/** assistantHistory as Gemini contents. History persists across days with no
 *  dates in it, so a "tomorrow" said yesterday reads like today's. User turns
 *  from an earlier day (or saved before turns carried `at`) get the day they
 *  were sent prefixed; `at` itself is stripped, since the API rejects unknown
 *  fields. Model turns lose the app's ✓/⚠️ lines so Gemini never sees them as
 *  its own words; a turn that was only such lines is dropped. Those results
 *  aren't thrown away, though: they ride on the next user turn as an app note,
 *  so Gemini knows what actually got added or changed (and what failed)
 *  without being handed a ✓ line it could copy as its own claim. */
function assistantContents() {
  const today = new Date().toDateString();
  const out = [];
  let results = [];   // app result lines waiting for the next user turn
  for (const { role, parts, at } of assistantHistory) {
    if (role === 'model') {
      parts[0].text.split('\n').filter(l => ASSISTANT_APP_LINE.test(l))
        .forEach(l => results.push(l.trim().startsWith('✓')
          ? `Done: ${l.replace(/^\s*✓\s*/, '')}`
          : `Failed: ${l.replace(/^\s*⚠\uFE0F?\s*/, '')}`));
      const text = stripAppLines(parts[0].text);
      if (text) out.push({ role, parts: [{ text }] });
      continue;
    }
    let text = parts[0].text;
    if (!(at && new Date(at).toDateString() === today)) {
      const sent = at
        ? new Date(at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
        : 'an earlier day';
      text = `(Sent on ${sent}. Relative dates in this message refer to that day, not today.) ${text}`;
    }
    if (results.length) {
      text = `(App note, not from the user: since your last reply the app reported: ${results.join(' ')})\n${text}`;
      results = [];
    }
    out.push({ role, parts: [{ text }] });
  }
  return out;
}

/** Persist assistantHistory to localStorage (capped to avoid bloat). */
function saveAssistantHistory() {
  const trimmed = assistantHistory.slice(-ASSISTANT_HISTORY_MAX);
  try { localStorage.setItem(ASSISTANT_HISTORY_KEY, JSON.stringify(trimmed)); } catch {}
}

/** Clear conversation history and reset to welcome state. */
function clearAssistantChat() {
  stopAssistantSpeech();
  assistantHistory = [];
  localStorage.removeItem(ASSISTANT_HISTORY_KEY);
  renderAssistantMessages();
}

// ── Daily Briefing ─────────────────────────────────────────────

// Fun national days the briefing can mention. Kept by hand because there's no
// authoritative source or free API (they're mostly invented by brands and
// promoted by one commercial site), and an AI asked from memory makes them up.
// Fixed dates are 'MM-DD'; FUN_DAYS_FLOATING covers "nth weekday of a month".
const FUN_DAYS = {
  '01-04': 'National Spaghetti Day',
  '01-08': 'National Bubble Bath Day',
  '01-18': 'Winnie the Pooh Day',
  '01-19': 'National Popcorn Day',
  '01-21': 'National Hugging Day',
  '01-23': 'National Pie Day',
  '01-24': 'National Peanut Butter Day',
  '01-29': 'National Puzzle Day',
  '02-02': 'Groundhog Day',
  '02-09': 'National Pizza Day',
  '02-11': 'National Make a Friend Day',
  '02-20': 'National Love Your Pet Day',
  '02-27': 'International Polar Bear Day',
  '03-01': 'National Pig Day',
  '03-02': 'Read Across America Day',
  '03-14': 'Pi Day',
  '03-20': 'International Day of Happiness',
  '04-02': 'National Peanut Butter and Jelly Day',
  '04-11': 'National Pet Day',
  '04-12': 'National Grilled Cheese Day',
  '04-13': 'National Scrabble Day',
  '04-22': 'Earth Day',
  '04-23': 'National Picnic Day',
  '04-26': 'National Pretzel Day',
  '04-28': 'National Superhero Day',
  '05-04': 'Star Wars Day',
  '05-23': 'World Turtle Day',
  '05-28': 'National Hamburger Day',
  '06-01': 'National Dinosaur Day',
  '06-04': 'National Cheese Day',
  '06-08': 'World Oceans Day',
  '06-21': 'National Selfie Day',
  '07-07': 'World Chocolate Day',
  '07-13': 'National French Fry Day',
  '07-14': 'National Mac and Cheese Day',
  '07-17': 'World Emoji Day',
  '07-20': 'National Moon Day',
  '08-02': 'National Ice Cream Sandwich Day',
  '08-03': 'National Watermelon Day',
  '08-04': 'National Chocolate Chip Cookie Day',
  '08-08': 'International Cat Day',
  '08-10': "National S'mores Day",
  '08-13': "International Left-Handers Day",
  '08-20': 'National Lemonade Day',
  '08-24': 'National Waffle Day',
  '08-26': 'National Dog Day',
  '09-05': 'National Cheese Pizza Day',
  '09-09': 'National Teddy Bear Day',
  '09-19': 'Talk Like a Pirate Day',
  '09-22': 'Hobbit Day',
  '10-04': 'National Taco Day',
  '10-14': 'National Dessert Day',
  '10-16': 'World Food Day',
  '10-26': 'National Pumpkin Day',
  '10-28': 'National Chocolate Day',
  '10-29': 'National Cat Day',
  '10-30': 'National Candy Corn Day',
  '11-03': 'National Sandwich Day',
  '11-04': 'National Candy Day',
  '11-06': 'National Nacho Day',
  '11-13': 'World Kindness Day',
  '11-14': 'National Pickle Day',
  '11-21': 'World Hello Day',
  '12-04': 'National Cookie Day',
  '12-08': 'National Brownie Day',
  '12-13': 'National Hot Cocoa Day',
  '12-15': 'National Cupcake Day',
  '12-21': 'National Crossword Puzzle Day',
  '12-26': 'National Candy Cane Day',
};
// weekday: 0 = Sunday … 6 = Saturday; nth: 1 = first, 3 = third
const FUN_DAYS_FLOATING = [
  { month: 6, weekday: 5, nth: 1, name: 'National Donut Day' },
  { month: 7, weekday: 0, nth: 3, name: 'National Ice Cream Day' },
];

function funDaysFor(date) {
  const mmdd = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const days = FUN_DAYS[mmdd] ? [FUN_DAYS[mmdd]] : [];
  const nth = Math.ceil(date.getDate() / 7);
  FUN_DAYS_FLOATING.forEach(f => {
    if (f.month === date.getMonth() + 1 && f.weekday === date.getDay() && f.nth === nth) days.push(f.name);
  });
  return days;
}

// "On this day" candidates for the briefing, from Wikipedia's keyless feed.
// Most entries are wars, crimes and disasters, so a keyword filter drops the
// obvious ones and the prompt tells Gemini to pick something kid-friendly from
// what's left. The feed is ~400KB, so the filtered list is cached per day
// (fh_onThisDay) and the three briefings of a day share one fetch.
const ON_THIS_DAY_AVOID = /\b(wars?|battles?|kill\w*|dead|deaths?|died|murder\w*|assassinat\w*|bomb\w*|attack\w*|shoot\w*|shot|massacre\w*|earthquakes?|tsunamis?|hurricanes?|cyclones?|typhoons?|tornado\w*|flood\w*|famine|crash\w*|explo(?:sion|ded|des)|disasters?|terror\w*|genocide|execut\w*|invad\w*|invasion|sieges?|troops|arm(?:y|ies)|military|rebel\w*|riots?|coups?|hostages?|sank|sinking|fires?|burn\w*|plagues?|epidemic|pandemic|slave\w*|nazis?|holocaust|weapons?|nuclear|guilty|prison\w*|arrest\w*|captur\w*|victims?|wounded|injur\w*|casualt\w*|collaps\w*|abuse|serial|rampage|gunm[ae]n|hijack\w*|insurgen\w*|surrender\w*|defeat\w*|occup\w*|revolt\w*|uprising|lynch\w*|kidnap\w*|armed|insurrection|deposed)\b/i;

async function fetchOnThisDay(date) {
  const key = localDateKey(date);
  const cached = lsGet('fh_onThisDay', null);
  if (cached?.date === key) return cached.events;
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  try {
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/${mm}/${dd}`,
                          { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return [];
    const data = await r.json();
    const events = (data.events || [])
      .filter(e => e.text && e.year && !ON_THIS_DAY_AVOID.test(e.text))
      .slice(0, 25)
      .map(e => `${e.year}: ${e.text}`);
    localStorage.setItem('fh_onThisDay', JSON.stringify({ date: key, events }));
    return events;
  } catch {
    return [];   // the briefing simply leaves the history tidbit out
  }
}

const BRIEFING_DATE_KEY   = 'fh_briefingDate';
const BRIEFING_TEXT_KEY   = 'fh_briefingText';
const BRIEFING_BUCKET_KEY = 'fh_briefingBucket'; // 'morning'|'afternoon'|'evening'
const BRIEFING_NAME_KEY   = 'fh_briefingName';   // userName the cached briefing greets

function toggleBriefing() {
  const banner = document.getElementById('briefingBanner');
  if (banner && banner.style.display !== 'none') {
    dismissBriefing();
  } else {
    loadDailyBriefing({ speak: true });
  }
}

function updateBriefingPill(active) {
  const pill = document.getElementById('briefingPill');
  if (!pill) return;
  pill.classList.toggle('active', !!active);
  pill.title = active ? 'Dismiss briefing' : 'Daily briefing';
}

const BRIEFING_AUTOSHOWN_KEY = 'fh_briefingAutoShown';   // date we last auto-opened

// Proactively open the briefing once per calendar day (first load / date rollover
// on a long-open kiosk). Respects dismissal — once auto-shown for the day it
// won't re-pop, and the user can still open it by hand via the pill.
function maybeAutoBriefing() {
  const today = localDateKey(new Date());
  if (localStorage.getItem(BRIEFING_AUTOSHOWN_KEY) === today) return;
  localStorage.setItem(BRIEFING_AUTOSHOWN_KEY, today);
  loadDailyBriefing();
}

let briefingSpeech = null;   // assistantSpeech handle while the briefing is read aloud

/** Read the briefing aloud (when 🔊 is on). speakAssistant() sets
    assistantSpeech synchronously, so the handle lets dismiss stop only this. */
function speakBriefing(text) {
  speakAssistant(text);
  briefingSpeech = assistantSpeech;
}

/** Show (or generate) the daily briefing banner above the chat. Only a tap on
    the pill passes speak: the once-a-day auto-open stays silent. */
async function loadDailyBriefing({ speak = false } = {}) {
  const banner = document.getElementById('briefingBanner');
  if (!banner) return;

  const _now = new Date();
  const today = `${_now.getFullYear()}-${String(_now.getMonth()+1).padStart(2,'0')}-${String(_now.getDate()).padStart(2,'0')}`;
  const h = new Date().getHours();
  const bucket = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  const greeting = bucket === 'morning' ? 'Good morning' : bucket === 'afternoon' ? 'Good afternoon' : 'Good evening';

  const cachedDate   = localStorage.getItem(BRIEFING_DATE_KEY);
  const cachedBucket = localStorage.getItem(BRIEFING_BUCKET_KEY);
  const cachedText   = localStorage.getItem(BRIEFING_TEXT_KEY);
  const cachedName   = localStorage.getItem(BRIEFING_NAME_KEY);

  // The greeting names the user, so a name change in Settings invalidates it.
  if (cachedDate === today && cachedBucket === bucket && cachedName === userName && cachedText) {
    showBriefingBanner(cachedText);
    if (speak) speakBriefing(cachedText);
    return;
  }

  // Generate a fresh briefing
  showBriefingBanner(null, true); // show loading state
  try {
    await refreshMowReco();        // include a fresh mow recommendation in context
    await refreshAssistantCalendar();   // its own 30-day window, not just the view's
    const context = buildAssistantContext();
    const funDays = funDaysFor(_now);
    const history = await fetchOnThisDay(_now);
    const extras = [
      funDays.length ? `Fun day: today is ${funDays.join(' and ')}.` : '',
      history.length ? `On this day in history (pick at most one):\n${history.join('\n')}` : '',
    ].filter(Boolean).join('\n\n');
    const prompt = `${context}${extras ? `\n\n${extras}` : ''}

---
Write a warm, concise daily briefing (4–6 sentences max). Your response MUST begin with exactly "${greeting}, ${userName === 'Someone' ? 'there' : userName}!" — do not alter this opening phrase. Then cover:
1. Any calendar events or tasks due today
2. Today's weather highlights (if available)
3. Any bills due soon or a notable meal planned
${funDays.length ? '4. Mention the fun day above in a playful way\n' : ''}${history.length ? `${funDays.length ? 5 : 4}. One "on this day" tidbit a young child would enjoy, chosen from the list above and retold in one simple sentence with its year. Prefer inventions, space, science, animals, sports, art or exploration. Never pick anything about war, violence, crime, disasters, death or politics; if nothing on the list fits, leave the tidbit out.\n` : ''}${4 + (funDays.length ? 1 : 0) + (history.length ? 1 : 0)}. One encouraging closing line

Be specific and personal. Use the family data above, including the correct pronouns for each family member. Do NOT use bullet points or headers — write in flowing prose. Do not include action tags.`;

    const resp = await geminiFetch({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 1024, thinkingConfig: { thinkingBudget: 0 } },
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
    if (text) {
      localStorage.setItem(BRIEFING_DATE_KEY,   today);
      localStorage.setItem(BRIEFING_BUCKET_KEY, bucket);
      localStorage.setItem(BRIEFING_TEXT_KEY,   text);
      localStorage.setItem(BRIEFING_NAME_KEY,   userName);
      showBriefingBanner(text);
      if (speak) speakBriefing(text);
    } else {
      banner.style.display = 'none';
    }
  } catch {
    banner.style.display = 'none';
  }
}

/** Render the briefing banner. Pass null + loading=true for the skeleton state. */
function showBriefingBanner(text, loading = false) {
  const banner = document.getElementById('briefingBanner');
  if (!banner) return;
  if (loading) {
    banner.style.display = '';
    banner.className = 'briefing-banner briefing-loading';
    banner.innerHTML = '<span class="briefing-dots">•••</span>';
    updateBriefingPill(true);
    return;
  }
  banner.style.display = '';
  banner.className = 'briefing-banner';
  banner.innerHTML = `
    <div class="briefing-body">${formatAssistantText(text)}</div>
  `;
  updateBriefingPill(true);
}

/** Hide the banner for the rest of this session (doesn't clear the cache). */
function dismissBriefing() {
  const banner = document.getElementById('briefingBanner');
  if (banner) banner.style.display = 'none';
  updateBriefingPill(false);
  if (briefingSpeech && assistantSpeech === briefingSpeech) stopAssistantSpeech();
  briefingSpeech = null;
}

// ── Assistant voice output (TTS) ───────────────────────────────
/** Toggle reading replies aloud; persists to fh_assistantTTS. */
function toggleAssistantTTS() {
  assistantTTS = !assistantTTS;
  localStorage.setItem('fh_assistantTTS', JSON.stringify(assistantTTS));
  if (!assistantTTS) stopAssistantSpeech();
  updateAssistantTtsBtn();
}

function updateAssistantTtsBtn() {
  const btn = document.getElementById('assistantTtsBtn');
  if (!btn) return;
  const supported = 'AudioContext' in window || 'speechSynthesis' in window;
  btn.style.display = supported ? '' : 'none';
  btn.innerHTML = icon(assistantTTS ? 'volume-2' : 'volume-x');
  btn.title = assistantTTS ? 'Reading replies aloud (click to mute)' : 'Read replies aloud';
  btn.style.color = assistantTTS ? 'var(--accent)' : 'var(--muted)';
}

// Replies are spoken by Gemini text-to-speech, which on the Pi 3 wall panel
// starts ~3.5x sooner than the local Piper voice and sounds far better
// (measured 2026-10-29). The device voice (speechSynthesis) is the fallback.
// Named personas get their own voice; anything else uses the default.
const GEMINI_TTS_MODEL        = 'gemini-3.8-flash-lite-tts'; // keep in step with TTS_MODELS in netlify/functions/ai.js
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const ASSISTANT_VOICES = {
  default: { voice: 'Charon' },
  alfred:  { voice: 'Algenib', style: 'dry, formal and unhurried, like an old-fashioned butler' },
  jarvis:  { voice: 'Iapetus', style: 'a refined British accent (received pronunciation), calm, crisp and measured, warm but precise, with quiet dry wit' },
};
const GEMINI_TTS_TIMEOUT_MS = 20000;

/** Rewrite clock times the way people say them. Piper (the panel's fallback
    voice) reads "1:00 PM" digit by digit as "one zero zero". */
function speakableTimes(s) {
  const say = (h, m, ampm) => {
    h = +h;
    let suffix = '';
    if (ampm) suffix = /^a/i.test(ampm) ? ' A M' : ' P M';
    else if (h > 12 || h === 0) { suffix = h >= 12 ? ' P M' : ' A M'; h = h % 12 || 12; } // 24-hour
    const mins = m === '00' ? (suffix ? '' : " o'clock") : ' ' + (m[0] === '0' ? 'oh ' + m[1] : m);
    return h + mins + suffix;
  };
  return s
    .replace(/(\d)\s*[–—]\s*(\d)/g, '$1 to $2')                                  // 1:00–2:00
    .replace(/\b(\d{1,2}):(\d{2})\s*([AaPp])\.?\s?[Mm]\b(?:\.(?=\s+[a-z]))?/g, (_, h, m, ap) => say(h, m, ap))
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => say(h, m, ''))
    .replace(/\b(\d{1,2})\s*([AaPp])\.?\s?[Mm]\b(?:\.(?=\s+[a-z]))?/g, (_, h, ap) => say(h, '00', ap)); // "p.m. tonight": no stray full stop
}

/** Line under the chat while a reply is spoken. Gemini takes a few seconds
    to prepare a reply, so without it the pause reads as nothing happening. */
function setAssistantVoiceStatus(text) {
  const el = document.getElementById('assistantVoiceStatus');
  if (!el) return;
  el.textContent = text;
  el.style.display = text ? '' : 'none';
}

let assistantSpeech   = null;   // { abort, source } for the reply being spoken
let assistantAudioCtx = null;

/** Stop whatever is being read aloud, Gemini or device voice. */
function stopAssistantSpeech() {
  if (assistantSpeech) {
    assistantSpeech.abort.abort();
    try { assistantSpeech.source?.stop(); } catch {}
    assistantSpeech = null;
  }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  setAssistantVoiceStatus('');
}

/** Speak an assistant reply, stripping markdown/emoji. Interruptible. */
async function speakAssistant(text) {
  if (!assistantTTS || !text) return;
  const clean = text
    .replace(/\*\*(.+?)\*\*/g, '$1')                       // bold markers
    .replace(/[⌀-➿☀-⛿️\u{1F000}-\u{1FAFF}]/gu, '') // emoji/symbols
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!clean) return;
  stopAssistantSpeech();
  const me = { abort: new AbortController(), source: null };
  assistantSpeech = me;
  setAssistantVoiceStatus('🔊 Preparing voice…');
  const timer = setTimeout(() => me.abort.abort(), GEMINI_TTS_TIMEOUT_MS);
  try {
    const ctx = await readyAssistantAudio();
    const voice = ASSISTANT_VOICES[assistantName.trim().toLowerCase()] || ASSISTANT_VOICES.default;
    const buf = await fetchGeminiSpeech(clean, voice, ctx, me.abort.signal);
    clearTimeout(timer);
    if (assistantSpeech !== me) return;                    // stopped or replaced meanwhile
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => {
      if (assistantSpeech !== me) return;
      assistantSpeech = null;
      setAssistantVoiceStatus('');
    };
    me.source = src;
    setAssistantVoiceStatus('🔊 Reading aloud…');
    src.start();
  } catch (e) {
    clearTimeout(timer);
    if (assistantSpeech !== me) return;                    // stopped on purpose, not a failure
    assistantSpeech = null;
    setAssistantVoiceStatus('');
    console.warn('Gemini voice failed, using the device voice:', e.message);
    speakWithDeviceVoice(clean);
  }
}

/** One shared AudioContext, resumed. Rejects if the browser won't let it play
    (autoplay rules), so the caller can fall back instead of waiting forever. */
async function readyAssistantAudio() {
  if (!assistantAudioCtx || assistantAudioCtx.state === 'closed') assistantAudioCtx = new AudioContext();
  const ctx = assistantAudioCtx;
  if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 1000))]);
  if (ctx.state !== 'running') throw new Error('audio is blocked until someone taps the page');
  return ctx;
}

/** Ask Gemini to speak `text`; resolves to a decoded AudioBuffer. */
async function fetchGeminiSpeech(text, { voice, style }, ctx, signal) {
  const content = { type: 'text', text };
  if (style) content.annotations = [{ type: 'speech_metadata', style }];
  const interaction = {
    model: GEMINI_TTS_MODEL,
    input: [{ type: 'user_input', content: [content] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice }] },
  };
  const r = mealAiKey
    ? await fetch(GEMINI_INTERACTIONS_URL, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': mealAiKey },
        body: JSON.stringify(interaction),
      })
    : await fetch('/.netlify/functions/ai', {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tts: true, ...interaction }),
      });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw new Error(data?.error?.message || `HTTP ${r.status}`);
  const audio = findSpeechAudio(data);
  if (!audio) throw new Error('no audio in the reply');
  const bin = atob(audio);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const isWav = bin.startsWith('RIFF');
  return isWav ? ctx.decodeAudioData(bytes.buffer) : pcm16ToBuffer(ctx, bytes, 24000);
}

/** The base64 audio in a speech reply, wherever the API put it. */
function findSpeechAudio(node) {
  if (!node || typeof node !== 'object') return null;
  const kind = String(node.mime_type || node.mimeType || node.type || '');
  if (typeof node.data === 'string' && node.data.length > 1000 && kind.includes('audio')) return node.data;
  if (node.inlineData?.data) return node.inlineData.data;
  for (const child of Object.values(node)) {
    const found = findSpeechAudio(child);
    if (found) return found;
  }
  return null;
}

/** Headerless 16-bit little-endian mono PCM → AudioBuffer. */
function pcm16ToBuffer(ctx, bytes, rate) {
  const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
  const buf = ctx.createBuffer(1, samples.length, rate);
  const out = buf.getChannelData(0);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] / 32768;
  return buf;
}

/** Fallback: the device's own voice (Piper on the wall panel). No status line:
    on the Pi, Chromium reports "start" at once and never reports "end". */
function speakWithDeviceVoice(text) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(speakableTimes(text));
  u.lang = 'en-US';
  u.rate = 1.0;
  speechSynthesis.speak(u);
}

// ── Assistant voice ────────────────────────────────────────────

/**
 * Mic permission states drive the button appearance:
 *   'unsupported' — browser has no SpeechRecognition API   → button hidden
 *   'prompt'      — user hasn't been asked yet             → button shown, subtle ring
 *   'granted'     — mic allowed                           → button shown, ready
 *   'denied'      — mic blocked                           → button shown, blocked style; click shows help
 *   'recording'   — actively capturing                    → red pulse
 */
function setMicState(state) {
  const micBtn = document.getElementById('assistantMicBtn');
  if (!micBtn) return;
  micBtn.classList.remove('mic-prompt', 'mic-blocked', 'recording');
  micBtn.removeAttribute('data-mic-state');
  micBtn.setAttribute('data-mic-state', state);

  switch (state) {
    case 'unsupported':
      micBtn.style.display = 'none';
      break;
    case 'prompt':
      micBtn.style.display = 'flex';
      micBtn.classList.add('mic-prompt');
      micBtn.title = 'Enable voice input';
      break;
    case 'granted':
      micBtn.style.display = 'flex';
      micBtn.title = 'Speak (click to start)';
      break;
    case 'denied':
      micBtn.style.display = 'flex';
      micBtn.classList.add('mic-blocked');
      micBtn.title = 'Microphone blocked — click for help';
      break;
    case 'recording':
      micBtn.style.display = 'flex';
      micBtn.classList.add('recording');
      micBtn.title = 'Stop recording';
      break;
  }
}

/** Rough iOS check — Safari has no in-page address-bar permission icon, so
 *  the denied-help copy needs a different (Settings app) path than Chrome. */
function isIOSDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

/** Show a step-by-step help message for enabling mic access in the chat. */
function showMicDeniedHelp() {
  const container = document.getElementById('assistantMessages');
  if (!container) return;

  // Remove any existing help message so we don't stack them
  container.querySelectorAll('.assistant-mic-help').forEach(el => el.remove());

  const div = document.createElement('div');
  div.className = 'assistant-msg ai assistant-mic-help';
  div.innerHTML = isIOSDevice() ? `
    <strong>🎤 Microphone blocked</strong><br>
    To enable voice input on iPhone/iPad:<br><br>
    <span class="mic-help-step">1</span> Open <strong>Settings</strong> → <strong>Safari</strong> → <strong>Microphone</strong><br>
    <span class="mic-help-step">2</span> Set it to <strong>Allow</strong><br>
    <span class="mic-help-step">3</span> Refresh this page<br><br>
    <span style="color:var(--muted);font-size:.78rem">Or type your question below — voice is optional.</span>
  ` : `
    <strong>🎤 Microphone blocked</strong><br>
    To enable voice input:<br><br>
    <span class="mic-help-step">1</span> Click the <strong>🔒</strong> or <strong>ⓘ</strong> icon in the address bar<br>
    <span class="mic-help-step">2</span> Click <strong>Site settings</strong><br>
    <span class="mic-help-step">3</span> Find <strong>Microphone</strong> → change to <strong>Allow</strong><br>
    <span class="mic-help-step">4</span> Refresh this page<br><br>
    <span style="color:var(--muted);font-size:.78rem">Or type your question below — voice is optional.</span>
  `;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

/** Show a brief priming message before the browser's permission dialog fires. */
function showMicPrimingMessage() {
  const container = document.getElementById('assistantMessages');
  if (!container) return;
  const div = document.createElement('div');
  div.className = 'assistant-msg ai assistant-mic-priming';
  div.innerHTML = `🎤 Your browser will ask for microphone access — tap <strong>Allow</strong> to enable voice input.`;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

/** Remove the one-time priming message once no longer needed. */
function clearMicPrimingMessage() {
  document.querySelectorAll('.assistant-mic-priming').forEach(el => el.remove());
}

/** Initialise SpeechRecognition, check permission state, wire up listeners. */
async function initAssistantVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = document.getElementById('assistantMicBtn');
  if (!SpeechRecognition || !micBtn) { setMicState('unsupported'); return; }

  // Build the recognition instance
  assistantRecognition = new SpeechRecognition();
  assistantRecognition.lang = 'en-US';
  assistantRecognition.interimResults = true;
  assistantRecognition.maxAlternatives = 1;
  assistantRecognition.continuous = false;

  assistantRecognition.onstart = () => {
    assistantListening = true;
    assistantVoiceSent = false;
    setMicState('recording');
    clearMicPrimingMessage();
    const inp = document.getElementById('assistantInput');
    if (inp) { inp.value = ''; inp.placeholder = 'Listening…'; }
  };

  assistantRecognition.onresult = (event) => {
    const transcript = Array.from(event.results).map(r => r[0].transcript).join('');
    const inp = document.getElementById('assistantInput');
    if (inp) inp.value = transcript;
    // iOS WebKit (Safari and every other iOS browser) can deliver the final
    // result twice, so send only the first and end the session ourselves.
    if (event.results[event.results.length - 1].isFinal) {
      if (assistantVoiceSent) return;
      assistantVoiceSent = true;
      try { assistantRecognition.abort(); } catch {}
      stopAssistantMic();
      sendAssistantMessage();
    }
  };

  assistantRecognition.onerror = (event) => {
    console.warn('[Assistant voice] error:', event.error);
    stopAssistantMic();
    clearMicPrimingMessage();
    switch (event.error) {
      case 'not-allowed':
      case 'permission-denied':
        setMicState('denied');
        showMicDeniedHelp();
        break;
      case 'no-speech':
        appendAssistantNote('No speech detected — try again.');
        break;
      case 'audio-capture':
        appendAssistantNote('No microphone found. Check that one is connected.');
        break;
      case 'network':
        // Chromium builds without Google's API keys (Raspberry Pi OS ships one)
        // fail every session this way, so switch this device to Gemini for good.
        if (canRecordAssistantVoice()) {
          assistantVoiceEngine = 'gemini';
          localStorage.setItem('fh_voiceEngine', JSON.stringify('gemini'));
          appendAssistantNote("This browser's built-in speech recognition isn't working, so voice on this device now goes through Gemini. Tap 🎤, speak, then tap 🎤 again to send.");
        } else {
          appendAssistantNote("Voice recognition failed: this browser couldn't reach its speech-recognition service.");
        }
        break;
      case 'aborted':
        // user cancelled — silent
        break;
      default:
        appendAssistantNote(`Voice error: ${event.error}`);
    }
  };

  assistantRecognition.onend = () => {
    if (assistantListening) stopAssistantMic();
  };

  // ── Check / watch permission state via Permissions API ──
  if (navigator.permissions) {
    try {
      const status = await navigator.permissions.query({ name: 'microphone' });
      setMicState(status.state === 'granted' ? 'granted'
                : status.state === 'denied'  ? 'denied'
                : 'prompt');

      status.addEventListener('change', () => {
        if (assistantListening) return; // don't interrupt an active session
        setMicState(status.state === 'granted' ? 'granted'
                  : status.state === 'denied'  ? 'denied'
                  : 'prompt');
        // If the user just granted permission in settings, clear the help message
        if (status.state === 'granted') {
          document.querySelectorAll('.assistant-mic-help').forEach(el => el.remove());
        }
      });
    } catch(e) {
      // Permissions API not fully supported — show mic button optimistically
      setMicState('granted');
    }
  } else {
    setMicState('granted');
  }
}

/** Start or stop the mic depending on current state. */
function toggleAssistantMic() {
  const micBtn = document.getElementById('assistantMicBtn');
  const state  = micBtn?.getAttribute('data-mic-state');

  if (state === 'denied') { showMicDeniedHelp(); return; }
  if (assistantVoiceEngine === 'gemini') { toggleGeminiRecording(state); return; }
  if (state === 'recording' || assistantListening) { assistantRecognition.stop(); return; }

  // 'prompt' — show priming message before the browser dialog fires
  if (state === 'prompt') showMicPrimingMessage();

  try {
    assistantRecognition.start();
  } catch(e) {
    console.warn('[Assistant voice] start failed:', e);
    clearMicPrimingMessage();
  }
}

/** Reset mic button and input placeholder after a session ends. */
function stopAssistantMic() {
  assistantListening = false;
  const micBtn = document.getElementById('assistantMicBtn');
  const currentState = micBtn?.getAttribute('data-mic-state');
  if (currentState === 'recording') {
    // Revert to whichever state we were in before recording started
    // Re-query permission so the icon stays in sync
    if (navigator.permissions) {
      navigator.permissions.query({ name: 'microphone' })
        .then(s => setMicState(s.state === 'granted' ? 'granted' : s.state === 'denied' ? 'denied' : 'prompt'))
        .catch(() => setMicState('granted'));
    } else {
      setMicState('granted');
    }
  }
  const input = document.getElementById('assistantInput');
  if (input && input.placeholder === 'Listening…') input.placeholder = 'Ask anything…';
}

// ── Assistant voice via Gemini ──
// Fallback for browsers whose SpeechRecognition can't reach its service: record
// the clip ourselves, have Gemini transcribe it, then send it like a spoken turn.
// Tap to start, tap again to stop (capped at GEMINI_VOICE_MAX_MS).
const GEMINI_VOICE_MAX_MS = 20000;

function canRecordAssistantVoice() {
  return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
}

async function toggleGeminiRecording(state) {
  if (assistantRecorder) { assistantRecorder.stop(); return; }
  if (state === 'prompt') showMicPrimingMessage();

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    clearMicPrimingMessage();
    if (e.name === 'NotAllowedError')      { setMicState('denied'); showMicDeniedHelp(); }
    else if (e.name === 'NotFoundError')   appendAssistantNote('No microphone found. Check that one is connected.');
    else                                   appendAssistantNote(`Voice error: ${e.message}`);
    return;
  }
  clearMicPrimingMessage();

  const chunks   = [];
  const recorder = new MediaRecorder(stream);
  assistantRecorder = recorder;
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const capTimer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, GEMINI_VOICE_MAX_MS);
  recorder.onstop = () => {
    clearTimeout(capTimer);
    stream.getTracks().forEach(t => t.stop());
    assistantRecorder = null;
    stopAssistantMic();
    transcribeAssistantVoice(new Blob(chunks, { type: recorder.mimeType }));
  };
  recorder.start();

  assistantListening = true;
  setMicState('recording');
  const inp = document.getElementById('assistantInput');
  if (inp) { inp.value = ''; inp.placeholder = 'Listening…'; }
}

async function transcribeAssistantVoice(blob) {
  const input = document.getElementById('assistantInput');
  if (blob.size < 1000) { appendAssistantNote('No speech detected — try again.'); return; }
  if (input) input.placeholder = 'Transcribing…';
  try {
    // WAV rather than the recorder's WebM: WAV is on Gemini's documented audio list.
    const wav  = await blobToWav16k(blob);
    const resp = await geminiFetch({
      contents: [{ parts: [
        { text: 'Transcribe this audio exactly as spoken. Reply with only the transcript, or with nothing if there is no speech.' },
        { inlineData: { mimeType: 'audio/wav', data: await blobToBase64(wav) } },
      ] }],
      generationConfig: { temperature: 0 },
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      appendAssistantNote(`Couldn't transcribe: ${err.error?.message || `HTTP ${resp.status}`}`);
      return;
    }
    const data = await resp.json();
    const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
    if (!text) { appendAssistantNote('No speech detected — try again.'); return; }
    if (input) input.value = text;
    sendAssistantMessage();
  } catch (e) {
    appendAssistantNote(`Couldn't transcribe: ${e.message}`);
  } finally {
    if (input && input.placeholder === 'Transcribing…') input.placeholder = 'Ask anything…';
  }
}

/** Decode a recorded clip and re-encode it as 16 kHz mono 16-bit PCM WAV. */
async function blobToWav16k(blob) {
  const RATE = 16000;
  // decodeAudioData resamples to its context's rate, so this lands at 16 kHz.
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer());
  const pcm  = decoded.getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const tag  = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  tag(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); tag(8, 'WAVE');
  tag(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([view], { type: 'audio/wav' });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload  = () => resolve(r.result.split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Append a small italic note to the chat (for non-critical voice feedback). */
function appendAssistantNote(text) {
  const container = document.getElementById('assistantMessages');
  if (!container) return;
  const div = document.createElement('div');
  div.className = 'assistant-msg ai assistant-note';
  div.textContent = text;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

// ── SMS Shopping List ──────────────────────────────────────────
function buildShoppingBody() {
  const items = [];
  document.querySelectorAll('#shopList .list-item').forEach(li => {
    const text = li.querySelector('.list-label')?.textContent?.trim();
    const done = li.querySelector('.list-check')?.classList.contains('done') ?? false;
    if (text) items.push({ text, done });
  });
  if (!items.length) return null;
  const pending = items.filter(i => !i.done);
  const toSend  = pending.length ? pending : items;
  return '🛒 Shopping List:\n' + toSend.map(i => '• ' + i.text).join('\n');
}

function toggleSmsPopover(event) {
  event.stopPropagation();
  const pop = document.getElementById('smsPopover');
  const isOpen = pop.style.display === 'block';
  // Close any other open popovers first
  pop.style.display = 'none';
  if (isOpen) return;

  pop.innerHTML = '';

  const title = document.createElement('div');
  title.className = 'sms-popover-title';
  title.textContent = 'Send list to…';
  pop.appendChild(title);

  const contacts = getSmsContacts();
  if (!contacts.length) {
    const empty = document.createElement('div');
    empty.className = 'sms-popover-empty';
    empty.innerHTML = 'No recipients.<br><span style="color:var(--accent);cursor:pointer" onclick="openSettings();switchSettingsTab(\'family\')">Add phones in Settings → Family ↗</span>';
    pop.appendChild(empty);
  } else {
    contacts.forEach(c => {
      const row = document.createElement('div');
      row.className = 'sms-contact-row';
      row.innerHTML = `<span>👤</span>
                       <span class="sms-contact-nick">${esc(c.nick)}</span>
                       <span class="sms-contact-phone">${esc(c.phone)}</span>`;
      row.onclick = () => sendToContact(c.phone);
      pop.appendChild(row);
    });
  }

  // Move popover to <body> so backdrop-filter on .card doesn't trap it
  if (pop.parentElement !== document.body) document.body.appendChild(pop);

  // Position below the trigger button, right-aligned, clamped to viewport
  const btn  = document.getElementById('smsTriggerBtn');
  const rect = btn.getBoundingClientRect();
  const popW = 210;
  let left = rect.right - popW;
  if (left < 8) left = 8;
  pop.style.top  = (rect.bottom + 5) + 'px';
  pop.style.left = left + 'px';
  pop.style.right = '';
  pop.style.display = 'block';
}

function sendToContact(phone) {
  document.getElementById('smsPopover').style.display = 'none';
  const body = buildShoppingBody();
  if (!body) { alert('Your shopping list is empty.'); return; }
  const encoded  = encodeURIComponent(body);
  const number   = phone.replace(/\s+/g, '');
  const uri      = number ? `sms:${number}?&body=${encoded}` : `sms:?&body=${encoded}`;
  const a        = document.createElement('a');
  a.href = uri; a.click();
}

// ── Local Calendars ────────────────────────────────────────────

let birthdays    = lsGet('fh_birthdays',    []);
let schoolPeriods= lsGet('fh_school',       []);
let recurringItems = lcLoadRecurring();

// School Day Cycle — a repeating "Day N" rotation (e.g. a 4-day A/B/C/D
// schedule) computed from a start/end date, skipping weekends + entered
// non-school days. Shown only in Week/Day view — see renderWeekGrid/renderDayGrid.
// corrections: [{date, day}] — "on this date it's Day N", for when the
// school's count and ours drift apart; the latest one on or before a date wins.
const SCHOOL_CYCLE_DEFAULTS = { startDate: '', endDate: '', cycleLength: 4, corrections: [] };
let schoolDayCycle    = { ...SCHOOL_CYCLE_DEFAULTS, ...lsGet('fh_schoolDayCycle', {}) };
let schoolHolidays    = lsGet('fh_schoolHolidays', []);     // [{id, date, label}] — non-school weekdays, skipped in the count
let schoolDaySubjects = lsGet('fh_schoolDaySubjects', []);  // [{id, subject, dayNumbers:[1,3], members:['Kate']}]

const LC_IDS = {
  birthdays: 'local_birthdays',
  school:    'local_school',
  recurring: 'local_recurring',
};
const LC_DEFS = [
  { id: LC_IDS.birthdays, label: '🎂 Birthdays',        color: '#e91e8c' },
  { id: LC_IDS.school,    label: '🏫 School',            color: '#61afef' },
  { id: LC_IDS.recurring, label: '🔁 Recurring',         color: '#4caf82' },
];

function lcDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function lcAddToCache(calId, dateKey, ev) {
  if (!calEventCache[calId]) calEventCache[calId] = {};
  if (!calEventCache[calId][dateKey]) calEventCache[calId][dateKey] = [];
  calEventCache[calId][dateKey].push({ calId, holiday: false, ...ev });
}

function lcGetRange() {
  const d = calViewDate;
  if (calView === 'week') {
    const ws = getWeekStart(d);
    return { start: ws, end: addDays(ws, 6) };
  }
  if (calView === 'day') {
    const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return { start: s, end: s };
  }
  if (calView === 'agenda') {
    const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return { start: s, end: addDays(s, 30) };
  }
  // month
  return {
    start: new Date(d.getFullYear(), d.getMonth(), 1),
    end:   new Date(d.getFullYear(), d.getMonth()+1, 0),
  };
}

function lcIterateDays({ start, end }, cb) {
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const e   = new Date(end.getFullYear(),   end.getMonth(),   end.getDate());
  while (cur <= e) { cb(new Date(cur)); cur.setDate(cur.getDate() + 1); }
}

function injectLocalEvents() {
  // Clear previous local events
  LC_DEFS.forEach(c => { calEventCache[c.id] = {}; });
  const range = lcGetRange();

  // Birthdays
  if (!disabledCals.has(LC_IDS.birthdays)) {
    birthdays.forEach(b => {
      for (let yr = range.start.getFullYear(); yr <= range.end.getFullYear(); yr++) {
        const date = new Date(yr, b.month - 1, b.day);
        if (date >= range.start && date <= range.end) {
          const key = lcDateKey(date);
          const age = b.year ? ` (turns ${yr - b.year})` : '';
          lcAddToCache(LC_IDS.birthdays, key, {
            eventId: `bday_${b.id}_${yr}`, summary: `🎂 ${b.name}'s Birthday${age}`,
            color: birthdayColor(b), allDay: true, startDate: key, endDate: key,
          });
        }
      }
    });
  }

  // School schedule
  if (!disabledCals.has(LC_IDS.school)) {
    schoolPeriods.forEach(p => {
      const color = sourceColor('school_' + p.id, p.color);
      lcIterateDays(range, day => {
        const dow = day.getDay();
        if (!p.days.includes(dow)) return;
        const key = lcDateKey(day);
        const [sh, sm] = p.startTime.split(':').map(Number);
        const [eh, em] = p.endTime.split(':').map(Number);
        const startDT = new Date(day.getFullYear(), day.getMonth(), day.getDate(), sh, sm);
        const endDT   = new Date(day.getFullYear(), day.getMonth(), day.getDate(), eh, em);
        lcAddToCache(LC_IDS.school, key, {
          eventId: `school_${p.id}_${key}`, summary: `🏫 ${p.name}`,
          color, allDay: false, startDT, endDT, startDate: key, endDate: key,
        });
      });
    });
  }

  // Recurring (medications, trash day, home upkeep, …)
  if (!disabledCals.has(LC_IDS.recurring)) {
    recurringItems.forEach(r => {
      const color = sourceColor('rec_' + r.id, r.color);
      lcIterateDays(range, day => {
        if (!recurringOccursOn(r, day)) return;
        const key = lcDateKey(day);
        const ev = {
          eventId: `rec_${r.id}_${key}`, summary: `${r.emoji} ${r.name}`.trim(),
          color, startDate: key, endDate: key,
        };
        if (r.time) {
          const [hh, mm] = r.time.split(':').map(Number);
          ev.allDay  = false;
          ev.startDT = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm);
          ev.endDT   = new Date(ev.startDT.getTime() + 30*60000);
        } else {
          ev.allDay = true;
        }
        lcAddToCache(LC_IDS.recurring, key, ev);
      });
    });
  }
}

// Settings panel — populate lists
function lcOpenSettings() {
  // Birthday month/day selects
  const mSel = document.getElementById('lcBdayMonth');
  const dSel = document.getElementById('lcBdayDay');
  if (mSel && !mSel.options.length) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    mSel.innerHTML = `<option value="">Month</option>` +
      months.map((m,i) => `<option value="${i+1}">${m}</option>`).join('');
  }
  if (dSel && !dSel.options.length) {
    dSel.innerHTML = `<option value="">Day</option>` +
      Array.from({length:31},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join('');
  }
  lcRenderBdayList();
  lcRenderSchoolList();
  lcRenderRecurringList();
  lcCancelRecurEdit(); // a half-finished edit doesn't survive closing Settings
  scdOpenSettings();
}


// ── Birthdays ──
/** A family member's birthday takes their color; anyone else's, the Birthdays calendar's. */
function birthdayColor(b) {
  const name = (b.name || '').trim().toLowerCase();
  const m = familyMembers.find(m => m.name.trim().toLowerCase() === name);
  return memberColor(m) || sourceColor(LC_IDS.birthdays, '#e91e8c');
}

function lcRenderBdayList() {
  const el = document.getElementById('lcBdayList');
  if (!el) return;
  if (!birthdays.length) { el.innerHTML = '<div class="lc-empty">No birthdays added yet.</div>'; return; }
  el.innerHTML = birthdays.map(b => {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const date   = `${months[b.month-1]} ${b.day}${b.year ? ', '+b.year : ''}`;
    return `<div class="lc-item"><span class="lc-dot" style="background:${birthdayColor(b)}"></span>
      <span class="lc-item-label">${esc(b.name)}</span>
      <span class="lc-item-meta">${date}</span>
      <button class="lc-del" onclick="lcDelBirthday('${esc(b.id)}')">✕</button></div>`;
  }).join('');
}
async function lcAddBirthday() {
  const name  = document.getElementById('lcBdayName').value.trim();
  const month = parseInt(document.getElementById('lcBdayMonth').value);
  const day   = parseInt(document.getElementById('lcBdayDay').value);
  const year  = parseInt(document.getElementById('lcBdayYear').value) || null;
  if (!name || !month || !day) { alert('Enter a name, month and day.'); return; }
  const item = { name, month, day, year };
  if (db) {
    await db.collection('birthdays').add({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(_fsWriteError);
  } else {
    item.id = String(Date.now());
    birthdays.push(item);
    localStorage.setItem('fh_birthdays', JSON.stringify(birthdays));
    lcRenderBdayList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }
  document.getElementById('lcBdayName').value = '';
  document.getElementById('lcBdayMonth').value = '';
  document.getElementById('lcBdayDay').value = '';
  document.getElementById('lcBdayYear').value = '';
}
async function lcDelBirthday(id) {
  if (db) {
    await db.collection('birthdays').doc(id).delete().catch(_fsWriteError);
  } else {
    birthdays = birthdays.filter(b => b.id !== id);
    localStorage.setItem('fh_birthdays', JSON.stringify(birthdays));
    lcRenderBdayList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }
}

// ── School schedule ──
function lcRenderSchoolList() {
  const el = document.getElementById('lcSchoolList');
  if (!el) return;
  if (!schoolPeriods.length) { el.innerHTML = '<div class="lc-empty">No classes added yet.</div>'; return; }
  const dayLabels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  el.innerHTML = schoolPeriods.map(p =>
    `<div class="lc-item"><span class="lc-dot" style="background:${esc(sourceColor('school_' + p.id, p.color))}"></span>
      <span class="lc-item-label">${esc(p.name)}</span>
      <span class="lc-item-meta">${esc(p.startTime)}–${esc(p.endTime)} · ${p.days.map(d=>dayLabels[d]).join(', ')}</span>
      <button class="lc-del" onclick="lcDelSchool('${esc(p.id)}')">✕</button></div>`
  ).join('');
}
async function lcAddSchoolPeriod() {
  const name  = document.getElementById('lcSchoolName').value.trim();
  const start = document.getElementById('lcSchoolStart').value;
  const end   = document.getElementById('lcSchoolEnd').value;
  const color = document.getElementById('lcSchoolColor').value;
  const days  = [...document.querySelectorAll('#lcSchoolDays input:checked')].map(i => parseInt(i.value));
  if (!name)        { alert('Enter a class name.'); return; }
  if (!days.length) { alert('Select at least one day.'); return; }
  const item = { name, startTime: start, endTime: end, color, days };
  if (db) {
    await db.collection('schoolPeriods').add({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(_fsWriteError);
  } else {
    item.id = String(Date.now());
    schoolPeriods.push(item);
    localStorage.setItem('fh_school', JSON.stringify(schoolPeriods));
    lcRenderSchoolList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }
  document.getElementById('lcSchoolName').value = '';
}
async function lcDelSchool(id) {
  if (db) {
    await db.collection('schoolPeriods').doc(id).delete().catch(_fsWriteError);
  } else {
    schoolPeriods = schoolPeriods.filter(p => p.id !== id);
    localStorage.setItem('fh_school', JSON.stringify(schoolPeriods));
    lcRenderSchoolList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }
}

// ── School Day Cycle ──
// Distinct from "School Schedule" above (weekly recurring class periods with
// times) — this is the school's internal Day 1/2/3/4… rotation, weekdays
// only, skipping entered non-school days. Not a calendar event source: it
// renders as a header badge in Week/Day view only (see renderWeekGrid /
// renderDayGrid), so it isn't registered in LC_IDS/LC_DEFS.
function schoolHolidaySet() {
  return new Set(schoolHolidays.map(h => h.date));
}

// dateKey: 'YYYY-MM-DD'. Returns the 1-indexed cycle day number for that
// date, or null if it's outside the configured range, a weekend, or an
// entered non-school day.
function schoolDayNumberFor(dateKey) {
  const { startDate, endDate, cycleLength } = schoolDayCycle;
  if (!startDate || !endDate || !cycleLength) return null;
  if (dateKey < startDate || dateKey > endDate) return null;
  const target = new Date(dateKey + 'T00:00:00');
  if (target.getDay() === 0 || target.getDay() === 6) return null;
  const skip = schoolHolidaySet();
  if (skip.has(dateKey)) return null;
  // Count from the latest correction on or before this date, else from Day 1.
  const fix = (schoolDayCycle.corrections || [])
    .filter(c => c.date >= startDate && c.date <= dateKey)
    .sort((a, b) => a.date < b.date ? -1 : 1).pop();
  const base = fix ? fix.day : 1;
  let count = 0;
  const cur = new Date((fix ? fix.date : startDate) + 'T00:00:00');
  while (cur <= target) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6 && !skip.has(localDateKey(cur))) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count === 0 ? null : ((base - 1 + count - 1) % cycleLength) + 1;
}

function schoolDaySubjectsForDayNumber(n) {
  if (n == null) return [];
  return schoolDaySubjects.filter(s => s.dayNumbers.includes(n));
}

async function scdSaveCycle() {
  const startDate   = document.getElementById('scdStartDate').value;
  const endDate      = document.getElementById('scdEndDate').value;
  const cycleLength = Math.max(2, Math.min(10, parseInt(document.getElementById('scdCycleLength').value, 10) || 4));
  if (startDate && endDate && endDate < startDate) { alert('End date must be after start date.'); return; }
  schoolDayCycle = { ...schoolDayCycle, startDate, endDate, cycleLength };
  saveFsSetting('schoolDayCycle', 'fh_schoolDayCycle', schoolDayCycle);
  scdRenderCycleStatus();
  scdRenderSubjectDayChecks();
  renderCurrentView();
}

function scdRenderCycleStatus() {
  scdRenderCorrectionList();
  const el = document.getElementById('scdCycleStatus');
  if (!el) return;
  if (!schoolDayCycle.startDate || !schoolDayCycle.endDate) {
    el.textContent = 'Set a start and end date to begin tracking.';
    return;
  }
  const todayNum = schoolDayNumberFor(localDateKey(new Date()));
  el.textContent = todayNum != null
    ? `Today is Day ${todayNum} of ${schoolDayCycle.cycleLength}.`
    : 'Today falls outside the school year (or is a weekend / non-school day).';
}

// ── School Day Cycle corrections ──
function scdRenderCorrectionList() {
  const el = document.getElementById('scdCorrectionList');
  if (!el) return;
  const list = [...(schoolDayCycle.corrections || [])].sort((a, b) => a.date < b.date ? -1 : 1);
  el.innerHTML = list.length ? list.map(c =>
    `<div class="lc-item">
      <span class="lc-item-label">Day ${c.day}</span>
      <span class="lc-item-meta">${esc(c.date)}</span>
      <button class="lc-del" onclick="scdDelCorrection('${esc(c.date)}')">✕</button></div>`
  ).join('') : '<div class="lc-empty">No corrections. The count runs from the start date.</div>';
}
function scdSaveCorrections(corrections) {
  schoolDayCycle = { ...schoolDayCycle, corrections };
  saveFsSetting('schoolDayCycle', 'fh_schoolDayCycle', schoolDayCycle);
  scdRenderCycleStatus();
  renderCurrentView();
}
function scdAddCorrection() {
  const date = document.getElementById('scdCorrectionDate').value;
  const day  = parseInt(document.getElementById('scdCorrectionDay').value, 10);
  const n    = schoolDayCycle.cycleLength || 4;
  if (!date) { alert('Pick a date.'); return; }
  if (!(day >= 1 && day <= n)) { alert(`Day must be 1 to ${n}.`); return; }
  // One correction per date: a new one on the same date replaces it.
  scdSaveCorrections([...(schoolDayCycle.corrections || []).filter(c => c.date !== date), { date, day }]);
  document.getElementById('scdCorrectionDay').value = '';
}
function scdDelCorrection(date) {
  scdSaveCorrections((schoolDayCycle.corrections || []).filter(c => c.date !== date));
}

function lcRenderSchoolHolidayList() {
  const el = document.getElementById('scdHolidayList');
  if (!el) return;
  if (!schoolHolidays.length) { el.innerHTML = '<div class="lc-empty">No non-school days added yet.</div>'; return; }
  const sorted = [...schoolHolidays].sort((a, b) => a.date < b.date ? -1 : 1);
  el.innerHTML = sorted.map(h =>
    `<div class="lc-item">
      <span class="lc-item-label">${esc(h.label || 'Day off')}</span>
      <span class="lc-item-meta">${esc(h.date)}</span>
      <button class="lc-del" onclick="scdDelHoliday('${h.id}')">✕</button></div>`
  ).join('');
}
async function scdAddHoliday() {
  const date  = document.getElementById('scdHolidayDate').value;
  const label = document.getElementById('scdHolidayLabel').value.trim();
  if (!date) { alert('Pick a date.'); return; }
  const item = { date, label };
  if (db) {
    await db.collection('schoolHolidays').add({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(_fsWriteError);
  } else {
    item.id = String(Date.now());
    schoolHolidays.push(item);
    localStorage.setItem('fh_schoolHolidays', JSON.stringify(schoolHolidays));
    lcRenderSchoolHolidayList();
    renderCurrentView();
  }
  document.getElementById('scdHolidayDate').value = '';
  document.getElementById('scdHolidayLabel').value = '';
}
async function scdDelHoliday(id) {
  if (db) {
    await db.collection('schoolHolidays').doc(id).delete().catch(_fsWriteError);
  } else {
    schoolHolidays = schoolHolidays.filter(h => h.id !== id);
    localStorage.setItem('fh_schoolHolidays', JSON.stringify(schoolHolidays));
    lcRenderSchoolHolidayList();
    renderCurrentView();
  }
}

function scdRenderSubjectDayChecks() {
  const el = document.getElementById('scdSubjectDays');
  if (!el) return;
  const n = schoolDayCycle.cycleLength || 4;
  el.innerHTML = Array.from({ length: n }, (_, i) => i + 1)
    .map(d => `<label><input type="checkbox" value="${d}">D${d}</label>`).join('');
}
function scdRenderSubjectMemberChecks() {
  const el = document.getElementById('scdSubjectMembers');
  if (!el) return;
  el.innerHTML = familyMembers.length
    ? familyMembers.map(m => `<label><input type="checkbox" value="${esc(m.name)}">${esc(m.name)}</label>`).join('')
    : '<span class="lc-empty" style="padding:0">Add family members in Settings → Family first.</span>';
}
function lcRenderSchoolSubjectList() {
  const el = document.getElementById('scdSubjectList');
  if (!el) return;
  if (!schoolDaySubjects.length) { el.innerHTML = '<div class="lc-empty">No subjects added yet.</div>'; return; }
  el.innerHTML = schoolDaySubjects.map(s =>
    `<div class="lc-item">
      <span class="lc-item-label">${esc(s.subject)} — ${s.members.map(esc).join(', ')}</span>
      <span class="lc-item-meta">Day ${s.dayNumbers.join(', ')}</span>
      <button class="lc-del" onclick="scdDelSubject('${s.id}')">✕</button></div>`
  ).join('');
}
async function scdAddSubject() {
  const subject     = document.getElementById('scdSubjectName').value.trim();
  const dayNumbers  = [...document.querySelectorAll('#scdSubjectDays input:checked')].map(i => parseInt(i.value));
  const members     = [...document.querySelectorAll('#scdSubjectMembers input:checked')].map(i => i.value);
  if (!subject)          { alert('Enter a subject name.'); return; }
  if (!dayNumbers.length) { alert('Select at least one day.'); return; }
  if (!members.length)    { alert('Select at least one family member.'); return; }
  const item = { subject, dayNumbers, members };
  if (db) {
    await db.collection('schoolDaySubjects').add({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(_fsWriteError);
  } else {
    item.id = String(Date.now());
    schoolDaySubjects.push(item);
    localStorage.setItem('fh_schoolDaySubjects', JSON.stringify(schoolDaySubjects));
    lcRenderSchoolSubjectList();
    renderCurrentView();
  }
  document.getElementById('scdSubjectName').value = '';
  scdRenderSubjectDayChecks();
  scdRenderSubjectMemberChecks();
}
async function scdDelSubject(id) {
  if (db) {
    await db.collection('schoolDaySubjects').doc(id).delete().catch(_fsWriteError);
  } else {
    schoolDaySubjects = schoolDaySubjects.filter(s => s.id !== id);
    localStorage.setItem('fh_schoolDaySubjects', JSON.stringify(schoolDaySubjects));
    lcRenderSchoolSubjectList();
    renderCurrentView();
  }
}

function scdOpenSettings() {
  document.getElementById('scdStartDate').value   = schoolDayCycle.startDate || '';
  document.getElementById('scdEndDate').value     = schoolDayCycle.endDate || '';
  document.getElementById('scdCycleLength').value = schoolDayCycle.cycleLength || 4;
  document.getElementById('scdCorrectionDate').value = localDateKey(new Date());
  scdRenderCycleStatus();
  lcRenderSchoolHolidayList();
  scdRenderSubjectDayChecks();
  scdRenderSubjectMemberChecks();
  lcRenderSchoolSubjectList();
}

// ── Recurring ──
// One list for anything on a schedule: medications, trash day, air filters.
// Item: { name, emoji, color, startDate 'YYYY-MM-DD', every N, unit
// 'day'|'week'|'month'|'year', weekdays [0-6] (week only), time 'HH:MM' or '' = all-day }.
const LC_WEEKDAY_SHORT = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

// Older devices may still hold the pre-merge lists in localStorage (no Firestore);
// fold them in once. Firestore data is moved by runFirestoreMigrations().
function lcLoadRecurring() {
  const items = lsGet('fh_recurring', []);
  const meds  = lsGet('fh_medications', []);
  const trash = lsGet('fh_trash', []);
  if (!meds.length && !trash.length) return items;
  items.push(...meds.map(m => ({ ...recurringFromMed(m), id: 'med_' + m.id })),
             ...trash.map(t => ({ ...recurringFromTrash(t), id: 'trash_' + t.id })));
  localStorage.setItem('fh_recurring', JSON.stringify(items));
  localStorage.removeItem('fh_medications');
  localStorage.removeItem('fh_trash');
  return items;
}

// Neither old list had a start date; Jan 1 is an arbitrary anchor that only
// bounds history, since every converted rule repeats every 1 day/week.
function recurringLegacyStart() { return `${new Date().getFullYear()}-01-01`; }

function recurringFromMed(m) {
  const weekdays = m.days === 'weekdays' ? [1,2,3,4,5] : m.days === 'weekends' ? [0,6] : null;
  return {
    name: m.name + (m.dosage ? ' · ' + m.dosage : ''), emoji: '💊', color: '#4caf82',
    startDate: recurringLegacyStart(), every: 1, time: m.time || '',
    ...(weekdays ? { unit: 'week', weekdays } : { unit: 'day' }),
  };
}

function recurringFromTrash(t) {
  return {
    name: t.label, emoji: t.emoji || '🗑', color: t.color || '#8bc34a',
    startDate: recurringLegacyStart(), every: 1, unit: 'week', weekdays: [t.weekday], time: '',
  };
}

function recurringOccursOn(r, day) {
  const [sy, sm, sd] = r.startDate.split('-').map(Number);
  // UTC midnights so day/week arithmetic isn't skewed an hour by DST
  const start = Date.UTC(sy, sm - 1, sd);
  const cur   = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  if (cur < start) return false;
  const n = Math.max(1, r.every || 1);
  if (r.unit === 'day') return ((cur - start) / 86400000) % n === 0;
  if (r.unit === 'week') {
    const days = r.weekdays?.length ? r.weekdays : [new Date(start).getUTCDay()];
    if (!days.includes(day.getDay())) return false;
    const weekOf = t => t - new Date(t).getUTCDay() * 86400000; // that week's Sunday
    return ((weekOf(cur) - weekOf(start)) / (7 * 86400000)) % n === 0;
  }
  const months = (day.getFullYear() - sy) * 12 + day.getMonth() - (sm - 1);
  if (r.unit === 'year' ? (months % 12 || (months / 12) % n) : months % n) return false;
  // Same day of the month as the start, clamped so a 31st start still lands in short months
  const lastDay = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
  return day.getDate() === Math.min(sd, lastDay);
}

/** "Every 3 months from Jan 15", "Weekly on Tue · 8:00 AM" */
function recurringSummary(r) {
  const n = r.every || 1;
  let s = n === 1 ? { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[r.unit]
                  : `Every ${n} ${r.unit}s`;
  if (r.unit === 'week' && r.weekdays?.length) {
    const days = [...r.weekdays].sort().join();
    s = n === 1 && days === '1,2,3,4,5' ? 'Weekdays'
      : n === 1 && days === '0,6'       ? 'Weekends'
      : s + ' on ' + [...r.weekdays].sort().map(d => LC_WEEKDAY_SHORT[d]).join(', ');
  }
  if (r.unit === 'month' || r.unit === 'year' || n > 1) {
    const [y, m, d] = r.startDate.split('-').map(Number);
    s += ' from ' + new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  return r.time ? `${s} · ${formatTime12(r.time)}` : s;
}

function lcRenderRecurringList() {
  const el = document.getElementById('lcRecurList');
  if (!el) return;
  if (!recurringItems.length) { el.innerHTML = '<div class="lc-empty">Nothing recurring yet.</div>'; return; }
  el.innerHTML = recurringItems.map(r =>
    `<div class="lc-item"><span class="lc-dot" style="background:${esc(sourceColor('rec_' + r.id, r.color))}"></span>
      <span class="lc-recur-body">
        <span class="lc-item-label">${esc(r.emoji)} ${esc(r.name)}</span>
        <span class="lc-item-meta">${esc(recurringSummary(r))}</span>
      </span>
      <button class="lc-del" onclick="lcEditRecurring('${esc(r.id)}')" title="Edit">✎</button>
      <button class="lc-del" onclick="lcDelRecurring('${esc(r.id)}')" title="Delete">✕</button></div>`
  ).join('');
}

const RECUR_EMOJI = [
  '🔁','💊','💉','🩺','🦷','🗑️','♻️','🌿','🪴','💧','🔋','🧯',
  '🚨','🌬️','🧹','🧺','🛁','🍽️','🐶','🐱','🐟','🚗','⛽','🔧',
  '💳','🧾','📦','📬','✂️','🏋️','📚','🔔',
];

// Weekday chips only mean something for a weekly rule. The start date only
// changes the schedule for monthly/yearly rules (it picks the day) or an
// interval of 2+ (it picks which weeks/days); otherwise it just bounds
// history, so it stays hidden and a new item starts today.
function lcRecurStartMatters() {
  const unit = document.getElementById('lcRecurUnit').value;
  const every = parseInt(document.getElementById('lcRecurEvery').value) || 1;
  return unit === 'month' || unit === 'year' || every > 1;
}
function lcRecurScheduleChanged() {
  const weekly = document.getElementById('lcRecurUnit').value === 'week';
  document.querySelectorAll('.lc-recur-days-row').forEach(el => { el.style.display = weekly ? '' : 'none'; });
  const showStart = lcRecurStartMatters();
  document.querySelectorAll('.lc-recur-start-row').forEach(el => { el.style.display = showStart ? '' : 'none'; });
}

// Add and edit share one drill-in screen that replaces the Calendar panel;
// while it's open the modal footer's Cancel/Save act on the item instead
let lcRecurEditingId = null;
function lcOpenRecurForm(r) {
  const today = new Date();
  lcRecurEditingId = r ? r.id : null;
  document.getElementById('lcRecurFormTitle').textContent = r ? 'Edit recurring item' : 'New recurring item';
  document.getElementById('lcRecurSaveBtn').textContent   = r ? 'Save' : 'Add';
  document.getElementById('lcRecurName').value        = r ? r.name : '';
  document.getElementById('lcRecurEmoji').textContent = r ? r.emoji || '🔁' : '🔁';
  document.getElementById('lcRecurColor').value       = r ? r.color : '#4caf82';
  document.getElementById('lcRecurEvery').value       = r ? r.every || 1 : 1;
  document.getElementById('lcRecurUnit').value        = r ? r.unit : 'week';
  document.getElementById('lcRecurStart').value       = r ? r.startDate : lcDateKey(today);
  // A new weekly item starts ticked on today, so the chips never look empty
  const days = r ? (r.unit === 'week' ? r.weekdays || [] : []) : [today.getDay()];
  document.querySelectorAll('#lcRecurDays input').forEach(i => { i.checked = days.includes(parseInt(i.value)); });
  document.getElementById('lcRecurAllDay').checked = !r?.time;
  document.getElementById('lcRecurTime').value = r?.time || '08:00';
  lcRecurAllDayChanged(); lcRecurScheduleChanged();
  document.getElementById('settingsModal').classList.add('recur-editing');
  document.querySelector('#settingsModal .settings-panels').scrollTop = 0;
  if (!r) document.getElementById('lcRecurName').focus();
}
function lcNewRecurring() { lcOpenRecurForm(null); }
function lcEditRecurring(id) {
  const r = recurringItems.find(x => x.id === id);
  if (r) lcOpenRecurForm(r);
}
function lcCancelRecurEdit() {
  lcRecurEditingId = null;
  document.getElementById('settingsModal').classList.remove('recur-editing');
}

function lcRecurAllDayChanged() {
  document.getElementById('lcRecurTime').style.display = document.getElementById('lcRecurAllDay').checked ? 'none' : '';
}

async function lcAddRecurring() {
  const name      = document.getElementById('lcRecurName').value.trim();
  const emoji     = document.getElementById('lcRecurEmoji').textContent.trim();
  const color     = document.getElementById('lcRecurColor').value;
  const every     = Math.max(1, parseInt(document.getElementById('lcRecurEvery').value) || 1);
  const unit      = document.getElementById('lcRecurUnit').value;
  const editing   = recurringItems.find(r => r.id === lcRecurEditingId);
  // Hidden start date: keep an edited item's own, so its history doesn't move
  const startDate = lcRecurStartMatters() || !editing
    ? document.getElementById('lcRecurStart').value : editing.startDate;
  const allDay    = document.getElementById('lcRecurAllDay').checked;
  const time      = allDay ? '' : document.getElementById('lcRecurTime').value;
  if (!name)      { alert('Enter what recurs.'); return; }
  if (!startDate) { alert('Pick a start date.'); return; }
  if (!allDay && !time) { alert('Enter a time, or tick All day.'); return; }
  const item = { name, emoji, color, startDate, every, unit, time };
  if (unit === 'week') {
    const checked = [...document.querySelectorAll('#lcRecurDays input:checked')].map(i => parseInt(i.value));
    // None ticked: repeat on the start date's weekday
    const [y, m, d] = startDate.split('-').map(Number);
    item.weekdays = checked.length ? checked : [new Date(y, m - 1, d).getDay()];
  }
  const editId = lcRecurEditingId;
  if (db) {
    // set(), not update(): a stale weekdays field must go when the unit changes
    const write = editId
      ? db.collection('recurringItems').doc(editId).set({ ...item, createdAt: recurringItems.find(r => r.id === editId)?.createdAt || firebase.firestore.FieldValue.serverTimestamp() })
      : db.collection('recurringItems').add({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    await write.catch(_fsWriteError);
  } else {
    if (editId) recurringItems = recurringItems.map(r => r.id === editId ? { ...item, id: editId } : r);
    else recurringItems.push({ ...item, id: String(Date.now()) });
    localStorage.setItem('fh_recurring', JSON.stringify(recurringItems));
    lcRenderRecurringList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }
  lcCancelRecurEdit();
}
async function lcDelRecurring(id) {
  if (id === lcRecurEditingId) lcCancelRecurEdit();
  if (db) {
    await db.collection('recurringItems').doc(id).delete().catch(_fsWriteError);
  } else {
    recurringItems = recurringItems.filter(r => r.id !== id);
    localStorage.setItem('fh_recurring', JSON.stringify(recurringItems));
    lcRenderRecurringList();
    injectLocalEvents(); renderCurrentView(); renderCalendarTabs();
  }
}

// ── Mobile Lists Sheet ──────────────────────────────────────────
// Calendar is the permanent mobile surface; Shopping/To-Do/Home
// Assistant/Assistant (reparented here by applyWidgetPlacement, see
// MOBILE_SHEET_SECTIONS) live in this overlay instead of their own tab. Not
// persisted — always opens on Shopping, the same "first" widget the desktop
// sidebar leads with.
let mobileListsSection = 'shop'; // 'shop' | 'todo' | 'home' | 'assistant'

function openMobileLists() {
  if (!isMobile) return; // the sheet's CSS only exists under the 640px query
  setMobileListsSection(mobileListsSection);
  document.getElementById('mobileListsOverlay').style.display = 'flex';
}

function closeMobileLists() {
  document.getElementById('mobileListsOverlay').style.display = 'none';
  document.querySelector('#mobileListsOverlay .mobile-sheet')?.classList.remove('expanded');
}

/** The sheet's grab handle: drag down past 80px to close, drag up to expand
 *  to near full height, tap to toggle expanded. The sheet follows the finger
 *  downward only; an upward drag just snaps to expanded on release. */
function setupMobileSheetDrag() {
  const handle = document.getElementById('mobileSheetHandle');
  const sheet  = handle?.closest('.mobile-sheet');
  if (!sheet) return;
  let startY = null;
  handle.addEventListener('pointerdown', e => {
    startY = e.clientY;
    handle.setPointerCapture(e.pointerId);
    sheet.classList.add('dragging');
  });
  handle.addEventListener('pointermove', e => {
    if (startY === null) return;
    sheet.style.transform = `translateY(${Math.max(0, e.clientY - startY)}px)`;
  });
  const end = e => {
    if (startY === null) return;
    const dy = e.clientY - startY;
    startY = null;
    sheet.classList.remove('dragging');
    sheet.style.transform = '';
    if (e.type === 'pointercancel') return;
    if (dy > 80)               closeMobileLists();
    else if (dy < -40)         sheet.classList.add('expanded');
    else if (Math.abs(dy) < 6) sheet.classList.toggle('expanded');
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

function setMobileListsSection(section) {
  mobileListsSection = section;
  document.querySelectorAll('#mobileListsTabs .mobile-sheet-tab').forEach(b =>
    b.classList.toggle('active', b.dataset.section === section));
  document.querySelectorAll('#mobileListsBody .mobile-sheet-section').forEach(s =>
    s.classList.toggle('active', s.dataset.section === section));
}

// ── Appearance mode ────────────────────────────────────────────

const THEME_COLORS = {
  dark:             '#0f1117',
  light:            '#f0f2f8',
  colorblind:       '#0d1117',
};

const EMOJI_PICKER_OPTIONS = [
  '🏠','🏡','🌟','⭐','🌈','🌻','🌺','🦋',
  '🐾','🎨','🎯','🌊','🌙','☀️','🍀','🦄',
  '🐬','🎵','💫','✨','🔮','🧩','🦁','🌿',
  '🎪','🚀','🎭','🎁','🎉','🐘','🌋','🏕️',
];

// ── Color swatches ──
// Every <input type="color"> in the app opens this fixed set instead of the
// browser's full picker: a free pick like bright yellow or a pale khaki gave
// unreadable white text, and Wall display darkened it into a different color
// (yellow came out olive). Each swatch keeps white text at 3:1 or better
// (luminance under 0.30), so readableTextOn() and eventFill() leave it alone
// on every device. The input stays the source of truth: a pick sets its value
// and fires input + change, so each picker's own save handler runs unchanged.
// A color saved before this stays as it is until someone picks a new one.
const COLOR_SWATCHES = [
  ['Tomato', '#D14836'], ['Tangerine', '#D9692A'], ['Mustard', '#A27F11'], ['Khaki', '#9C8A5A'],
  ['Olive',  '#7C8A2E'], ['Sage',      '#5E8C61'], ['Green',   '#2E8B57'], ['Teal',  '#1F8A8A'],
  ['Sky',    '#357BB8'], ['Blue',      '#3F5FBF'], ['Indigo',  '#5B4FC4'], ['Lavender', '#8A6FCF'],
  ['Purple', '#8E44AD'], ['Pink',      '#C2477F'], ['Brown',   '#8B5A3C'], ['Graphite', '#616A75'],
];

function closeColorSwatches() {
  document.getElementById('colorSwatchPop')?.remove();
}

function openColorSwatches(input, fromKeyboard) {
  closeColorSwatches();
  const pop = document.createElement('div');
  pop.id = 'colorSwatchPop';
  pop.className = 'color-swatch-pop';
  pop.setAttribute('role', 'listbox');
  pop.setAttribute('aria-label', 'Color');
  const current = input.value.toLowerCase();
  COLOR_SWATCHES.forEach(([name, hex]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'color-swatch' + (hex.toLowerCase() === current ? ' selected' : '');
    b.style.background = hex;
    b.title = name;
    b.setAttribute('aria-label', name);
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(hex.toLowerCase() === current));
    b.onclick = () => {
      closeColorSwatches();
      input.value = hex.toLowerCase();
      input.dispatchEvent(new Event('input',  { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      // Hand focus back only to a keyboard user. Focusing a color input opens
      // iOS's own color sheet, which then popped up right after every pick.
      if (fromKeyboard) input.focus();
    };
    pop.appendChild(b);
  });
  // On <body>, not inside the settings card: a backdrop-filter ancestor traps
  // position: fixed (the SMS popover gotcha).
  document.body.appendChild(pop);
  const anchor = input.closest('.cal-color-wrap') || input;
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight, gap = 6;
  const top = r.bottom + gap + h <= window.innerHeight ? r.bottom + gap : Math.max(gap, r.top - gap - h);
  pop.style.top  = top + 'px';
  pop.style.left = Math.min(Math.max(gap, r.left), window.innerWidth - w - gap) + 'px';
  (pop.querySelector('.selected') || pop.firstChild).focus();
}

function setupColorSwatches() {
  // Capture phase, so it runs before (and cancels) the browser's own picker,
  // for inputs that exist now and ones settings renders later.
  document.addEventListener('click', e => {
    const input = e.target.closest?.('input[type=color]');
    if (input) {
      e.preventDefault();
      if (!input.disabled) openColorSwatches(input, e.detail === 0); // detail 0: Enter/Space, not a tap
      return;
    }
    if (!e.target.closest?.('#colorSwatchPop')) closeColorSwatches();
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.getElementById('colorSwatchPop')) {
      e.stopPropagation(); // close just the swatches, not the settings modal under them
      closeColorSwatches();
    }
  }, true);
  window.addEventListener('resize', closeColorSwatches);
  document.addEventListener('scroll', closeColorSwatches, true);
}

// ── Calendar Palettes ──

function activePalette() { return CAL_PALETTES[calPalette] || null; }

/** A member's calendar color: their palette slot (list order) while a palette
 *  is on, otherwise their own pick (null = no color). */
function memberColor(m) {
  const p = activePalette();
  if (!p || !m) return m?.color || null;
  return p.people[Math.max(familyMembers.indexOf(m), 0) % p.people.length];
}

/** Every non-member color source, in the order palette slots are handed out:
 *  Google calendars first so the main ones never share a color. */
function paletteSourceKeys() {
  return [
    ...calendarMeta.map(c => c.id), HOLIDAYS_ID, ...icsSubs.map(s => s.id), LC_IDS.birthdays,
    ...schoolPeriods.map(p => 'school_' + p.id), ...recurringItems.map(r => 'rec_' + r.id),
  ];
}

/** A calendar source's color: its palette slot while a palette is on,
 *  otherwise `own`. Group rows with no slot of their own (the School and
 *  Recurring tabs) take the first one. */
function sourceColor(key, own) {
  const p = activePalette();
  if (!p) return own;
  return p.events[Math.max(paletteSourceKeys().indexOf(key), 0) % p.events.length];
}

function applyCalPalette() {
  document.body.classList.toggle('cal-palette-on', !!activePalette());
  // Keeps the old toggle's class, which also strips Tactile decoration (KTD-4).
  document.body.classList.toggle('safe-palette-on', calPalette === 'colorblind');
}

/** Re-stamp event colors and redraw everything that shows them. */
function refreshCalPalette() {
  applyCalPalette();
  if (googleToken) loadAllCalendars();
  else loadIcsSubs().then(() => { renderCalendarTabs(); renderCurrentView(); });
  renderFamilyMemberList();
  renderSettingCalList();
  renderIcsSubList();
  lcRenderSchoolList();
  lcRenderRecurringList();
  lcRenderBdayList();
}

/** Settings preview: each palette's family and event colors. */
function renderCalPalettePreview() {
  const el = document.getElementById('calPalettePreview');
  if (!el) return;
  const p = CAL_PALETTES[document.getElementById('calPaletteSelect').value];
  el.innerHTML = p ? ['people', 'events'].map(k => `<div class="palette-preview-row">
      <span>${k === 'people' ? 'Family' : 'Events'}</span>
      ${p[k].map(c => `<span class="palette-dot" style="background:${c}"></span>`).join('')}
    </div>`).join('') : '';
}

function applyAppTitle() {
  const el = document.querySelector('.cal-app-title');
  if (!el) return;
  const now = new Date();
  const mo = now.getMonth() + 1, day = now.getDate();
  const seasonalEmoji = eggCategories.calendar && (
      (mo === 12 && day === 25) ? '🎄'
    : (mo === 10 && day === 31) ? '🎃'
    : (mo ===  2 && day === 14) ? '💝'
    : null);
  const emoji = seasonalEmoji || appTitleEmoji || '🏠';
  const title = appTitle.trim() || 'Family Hub';
  const parts = title.split(/\s+/);
  let textHtml;
  if (parts.length >= 2) {
    textHtml = parts.slice(0, -1).join(' ') + ' <span>' + parts[parts.length - 1] + '</span>';
  } else {
    textHtml = '<span>' + title + '</span>';
  }
  el.innerHTML = `<button type="button" class="cal-app-emoji" onclick="openMobileLists()" aria-label="Open lists and settings" title="Lists">${emoji}</button><span class="cal-app-title-text">${textHtml}</span>`;
  document.title = title;
  watchAppTitleFit();
}

// Hide the header title outright when the calendar is too narrow to show all
// of it ("Fa…" read as a glitch). It's hidden with visibility, not display,
// so it keeps its box: scrollWidth still reports the full text width, and it
// comes back as soon as the column has room. Width depends on the user's own
// title and on the font, so a fixed CSS breakpoint can't do this.
let _appTitleFitObserver = null;
function syncAppTitleFit() {
  const t = document.querySelector('.cal-card-header .cal-app-title-text');
  if (!t) return;
  t.parentElement.classList.toggle('title-clipped', t.scrollWidth > t.clientWidth + 1);
}
function watchAppTitleFit() {
  if (!_appTitleFitObserver && 'ResizeObserver' in window) {
    const zone = document.querySelector('.cal-card-header .cal-title-zone');
    if (zone) {
      _appTitleFitObserver = new ResizeObserver(syncAppTitleFit);
      _appTitleFitObserver.observe(zone);
      document.fonts?.ready.then(syncAppTitleFit);   // Fraunces swaps in late
    }
  }
  syncAppTitleFit();
}

function applyAssistantName() {
  const name = assistantName.trim() || 'Family Assistant';
  const h2 = document.getElementById('assistantCardTitle');
  if (h2) h2.textContent = name;
  const msgs = document.getElementById('assistantMessages');
  if (msgs) msgs.setAttribute('aria-label', name + ' conversation');
  const input = document.getElementById('assistantInput');
  if (input) input.setAttribute('aria-label', 'Message to ' + name);
  // Widget label in settings
  const widgetLabel = document.getElementById('assistantWidgetLabel');
  if (widgetLabel) widgetLabel.innerHTML = icon('bot', true) + esc(name);
}

// 'auto' only ever resolves to light/dark — Accessible is a deliberate
// manual palette, not something a day/night switch should pick.
function resolveAppMode(mode) {
  if (mode !== 'auto') return mode;
  if (autoThemeBySun) return isNightNow() ? 'dark' : 'light';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function applyAppMode(mode) {
  appMode = mode;
  const effective = resolveAppMode(mode);
  document.body.classList.remove('light-mode', 'colorblind-mode');
  if (effective === 'light')      document.body.classList.add('light-mode');
  if (effective === 'colorblind') document.body.classList.add('colorblind-mode');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = THEME_COLORS[effective] || THEME_COLORS.dark;
  applyPanelArt();
}

// Keep 'auto' in sync with the device's day/night switch — mirrors the
// 'auto' layout-orientation listener below.
window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
  if (appMode === 'auto' && !autoThemeBySun) applyAppMode('auto');
});

// ── Auto theme by sunset ──
// For devices whose OS never switches to dark at night (the Pi wall panel),
// Auto can follow the sun instead. Sunrise/sunset come from the first weather
// location's forecast and are kept as minutes after local midnight, so a
// stale value (weather widget off, offline after a reboot) is only a few
// minutes out. With no weather at all it falls back to 7am to 7pm.
function isNightNow() {
  const rise = sunTimes?.rise ?? 7 * 60;
  const set  = sunTimes?.set  ?? 19 * 60;
  const now  = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  return mins < rise || mins >= set;
}

function rememberSunTimes(riseTs, setTs) {
  if (!riseTs || !setTs) return;
  const minsOf = ts => { const d = new Date(ts * 1000); return d.getHours() * 60 + d.getMinutes(); };
  sunTimes = { rise: minsOf(riseTs), set: minsOf(setTs) };
  localStorage.setItem('fh_sunTimes', JSON.stringify(sunTimes));
  if (appMode === 'auto' && autoThemeBySun) applyAppMode('auto');
}

setInterval(() => {
  if (appMode === 'auto' && autoThemeBySun) applyAppMode('auto');
}, 60 * 1000);

// ── Wall display ──
// Per-device (fh_wallDisplay) look for a wall panel read from across the room:
// a flatter type scale on <html> (family-hub.css § Wall display) that grows
// small text a lot and event titles a little, plus eventFill()'s deeper fills.
// Replaces zooming the whole page, which made events huge before chips and
// sidebar text were readable.
function applyWallDisplay() {
  document.documentElement.classList.toggle('wall-display', wallDisplay);
}

function applyTvMode(on) {
  if (on !== undefined) tvMode = on;
  if (tvMode) {
    document.body.classList.add('tv-mode');
  } else {
    document.body.classList.remove('tv-mode');
  }
  localStorage.setItem('fh_tvMode', JSON.stringify(tvMode));
}

// Hide cursor after 4 s of inactivity in TV mode
let _tvCursorTimer = null;
document.addEventListener('mousemove', () => {
  if (!tvMode) return;
  document.body.classList.remove('tv-cursor-hidden');
  clearTimeout(_tvCursorTimer);
  _tvCursorTimer = setTimeout(() => { if (tvMode) document.body.classList.add('tv-cursor-hidden'); }, 4000);
});

// Escape exits TV mode
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && tvMode) { applyTvMode(false); showToast('TV mode off', 1800); }
});

function applyLayoutMode(mode) {
  if (mode !== undefined) layoutMode = mode;
  document.body.classList.remove('portrait-mode', 'force-landscape', 'auto-portrait');
  if (layoutMode === 'portrait')  document.body.classList.add('portrait-mode');
  if (layoutMode === 'landscape') document.body.classList.add('force-landscape');
  // 'auto' = class toggled by orientation media query listener
  if (layoutMode === 'auto') {
    if (window.matchMedia('(orientation: portrait)').matches) {
      document.body.classList.add('auto-portrait');
    }
  }
  syncBesidePlacement();   // portrait has no room for the beside column
}

// Keep auto-portrait in sync with device orientation changes
window.matchMedia('(orientation: portrait)').addEventListener('change', () => {
  if (layoutMode === 'auto') applyLayoutMode();
});

// Unknown ids fall back to Tactile, so a stale fh_theme never wedges the UI.
function applyTheme(theme) {
  if (!THEMES.some(t => t.id === theme)) theme = 'tactile';
  appTheme = theme;
  THEMES.forEach(t => {
    if (t.id !== 'tactile') document.body.classList.toggle('theme-' + t.id, t.id === theme);
  });
  applyThemeCaptions();
  applyPanelArt();
  applyHolidayFlair();
}

// ── Holiday flair (Comic, December) ──
// Garland across the top of the page, a ribbon and bow on the clock panel and
// paper snowflakes taped in the gutters. JS only sets html.holiday-flair (Comic,
// December, the per-device switch on); family-hub.css draws it under Panels
// only, and not in Accessible, which gets no art either. Rechecked hourly, so
// the wall panel takes it down on New Year's Day without a reload.
function applyHolidayFlair() {
  const on = holidayFlair && appTheme === 'comic' && new Date().getMonth() === 11;
  document.documentElement.classList.toggle('holiday-flair', on);
}
setInterval(applyHolidayFlair, 60 * 60 * 1000);

function setTheme(theme) {
  applyTheme(theme);
  localStorage.setItem('fh_theme', appTheme);
  highlightThemeButtons();
  // Comic is drawn for the panel grid, but Standard is a supported pairing:
  // suggest Panels, don't switch.
  if (theme === 'comic' && appLayout !== 'panels' && PANELS_MQ.matches) {
    showToast('Comic looks best with the Panels layout', 4000);
  }
}

// Swap each card title the theme captions; restore the rest. The title is the
// h2's last text node (an icon <svg> comes first).
function applyThemeCaptions() {
  const captions = THEME_CAPTIONS[appTheme] || {};
  const cal = document.getElementById('calCaption');
  if (cal) {
    cal.textContent = captions.calendar?.[calView] || '';
    cal.hidden = !cal.textContent;
  }
  const ids = new Set(Object.values(THEME_CAPTIONS).flatMap(Object.keys));
  ids.delete('calendar');
  ids.forEach(id => {
    const h2 = document.querySelector(`#${id} .card-header h2`);
    const node = h2 && [...h2.childNodes].reverse().find(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (!node) return;
    if (h2.dataset.plainTitle === undefined) h2.dataset.plainTitle = node.textContent;
    node.textContent = captions[id] || h2.dataset.plainTitle;
    h2.classList.toggle('narrator-caption', !!captions[id]);
  });
}

// ── POW! (Comic only) ──
// A short burst over a to-do's checkbox as it's checked off. Skipped under
// prefers-reduced-motion; the element removes itself when the animation ends.
function comicPow(anchor) {
  if (appTheme !== 'comic' || !anchor) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = anchor.getBoundingClientRect();
  const pow = document.createElement('div');
  pow.className = 'comic-pow';
  pow.setAttribute('aria-hidden', 'true');
  pow.textContent = 'POW!';
  pow.style.left = `${r.left + r.width / 2}px`;
  pow.style.top  = `${r.top + r.height / 2}px`;
  pow.addEventListener('animationend', () => pow.remove(), { once: true });
  setTimeout(() => pow.remove(), 1500);   // in case the animation never runs
  document.body.appendChild(pow);
}

// Settings → Look & Feel → Theme buttons, built from THEMES.
function renderThemeButtons() {
  const wrap = document.getElementById('themeButtons');
  if (!wrap) return;
  wrap.innerHTML = THEMES.map(t =>
    `<button type="button" id="themeBtn-${t.id}" class="btn btn-sm" onclick="setTheme('${t.id}')" ` +
    `style="flex:1;min-width:90px;display:flex;align-items:center;justify-content:center;gap:5px">${icon(t.icon)}${t.label}</button>`
  ).join('');
  highlightThemeButtons();
}

function highlightThemeButtons() {
  THEMES.forEach(t => {
    const btn = document.getElementById('themeBtn-' + t.id);
    if (btn) btn.className = 'btn btn-sm' + (appTheme === t.id ? ' btn-mode-active' : '');
  });
}

// ── Layout axis (Standard / Panels) ──
// Unknown ids fall back to Standard, like applyTheme().
function applyLayout(layout) {
  if (!LAYOUTS.some(l => l.id === layout)) layout = 'standard';
  appLayout = layout;
  document.documentElement.dataset.layout = layout;
  syncBesidePlacement();   // Panels has no beside column
  applyPanelSlots();
  applyWidgetVisibility(); // Year's card visibility differs under Panels; also renders the panels
  updateHeroCard();
  renderMealsPanel();
}

function setLayout(layout) {
  const was = panelsActive();
  applyLayout(layout);
  localStorage.setItem('fh_appLayout', appLayout);
  // Panels' calendar is a narrow column: Month doesn't fit, so land on Week.
  if (!was && panelsActive() && calView === 'month') switchCalView('week');
  highlightLayoutButtons();
  renderPanelSlotPicker();
}

function renderLayoutButtons() {
  const wrap = document.getElementById('layoutButtons');
  if (!wrap) return;
  wrap.innerHTML = LAYOUTS.map(l =>
    `<button type="button" id="layoutBtn-${l.id}" class="btn btn-sm" onclick="setLayout('${l.id}')" ` +
    `style="flex:1;min-width:90px;display:flex;align-items:center;justify-content:center;gap:5px">${icon(l.icon)}${l.label}</button>`
  ).join('');
  highlightLayoutButtons();
}

function highlightLayoutButtons() {
  LAYOUTS.forEach(l => {
    const btn = document.getElementById('layoutBtn-' + l.id);
    if (btn) btn.className = 'btn btn-sm' + (appLayout === l.id ? ' btn-mode-active' : '');
  });
}

// Crossing the Panels breakpoint flips the beside-column gate.
PANELS_MQ.addEventListener('change', () => { syncBesidePlacement(); applyWidgetVisibility(); updateHeroCard(); });

// ── Panel slots (Panels only) ──
// The grid has fixed slots (PANEL_SLOTS); which content sits in each is per
// device (fh_panelSlots, slot -> content), picked in Settings → Look & Feel.
// applyPanelSlots() sets --place-<content>: <slot> on .layout, and each
// content's grid-area in family-hub.css reads that variable, so nothing is
// reparented. Picking content that's already elsewhere swaps the two.
const PANEL_SLOTS = [
  { id: 'big',  label: 'Large, top left' },
  { id: 'top',  label: 'Under the large, left' },
  { id: 'b4',   label: 'Under the large, right' },
  { id: 'b5',   label: 'Under that, small' },
  { id: 'b3',   label: 'Bottom left (wide)' },
  { id: 'side', label: 'Center column' },
  { id: 'b1',   label: 'Under the center, left' },
  { id: 'b2',   label: 'Under the center, right' },
  { id: 'tall', label: 'Right column' },
];
const PANEL_CONTENTS = [
  { id: 'hero',     label: 'Clock and next event' },
  { id: 'more',     label: 'More cards (tabs)' },
  { id: 'weather',  label: 'Weather' },
  { id: 'small',    label: 'Quote, joke and word (rotating)' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'todo',     label: 'To-Do' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'meals',    label: 'Meals' },
  { id: 'countdown', label: 'Countdowns' },
];
// Budget has no panel (2026-12-09: Matt chose Meals over a short Budget strip)
const PANEL_SLOT_DEFAULTS = { big: 'hero', tall: 'more', top: 'weather', side: 'calendar',
  b1: 'todo', b2: 'shopping', b3: 'meals', b4: 'small', b5: 'countdown' };
// A saved map must place every content exactly once, or it's ignored.
function loadPanelSlots() {
  const saved = lsGet('fh_panelSlots', null);
  const ok = saved && PANEL_SLOTS.every(sl => PANEL_CONTENTS.some(c => c.id === saved[sl.id]))
    && new Set(PANEL_SLOTS.map(sl => saved[sl.id])).size === PANEL_SLOTS.length;
  return ok ? saved : { ...PANEL_SLOT_DEFAULTS };
}
let panelSlots = loadPanelSlots();

function applyPanelSlots() {
  const layout = document.querySelector('.layout');
  if (!layout) return;
  PANEL_SLOTS.forEach(sl => layout.style.setProperty(`--place-${panelSlots[sl.id]}`, sl.id));
}

function setPanelSlot(slot, content) {
  const from = PANEL_SLOTS.find(sl => panelSlots[sl.id] === content)?.id;
  if (from && from !== slot) panelSlots[from] = panelSlots[slot];
  panelSlots[slot] = content;
  localStorage.setItem('fh_panelSlots', JSON.stringify(panelSlots));
  applyPanelSlots();
  renderPanelSlotPicker();
}

function resetPanelSlots() {
  panelSlots = { ...PANEL_SLOT_DEFAULTS };
  localStorage.removeItem('fh_panelSlots');
  applyPanelSlots();
  renderPanelSlotPicker();
}

// Settings: one dropdown per slot, shown only while Panels is the layout.
function renderPanelSlotPicker() {
  const wrap = document.getElementById('panelSlotPicker');
  if (!wrap) return;
  wrap.style.display = appLayout === 'panels' ? '' : 'none';
  if (appLayout !== 'panels') return;
  wrap.innerHTML = '<div class="panel-slot-title">What goes where</div>' + PANEL_SLOTS.map(sl =>
    `<label class="panel-slot-row"><span>${esc(sl.label)}</span>` +
    `<select onchange="setPanelSlot('${sl.id}', this.value)">` +
    PANEL_CONTENTS.map(c => `<option value="${c.id}"${panelSlots[sl.id] === c.id ? ' selected' : ''}>${esc(c.label)}</option>`).join('') +
    `</select></label>`
  ).join('') + '<button type="button" class="btn btn-sm" onclick="resetPanelSlots()">Reset arrangement</button>';
}

// ── Small-card carousel (Panels only) ──
// Quote, Dad Joke and Word of the Day share one slot. The shown card gets
// .carousel-on; it moves on every PANEL_CAROUSEL_MS, and a dot picks one
// (which restarts the wait). Only cards this device shows take part.
const PANEL_CAROUSEL_CARDS = ['quoteCard', 'dadjokeCard', 'wotdCard'];
const PANEL_CAROUSEL_MS = 20000;
let panelCarouselIdx = 0;
let _panelCarouselTimer = null;

function panelCarouselCards() {
  return PANEL_CAROUSEL_CARDS.map(id => document.getElementById(id)).filter(el => el && el.style.display !== 'none');
}

function renderPanelCarousel() {
  const cards = panelCarouselCards();
  if (panelCarouselIdx >= cards.length) panelCarouselIdx = 0;
  PANEL_CAROUSEL_CARDS.forEach(id => document.getElementById(id)?.classList.toggle('carousel-on', cards[panelCarouselIdx]?.id === id));
  const dots = document.getElementById('panelCarouselDots');
  if (dots) dots.innerHTML = cards.length < 2 ? '' : cards.map((el, i) => {
    const label = esc((el.querySelector('.card-header h2')?.textContent || '').trim());
    return `<button type="button" class="panel-dot${i === panelCarouselIdx ? ' active' : ''}" onclick="showPanelCarousel(${i})" ` +
      `title="${label}" aria-label="${label}" aria-pressed="${i === panelCarouselIdx}"></button>`;
  }).join('');
  clearTimeout(_panelCarouselTimer);
  if (panelsActive() && cards.length > 1) {
    _panelCarouselTimer = setTimeout(() => showPanelCarousel(panelCarouselIdx + 1), PANEL_CAROUSEL_MS);
  }
}

function showPanelCarousel(i) {
  const n = panelCarouselCards().length || 1;
  panelCarouselIdx = ((i % n) + n) % n;
  renderPanelCarousel();
}

// ── News and stocks ticker (Panels only) ──
// renderNewsCard()/renderStockCard() keep their last data here and re-render
// the ticker. It shows what the News and Stocks widgets would, so each one's
// Widget Layout switch still decides whether it appears.
let panelTickerNews = [];
let panelTickerQuotes = [];

function renderPanelTicker() {
  const box = document.getElementById('panelTicker');
  const track = box?.querySelector('.panel-ticker-track');
  if (!track) return;
  const parts = [];
  if (widgetVisibility.stock) panelTickerQuotes.forEach(q => {
    const ch = q.regularMarketChangePercent;
    const chg = ch == null ? '' : ` <span class="${ch >= 0 ? 'tick-up' : 'tick-down'}">${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%</span>`;
    parts.push(`<span class="tick-item"><b>${esc(q.symbol)}</b> $${esc(q.regularMarketPrice?.toFixed(2) ?? '—')}${chg}</span>`);
  });
  if (widgetVisibility.news) panelTickerNews.forEach(n =>
    parts.push(`<span class="tick-item"><b>${esc(n.source)}</b> ${esc(n.title)}</span>`));
  box.classList.toggle('empty', !parts.length);
  // Two copies so the -50% scroll loops without a seam; slower for more text.
  const run = parts.join('<span class="tick-sep">•</span>');
  track.innerHTML = run ? `${run}<span class="tick-sep">•</span>${run}<span class="tick-sep">•</span>` : '';
  track.style.animationDuration = `${Math.max(30, parts.length * 8)}s`;
}

// ── Year at a Glance drawer (Panels only) ──
// The Year card slides in from the right edge over the grid. The bottom
// strip's Year button and any tap outside the drawer close it.
function toggleYearDrawer(open) {
  const want = open ?? !document.documentElement.classList.contains('year-drawer-open');
  document.documentElement.classList.toggle('year-drawer-open', want);
  document.getElementById('panelYearBtn')?.setAttribute('aria-expanded', String(want));
  document.getElementById('panelYearBtn')?.classList.toggle('active', want);
  if (want) renderYearCard();   // twelve months under Panels, two in Standard
}
document.addEventListener('pointerdown', e => {
  if (!document.documentElement.classList.contains('year-drawer-open')) return;
  if (e.target.closest('#yearCard, #panelYearBtn')) return;
  toggleYearDrawer(false);
}, true);   // capture: some cards stop pointer events from bubbling

// ── Panel art (Panels only) ──
// The clock (hero) panel's picture, listed in art/manifest.json by theme,
// then picture, then day/night. Day/night follows the resolved Colors (Light =
// day, Dark = night); Accessible gets no art. The weather pictures
// (weather-<cond>) win, falling back storm -> rain and fog -> clouds, then to
// the plain 'hero' picture; with none the panel keeps its flat fill.
// applyPanelArt() only sets --panel-art-hero on .layout and .has-art on the
// hero; family-hub.css decides how it shows.
let panelArt = null;      // the manifest, once loaded
let panelArtWx = null;    // current weather condition, from renderWeather
const WX_ART_KEY = { Clear: 'clear', Clouds: 'clouds', Rain: 'rain', Drizzle: 'rain', Snow: 'snow',
  Thunderstorm: 'storm', Fog: 'fog', Mist: 'fog', Haze: 'fog' };
const WX_ART_FALLBACK = { storm: 'rain', fog: 'clouds' };
// Card id -> [manifest picture, treatment]. Text-heavy panels (the calendar,
// weather) get none. The "more" cards share one band, shown on whichever is chosen.
const PANEL_ART_CARDS = {
  todoCard: ['spot-todo', 'spot'],
  shopCard: ['spot-shopping', 'spot'],
  mealsPanel: ['spot-meals', 'spot'],
  quoteCard: ['faded-quote', 'faded'], dadjokeCard: ['faded-joke', 'faded'], wotdCard: ['faded-wotd', 'faded'],
  assistantCard: ['band-more', 'band'], haCard: ['band-more', 'band'],
  choreCard: ['band-more', 'band'],
};

async function loadPanelArt() {
  try {
    const res = await fetch('art/manifest.json');
    panelArt = res.ok ? await res.json() : {};
  } catch (err) {
    panelArt = {};
    logError('panelArt', err);
  }
  applyPanelArt();
}

function setPanelArtWeather(condition) {
  panelArtWx = condition;
  applyPanelArt();
}

function applyPanelArt() {
  const layout = document.querySelector('.layout');
  if (!layout || !panelArt) return;
  const cls = document.body.classList;
  // Day or night follows the sun once the weather says which (a Light page
  // after sunset showed a sunny yard under a moon icon); Colors until then
  const night = lastWxData ? !!lastWxData.night : !cls.contains('light-mode');
  const time = cls.contains('colorblind-mode') ? null : night ? 'night' : 'day';
  const set = panelArt[appTheme] || {};
  const pick = key => (time && set[key]?.[time]) || null;
  const wx = WX_ART_KEY[panelArtWx] || null;
  let wxUrl = wx && pick('weather-' + wx);
  if (!wxUrl && WX_ART_FALLBACK[wx]) wxUrl = pick('weather-' + WX_ART_FALLBACK[wx]);
  // The weather pictures go behind the clock, not the weather panel: the
  // weather panel's text fought them (2026-12-08). The house picture is the
  // fallback before weather loads or when the condition has no art.
  const url = wxUrl || pick('hero');
  layout.style.setProperty('--panel-art-hero', url ? `url("${url}")` : 'none');
  document.getElementById('heroCard')?.classList.toggle('has-art', !!url);
  // The other panels: a small spot drawing in a corner, a picture band along
  // the bottom, or a faded picture behind a line or two of big type, chosen
  // by how much text each carries (PANEL_ART_CARDS)
  // A picture's "-winter" version wins December to February and its "-summer"
  // one June to August, when the set has one; in December a "-december"
  // version (holiday decorations) beats both
  const month = new Date().getMonth();
  const season = [11, 0, 1].includes(month) ? 'winter' : [5, 6, 7].includes(month) ? 'summer' : null;
  for (const [id, [key, kind]] of Object.entries(PANEL_ART_CARDS)) {
    const el = document.getElementById(id);
    if (!el) continue;
    const art = (month === 11 && pick(key + '-december')) || (season && pick(key + '-' + season)) || pick(key);
    el.style.setProperty('--panel-art', art ? `url("${art}")` : 'none');
    el.classList.toggle('art-' + kind, !!art);
  }
}

// ── More panel (Panels only) ──
// Cards you tap (PANEL_MORE_CARDS) share the "more" slot (beside the hero
// by default), one at a time, picked by labeled tabs in #panelMoreTabs.
// Only cards the device shows (Widget Layout) get a tab. The chosen card gets
// .panel-more, which family-hub.css places in the slot; nothing is reparented.
// Countdowns left these for a small panel of its own (2026-12-09: a near-empty
// full-height column)
const PANEL_MORE_CARDS = ['assistantCard', 'haCard', 'choreCard'];
let panelMoreCard = localStorage.getItem('fh_panelMore') || '';

function renderPanelMoreTabs() {
  const wrap = document.getElementById('panelMoreTabs');
  if (!wrap) return;
  const cards = PANEL_MORE_CARDS.map(id => document.getElementById(id))
    .filter(el => el && el.style.display !== 'none');
  const current = cards.find(el => el.id === panelMoreCard) || cards[0];
  PANEL_MORE_CARDS.forEach(id => document.getElementById(id)?.classList.toggle('panel-more', id === current?.id));
  renderPanelCarousel();
  renderPanelTicker();
  // Year lives in a drawer under Panels, whatever its Standard placement
  const year = document.getElementById('yearCard');
  if (year && panelsActive()) {
    year.style.display = widgetVisibility.yearstrip ? '' : 'none';
    // its Standard home may be the bottom strip, hidden above when it held no
    // other card; under Panels the strip is display: contents, so let it be
    const strip = document.getElementById('bottomStrip');
    if (strip) strip.style.display = '';
  }
  const yearBtn = document.getElementById('panelYearBtn');
  if (yearBtn) yearBtn.style.display = widgetVisibility.yearstrip ? '' : 'none';
  if (!panelsActive() || !widgetVisibility.yearstrip) toggleYearDrawer(false);
  wrap.innerHTML = cards.map(el => {
    const h2 = el.querySelector('.card-header h2');
    const label = esc((h2?.textContent || '').trim());
    const ic = h2?.querySelector('use')?.getAttribute('href')?.replace('#i-', '') || 'layout-grid';
    return `<button type="button" class="cal-view-tab${el === current ? ' active' : ''}" ` +
      `onclick="setPanelMoreCard('${el.id}')" title="${label}" aria-label="${label}" ` +
      `aria-pressed="${el === current}">${icon(ic, true)}${label}</button>`;
  }).join('');
}

function setPanelMoreCard(id) {
  panelMoreCard = id;
  localStorage.setItem('fh_panelMore', id);
  renderPanelMoreTabs();
}

// ── Hero card (Panels only) ──
// Clock, date and the next event. Hidden in Standard by CSS; updateHeroCard()
// skips the work while it isn't shown.
// ── Meals panel (Panels only) ──
// The next seven days of the shared meal plan, dinner first (else the first
// meal planned). Tap a day to open its meal, or the planner when it's empty.
function renderMealsPanel() {
  const wrap = document.getElementById('mealsPanelDays');
  if (!wrap || !panelsActive()) return;
  wrap.innerHTML = '';
  const today = new Date();
  for (let i = 0; i < 7; i++) {
    const dateKey = localDateKey(addDays(today, i));
    const meals = mealPlan[dateKey] || {};
    const type = ['dinner', 'lunch', 'breakfast'].find(t => meals[t]);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'meals-panel-day' + (i === 0 ? ' today' : '') + (type ? '' : ' empty');
    const dow = document.createElement('span');
    dow.className = 'meals-panel-dow';
    dow.textContent = i === 0 ? 'Today' : addDays(today, i).toLocaleDateString([], { weekday: 'short' });
    const name = document.createElement('span');
    name.className = 'meals-panel-name';
    name.textContent = type ? meals[type].name : '+ plan';
    btn.append(dow, name);
    btn.onclick = () => type ? openMealDetail(dateKey, type) : openMealModal(dateKey, 'all');
    wrap.appendChild(btn);
  }
}

function updateHeroCard() {
  if (!panelsActive()) return;
  const now = new Date();
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  set('heroTime', now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  set('heroDate', now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }));
  // Weather, the next few events, to-dos due and the nearest countdown, so
  // the biggest panel says what the day holds (2026-12-09)
  set('heroWx', lastWxData ? `${wxIcon(lastWxData.icon, lastWxData.night)} ${lastWxData.temp}° ${lastWxData.desc || ''}`.trim() : '');
  const evs = upcomingCalendarEvents(3);
  const list = document.getElementById('heroEvents');
  if (list) list.innerHTML = evs.length ? evs.map(e => `<li>${esc(e)}</li>`).join('') : '<li>Nothing else today</li>';
  const due = todosDueOnDate(localDateKey(now)).length;
  set('heroTodos', due ? `${due} to-do${due === 1 ? '' : 's'} due today` : '');
  const cd = countdowns.map(c => ({ ...c, days: countdownDays(c) })).filter(c => c.days >= 0).sort((a, b) => a.days - b.days)[0];
  set('heroCountdown', cd ? `${cd.emoji || '⏳'} ${cd.days === 0 ? 'Today' : cd.days + (cd.days === 1 ? ' day' : ' days')}: ${cd.label}` : '');
}
setInterval(updateHeroCard, 15000);

function setAppMode(mode) {
  applyAppMode(mode);
  localStorage.setItem('fh_mode', mode);
  document.getElementById('modeAuto').className           = 'btn btn-sm' + (mode === 'auto'           ? ' btn-mode-active' : '');
  document.getElementById('modeLight').className          = 'btn btn-sm' + (mode === 'light'          ? ' btn-mode-active' : '');
  document.getElementById('modeDark').className           = 'btn btn-sm' + (mode === 'dark'           ? ' btn-mode-active' : '');
  document.getElementById('modeColorblind').className     = 'btn btn-sm' + (mode === 'colorblind'     ? ' btn-mode-active' : '');
}

// Renders the Easter Egg franchise picker from the EASTER_EGG_FRANCHISES
// registry, so adding a franchise needs no markup edits. Deferred-until-Save,
// same as the egg category checkboxes above it.
function renderEggFranchiseChips() {
  const wrap = document.getElementById('eggFranchiseChips');
  if (!wrap) return;
  wrap.innerHTML = EASTER_EGG_FRANCHISES.map(f =>
    `<button type="button" class="btn btn-sm egg-franchise-chip${eggFranchises[f.id] ? ' btn-mode-active' : ''}" ` +
    `data-egg-id="${f.id}" style="font-size:.75rem;padding:4px 10px" onclick="this.classList.toggle('btn-mode-active')">${f.label}</button>`
  ).join('');
}

function setAllEggFranchiseChips(on) {
  document.querySelectorAll('.egg-franchise-chip').forEach(btn => btn.classList.toggle('btn-mode-active', on));
}

// ── Motion ─────────────────────────────────────────────────────
// Per-device switches for the endless animations (plus the frosted-glass blur). Each one keeps the browser
// repainting forever; on the Pi 3 wall panel the weather set alone pinned a
// core (~33% → 7% idle CPU with them paused). Stored per device in
// fh_motionOff (a phone and the panel want different answers) and applied as
// body.no-anim-<key> classes that family-hub.css § Motion switches keys on.
const MOTION_ANIMS = [
  { key: 'wxIcon',      icon: 'cloud-sun', label: 'Weather icon',      sub: 'Drifting cloud, turning sun, bobbing rain' },
  { key: 'sunGlow',     icon: 'sun', label: 'Sun glow',          sub: 'Pulse on the daylight arc' },
  { key: 'moonGlow',    icon: 'moon', label: 'Full-moon glow',    sub: 'Only on full-moon nights' },
  { key: 'wxTicker',    icon: 'scroll-text', label: 'Weather tickers',   sub: 'Scrolling forecast lines (swipe them by hand when off)' },
  { key: 'asstTicker',  icon: 'bot', label: 'Assistant prompts', sub: 'Scrolling suggestion chips' },
  { key: 'statusPulse', icon: 'circle-alert', label: 'Status warning',    sub: 'Red pulse when something needs fixing' },
  { key: 'choreBadge',  icon: 'star', label: 'Chore reward',       sub: 'Pulsing Redeem button' },
  // Not an animation, but the same per-device switch: backdrop blur is redrawn on every
  // frame of a swipe, and turning it off halved the panel's longest frames (1.1s → 0.5s).
  { key: 'glass',       icon: 'gem', label: 'Frosted glass',     sub: 'Blur behind cards. Off makes swipes and view changes about twice as quick on a Pi' },
];

function applyMotion() {
  MOTION_ANIMS.forEach(a => document.body.classList.toggle('no-anim-' + a.key, motionOff.includes(a.key)));
}

function renderMotionToggles() {
  document.getElementById('motionToggles').innerHTML = MOTION_ANIMS.map(a => `
    <div class="toggle-row" style="flex:1 1 200px">
      <label class="toggle-switch">
        <input type="checkbox" id="motion-${a.key}"${motionOff.includes(a.key) ? '' : ' checked'} />
        <span class="toggle-track"></span>
      </label>
      <div>
        <div class="toggle-label">${icon(a.icon, true)}${a.label}</div>
        <div class="toggle-sub">${a.sub}</div>
      </div>
    </div>`).join('');
}

// ── On-Screen Keyboard ─────────────────────────────────────────
// A lightweight touch keyboard for keyboardless wall displays. Opt-in via
// Settings → Look (fh_osk); never on phones (they have a native keyboard).
// Pops up when any text-like field (OSK_FIELDS) is focused and types into it,
// dispatching real `input` events so field handlers (e.g. geocode) still fire.
// A selector rather than a per-field attribute, so fields built at runtime
// (Settings lists, Shopping/To-Do rows) get it too. While it's up the page
// shrinks above it (html.osk-open), so a field near the bottom never hides
// underneath it.
let oskEl       = null;    // keyboard container (built once, appended to body)
let oskTarget   = null;    // the input/textarea currently receiving keys
let oskLayer    = 'letters'; // 'letters' | 'symbols'
let oskShift    = false;   // one-shot shift for the next letter
const OSK_FIELDS = 'textarea:not([readonly]):not([disabled]),'
  + 'input:is(:not([type]),[type=text],[type=search],[type=url],[type=email],[type=tel],[type=password],[type=number])'
  + ':not([readonly]):not([disabled])';
const isOskField = el => !!(el && el.matches && el.matches(OSK_FIELDS));

const OSK_LAYOUTS = {
  letters: [
    ['q','w','e','r','t','y','u','i','o','p'],
    ['a','s','d','f','g','h','j','k','l'],
    ['⇧','z','x','c','v','b','n','m','⌫'],
    ['?123',',','␣','.','↵'],
  ],
  symbols: [
    ['1','2','3','4','5','6','7','8','9','0'],
    ['@','#','$','_','&','-','+','(',')','/'],
    ['*','"',"'",':',';','!','?','⌫'],
    ['ABC',',','␣','.','↵'],
  ],
};

function buildOnScreenKeyboard() {
  if (oskEl) return oskEl;
  oskEl = document.createElement('div');
  oskEl.className = 'osk';
  oskEl.setAttribute('role', 'group');
  oskEl.setAttribute('aria-label', 'On-screen keyboard');
  // Keep focus on the target: prevent the mousedown from blurring the field.
  oskEl.addEventListener('mousedown', e => e.preventDefault());
  document.body.appendChild(oskEl);
  return oskEl;
}

function renderOnScreenKeyboard() {
  if (!oskEl) return;
  oskEl.innerHTML = '';
  const rows = OSK_LAYOUTS[oskLayer];
  rows.forEach((row, ri) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'osk-row';
    row.forEach(key => {
      const btn = document.createElement('div');
      btn.className = 'osk-key';
      let label = key;
      if (key === '␣') { btn.classList.add('osk-space'); label = ''; }
      else if (key === '⌫' || key === '↵' || key === '⇧' || key === '?123' || key === 'ABC') btn.classList.add('osk-wide');
      if (key === '↵') btn.classList.add('osk-enter');
      if (key === '?123' || key === 'ABC') btn.classList.add('osk-fn');
      if (key === '⇧' && oskShift) btn.classList.add('osk-active');
      // Letters follow shift state
      if (oskLayer === 'letters' && /^[a-z]$/.test(key) && oskShift) label = key.toUpperCase();
      btn.textContent = label;
      btn.addEventListener('click', () => onOskKey(key));
      rowEl.appendChild(btn);
    });
    // Trailing dismiss key on the last row
    if (ri === rows.length - 1) {
      const hide = document.createElement('div');
      hide.className = 'osk-key osk-fn osk-hide';
      hide.textContent = '⌨✕';
      hide.title = 'Hide keyboard';
      hide.addEventListener('click', hideOnScreenKeyboard);
      rowEl.appendChild(hide);
    }
    oskEl.appendChild(rowEl);
  });
}

function onOskKey(key) {
  switch (key) {
    case '⌫':  oskBackspace(); return;
    case '↵':  oskEnter();     return;
    case '␣':  oskInsert(' '); return;
    case '⇧':  oskShift = !oskShift; renderOnScreenKeyboard(); return;
    case '?123': oskLayer = 'symbols'; renderOnScreenKeyboard(); return;
    case 'ABC':  oskLayer = 'letters'; renderOnScreenKeyboard(); return;
    default: {
      const ch = (oskLayer === 'letters' && oskShift && /^[a-z]$/.test(key)) ? key.toUpperCase() : key;
      oskInsert(ch);
      if (oskShift) { oskShift = false; renderOnScreenKeyboard(); }
    }
  }
}

function oskInsert(ch) {
  const el = oskTarget;
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end   = el.selectionEnd   ?? el.value.length;
  el.value = el.value.slice(0, start) + ch + el.value.slice(end);
  const caret = start + ch.length;
  try { el.setSelectionRange(caret, caret); } catch {}
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function oskBackspace() {
  const el = oskTarget;
  if (!el) return;
  let start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd   ?? el.value.length;
  if (start === end) { if (start === 0) return; start--; }
  el.value = el.value.slice(0, start) + el.value.slice(end);
  try { el.setSelectionRange(start, start); } catch {}
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function oskEnter() {
  const el = oskTarget;
  if (!el) return;
  if (el.tagName === 'TEXTAREA') { oskInsert('\n'); return; }
  // Fire the field's own Enter handler (e.g. assistantInput → send), then, if
  // the field is still focused and non-empty behavior didn't move on, leave it.
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}

function showOnScreenKeyboard(target) {
  if (!oskEnabled || isMobile) return;
  buildOnScreenKeyboard();
  oskTarget = target;
  // Number and phone fields open on the digits layer.
  oskLayer = /^(number|tel)$/.test(target.type) ? 'symbols' : 'letters';
  oskShift = false;
  renderOnScreenKeyboard();
  oskEl.classList.add('visible');
  const root = document.documentElement;
  root.style.setProperty('--osk-h', oskEl.offsetHeight + 'px');
  root.classList.add('osk-open');
  requestAnimationFrame(() => target.scrollIntoView({ block: 'nearest' }));
}

function hideOnScreenKeyboard() {
  if (oskEl) oskEl.classList.remove('visible');
  document.documentElement.classList.remove('osk-open');
  oskTarget = null;
}

function initOnScreenKeyboard() {
  document.addEventListener('focusin', e => {
    if (!oskEnabled || isMobile) return;
    const t = e.target;
    if (isOskField(t)) showOnScreenKeyboard(t);
  });
  // After ⌨✕ the field keeps focus, so tapping it again fires no focusin.
  document.addEventListener('click', e => {
    if (!oskEnabled || isMobile || oskEl?.classList.contains('visible')) return;
    if (isOskField(e.target) && e.target === document.activeElement) showOnScreenKeyboard(e.target);
  });
  document.addEventListener('focusout', () => {
    if (!oskEl || !oskEl.classList.contains('visible')) return;
    // Defer so a focus move to another text field keeps the keyboard up.
    setTimeout(() => {
      if (!isOskField(document.activeElement)) hideOnScreenKeyboard();
    }, 120);
  });
}

// ── Focus trap ─────────────────────────────────────────────────
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
let _focusTrapCleanup = null;

function trapFocus(modalEl, returnEl, onEscape) {
  if (_focusTrapCleanup) _focusTrapCleanup();
  const focusable = () => [...modalEl.querySelectorAll(FOCUSABLE)].filter(el => !el.closest('[style*="display:none"]') && el.offsetParent !== null);
  requestAnimationFrame(() => { const f = focusable()[0]; if (f) f.focus(); });
  function onKeyDown(e) {
    if (e.key === 'Escape') { if (onEscape) onEscape(); return; }
    if (e.key !== 'Tab') return;
    const els = focusable();
    if (!els.length) { e.preventDefault(); return; }
    if (e.shiftKey) { if (document.activeElement === els[0])      { e.preventDefault(); els.at(-1).focus(); } }
    else            { if (document.activeElement === els.at(-1))   { e.preventDefault(); els[0].focus(); } }
  }
  document.addEventListener('keydown', onKeyDown);
  _focusTrapCleanup = () => {
    document.removeEventListener('keydown', onKeyDown);
    _focusTrapCleanup = null;
    if (returnEl) returnEl.focus();
  };
}

function releaseFocusTrap() {
  if (_focusTrapCleanup) _focusTrapCleanup();
}

// ── Settings modal ─────────────────────────────────────────────
// Grouped nav structure — single source of truth for the settings shell.
// Add/reorder settings by editing this; the nav renders from it.
// `desktopOnly` marks settings for a feature with no mobile surface at all —
// the screensaver (never runs under 640px), the Mowing widget (sidebar-only,
// unreachable on mobile), and widget placement/Weather/Feeds/Chores (either
// a desktop-only concept or a widget with no mobile card). renderSettingsNav()
// drops these on mobile so Preferences only lists things that actually do
// something from a phone. Assistant is reachable here (its API key needs
// setting from a phone too) since its card now has a mobile surface — see
// MOBILE_SHEET_SECTIONS.
const SETTINGS_GROUPS = [
  { label: 'General', items: [
    { tab: 'look',        icon: 'palette', label: 'Look & Feel' },
    { tab: 'screensaver', icon: 'image', label: 'Images', desktopOnly: true },
    { tab: 'family',      icon: 'users', label: 'Family' },
    { tab: 'assistant',   icon: 'bot', label: 'Assistant' },
  ]},
  { label: 'Calendar', items: [
    { tab: 'calendar', icon: 'calendar', label: 'Calendar' },
    { tab: 'school',   icon: 'school', label: 'School' },
    { tab: 'events',   icon: 'lightbulb', label: 'Events' },
    { tab: 'mow',      icon: 'sprout', label: 'Mowing', desktopOnly: true },
  ]},
  { label: 'Widgets', items: [
    { tab: 'widgets',  icon: 'layout-grid', label: 'Widget Layout', desktopOnly: true },
    { tab: 'weather',  icon: 'cloud-sun', label: 'Weather', desktopOnly: true },
    { tab: 'feeds',    icon: 'rss', label: 'Feeds', desktopOnly: true },
    { tab: 'shopping', icon: 'shopping-cart', label: 'Shopping' },
    { tab: 'chores',   icon: 'star', label: 'Chores', desktopOnly: true },
    { tab: 'meals',    icon: 'utensils', label: 'Meals' },
    { tab: 'homeassistant', icon: 'house', label: 'Home Assistant' },
  ]},
  { label: 'Advanced', gated: true, items: [
    { tab: 'eggs', icon: 'egg', label: 'Easter Eggs' },
  ]},
];

function renderSettingsNav() {
  const nav = document.getElementById('settingsNav');
  nav.innerHTML = SETTINGS_GROUPS
    .map(g => ({ ...g, items: isMobile ? g.items.filter(it => !it.desktopOnly) : g.items }))
    .filter(g => g.items.length)
    .map(g => `
    <div class="settings-nav-group${g.gated ? ' settings-nav-group--gated' : ''}">
      <div class="settings-nav-label">${g.label}</div>
      ${g.items.map(it =>
        `<button type="button" class="settings-nav-item" data-tab="${it.tab}" onclick="switchSettingsTab('${it.tab}')">${icon(it.icon)}${esc(it.label)}</button>`
      ).join('')}
    </div>`).join('');
}

// Narrow-screen drill-in: return from a panel to the nav list.
function settingsShowNav() {
  lcCancelRecurEdit();
  document.getElementById('settingsBody').classList.remove('show-panel');
}

function switchSettingsTab(tab) {
  lcCancelRecurEdit(); // the item editor's footer mode belongs to the Calendar panel only
  document.querySelectorAll('.settings-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll('.settings-panel').forEach(panel => {
    panel.classList.toggle('active', panel.dataset.panel === tab);
  });
  // Narrow screens: reveal the content pane (drill in). No-op on wide (CSS).
  document.getElementById('settingsBody').classList.add('show-panel');
}

let _settingsGearClickCount = 0;
let _settingsGearClickTimer = null;
function handleSettingsGearClick() {
  _settingsGearClickCount++;
  clearTimeout(_settingsGearClickTimer);
  _settingsGearClickTimer = setTimeout(() => { _settingsGearClickCount = 0; }, 700);
  if (_settingsGearClickCount < 3) {
    // Subtle flash on the gear so the user senses something is happening
    const gear = document.getElementById('settingsModalGear');
    gear.style.transition = 'opacity 0.1s';
    gear.style.opacity = '0.3';
    setTimeout(() => { gear.style.opacity = ''; setTimeout(() => { gear.style.transition = ''; }, 100); }, 100);
    return;
  }
  _settingsGearClickCount = 0;
  if (!document.body.classList.contains('eggs-unlocked')) {
    document.body.classList.add('eggs-unlocked');
    showToast('🥚 Easter Eggs unlocked.', 2500);
    switchSettingsTab('eggs');
  }
}

// ── House modes (Settings → Look & Feel) ──
// Home Assistant toggle helpers (input_boolean), like Away Mode and School
// Break, which automations watch. They're set now and then, so they sit beside
// the Theme buttons and switch at once like them, not on the Home view.

// A mode named for a lock, door, gate, garage, the alarm or security stays off
// the list (the same fence as Home Remote's): an automation watching it could
// unlock or open what the Home view never touches.
const HA_MODE_FENCE = /(^|[^a-z])(un)?lock|(^|[^a-z])(dis)?arm(ed|ing)?([^a-z]|$)|alarm|garage|doors?([^a-z]|$)|gates?([^a-z]|$)|security/i;
let _haModeStates = {};   // the house modes as read when Settings opened, updated after each switch

/**
 * The house modes to offer: every toggle helper Home Assistant has, minus ones
 * hidden in the card or (once the Home view has read the registry) in Home
 * Assistant, and minus fenced names.
 */
function haHouseModeIds(states) {
  const hidden = new Set(haConfig.hidden || []);
  return Object.keys(states).filter(id => {
    if (haEntityDomain(id) !== 'input_boolean' || hidden.has(id) || (haReg && haReg.skip.has(id))) return false;
    const name = (states[id].attributes && states[id].attributes.friendly_name) || '';
    return !HA_MODE_FENCE.test(id.slice(14)) && !HA_MODE_FENCE.test(name);
  });
}

/** Read the house modes fresh from Home Assistant and draw them. */
async function renderHaHouseModes() {
  const section = document.getElementById('haHouseModesSection');
  if (!section) return;
  if (!haConfig.baseUrl) { section.hidden = true; return; }
  try {
    const next = {};
    (await haFetch('/api/states')).forEach(st => { if (st && haEntityDomain(st.entity_id) === 'input_boolean') next[st.entity_id] = st; });
    _haModeStates = next;
  } catch (e) { section.hidden = true; return; }
  drawHaHouseModes();
}

function drawHaHouseModes() {
  const section = document.getElementById('haHouseModesSection');
  const box = document.getElementById('haHouseModes');
  if (!section || !box) return;
  const states = _haModeStates;
  const name = id => (states[id].attributes && states[id].attributes.friendly_name) || id;
  const ids = haHouseModeIds(states).sort((a, b) => name(a).localeCompare(name(b)));
  section.hidden = !ids.length;
  box.innerHTML = ids.map(id => {
    const st = states[id], on = st.state === 'on', live = haIsLive(st);
    return `<div class="toggle-row" style="margin-top:10px">
      <label class="toggle-switch">
        <input type="checkbox" data-eid="${esc(id)}" aria-label="${esc(name(id))}"${on ? ' checked' : ''}${live ? '' : ' disabled'} />
        <span class="toggle-track"></span>
      </label>
      <div>
        <div class="toggle-label">${esc(name(id))}</div>
        <div class="toggle-sub">${live ? `${on ? 'On' : 'Off'}. Switches right away in Home Assistant, for the whole house.` : 'Not responding'}</div>
      </div>
    </div>`;
  }).join('');
  if (!box.dataset.bound) {
    box.dataset.bound = '1';
    box.addEventListener('change', async e => {
      const input = e.target.closest('input[data-eid]');
      if (!input || !haHouseModeIds(_haModeStates).includes(input.dataset.eid)) return;
      const id = input.dataset.eid;
      input.disabled = true;
      try {
        await haFetch(`/api/services/input_boolean/${input.checked ? 'turn_on' : 'turn_off'}`, { method: 'POST', body: JSON.stringify({ entity_id: id }) });
        _haModeStates[id] = await haFetch('/api/states/' + encodeURIComponent(id));
      } catch (err) {
        showToast('⚠️ ' + err.message, 5000);
      }
      drawHaHouseModes();
      const again = box.querySelector(`input[data-eid="${CSS.escape(id)}"]`);
      if (again) again.focus();
    });
  }
}

function openSettings() {
  renderSettingsNav();
  renderHaHouseModes();
  switchSettingsTab('look');   // active panel (shown on wide screens)
  settingsShowNav();           // narrow screens: start on the nav list
  const lmEl = document.getElementById('settingLayoutMode');
  if (lmEl) lmEl.value = layoutMode;
  document.getElementById('settingName').value           = userName;
  document.getElementById('settingAppTitle').value       = appTitle;
  document.getElementById('settingAssistantName').value  = assistantName;
  document.getElementById('appIconPickerBtn').textContent = appTitleEmoji;
  document.getElementById('sunArcToggle').checked        = sunArcEnabled;
  document.getElementById('oskToggle').checked           = oskEnabled;
  renderMotionToggles();
  document.getElementById('wxTickerToggle').checked     = wxTickerEnabled;
  document.getElementById('wxActivityToggle').checked   = wxActivityEnabled;
  document.getElementById('wxView5day').checked   = !!wxEnabledViews['5day'];
  document.getElementById('wxViewHourly').checked = !!wxEnabledViews['hourly'];
  document.getElementById('wxViewCurve').checked  = !!wxEnabledViews['curve'];
  document.getElementById('wxViewRadar').checked  = !!wxEnabledViews['radar'];
  document.getElementById('wxViewSnarky').checked = !!wxEnabledViews['snarky'];
  renderWeatherLocationsList();
  document.getElementById('settingSlideInterval').value = slideInterval;
  document.getElementById('settingSaverEnabled').checked  = !!saverEnabled;
  document.getElementById('settingSaverIdleMin').value    = saverIdleMin;
  document.getElementById('settingSaverDwellSec').value   = saverDwellSec;
  document.getElementById('settingSaverClock').checked    = !!saverClock;
  document.getElementById('settingSaverInfo').checked     = !!saverInfo;
  document.getElementById('settingSaverNight').checked    = !!saverNight;
  document.getElementById('settingSaverNightStart').value = saverNightStart;
  document.getElementById('settingSaverNightEnd').value   = saverNightEnd;
  document.getElementById('settingSaverMode').value       = saverMode;
  document.getElementById('settingSaverPondSound').checked = !!saverPondSound;
  document.getElementById('settingSaverPondTap').value    = saverPondTap;
  updateSaverModeFields();
  document.getElementById('settingMealAiKey').value     = mealAiKey;
  document.getElementById('settingMealPantry').value    = mealPantryDef;
  // provider is always gemini — no UI to update
  renderNewsFeedList();
  renderStockTickerList();
  const hnc = document.getElementById('newsHeadlineCount');
  if (hnc) hnc.value = newsHeadlineCount;
  renderLoadingMsgList();
  renderFamilyMemberList();
  renderMealTemplateList();
  renderRecipeBoxList();
  // ── Mowing advisor settings ──
  document.getElementById('mowPreferredDay').value = String(mowConfig.preferredDay ?? 6);
  document.getElementById('mowDuration').value     = mowConfig.mowDuration ?? 60;
  const mowSel = document.getElementById('mowAssignee');
  mowSel.innerHTML = '<option value="">— no one —</option>' +
    familyMembers.map(m => `<option value="${m.name}">${m.name}</option>`).join('');
  mowSel.value = mowConfig.defaultAssignee || '';

  // ── Event settings ──
  document.getElementById('eventLocation').value = eventLocation;
  document.getElementById('eventsEnabled').checked = eventsEnabled;
  document.querySelector(`input[name="eventDistance"][value="${eventMaxDistance}"]`).checked = true;
  // Render diet checkboxes
  const dietGrid = document.getElementById('mealDietGrid');
  dietGrid.innerHTML = '';
  MEAL_DIET_OPTIONS.forEach(opt => {
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = opt;
    cb.checked = mealDietPrefs.includes(opt);
    label.appendChild(cb);
    label.appendChild(document.createTextNode(opt));
    dietGrid.appendChild(label);
  });
  // Highlight active mode button
  document.getElementById('modeAuto').className            = 'btn btn-sm' + (appMode === 'auto'           ? ' btn-mode-active' : '');
  document.getElementById('modeLight').className           = 'btn btn-sm' + (appMode === 'light'          ? ' btn-mode-active' : '');
  document.getElementById('modeDark').className            = 'btn btn-sm' + (appMode === 'dark'           ? ' btn-mode-active' : '');
  document.getElementById('modeColorblind').className      = 'btn btn-sm' + (appMode === 'colorblind'     ? ' btn-mode-active' : '');
  highlightThemeButtons();
  renderPanelSlotPicker();
  renderBgPreview();
  const statusEl = document.getElementById('bgStatus');
  if (statusEl && bgPhotos.length) {
    // Staleness nudge: the Photos Picker can't auto-sync an album, so
    // surface the pool's age and suggest a re-pick when it's grown old
    const importedAt = parseInt(localStorage.getItem('fh_photosImportedAt')) || 0;
    const ageDays = importedAt ? Math.floor((Date.now() - importedAt) / 86400000) : null;
    const ageTxt  = ageDays === null ? ''
      : ageDays === 0 ? ' · updated today'
      : ageDays === 1 ? ' · updated yesterday'
      : ` · updated ${ageDays} days ago`;
    statusEl.textContent = `✓ ${bgPhotos.length} image(s) in the pool${ageTxt}` +
      (ageDays > 30 ? ' — tap 📷 above to refresh from Google Photos' : '');
    statusEl.style.color = ageDays > 30 ? 'var(--accent2)' : '';
  }
  // Calendar section visibility
  if (googleToken) {
    document.getElementById('settingCalNotSignedIn').style.display = 'none';
    document.getElementById('settingCalSignedIn').style.display = '';
    renderSettingCalList();
  } else {
    document.getElementById('settingCalNotSignedIn').style.display = '';
    document.getElementById('settingCalSignedIn').style.display = 'none';
  }
  renderIcsSubList();
  renderCountdownSettingList();
  populateCountdownEventPicker();
  // Widget visibility checkboxes + placement radios
  Object.keys(WIDGET_DEFAULTS).forEach(key => {
    const cb = document.getElementById('widget_' + key);
    if (cb) cb.checked = widgetVisibility[key];
    const placement = widgetPlacement[key] || WIDGET_PLACEMENT_DEFAULTS[key] || 'sidebar';
    const radio = document.querySelector(`input[name="placement_${key}"][value="${placement}"]`);
    if (radio) radio.checked = true;
  });
  document.getElementById('besideSideSelect').value = besideSide;
  renderChoreRewardList();
  lcOpenSettings();
  document.getElementById('calPaletteSelect').value = CAL_PALETTES[calPalette] ? calPalette : 'off';
  renderCalPalettePreview();
  document.querySelector(`input[name="assistantWelcome"][value="${assistantWelcomeMode}"]`).checked = true;
  document.getElementById('tvModeToggle').checked = tvMode;
  document.getElementById('wallDisplayToggle').checked = wallDisplay;
  document.getElementById('autoThemeSunToggle').checked = autoThemeBySun;
  document.getElementById('holidayFlairToggle').checked = holidayFlair;
  // Easter egg category toggles
  Object.keys(EGG_CATEGORY_DEFAULTS).forEach(cat => {
    const el = document.getElementById('egg_cat_' + cat);
    if (el) el.checked = eggCategories[cat];
  });
  renderEggFranchiseChips();
  document.getElementById('haBaseUrl').value    = haConfig.baseUrl || '';
  document.getElementById('haTokenInput').value = haToken;
  const roofEl = document.getElementById('haSolarRoof');
  if (roofEl) roofEl.value = haConfig.solarRoof ? JSON.stringify(haConfig.solarRoof, null, 2) : '';
  document.getElementById('haTestResult').textContent = '';
  document.getElementById('haTestResult').className   = 'ha-test';
  renderHaEntitySettings();
  document.getElementById('settingsModal').style.display = 'flex';
  trapFocus(document.querySelector('#settingsModal .modal'), document.getElementById('settingsBtn'), closeSettings);
}

function closeSettings() {
  document.getElementById('settingsModal').style.display = 'none';
  releaseFocusTrap();
}

function saveSettings() {
  userName      = document.getElementById('settingName').value.trim() || 'Someone';
  appTitle      = document.getElementById('settingAppTitle').value.trim() || 'Family Hub';
  assistantName = document.getElementById('settingAssistantName').value.trim() || 'Family Assistant';
  localStorage.setItem('fh_assistantName', assistantName);
  applyAssistantName();
  localStorage.setItem('fh_appTitle', appTitle);
  const iconBtn = document.getElementById('appIconPickerBtn');
  if (iconBtn) { appTitleEmoji = iconBtn.textContent; localStorage.setItem('fh_appTitleEmoji', appTitleEmoji); }
  applyAppTitle();
  // Mowing advisor config — persist only the user-facing keys so defaults stay live
  {
    const stored = {
      preferredDay:    parseInt(document.getElementById('mowPreferredDay').value, 10),
      mowDuration:     Math.max(15, Math.min(240, parseInt(document.getElementById('mowDuration').value, 10) || 60)),
      defaultAssignee: document.getElementById('mowAssignee').value || '',
    };
    saveFsSetting('mowConfig', 'fh_mowConfig', stored);
    mowConfig = { ...MOW_CONFIG, ...stored };
    _mowReco = null;   // force a fresh recommendation with the new prefs
  }
  sunArcEnabled     = document.getElementById('sunArcToggle').checked;
  oskEnabled        = document.getElementById('oskToggle').checked;
  localStorage.setItem('fh_osk', JSON.stringify(oskEnabled));
  if (!oskEnabled) hideOnScreenKeyboard();
  motionOff = MOTION_ANIMS.filter(a => !document.getElementById('motion-' + a.key).checked).map(a => a.key);
  localStorage.setItem('fh_motionOff', JSON.stringify(motionOff));
  applyMotion();
  wxTickerEnabled   =document.getElementById('wxTickerToggle').checked;
  wxActivityEnabled = document.getElementById('wxActivityToggle').checked;
  wxEnabledViews = {
    '5day':   document.getElementById('wxView5day').checked,
    'hourly': document.getElementById('wxViewHourly').checked,
    'curve':  document.getElementById('wxViewCurve').checked,
    'radar':  document.getElementById('wxViewRadar').checked,
    'snarky': document.getElementById('wxViewSnarky').checked,
  };
  localStorage.setItem('fh_sunArc',        JSON.stringify(sunArcEnabled));
  localStorage.setItem('fh_wxTicker',      JSON.stringify(wxTickerEnabled));
  localStorage.setItem('fh_wxActivity',    JSON.stringify(wxActivityEnabled));
  localStorage.setItem('fh_wxEnabledViews', JSON.stringify(wxEnabledViews));
  applyWxViewToggles();
  const newPalette = document.getElementById('calPaletteSelect').value;
  const paletteChanged = newPalette !== calPalette;
  if (paletteChanged) {
    calPalette = newPalette;
    saveFsSetting('calendarPalette', 'fh_calPalette', calPalette);
  }
  const welcomeRadio = document.querySelector('input[name="assistantWelcome"]:checked');
  if (welcomeRadio) {
    assistantWelcomeMode = welcomeRadio.value;
    localStorage.setItem('fh_assistantWelcome', assistantWelcomeMode);
    renderAssistantMessages();
  }
  // familyMembers saved immediately on add/remove — nothing to save here
  slideInterval = parseInt(document.getElementById('settingSlideInterval').value) || 30;
  saverEnabled  = document.getElementById('settingSaverEnabled').checked;
  saverIdleMin  = Math.min(240, Math.max(1, parseInt(document.getElementById('settingSaverIdleMin').value) || 10));
  saverDwellSec = Math.min(600, Math.max(5, parseInt(document.getElementById('settingSaverDwellSec').value) || 20));
  saverClock    = document.getElementById('settingSaverClock').checked;
  saverInfo     = document.getElementById('settingSaverInfo').checked;
  saverNight    = document.getElementById('settingSaverNight').checked;
  saverNightStart = document.getElementById('settingSaverNightStart').value || '22:00';
  saverNightEnd   = document.getElementById('settingSaverNightEnd').value   || '06:30';
  saverMode       = document.getElementById('settingSaverMode').value === 'pond' ? 'pond' : 'photos';
  saverPondSound  = document.getElementById('settingSaverPondSound').checked;
  saverPondTap    = document.getElementById('settingSaverPondTap').value === 'wake' ? 'wake' : 'play';
  localStorage.setItem('fh_saver',           JSON.stringify(saverEnabled));
  localStorage.setItem('fh_saverIdleMin',    String(saverIdleMin));
  localStorage.setItem('fh_saverDwellSec',   String(saverDwellSec));
  localStorage.setItem('fh_saverClock',      JSON.stringify(saverClock));
  localStorage.setItem('fh_saverInfo',       JSON.stringify(saverInfo));
  localStorage.setItem('fh_saverNight',      JSON.stringify(saverNight));
  localStorage.setItem('fh_saverNightStart', JSON.stringify(saverNightStart));
  localStorage.setItem('fh_saverNightEnd',   JSON.stringify(saverNightEnd));
  localStorage.setItem('fh_saverMode',       JSON.stringify(saverMode));
  localStorage.setItem('fh_saverPondSound',  JSON.stringify(saverPondSound));
  localStorage.setItem('fh_saverPondTap',    JSON.stringify(saverPondTap));
  resetSaverIdleTimer();
  mealAiKey     = document.getElementById('settingMealAiKey').value.trim();
  mealPantryDef = document.getElementById('settingMealPantry').value.trim();
  mealDietPrefs = Array.from(document.querySelectorAll('#mealDietGrid input:checked')).map(cb => cb.value);
  localStorage.setItem('fh_name',          userName);
  localStorage.setItem('fh_slideInterval', String(slideInterval));
  localStorage.setItem('fh_mealAiKey',      mealAiKey);
  localStorage.setItem('fh_mealAiProvider', mealAiProvider);
  localStorage.setItem('fh_mealPantry',    mealPantryDef);
  saveFsSetting('mealDietPrefs', 'fh_mealDietPrefs', mealDietPrefs);
  localStorage.setItem('fh_mealLoadingMsgs', JSON.stringify(mealLoadingMsgs));
  // Widget visibility + placement
  Object.keys(WIDGET_DEFAULTS).forEach(key => {
    const cb = document.getElementById('widget_' + key);
    if (cb) widgetVisibility[key] = cb.checked;
    const radio = document.querySelector(`input[name="placement_${key}"]:checked`);
    if (radio) widgetPlacement[key] = radio.value;
  });
  localStorage.setItem('fh_widgets',          JSON.stringify(widgetVisibility));
  localStorage.setItem('fh_widget_placement', JSON.stringify(widgetPlacement));
  besideSide = document.getElementById('besideSideSelect').value === 'right' ? 'right' : 'left';
  localStorage.setItem('fh_besideSide', JSON.stringify(besideSide));
  applyWidgetPlacement();
  // ── Event settings ──
  eventLocation = document.getElementById('eventLocation').value.trim() || 'Portland';
  eventMaxDistance = parseInt(document.querySelector(`input[name="eventDistance"]:checked`).value) || 120;
  localStorage.setItem('fh_eventLocation', eventLocation);
  localStorage.setItem('fh_eventMaxDistance', String(eventMaxDistance));
  eventsEnabled = document.getElementById('eventsEnabled').checked;
  localStorage.setItem('fh_eventsEnabled', JSON.stringify(eventsEnabled));
  applyEventsAvailability();
  const hncEl = document.getElementById('newsHeadlineCount');
  if (hncEl) { newsHeadlineCount = parseInt(hncEl.value) || 5; saveNewsFeeds(); }
  if (widgetVisibility.news)  loadNewsFeeds();
  if (widgetVisibility.stock) loadStockQuotes();
  // Save layout orientation mode
  const lmSaveEl = document.getElementById('settingLayoutMode');
  if (lmSaveEl) { layoutMode = lmSaveEl.value; localStorage.setItem('fh_layoutMode', layoutMode); applyLayoutMode(); }
  saveChoreRewards();
  applyTvMode(document.getElementById('tvModeToggle').checked);
  if (wallDisplay !== document.getElementById('wallDisplayToggle').checked) {
    wallDisplay = !wallDisplay;
    localStorage.setItem('fh_wallDisplay', JSON.stringify(wallDisplay));
    applyWallDisplay();
    renderCurrentView();   // event fills are painted inline, so repaint them
  }
  if (autoThemeBySun !== document.getElementById('autoThemeSunToggle').checked) {
    autoThemeBySun = !autoThemeBySun;
    localStorage.setItem('fh_autoThemeSun', JSON.stringify(autoThemeBySun));
    if (appMode === 'auto') applyAppMode('auto');
  }
  if (holidayFlair !== document.getElementById('holidayFlairToggle').checked) {
    holidayFlair = !holidayFlair;
    localStorage.setItem('fh_holidayFlair', JSON.stringify(holidayFlair));
    applyHolidayFlair();
  }
  // Easter egg categories
  Object.keys(EGG_CATEGORY_DEFAULTS).forEach(cat => {
    const el = document.getElementById('egg_cat_' + cat);
    if (el) eggCategories[cat] = el.checked;
  });
  localStorage.setItem('fh_eggCategories', JSON.stringify(eggCategories));
  // Easter egg franchise picks
  document.querySelectorAll('.egg-franchise-chip').forEach(btn => {
    eggFranchises[btn.dataset.eggId] = btn.classList.contains('btn-mode-active');
  });
  localStorage.setItem('fh_eggFranchises', JSON.stringify(eggFranchises));
  // Home Assistant. The token never leaves this device; the URL is shared config.
  // An unusable URL is refused rather than saved — the toast fires after the modal
  // closes, which is why it isn't an inline field error.
  const haUrlEl = document.getElementById('haBaseUrl');
  let haUrlError = '';
  if (haUrlEl) {
    const { url, error } = haNormalizeBaseUrl(haUrlEl.value);
    if (error) haUrlError = error;
    else if (url !== haConfig.baseUrl) { haConfig.baseUrl = url; haSaveConfig(); }
  }
  // The solar roof layout: refused rather than saved when it doesn't check out, like the URL.
  const roofEl = document.getElementById('haSolarRoof');
  let haRoofError = '';
  if (roofEl) {
    try {
      const layout = hvSolarRoofParse(roofEl.value);
      if (JSON.stringify(layout) !== JSON.stringify(haConfig.solarRoof || null)) { haConfig.solarRoof = layout; haSaveConfig(); }
    } catch (e) { haRoofError = e.message; }
  }
  const haTokenEl = document.getElementById('haTokenInput');
  if (haTokenEl) {
    haToken = (haTokenEl.value || '').trim();
    if (haToken) localStorage.setItem('fh_haToken', haToken);
    else localStorage.removeItem('fh_haToken');
  }
  closeSettings();
  if (paletteChanged) refreshCalPalette();
  if (haUrlError) showToast('⚠️ Home Assistant URL not saved: ' + haUrlError, 6000);
  if (haRoofError) showToast('⚠️ Solar roof layout not saved: ' + haRoofError, 6000);
  startHaPolling();
  injectLocalEvents();
  renderCurrentView();
  renderCalendarTabs();
  if (weatherLocations.length) showWeatherLocation(weatherLocIdx);
  if (bgPhotos.length) startSlideshow(); // restart with updated interval
}

// ── Background image slideshow (local files via IndexedDB) ────
const BG_DB_NAME    = 'fh_bgImages';
const BG_DB_VERSION = 1;
const BG_STORE_NAME = 'images';
// Pool cap: imports are additive; oldest photos are evicted beyond this.
// ~800 KB per photo at 2560px → ~160 MB IndexedDB budget on the display.
const BG_MAX_PHOTOS = 200;

let bgDb       = null;
let bgPhotos   = [];   // object URLs for the current session
let bgIndex    = 0;
let bgTimer    = null;
let slideInterval = parseInt(localStorage.getItem('fh_slideInterval')) || 30;

function openBgDb() {
  return new Promise((resolve, reject) => {
    if (bgDb) { resolve(bgDb); return; }
    const req = indexedDB.open(BG_DB_NAME, BG_DB_VERSION);
    req.onupgradeneeded = e => e.target.result.createObjectStore(BG_STORE_NAME, { keyPath: 'id', autoIncrement: true });
    req.onsuccess = e => { bgDb = e.target.result; resolve(bgDb); };
    req.onerror   = e => reject(e.target.error);
  });
}

/** Rebuild bgPhotos object URLs from the full IndexedDB pool (shuffled),
    refresh the settings preview, and (re)start the slideshow. */
async function rebuildBgPhotosFromDb() {
  const db  = await openBgDb();
  try { await migrateBgRecordsToBlobs(db); }
  catch (e) { logError('Photo storage upgrade', e); }   // old records still load below, just heavier
  const all = await new Promise((res, rej) => {
    const req = db.transaction(BG_STORE_NAME, 'readonly').objectStore(BG_STORE_NAME).getAll();
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
  bgPhotos.forEach(u => URL.revokeObjectURL(u));
  bgPhotos = all.map(r => URL.createObjectURL(
    r.data instanceof Blob ? r.data : new Blob([r.data], { type: r.type })));
  for (let i = bgPhotos.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bgPhotos[i], bgPhotos[j]] = [bgPhotos[j], bgPhotos[i]];
  }
  renderBgPreview();
  if (bgPhotos.length) startSlideshow();
  return bgPhotos.length;
}

// ── Photo storage: Blobs, not ArrayBuffers ──
// Photos used to be stored as raw ArrayBuffers. getAll() pulls those into
// memory all at once, and every load then copied each into a Blob: a 177 MB
// pool added ~500 MB at peak and kept ~175 MB (measured 2026-11-12), enough to
// threaten a phone or the Pi. A Blob stored in IndexedDB stays on disk until an
// <img> reads it, so the same pool now costs ~2 MB to load.

/** Add photo records ({ type, data: Blob }). If the browser won't store a Blob
    (some older Safari builds refused them in private windows), fall back to
    the old ArrayBuffer records, which still load, just heavier. */
async function addBgRecords(db, records) {
  const put = recs => new Promise((res, rej) => {
    const tx    = db.transaction(BG_STORE_NAME, 'readwrite');
    const store = tx.objectStore(BG_STORE_NAME);
    recs.forEach(r => store.add(r));
    tx.oncomplete = res;
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
  try { await put(records); }
  catch (e) {
    logError('Saving photos as Blobs', e);
    await put(await Promise.all(records.map(async r => ({ type: r.type, data: await r.data.arrayBuffer() }))));
  }
}

/** One-time rewrite of old ArrayBuffer records as Blobs, ten per transaction
    so the conversion never holds the whole pool in memory. fh_bgBlobs marks it
    done; rebuildBgPhotosFromDb() still reads either shape. */
async function migrateBgRecordsToBlobs(db) {
  if (localStorage.getItem('fh_bgBlobs') === '1') return;
  const keys = await new Promise((res, rej) => {
    const req = db.transaction(BG_STORE_NAME, 'readonly').objectStore(BG_STORE_NAME).getAllKeys();
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
  for (let i = 0; i < keys.length; i += 10) {
    await new Promise((res, rej) => {
      const tx    = db.transaction(BG_STORE_NAME, 'readwrite');
      const store = tx.objectStore(BG_STORE_NAME);
      keys.slice(i, i + 10).forEach(k => {
        const get = store.get(k);
        get.onsuccess = () => {
          const r = get.result;
          if (r && !(r.data instanceof Blob)) {
            store.put({ ...r, data: new Blob([r.data], { type: r.type || 'image/jpeg' }) });
          }
        };
      });
      tx.oncomplete = res;
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  }
  localStorage.setItem('fh_bgBlobs', '1');
}

/** Delete the oldest photos beyond BG_MAX_PHOTOS (auto-increment ids preserve
    import order). Returns how many were evicted. */
async function evictBgOverflow() {
  const db   = await openBgDb();
  const keys = await new Promise((res, rej) => {
    const req = db.transaction(BG_STORE_NAME, 'readonly').objectStore(BG_STORE_NAME).getAllKeys();
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
  if (keys.length <= BG_MAX_PHOTOS) return 0;
  const excess = keys.slice(0, keys.length - BG_MAX_PHOTOS); // lowest ids = oldest imports
  await new Promise((res, rej) => {
    const tx = db.transaction(BG_STORE_NAME, 'readwrite');
    const store = tx.objectStore(BG_STORE_NAME);
    excess.forEach(k => store.delete(k));
    tx.oncomplete = res; tx.onerror = rej;
  });
  return excess.length;
}

async function loadBgFromDb() {
  try {
    await rebuildBgPhotosFromDb();
  } catch(e) { console.warn('loadBgFromDb', e); }
  resumeSaverAfterReload(true);
}

function handleBgFiles(files) {
  if (!files || !files.length) return;
  saveBgFiles(Array.from(files));
}

function handleBgDrop(e) {
  e.preventDefault();
  document.getElementById('bgDropZone').classList.remove('drag-over');
  const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
  if (files.length) saveBgFiles(files);
}

async function saveBgFiles(files) {
  document.getElementById('bgStatus').textContent = `Loading ${files.length} image(s)…`;
  try {
    const db = await openBgDb();
    // Additive: new images join the pool; oldest are evicted beyond the cap
    const blobs = files.map(f => ({ type: f.type, data: f }));   // a File is a Blob
    await addBgRecords(db, blobs);
    const evicted = await evictBgOverflow();
    localStorage.setItem('fh_photosImportedAt', String(Date.now()));
    const total = await rebuildBgPhotosFromDb();
    document.getElementById('bgStatus').textContent =
      `✓ Added ${blobs.length} — ${total} image(s) in the pool` + (evicted ? ` (${evicted} oldest removed)` : '');
  } catch(e) {
    console.error('saveBgFiles', e);
    document.getElementById('bgStatus').textContent = 'Error: ' + e.message;
  }
}

function renderBgPreview() {
  const strip = document.getElementById('bgPreviewStrip');
  if (!strip) return;
  strip.innerHTML = '';
  const show = Math.min(bgPhotos.length, 7);
  for (let i = 0; i < show; i++) {
    const img = document.createElement('img');
    img.className = 'bg-thumb';
    img.src = bgPhotos[i];
    strip.appendChild(img);
  }
  if (bgPhotos.length > 7) {
    const more = document.createElement('div');
    more.className = 'bg-thumb-more';
    more.textContent = `+${bgPhotos.length - 7}`;
    strip.appendChild(more);
  }
}

async function clearBgImages() {
  if (bgTimer) { clearInterval(bgTimer); bgTimer = null; }
  bgPhotos.forEach(u => URL.revokeObjectURL(u));
  bgPhotos = [];
  document.body.classList.remove('has-bg');
  const el = document.getElementById('bgPhoto');
  el.classList.remove('visible');
  setTimeout(() => { el.style.backgroundImage = ''; }, 400);
  const strip = document.getElementById('bgPreviewStrip');
  if (strip) strip.innerHTML = '';
  const status = document.getElementById('bgStatus');
  if (status) status.textContent = 'Background cleared.';
  localStorage.removeItem('fh_photosImportedAt');
  try {
    const db = await openBgDb();
    const tx = db.transaction(BG_STORE_NAME, 'readwrite');
    tx.objectStore(BG_STORE_NAME).clear();
  } catch(e) { console.warn('clearBgImages', e); }
}

// ── Google Photos Picker API ───────────────────────────────────
async function openPhotosPicker() {
  const statusEl = document.getElementById('bgStatus');

  if (!googleToken) {
    statusEl.textContent = '⚠️ Sign in with Google first, then try again.';
    return;
  }

  statusEl.textContent = 'Creating Google Photos session…';
  document.getElementById('photosPickerBtn').disabled = true;

  try {
    // ── 1. Create a picker session ──────────────────────────────
    const sessionResp = await fetch('https://photospicker.googleapis.com/v1/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${googleToken}`,
        'Content-Type': 'application/json'
      }
    });

    if (!sessionResp.ok) {
      const err = await sessionResp.json().catch(() => ({}));
      const msg = err?.error?.message || sessionResp.statusText;
      if (sessionResp.status === 403) {
        statusEl.textContent = '🔄 Re-authorising for Photos access…';
        document.getElementById('photosPickerBtn').disabled = false;
        tokenClient.requestAccessToken({ prompt: 'consent' });
        return;
      }
      throw new Error(`Session error ${sessionResp.status}: ${msg}`);
    }

    const session   = await sessionResp.json();
    const sessionId = session.id;
    const pickerUri = session.pickerUri;
    console.log('[Photos] Session created:', sessionId, session);

    // ── 2. Open the picker popup ────────────────────────────────
    const popup = window.open(pickerUri, 'googlePhotosPicker',
      'width=1000,height=720,resizable=yes,scrollbars=yes');

    if (!popup) {
      throw new Error('Popup blocked — please allow pop-ups for this page and try again.');
    }

    statusEl.textContent = '📷 Select photos, click Done in the picker, then wait…';

    // ── 3. Poll until mediaItemsSet = true ───────────────────────
    // The picker sets mediaItemsSet server-side after the user confirms.
    // The popup may close before or after this happens, so we keep polling
    // for up to 30 s after the popup closes rather than stopping immediately.
    const startedAt = Date.now();
    let popupClosedAt = null;

    await new Promise((resolve, reject) => {
      const timer = setInterval(async () => {
        const elapsed = Date.now() - startedAt;

        // Hard 5-minute timeout
        if (elapsed > 300_000) {
          clearInterval(timer);
          if (!popup.closed) popup.close();
          reject(new Error('Timed out waiting for photo selection.'));
          return;
        }

        // If popup closed, give it 30 extra seconds then give up
        if (popup.closed && !popupClosedAt) popupClosedAt = Date.now();
        if (popupClosedAt && Date.now() - popupClosedAt > 30_000) {
          clearInterval(timer);
          reject(new Error('Picker closed before a selection was confirmed. Please try again and click the Done/Select button inside the picker.'));
          return;
        }

        try {
          const pollResp = await fetch(
            `https://photospicker.googleapis.com/v1/sessions/${sessionId}`,
            { headers: { Authorization: `Bearer ${googleToken}` } }
          );
          if (!pollResp.ok) return;
          const pollData = await pollResp.json();
          console.log('[Photos] Poll:', pollData.mediaItemsSet, pollData);

          if (pollData.mediaItemsSet) {
            clearInterval(timer);
            if (!popup.closed) popup.close();
            resolve();
          }
        } catch (_) { /* network blip */ }
      }, 2000);
    });

    // ── 4. Fetch the selected media items (paginated — selections beyond
    //       one page were previously silently truncated at 100) ──────────
    statusEl.textContent = 'Fetching selected photos…';
    let mediaItems = [];
    let pageToken  = '';
    do {
      const itemsResp = await fetch(
        `https://photospicker.googleapis.com/v1/mediaItems?sessionId=${sessionId}&pageSize=100` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''),
        { headers: { Authorization: `Bearer ${googleToken}` } }
      );
      if (!itemsResp.ok) {
        const err = await itemsResp.json().catch(() => ({}));
        throw new Error('Could not fetch items: ' + (err?.error?.message || itemsResp.statusText));
      }
      const itemsData = await itemsResp.json();
      mediaItems.push(...(itemsData.mediaItems || []));
      pageToken = itemsData.nextPageToken || '';
    } while (pageToken && mediaItems.length < BG_MAX_PHOTOS);
    if (mediaItems.length > BG_MAX_PHOTOS) {
      console.log(`[Photos] Capping selection at ${BG_MAX_PHOTOS} of ${mediaItems.length}`);
      mediaItems = mediaItems.slice(0, BG_MAX_PHOTOS);
    }
    console.log('[Photos] Media items:', mediaItems.length);

    if (!mediaItems.length) {
      statusEl.textContent = 'No photos were returned.';
      document.getElementById('photosPickerBtn').disabled = false;
      return;
    }

    // ── 5. Download each photo as a blob (4 at a time) ──────────
    // =w2560-h1440 fits within display resolution — photos are shown
    // full-screen by the screensaver, so thumbnails aren't enough
    statusEl.textContent = `Downloading ${mediaItems.length} photo(s)…`;
    const blobs = [];
    let dlDone = 0;
    const queue = [...mediaItems];
    async function dlWorker() {
      while (queue.length) {
        const item = queue.shift();
        try {
          const baseUrl = item.mediaFile?.baseUrl;
          if (!baseUrl) { console.warn('[Photos] No baseUrl on item', item); continue; }
          const url = baseUrl + '=w2560-h1440';
          const r = await fetch(url, { headers: { Authorization: `Bearer ${googleToken}` } });
          if (!r.ok) { console.warn('[Photos] Download failed', r.status, url); continue; }
          const contentType = r.headers.get('content-type') || 'image/jpeg';
          const blob = await r.blob();
          blobs.push({ type: contentType, data: blob.type ? blob : new Blob([blob], { type: contentType }) });
        } catch (dlErr) {
          console.error('[Photos] Download error for item', item, dlErr);
        } finally {
          dlDone++;
          statusEl.textContent = `Downloading photo ${dlDone} of ${mediaItems.length}…`;
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, dlWorker));

    if (!blobs.length) {
      throw new Error('Downloaded 0 of ' + mediaItems.length + ' photo(s). Check the browser console (F12) for details.');
    }

    // ── 6. Persist to IndexedDB (additive — joins the existing pool;
    //       oldest photos are evicted beyond BG_MAX_PHOTOS) ─────────
    statusEl.textContent = 'Saving to local storage…';
    const idb = await openBgDb();
    await addBgRecords(idb, blobs);
    const evicted = await evictBgOverflow();
    localStorage.setItem('fh_photosImportedAt', String(Date.now()));

    const total = await rebuildBgPhotosFromDb();
    statusEl.textContent = `✓ Added ${blobs.length} from Google Photos — ${total} in the pool` +
      (evicted ? ` (${evicted} oldest removed)` : '');

  } catch (e) {
    console.error('[Photos] openPhotosPicker error:', e);
    statusEl.textContent = '⚠️ ' + e.message;
  } finally {
    document.getElementById('photosPickerBtn').disabled = false;
  }
}

function startSlideshow() {
  if (bgTimer) clearInterval(bgTimer);
  if (!bgPhotos.length) return;
  bgIndex = 0;
  showBgPhoto(bgPhotos[bgIndex]);
  bgTimer = setInterval(() => {
    bgIndex = (bgIndex + 1) % bgPhotos.length;
    showBgPhoto(bgPhotos[bgIndex]);
  }, slideInterval * 1000);
}

let _bgFadeTimer = null;
function showBgPhoto(url) {
  const el = document.getElementById('bgPhoto');
  // Suppress every card's backdrop-filter blur during the crossfade. Recomputing
  // 15+ blurs each frame while the photo's opacity animates stalls the main
  // thread and drops clicks; we restore the blur once the fade settles.
  document.body.classList.add('bg-fading');
  clearTimeout(_bgFadeTimer);
  el.classList.remove('visible');
  setTimeout(() => {
    el.style.backgroundImage = `url("${url}")`;
    el.classList.add('visible');
    document.body.classList.add('has-bg');
  }, 300);
  _bgFadeTimer = setTimeout(() => document.body.classList.remove('bg-fading'), 1700);
}

// ═══════════════════════════════════════════════════════════════════
//  🎫 EVENT DISCOVERY — IndexedDB caching layer
// ═══════════════════════════════════════════════════════════════════

const EVENTS_DB_NAME = 'fh_events';
const EVENTS_DB_VERSION = 2;
const EVENTS_STORE_NAME = 'events';
const EVENTS_CACHE_STORE_NAME = 'eventCache';
const EVENTS_CATEGORIES_STORE_NAME = 'eventCategories';

async function initEventsDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(EVENTS_DB_NAME, EVENTS_DB_VERSION);

    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;

      // Events store
      if (!db.objectStoreNames.contains(EVENTS_STORE_NAME)) {
        const evStore = db.createObjectStore(EVENTS_STORE_NAME, { keyPath: 'id' });
        evStore.createIndex('byDate', 'date');
        evStore.createIndex('byType', 'type');
        evStore.createIndex('byDistance', 'location.distanceMiles');
      }

      // Cache metadata store
      if (!db.objectStoreNames.contains(EVENTS_CACHE_STORE_NAME)) {
        db.createObjectStore(EVENTS_CACHE_STORE_NAME, { keyPath: 'key' });
      }

      // Categories store (new in v2)
      if (!db.objectStoreNames.contains(EVENTS_CATEGORIES_STORE_NAME)) {
        db.createObjectStore(EVENTS_CATEGORIES_STORE_NAME, { keyPath: 'key' });
      }
    };
  });
}

async function getEventsFromCache() {
  try {
    const db = await initEventsDB();
    const tx = db.transaction(EVENTS_STORE_NAME, 'readonly');
    const store = tx.objectStore(EVENTS_STORE_NAME);

    return new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => {
        const events = req.result;
        if (!events || events.length === 0) {
          resolve(null);
        } else {
          resolve(events);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[Events] Cache read failed:', err);
    return null;
  }
}

async function saveEventsToCache(events, meta) {
  try {
    const db = await initEventsDB();
    const tx = db.transaction([EVENTS_STORE_NAME, EVENTS_CACHE_STORE_NAME], 'readwrite');

    // Clear old events
    const clearReq = tx.objectStore(EVENTS_STORE_NAME).clear();

    // Write new events with timestamp
    events.forEach(e => {
      tx.objectStore(EVENTS_STORE_NAME).add({
        ...e,
        fetchedAt: Date.now()
      });
    });

    // Write metadata
    tx.objectStore(EVENTS_CACHE_STORE_NAME).put({
      key: 'current',
      timestamp: Date.now(),
      ...meta
    });

    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[Events] Cache write failed:', err);
  }
}

async function shouldRefreshCache() {
  try {
    const db = await initEventsDB();
    const tx = db.transaction(EVENTS_CACHE_STORE_NAME, 'readonly');
    const store = tx.objectStore(EVENTS_CACHE_STORE_NAME);

    return new Promise((resolve) => {
      const req = store.get('current');
      req.onsuccess = () => {
        const meta = req.result;
        if (!meta) {
          resolve(true);  // No cache
        } else {
          const ageMinutes = (Date.now() - meta.timestamp) / 60000;
          resolve(ageMinutes > 240);  // Refresh if > 4 hours old
        }
      };
      req.onerror = () => resolve(true);  // Error = refresh
    });
  } catch (err) {
    console.warn('[Events] Cache age check failed:', err);
    return true;  // Error = refresh
  }
}

// ── Screensaver ────────────────────────────────────────────────
// Idle-triggered full-screen slideshow of the background photo pool
// (bgPhotos). Any interaction wakes it instantly. SCREENSAVER_BACKLOG.md S1.
let saverEnabled  = lsGet('fh_saver', false);
let saverIdleMin  = lsGet('fh_saverIdleMin', 10);
let saverDwellSec = lsGet('fh_saverDwellSec', 20);
let saverClock    = lsGet('fh_saverClock', true);
let saverInfo     = lsGet('fh_saverInfo', true);        // temp + next event under the clock
let saverNight    = lsGet('fh_saverNight', true);       // night hours → dim clock only, no photos
let saverNightStart = lsGet('fh_saverNightStart', '22:00');
let saverNightEnd   = lsGet('fh_saverNightEnd', '06:30');
let saverMode     = lsGet('fh_saverMode', 'photos');      // 'photos' | 'pond'
let saverPondSound = lsGet('fh_saverPondSound', true);    // let the pond chime
let saverPondTap  = lsGet('fh_saverPondTap', 'play');     // 'play' | 'wake'
let saverActive   = false;
let _saverIdleTimer = null, _saverCycleTimer = null, _saverClockTimer = null, _saverIdx = -1;
let _saverNightOn = false;

/** Is local time inside the configured night window (handles midnight wrap)? */
function saverInNightWindow(d = new Date()) {
  if (!saverNight) return false;
  const mins = d.getHours() * 60 + d.getMinutes();
  const [sh, sm] = String(saverNightStart).split(':').map(Number);
  const [eh, em] = String(saverNightEnd).split(':').map(Number);
  const start = (sh || 0) * 60 + (sm || 0), end = (eh || 0) * 60 + (em || 0);
  return start <= end ? (mins >= start && mins < end) : (mins >= start || mins < end);
}

/** Next upcoming calendar event across enabled calendars: the soonest timed
    event later today, else tomorrow's first event. Returns display text or null. */
function getNextCalendarEvent() {
  return upcomingCalendarEvents(1)[0] || null;
}

// The next `limit` events as text lines: today's timed events still to come,
// then tomorrow's (all-day first). Holidays and hidden calendars are skipped.
function upcomingCalendarEvents(limit) {
  const now = new Date();
  const todayKey = localDateKey(now);
  const tmrw = new Date(now); tmrw.setDate(tmrw.getDate() + 1);
  const tomorrowKey = localDateKey(tmrw);
  const fmt = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const collect = key => {
    const evs = [];
    Object.entries(calEventCache).forEach(([calId, byDate]) => {
      if (disabledCals.has(calId)) return;
      (byDate[key] || []).forEach(ev => { if (!ev.holiday) evs.push(ev); });
    });
    return evs;
  };
  const todayTimed = collect(todayKey)
    .filter(ev => !ev.allDay && ev.startDT && new Date(ev.startDT) >= now)
    .sort((a, b) => new Date(a.startDT) - new Date(b.startDT));
  const lines = todayTimed.map(ev => `${ev.summary} · ${fmt(ev.startDT)}`);
  if (lines.length >= limit) return lines.slice(0, limit);
  const tomorrow = collect(tomorrowKey)
    .sort((a, b) => (a.allDay ? 1 : 0) - (b.allDay ? 1 : 0) ||
                    new Date(a.startDT || 0) - new Date(b.startDT || 0));
  tomorrow.forEach(ev => lines.push(`Tomorrow: ${ev.summary}` + (ev.allDay || !ev.startDT ? '' : ` · ${fmt(ev.startDT)}`)));
  return lines.slice(0, limit);
}

function resetSaverIdleTimer() {
  clearTimeout(_saverIdleTimer);
  // Never on phones: the slideshow is a kiosk/desktop feature — on mobile it
  // burns battery and fights the OS lock screen. The setting still governs
  // desktop; isMobile is rechecked here on every re-arm, so crossing the
  // breakpoint needs no extra wiring.
  if (!saverEnabled || saverActive || isMobile) return;
  _saverIdleTimer = setTimeout(startScreensaver, Math.max(1, saverIdleMin) * 60000);
}

function startScreensaver(manual = false) {
  // Tab hidden, or photo mode with an empty pool — re-arm and try again next
  // idle period. Pond mode needs no photos, so it isn't gated on the pool.
  // A manual start (startScreensaverNow) runs even with the idle saver off.
  const pond = saverMode === 'pond';
  if ((!saverEnabled && !manual) || saverActive || document.hidden || (!pond && !bgPhotos.length)) { resetSaverIdleTimer(); return; }
  if (isMobile) return;  // guard the direct path too (timer armed pre-resize)
  saverActive = true;
  // Come back to a tidy sidebar: the status details are a check-once panel
  if (controlCardOpen) toggleControlCard();
  document.getElementById('saverClock').style.transform = '';
  _saverNightOn = false;
  updateSaverOverlay(); // sets clock/info/night state before the first photo
  _saverClockTimer = setInterval(updateSaverOverlay, 10000);
  const el = document.getElementById('screensaver');
  el.classList.toggle('pond', pond);
  el.classList.add('active');
  if (pond) {
    if (!_saverNightOn) startSaverPond();
  } else {
    _saverIdx = Math.floor(Math.random() * bgPhotos.length) - 1; // random starting photo
    if (!_saverNightOn) advanceSaverPhoto();
  }
}

/** 💤 beside ⚙️ in the control card: start the screensaver now, in whichever
    mode Settings has, whether or not the idle screensaver is switched on. */
let _saverManualAt = 0;
function startScreensaverNow() {
  if (saverActive || isMobile) return;
  if (saverMode !== 'pond' && !bgPhotos.length) {
    showToast('No screensaver photos yet. Add some, or switch the screensaver to Pond in Preferences.', 4000);
    return;
  }
  _saverManualAt = Date.now();
  startScreensaver(true);
}

function stopScreensaver() {
  if (!saverActive) return;
  saverActive = false;
  clearTimeout(_saverCycleTimer);
  clearInterval(_saverClockTimer);
  const el = document.getElementById('screensaver');
  el.classList.remove('active');
  el.classList.remove('night');
  _saverNightOn = false;
  document.getElementById('saverWakeBtn').style.display = 'none';
  // Drop the photo/pond layers once the fade-out completes
  setTimeout(() => {
    if (saverActive) return;
    el.querySelectorAll('.saver-img').forEach(i => i.remove());
    stopSaverPond();
    el.classList.remove('pond');
  }, 1300);
  resetSaverIdleTimer();
}

// ── Pond Chimes screensaver mode ──
// The pond is vendored verbatim at pond/ (git subtree of mattohara42/pond-chimes)
// and runs in a same-origin iframe, so its globals and its `html, body` CSS reset
// stay in their own document. The frame is created on start and destroyed on stop:
// that's what stops its requestAnimationFrame loop, its weather interval and its
// audio graph — nothing of the pond survives the screensaver.

/** Mount the pond, handing it the hub's known coordinates so it skips its own
    geolocation prompt and shares the weather the hub is already showing. */
function startSaverPond() {
  const el = document.getElementById('screensaver');
  if (el.querySelector('#saverPond')) return;
  const q = new URLSearchParams();
  if (Number.isFinite(lastWxData?.lat) && Number.isFinite(lastWxData?.lon)) {
    q.set('lat', lastWxData.lat);
    q.set('lon', lastWxData.lon);
  }
  if (pondWeather(lastWxData)) q.set('wx', 'hub');   // we'll push it; skip the pond's own fetch
  const frame = document.createElement('iframe');
  frame.id = 'saverPond';
  frame.title = 'Pond Chimes';
  frame.allow = 'autoplay';          // same-origin: inherits this page's activation
  frame.setAttribute('scrolling', 'no');
  frame.src = 'pond/index.html' + (q.toString() ? '?' + q : '');
  frame.addEventListener('load', () => {
    applySaverPondSound(frame);
    applySaverPondWeather(frame);
    wireSaverPondWake(frame);
    // The pond's standalone title card ("tap the pond to wake it") is wrong
    // here — the hub has its own clock, and in 'play' mode tapping doesn't
    // wake. Hidden from the parent so the vendored file stays untouched.
    try { frame.contentDocument.getElementById('title').style.display = 'none'; } catch {}
  });
  el.insertBefore(frame, document.getElementById('saverClock'));
  // The wake button is the only way out on a touch panel when taps play the pond
  document.getElementById('saverWakeBtn').style.display = saverPondTap === 'play' ? '' : 'none';
}

function stopSaverPond() {
  document.getElementById('saverPond')?.remove();
}

/** Settings: show only the options that apply to the selected mode. */
function updateSaverModeFields() {
  const pond = document.getElementById('settingSaverMode').value === 'pond';
  document.getElementById('saverDwellRow').style.display   = pond ? 'none' : '';
  document.getElementById('saverPondFields').style.display = pond ? '' : 'none';
}

/** Start (or mute) the pond's audio from the parent. Same-origin lets us reach
    its Tone instance directly, so the vendored file stays untouched. If autoplay
    is refused the pond just stays silent until someone taps it — its own
    behaviour, and the reason this is wrapped in a try. */
function applySaverPondSound(frame) {
  try {
    const w = frame.contentWindow;
    if (!w) return;
    if (saverPondSound) w.initAudio?.();
    if (w.Tone) w.Tone.getDestination().mute = !saverPondSound;
  } catch { /* pond not ready or autoplay blocked — silent pond, not a broken one */ }
}

/** The hub's current conditions in the pond's units (cloud %, precip mm, snow
    cm, wind km/h, temp °C), or null when there's nothing usable. Weather cached
    before cloud_cover was fetched has no `cloud`, so the pond keeps fetching its
    own until the next refresh rather than showing a falsely clear sky. */
function pondWeather(d) {
  if (d?.cloud == null) return null;
  return {
    cloud:  d.cloud,
    precip: (d.precipIn ?? 0) * 25.4,
    snow:   (d.snowIn ?? 0) * 2.54,
    wind:   (d.windSpeed ?? 0) * 1.609,
    temp:   Number.isFinite(d.temp) ? (d.temp - 32) * 5 / 9 : null,
  };
}

/** Hand the hub's weather to the pond so it doesn't fetch its own (and can't
    disagree with the weather card). Same-origin, like applySaverPondSound. */
function applySaverPondWeather(frame) {
  const wx = pondWeather(lastWxData);
  if (!wx) return;
  try { frame.contentWindow?.setPondWeather?.(wx); } catch { /* pond not ready: it fetches its own */ }
}

/** Pointer events inside the iframe never reach the hub's window listeners, so
    wake has to be wired into the pond's own document.
      'wake' — any tap wakes, exactly like the photo slideshow.
      'play' — every pointer event belongs to the pond, mouse included (waking
               on pointermove would make the pond unplayable with a mouse:
               you can't reach a fish without crossing the water). Wake is a
               keypress or the corner button — both deliberate. */
function wireSaverPondWake(frame) {
  const doc = frame.contentDocument;
  if (!doc) return;
  const events = saverPondTap === 'wake'
    ? ['pointerdown', 'touchstart', 'keydown', 'wheel']
    : ['keydown'];
  events.forEach(t => doc.addEventListener(t, saverActivity, { passive: true }));
  // applySaverPondSound() calls the pond's initAudio() before any tap, which
  // marks its audio ready even when the browser refuses to start it. The pond's
  // own tap handler then skips initAudio(), so it would stay silent all session.
  // Resuming the context on a tap lets the gesture start it after all.
  doc.addEventListener('pointerdown', () => {
    if (!saverPondSound) return;
    const tone = frame.contentWindow?.Tone;
    if (tone?.getContext().state === 'suspended') tone.start().catch(() => {});
  }, { passive: true });
}

function advanceSaverPhoto() {
  if (!saverActive || _saverNightOn || saverMode === 'pond' || !bgPhotos.length) return;
  const el = document.getElementById('screensaver');
  _saverIdx = (_saverIdx + 1) % bgPhotos.length;
  const img = document.createElement('img');
  img.className = 'saver-img kb' + Math.floor(Math.random() * 4);
  img.alt = '';
  img.style.animationDuration = (saverDwellSec + 4) + 's'; // pan covers dwell + crossfade
  img.src = bgPhotos[_saverIdx];
  el.insertBefore(img, document.getElementById('saverClock'));
  requestAnimationFrame(() => img.classList.add('visible'));
  // Retire the previous photo after the crossfade
  const layers = el.querySelectorAll('.saver-img');
  if (layers.length > 1) {
    const old = layers[0];
    setTimeout(() => old.remove(), 1700);
  }
  _saverCycleTimer = setTimeout(advanceSaverPhoto, Math.max(5, saverDwellSec) * 1000);
}

function updateSaverOverlay() {
  const now = new Date();
  const el  = document.getElementById('screensaver');

  // Night transitions: dim clock-only mode — stop cycling and drop the photo
  // layers (no point decoding 2.5K photos nobody is looking at overnight)
  const night = saverInNightWindow(now);
  if (night !== _saverNightOn) {
    _saverNightOn = night;
    el.classList.toggle('night', night);
    if (night) {
      clearTimeout(_saverCycleTimer);
      el.querySelectorAll('.saver-img').forEach(i => i.remove());
      // The pond goes too: its canvas loop and audio would otherwise run all
      // night behind a black overlay
      stopSaverPond();
      document.getElementById('saverWakeBtn').style.display = 'none';
    } else if (saverActive) {
      if (saverMode === 'pond') startSaverPond();
      else advanceSaverPhoto();
    }
  }

  // Clock (always shown during night dimming, else per setting)
  const clock = document.getElementById('saverClock');
  clock.style.display = (saverClock || night) ? '' : 'none';
  document.getElementById('saverClockTime').textContent =
    now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  document.getElementById('saverClockDate').textContent =
    now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  // Ambient info: current temp + next calendar event (hidden during night)
  const infoEl = document.getElementById('saverInfo');
  if (saverInfo && !night) {
    const wx  = lastWxData ? `${wxIcon(lastWxData.icon, lastWxData.night)} ${lastWxData.temp}°` : '';
    const nxt = getNextCalendarEvent() || '';
    document.getElementById('saverInfoWx').textContent    = wx;
    document.getElementById('saverInfoEvent').textContent = nxt;
    infoEl.style.display = (wx || nxt) ? '' : 'none';
  } else {
    infoEl.style.display = 'none';
  }

  // Burn-in protection: drift the whole overlay block a little on every update
  const dx = Math.round(Math.random() * 60 - 30), dy = Math.round(Math.random() * 40 - 20);
  clock.style.transform = `translate(${dx}px, ${dy}px)`;
}

// Activity detection: while asleep any interaction wakes (the overlay swallows
// the tap since it's the event target); while awake it re-arms the idle timer.
let _saverLastMove = 0;
let _saverWakeTapAt = 0;
function saverActivity(e) {
  markActivity();   // also feeds the kiosk auto-update idle check
  if (saverActive) {
    // The tap/click that started it on demand (and the hand settling after
    // it) mustn't wake it straight back up
    if (Date.now() - _saverManualAt < 1500) return;
    // The overlay stops taking pointer events the moment it wakes, so this
    // tap's click would land on whatever sits underneath (the Wake button is
    // right over the control card header, which then toggled open)
    if (e && (e.type === 'pointerdown' || e.type === 'touchstart')) _saverWakeTapAt = Date.now();
    stopScreensaver(); return;
  }
  if (e && e.type === 'pointermove') {
    const now = Date.now();
    if (now - _saverLastMove < 1000) return; // throttle re-arms to 1/s
    _saverLastMove = now;
  }
  resetSaverIdleTimer();
}
['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel'].forEach(t =>
  window.addEventListener(t, saverActivity, { passive: true }));
// Swallow the click from the tap that woke the screensaver (capture phase, so
// it never reaches the element under the finger)
window.addEventListener('click', e => {
  if (Date.now() - _saverWakeTapAt < 800) { e.stopPropagation(); e.preventDefault(); _saverWakeTapAt = 0; }
}, true);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopScreensaver();
  else resetSaverIdleTimer();
});

// ── Category filtering ──

async function getCategoriesFromCache() {
  try {
    const db = await initEventsDB();
    const tx = db.transaction(EVENTS_CATEGORIES_STORE_NAME, 'readonly');
    const store = tx.objectStore(EVENTS_CATEGORIES_STORE_NAME);

    return new Promise((resolve, reject) => {
      const req = store.get('current');
      req.onsuccess = () => {
        const data = req.result;
        if (!data) {
          resolve(null);
        } else {
          resolve(data);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[Events] Category cache read failed:', err);
    return null;
  }
}

async function saveCategoriesToCache(categories) {
  try {
    const db = await initEventsDB();
    const tx = db.transaction(EVENTS_CATEGORIES_STORE_NAME, 'readwrite');
    const store = tx.objectStore(EVENTS_CATEGORIES_STORE_NAME);

    tx.objectStore(EVENTS_CATEGORIES_STORE_NAME).put({
      key: 'current',
      categories: categories,
      timestamp: Date.now()
    });

    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[Events] Category cache write failed:', err);
  }
}

async function fetchCategories() {
  try {
    const params = new URLSearchParams();
    params.set('location', eventLocation);
    params.set('radius', eventMaxDistance);
    params.set('categories', 'true');
    const url = `/.netlify/functions/events?${params}`;
    const r = await fetch(url);
    const data = await r.json();

    if (data.success && data.categories) {
      return data.categories;
    } else {
      console.warn('[Events] Backend returned no categories:', data.error);
      return null;
    }
  } catch (err) {
    console.warn('[Events] Category fetch failed:', err);
    return null;
  }
}

async function loadAndRenderCategories() {
  // Check IndexedDB cache
  const cached = await getCategoriesFromCache();
  let categories = null;

  if (cached) {
    const ageMinutes = (Date.now() - cached.timestamp) / 60000;
    if (ageMinutes < 1440) {  // 24 hours
      categories = cached.categories;
    }
  }

  // If no valid cache, fetch from backend
  if (!categories) {
    categories = await fetchCategories();
    if (categories) {
      await saveCategoriesToCache(categories);
    }
  }

  // Update module state
  if (categories && Array.isArray(categories)) {
    eventsCategories = {};
    categories.forEach(cat => {
      eventsCategories[cat.id] = cat;
    });
    renderCategoryTabs(categories);
  } else {
    // No categories available; hide the category filter section
    document.getElementById('eventsCategoryFilters')?.style.setProperty('display', 'none');
  }
}

function renderCategoryTabs(categories) {
  const container = document.getElementById('eventsCategoryFilters');
  // Category filter UI removed from the modal — nothing to render
  if (!container) return;

  if (!categories || categories.length === 0) {
    container.style.display = 'none';
    return;
  }

  container.innerHTML = '';

  // Add "All" tab
  const allBtn = document.createElement('button');
  allBtn.className = 'event-tab active';
  allBtn.dataset.category = 'all';
  allBtn.textContent = 'All';
  allBtn.onclick = () => filterEventsByCategory(null);
  container.appendChild(allBtn);

  // Add category tabs
  categories.forEach(cat => {
    const btn = document.createElement('button');
    btn.className = 'event-tab';
    btn.dataset.category = cat.id;
    btn.textContent = cat.name;
    btn.onclick = () => filterEventsByCategory(cat.id);
    container.appendChild(btn);
  });

  container.style.display = 'flex';
}

function filterEventsByCategory(categoryId) {
  // Update state
  eventsCategoryFilter = categoryId;

  // Update active tab
  document.querySelectorAll('#eventsCategoryFilters .event-tab').forEach(btn => {
    btn.classList.remove('active');
  });

  const selector = categoryId === null
    ? '#eventsCategoryFilters .event-tab[data-category="all"]'
    : `#eventsCategoryFilters .event-tab[data-category="${categoryId}"]`;
  document.querySelector(selector)?.classList.add('active');

  // Re-render
  eventsData = applyFiltersAndSort(eventsRawData);
  renderEventsList(eventsData);
}

// ───────────────────────────────────────────────────────────────────
// EVENT DISCOVERY MODAL
// ───────────────────────────────────────────────────────────────────

// Debounce utility for search inputs
function debounce(func, delay) {
  let timeoutId;
  return function(...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func(...args), delay);
  };
}

const debouncedEventSearch = debounce(fetchAndUpdateEvents, 300);

let eventsModalOpen = false;
let eventsData = [];           // Current displayed events
let eventsRawData = [];        // Full result set from backend
let eventsFetchTimestamp = 0;  // When we last fetched
let eventsSort = 'distance';   // Current sort mode
let eventsSourceTab = lsGet('fh_eventsTab', 'libraryweb');  // Active source tab, per device: ticketmaster | osm | libraryweb | redwings | cityspark | towns | jcc
let eventsSubTab = 'all';              // Active category sub-tab within the source
let eventsTabFilter = 'all';   // Current tab filter
let eventsCategoryFilter = null;  // Category filter (null = all)
let eventsCategories = {};     // Category objects from backend: { id: { id, name } }
let eventsSearchKeyword = '';  // Keyword search filter
let eventsSearchArtist = '';   // Artist/performer search filter
let eventsSearchVenue = '';    // Venue search filter

// Discover Events only shows once the Netlify function says it's set up
// (OWM_KEY for geocoding). A fork without the key, or plain http.server with
// no function at all, just never shows 💡 instead of erroring on open.
// Both 💡 buttons start display:none in the HTML for the same reason.
async function probeEventsBackend() {
  try {
    const r = await fetch('/.netlify/functions/events?status=1');
    eventsBackend = r.ok ? await r.json() : { configured: false };
  } catch {
    eventsBackend = { configured: false };
  }
  applyEventsAvailability();
}

function applyEventsAvailability() {
  const show = eventsEnabled && !!eventsBackend?.configured;
  ['eventsDiscoverBtn', 'mobileEventsBtn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? '' : 'none';
  });
  const note = document.getElementById('eventsSetupNote');
  if (note) note.textContent = eventsBackend && !eventsBackend.configured
    ? 'Hidden: needs OWM_KEY set on Netlify (see the setup guide)'
    : 'Turn off to hide the 💡 button on this device';

  // Live Events needs TICKETMASTER_KEY; without it the tab would only ever be empty
  const tmTab = document.querySelector('.events-source-tabs .event-tab[data-source="ticketmaster"]');
  const tmOn = !!eventsBackend?.sources?.ticketmaster;
  if (tmTab) tmTab.style.display = tmOn ? '' : 'none';
  if (!tmOn && eventsSourceTab === 'ticketmaster') {
    const first = document.querySelector('.events-source-tabs .event-tab:not([data-source="ticketmaster"])');
    if (first) selectEventSource(first);
  }
}

async function openEventsModal() {
  eventsModalOpen = true;
  document.getElementById('eventsModal').style.display = 'flex';
  syncEventSourceTab();

  // Category filter UI was removed — skip the category fetch entirely.

  // Show cached data immediately
  const cached = await getEventsFromCache();
  if (cached?.length > 0) {
    eventsRawData = cached;
    eventsData = applyFiltersAndSort(eventsRawData);
    updateSourceTabCounts(eventsRawData);
    rebuildSubTabs();
    renderEventsList(eventsData);
    updateEventsAgeLabel(cached[0]?.fetchedAt);
  } else {
    document.getElementById('eventsList').innerHTML = '<p style="color:var(--muted)">Loading events…</p>';
  }

  // 3. Fetch fresh in background
  fetchAndUpdateEvents();

  trapFocus(document.querySelector('#eventsModal .modal'), null, closeEventsModal);
}

function closeEventsModal() {
  eventsModalOpen = false;
  document.getElementById('eventsModal').style.display = 'none';
  eventsCategoryFilter = null;  // Reset category filter on close
  // Clear search filters
  eventsSearchKeyword = '';
  eventsSearchArtist = '';
  eventsSearchVenue = '';
  releaseFocusTrap();
}

function handleEventSearchInput() {
  // Update state from input values
  eventsSearchKeyword = document.getElementById('eventsKeywordSearch')?.value || '';
  eventsSearchArtist = document.getElementById('eventsArtistSearch')?.value || '';
  eventsSearchVenue = document.getElementById('eventsVenueSearch')?.value || '';

  // Debounced fetch
  debouncedEventSearch();
}

async function fetchAndUpdateEvents() {
  const location = eventLocation;
  const radius = eventMaxDistance;

  try {
    // Build query params with filters
    const params = new URLSearchParams();
    params.set('location', location);
    params.set('radius', radius);
    if (eventsSearchKeyword) params.set('keyword', eventsSearchKeyword);
    if (eventsSearchArtist) params.set('attractionId', eventsSearchArtist);
    if (eventsSearchVenue) params.set('venueId', eventsSearchVenue);

    const url = `/.netlify/functions/events?${params}`;
    const r = await fetch(url);
    const data = await r.json();

    if (data.success) {
      eventsRawData = attachCalendarConflictsToEvents(data.events);
      eventsData = applyFiltersAndSort(eventsRawData);
      updateSourceTabCounts(eventsRawData);
      rebuildSubTabs();

      // Save to IndexedDB
      await saveEventsToCache(eventsRawData, {
        timestamp: Date.now(),
        location,
        radius
      });

      // Re-render
      renderEventsList(eventsData);
      updateEventsAgeLabel(Date.now());
      loadThingsToDo(data.center, radius);
    } else {
      showEventsError(`Unable to fetch events: ${data.error}`);
    }
  } catch (err) {
    console.warn('[Events] Fetch failed:', err);
    showEventsError('Unable to fetch events. Using cached data.');
  }
}

// ── Things to Do (OpenStreetMap, fetched by the browser) ──
// Overpass never answers Netlify's servers (every mirror timed out,
// 2026-11-07), so the browser asks it directly, around the point the events
// function geocoded. Places rarely change: a result is kept per device for a
// week, and an older one is still shown while Overpass is down.
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
const THINGS_TO_DO_TTL_MS = 7 * 24 * 60 * 60 * 1000;
let thingsToDoStatus = 'idle';  // idle | loading | failed

function osmCategoryInfo(tags) {
  const cultural = { museum: 'Museum', gallery: 'Art gallery', arts_centre: 'Arts centre', theatre: 'Theatre', cinema: 'Cinema' };
  const outdoor = { park: 'Park', nature_reserve: 'Nature reserve', garden: 'Garden', viewpoint: 'Scenic viewpoint' };
  const fun = { zoo: 'Zoo', aquarium: 'Aquarium', theme_park: 'Theme park' };
  const key = tags.tourism || tags.leisure || tags.amenity;
  if (cultural[key]) return { type: 'art', label: cultural[key] };
  if (outdoor[key]) return { type: 'hike', label: outdoor[key] };
  if (fun[key]) return { type: 'activity', label: fun[key] };
  return { type: 'activity', label: 'Place of interest' };
}

function milesBetween(lat1, lon1, lat2, lon2) {
  const rad = d => d * Math.PI / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Ask every mirror at once; the first good answer wins and the rest are cancelled
async function fetchOverpass(query, budgetMs = 20000) {
  const controllers = OVERPASS_ENDPOINTS.map(() => new AbortController());
  const timer = setTimeout(() => controllers.forEach(c => c.abort()), budgetMs);
  try {
    return await Promise.any(OVERPASS_ENDPOINTS.map(async (url, i) => {
      const r = await fetch(url, {
        method: 'POST',
        signal: controllers[i].signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query)
      });
      if (!r.ok) throw new Error(`${new URL(url).host} HTTP ${r.status}`);
      const json = await r.json();
      controllers.forEach((c, j) => { if (j !== i) c.abort(); });
      return json;
    }));
  } finally {
    clearTimeout(timer);
  }
}

function thingsFromOverpass(data, center) {
  const seen = new Set();
  const events = [];
  for (const el of (data.elements || [])) {
    const tags = el.tags || {};
    const name = tags.name;
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (!name || lat == null || lon == null) continue;
    // A park mapped as both a point and an area shows up twice
    const nameKey = name.toLowerCase().trim();
    if (seen.has(nameKey)) continue;
    seen.add(nameKey);
    const { type, label } = osmCategoryInfo(tags);
    events.push({
      id: `osm_${el.type}${el.id}`,
      title: name,
      type,
      source: 'osm',
      sourceUrl: tags.website || tags['contact:website'] || `https://www.openstreetmap.org/${el.type}/${el.id}`,
      date: null, time: null, duration: null,
      location: {
        city: center.city, state: center.state,
        address: tags['addr:street'] ? `${tags['addr:housenumber'] || ''} ${tags['addr:street']}`.trim() : label,
        lat, lon,
        distanceMiles: Math.round(milesBetween(center.lat, center.lon, lat, lon) * 10) / 10
      },
      description: tags.description || `${label} in ${tags['addr:city'] || center.city}`,
      image: tags.image || null,
      weather: null
    });
  }
  return events;
}

function mergeThingsToDo(things) {
  eventsRawData = eventsRawData.filter(e => e.source !== 'osm').concat(things);
  eventsData = applyFiltersAndSort(eventsRawData);
  updateSourceTabCounts(eventsRawData);
  if (eventsModalOpen) renderEventsList(eventsData);
}

async function loadThingsToDo(center, radiusMinutes) {
  if (!center || center.lat == null || center.lon == null) return;
  // Day-trip range, capped at 25km: the search cost grows with the area
  const radiusMeters = Math.min(Math.round((parseInt(radiusMinutes) || 120) / 60 * 70 * 1609), 25000);
  const key = `${center.lat.toFixed(2)},${center.lon.toFixed(2)},${radiusMeters}`;
  const cached = lsGet('fh_thingsToDo', null);
  const usable = cached && cached.key === key ? cached : null;
  if (usable) mergeThingsToDo(usable.events);
  if (usable && Date.now() - usable.fetchedAt < THINGS_TO_DO_TTL_MS) return;

  const around = `(around:${radiusMeters},${center.lat},${center.lon})`;
  const query = `[out:json][timeout:15];
(
  nwr["tourism"~"^(museum|gallery|theme_park|zoo|aquarium|viewpoint)$"]["name"]${around};
  nwr["leisure"~"^(park|nature_reserve)$"]["name"]["wikidata"]${around};
  nwr["amenity"~"^(theatre|arts_centre|cinema)$"]["name"]${around};
);
out center tags 80;`;

  thingsToDoStatus = 'loading';
  if (!usable && eventsModalOpen && eventsSourceTab === 'osm') renderEventsList(eventsData);
  try {
    const things = thingsFromOverpass(await fetchOverpass(query), center);
    thingsToDoStatus = 'idle';
    try { localStorage.setItem('fh_thingsToDo', JSON.stringify({ key, fetchedAt: Date.now(), events: things })); } catch {}
    mergeThingsToDo(things);
  } catch (err) {
    console.warn('[Events] Things to Do (Overpass) failed:', err.errors?.map(e => e.message).join('; ') || err.message);
    thingsToDoStatus = 'failed';
    if (eventsModalOpen && eventsSourceTab === 'osm') renderEventsList(eventsData);
  }
}

// Sources that support category sub-tabs, and how each event is grouped
const SUBTAB_SOURCES = ['ticketmaster', 'libraryweb', 'cityspark'];
const TM_TYPE_LABELS = {
  concert: 'Concerts', sports: 'Sports', show: 'Theater & Shows', comedy: 'Comedy',
  art: 'Arts', food: 'Food', hike: 'Outdoors', class: 'Classes', sale: 'Sales', activity: 'Other'
};
function eventCategoryOf(e) {
  if (e.source === 'cityspark') return e.category || 'Other';
  if (e.source === 'ticketmaster') return TM_TYPE_LABELS[e.type] || 'Other';
  if (e.source === 'libraryweb') {
    return (e.location.address || 'Library').replace(/ (Public|Memorial|Community) Library$/i, '');
  }
  return null;
}

function applyFiltersAndSort(events) {
  // Show only the active source's events (one tab per source)
  let filtered = events.filter(e => e.source === eventsSourceTab);

  // Category sub-tab filter (within a source)
  if (eventsSubTab !== 'all' && SUBTAB_SOURCES.includes(eventsSourceTab)) {
    filtered = filtered.filter(e => eventCategoryOf(e) === eventsSubTab);
  }

  if (eventsSourceTab === 'osm') {
    // Things to do are dateless — order by distance
    filtered.sort((a, b) => (a.location.distanceMiles || 999) - (b.location.distanceMiles || 999));
  } else {
    // Dated sources — soonest first, then nearest
    filtered.sort((a, b) =>
      (a.date || '9999').localeCompare(b.date || '9999') ||
      (a.location.distanceMiles || 999) - (b.location.distanceMiles || 999)
    );
  }

  return filtered;
}

function sortAndRenderEvents() {
  eventsData = applyFiltersAndSort(eventsRawData);
  renderEventsList(eventsData);
}

function filterEventsByTab(tabButton) {
  // Update active tab
  document.querySelectorAll('.event-tab').forEach(btn => btn.classList.remove('active'));
  tabButton.classList.add('active');

  // Update filter state
  eventsTabFilter = tabButton.dataset.type;

  // Re-render with new filter
  eventsData = applyFiltersAndSort(eventsRawData);
  renderEventsList(eventsData);
}

function clearEventSearchFilters() {
  // Clear state
  eventsSearchKeyword = '';
  eventsSearchArtist = '';
  eventsSearchVenue = '';

  // Clear inputs
  const keywordEl = document.getElementById('eventsKeywordSearch');
  const artistEl = document.getElementById('eventsArtistSearch');
  const venueEl = document.getElementById('eventsVenueSearch');
  if (keywordEl) keywordEl.value = '';
  if (artistEl) artistEl.value = '';
  if (venueEl) venueEl.value = '';

  // Re-render
  eventsData = applyFiltersAndSort(eventsRawData);
  renderEventsList(eventsData);
}

// Mark the remembered tab active, or the first visible one if it's gone
// (e.g. Live Events hidden once TICKETMASTER_KEY is unset)
function syncEventSourceTab() {
  const tabs = [...document.querySelectorAll('.events-source-tabs .event-tab')];
  const visible = tabs.filter(t => t.style.display !== 'none');
  const tab = visible.find(t => t.dataset.source === eventsSourceTab) || visible[0];
  if (!tab) return;
  tabs.forEach(t => t.classList.toggle('active', t === tab));
  eventsSourceTab = tab.dataset.source;
}

// Switch the active source tab and re-render
function selectEventSource(btn) {
  document.querySelectorAll('.events-source-tabs .event-tab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  eventsSourceTab = btn.dataset.source;
  localStorage.setItem('fh_eventsTab', JSON.stringify(eventsSourceTab));
  eventsSubTab = 'all';
  rebuildSubTabs();
  eventsData = applyFiltersAndSort(eventsRawData);
  renderEventsList(eventsData);
}

// Rebuild the category sub-tab row for the current source (hidden if unsupported)
function rebuildSubTabs() {
  const bar = document.getElementById('eventsSubTabs');
  if (!bar) return;

  if (!SUBTAB_SOURCES.includes(eventsSourceTab)) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }

  // Count events per category within the current source
  const counts = {};
  let total = 0;
  for (const e of (eventsRawData || [])) {
    if (e.source !== eventsSourceTab) continue;
    const cat = eventCategoryOf(e);
    if (!cat) continue;
    counts[cat] = (counts[cat] || 0) + 1;
    total++;
  }

  const cats = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (cats.length < 2) {  // nothing meaningful to split on
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }

  const mkBtn = (key, label, n, active) =>
    `<button class="event-subtab${active ? ' active' : ''}" onclick="selectEventSubTab(this)" data-cat="${escapeHtml(key)}">${escapeHtml(label)} <span class="event-tab-count">(${n})</span></button>`;

  bar.innerHTML = mkBtn('all', 'All', total, eventsSubTab === 'all') +
    cats.map(c => mkBtn(c, c, counts[c], eventsSubTab === c)).join('');
  bar.style.display = 'flex';
}

// Switch the active category sub-tab and re-render
function selectEventSubTab(btn) {
  document.querySelectorAll('#eventsSubTabs .event-subtab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  eventsSubTab = btn.dataset.cat;
  eventsData = applyFiltersAndSort(eventsRawData);
  renderEventsList(eventsData);
}

// Update the count badge on each source tab from the full result set
function updateSourceTabCounts(rawEvents) {
  const counts = { ticketmaster: 0, osm: 0, libraryweb: 0, redwings: 0, cityspark: 0, towns: 0, jcc: 0 };
  for (const e of (rawEvents || [])) {
    if (counts[e.source] !== undefined) counts[e.source]++;
  }
  for (const source of Object.keys(counts)) {
    const el = document.getElementById(`count-${source}`);
    if (el) el.textContent = counts[source] ? `(${counts[source]})` : '';
  }
}

function renderEventsList(events) {
  const emptyLabels = { ticketmaster: 'live events', osm: 'things to do', libraryweb: 'library events', redwings: 'Red Wings home games', cityspark: 'local events', towns: 'town events', jcc: 'JCC events' };
  const empty = eventsSourceTab === 'osm' && thingsToDoStatus === 'loading'
    ? 'Finding things to do nearby…'
    : eventsSourceTab === 'osm' && thingsToDoStatus === 'failed'
      ? 'Couldn’t reach OpenStreetMap for things to do. Try Refresh in a little while.'
      : `No ${emptyLabels[eventsSourceTab] || 'events'} found nearby. Try expanding your distance or changing your location.`;
  const html = events.length > 0
    ? events.map(e => renderEventCard(e)).join('')
    : `<p style="color:var(--muted);padding:20px;text-align:center">${empty}</p>`;

  document.getElementById('eventsList').innerHTML = html;
}

function renderVenueDetails(venue) {
  // Return empty string if no venue data
  if (!venue) return '';

  // Build venue section HTML
  let venueHtml = '<div class="event-venue">';

  // Venue name (always shown if venue exists)
  if (venue.name) {
    venueHtml += `<span class="venue-name">${escapeHtml(venue.name)}</span>`;
  }

  // Capacity (show if > 0)
  if (venue.capacity && venue.capacity > 0) {
    const formattedCapacity = venue.capacity.toLocaleString();
    venueHtml += `<span class="venue-capacity">(${formattedCapacity} capacity)</span>`;
  }

  // Website link (show if exists)
  if (venue.website) {
    venueHtml += `<a href="${escapeHtml(venue.website)}" class="venue-website" target="_blank" rel="noopener">Venue Website →</a>`;
  }

  // Accessibility badges
  const accessibilityBadges = [];
  if (venue.wheelchairAccessible) {
    accessibilityBadges.push('<span>♿ Wheelchair accessible</span>');
  }
  if (venue.parkingAvailable) {
    accessibilityBadges.push('<span>🅿️ Parking available</span>');
  }
  if (venue.transitInfo) {
    accessibilityBadges.push(`<span>🚌 ${escapeHtml(venue.transitInfo)}</span>`);
  }

  if (accessibilityBadges.length > 0) {
    venueHtml += `<div class="venue-accessibility">${accessibilityBadges.join('')}</div>`;
  }

  venueHtml += '</div>';
  return venueHtml;
}

function renderEventCard(event) {
  const dateLabel = escapeHtml(event.date || 'Anytime');
  const distLabel = `${(event.location.distanceMiles || 0).toFixed(1)} mi`;

  // External-link icon (feather "external-link")
  const linkIcon = `<svg class="event-link-icon" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;

  // "Add to Calendar" button (opens the verify-and-add editor)
  const addBtn = `<button class="event-add-btn" onclick="addEventToCalendar('${encodeURIComponent(event.id)}')" title="Add to calendar">${icon('calendar-plus', true)}Add</button>`;

  // Compact layout for image-less sources (Things to Do, Library): no image
  // header — the type emoji becomes a small icon on the right.
  if (!event.image) {
    const shortSummary = event.description
      ? event.description.substring(0, 110) + (event.description.length > 110 ? '…' : '')
      : '';
    const timeLabel = event.time ? ` ${formatTime12(event.time)}` : '';
    // Sources whose venue matters more than the distance (every Fairport
    // festival is in the same village, so the park name is the useful bit).
    const rightMeta = (event.source === 'libraryweb' || event.source === 'towns' || event.source === 'jcc')
      ? escapeHtml(event.location.address || 'Library')
      : distLabel;
    return `
      <div class="event-card event-card-compact">
        <div class="event-card-content">
          <div class="event-card-header">
            <h3 class="event-title">${escapeHtml(event.title)}</h3>
            <span class="event-compact-icon" aria-hidden="true">${getEventEmoji(event.type)}</span>
          </div>
          ${shortSummary ? `<p class="event-description">${escapeHtml(shortSummary)}</p>` : ''}
          <div class="event-compact-foot">
            <span class="event-compact-meta">${dateLabel}${timeLabel} · ${rightMeta}</span>
            <span class="event-card-actions">
              ${addBtn}
              <a href="${escapeHtml(event.sourceUrl)}" target="_blank" rel="noopener" class="event-link event-link-sm">Details${linkIcon}</a>
            </span>
          </div>
        </div>
      </div>
    `;
  }

  // Full layout for image-bearing events (Ticketmaster): image header with
  // date/distance overlay, then title, summary, and View Details.
  const overlayHtml = `
    <div class="event-overlay">
      <span class="event-overlay-date">${dateLabel}</span>
      <span class="event-overlay-distance">${distLabel}</span>
    </div>`;

  const summary = event.description
    ? event.description.substring(0, 160) + (event.description.length > 160 ? '…' : '')
    : '';
  const timeLabel = event.time ? ` ${formatTime12(event.time)}` : '';

  // Same title / summary / footer shape as the compact card. On phones the
  // image shrinks to a thumbnail beside the text and the footer's meta line
  // (hidden on desktop, where the image overlay shows it) carries date and
  // distance.
  return `
    <div class="event-card event-card-img">
      <div class="event-image" style="background-image: url('${escapeHtml(event.image)}')">${overlayHtml}</div>
      <div class="event-card-content">
        <h3 class="event-title">${escapeHtml(event.title)} <span class="event-type-badge">${event.type}</span></h3>
        ${summary ? `<p class="event-description">${escapeHtml(summary)}</p>` : ''}
        <div class="event-compact-foot">
          <span class="event-compact-meta event-img-meta">${dateLabel}${timeLabel} · ${distLabel}</span>
          <span class="event-card-actions">
            ${addBtn}
            <a href="${escapeHtml(event.sourceUrl)}" target="_blank" rel="noopener" class="event-link">View Details${linkIcon}</a>
          </span>
        </div>
      </div>
    </div>
  `;
}

function getEventEmoji(type) {
  const map = {
    'concert': '🎵', 'music': '🎵', 'show': '🎭', 'sports': '⚾', 'hike': '🥾',
    'class': '📚', 'food': '🍽️', 'art': '🎨', 'sale': '🛍️', 'activity': '🎪'
  };
  return map[type] || '🎉';
}

// Add a discovered event to the family (Google) calendar via the event editor.
// Pre-fills the date when known; leaves it empty (required) when not.
function addEventToCalendar(encodedId) {
  if (!googleToken) {
    showToast('Sign in with Google in Settings to add events to your calendar.');
    return;
  }
  const id = decodeURIComponent(encodedId);
  const ev = (eventsRawData || []).find(e => e.id === id);
  if (!ev) return;

  // Build a description with venue and source link
  const lines = [];
  if (ev.description) lines.push(ev.description);
  if (ev.location?.address) lines.push(`📍 ${ev.location.address}`);
  if (ev.sourceUrl) lines.push(ev.sourceUrl);

  const pseudo = { summary: ev.title, description: lines.join('\n\n') };
  const hasTime = !!ev.time;
  const endTime = hasTime ? addHoursToTime(ev.time, 2) : '';

  // dateKey '' → no date known → editor requires one. forceAllDay when no time.
  openEventEditor(pseudo, ev.date || '', ev.time || '', endTime, !hasTime);
}

// "18:45" + 2 → "20:45"
function addHoursToTime(t, h) {
  const [hh, mm] = t.split(':').map(Number);
  const d = new Date(2000, 0, 1, hh, mm);
  d.setHours(d.getHours() + h);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// "18:45" → "6:45 PM"
function formatTime12(t) {
  if (!t || !/^\d{1,2}:\d{2}/.test(t)) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')} ${ap}`;
}

function updateEventsAgeLabel(timestamp) {
  const el = document.getElementById('eventsAgeLabel');
  if (!timestamp) {
    el.textContent = '';
    return;
  }

  const ageMs = Date.now() - timestamp;
  const minutes = Math.round(ageMs / 60000);

  let label = '';
  if (minutes <= 2) {
    label = '🟢 Fresh — just now';
  } else if (minutes < 60) {
    label = `From ${minutes} minutes ago`;
  } else if (minutes < 1440) {
    const hours = Math.round(minutes / 60);
    label = `From ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  } else {
    label = '⚠️ Cached — may be outdated. Tap Refresh.';
  }

  el.textContent = label;
}

function refreshEvents() {
  document.getElementById('eventsList').innerHTML = '<p style="color:var(--muted)">Refreshing…</p>';
  fetchAndUpdateEvents();
}

function showEventsError(msg) {
  const el = document.getElementById('eventsList');
  el.innerHTML = `<div style="color:var(--red);padding:20px;text-align:center">${escapeHtml(msg)}<br><button class="btn btn-sm" onclick="refreshEvents()" style="margin-top:10px">Retry</button></div>`;
}

function getWeatherEmoji(condition) {
  const map = {
    'sunny': '☀️', 'clear': '☀️',
    'rainy': '🌧️', 'rain': '🌧️',
    'cloudy': '☁️', 'clouds': '☁️',
    'snowy': '❄️', 'snow': '❄️',
    'stormy': '⛈️', 'thunderstorm': '⛈️',
    'windy': '💨'
  };
  const key = (condition || '').toLowerCase();
  return map[key] || '🌤️';
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ───────────────────────────────────────────────────────────────────
// CALENDAR INTEGRATION — Conflict detection & overlay
// ───────────────────────────────────────────────────────────────────

function checkCalendarConflict(eventDate, eventStartTime, eventEndTime) {
  // eventDate: 'YYYY-MM-DD'
  // eventStartTime, eventEndTime: 'HH:MM' or null (all-day)

  // If event is all-day, mark as busy if any calendar has events
  if (!eventStartTime) {
    for (const calId of Object.keys(calEventCache || {})) {
      const dayEvents = (calEventCache[calId] || {})[eventDate] || [];
      if (dayEvents.length > 0) return true;  // Busy
    }
    return false;  // Free all day
  }

  // Timed event: check for overlap
  const eventStart = timeStringToMinutes(eventStartTime);
  const eventEnd = eventEndTime ? timeStringToMinutes(eventEndTime) : eventStart + 60;

  for (const calId of Object.keys(calEventCache || {})) {
    const dayEvents = (calEventCache[calId] || {})[eventDate] || [];
    for (const calEvent of dayEvents) {
      if (calEvent.allDay) {
        return true;  // Calendar busy all day; event conflicts
      }
      const calStart = timeStringToMinutes(calEvent.startDT || calEvent.start);
      const calEnd = timeStringToMinutes(calEvent.endDT || calEvent.end);

      // Check for overlap
      if (!(eventEnd <= calStart || eventStart >= calEnd)) {
        return true;  // Overlap detected
      }
    }
  }
  return false;  // Free
}

function timeStringToMinutes(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + (m || 0);
}

function attachCalendarConflictsToEvents(events) {
  return events.map(e => ({
    ...e,
    calendarConflict: checkCalendarConflict(e.date, e.time, null)
  }));
}


