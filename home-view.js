/*
 * home-view.js — the Home view's shared pieces, used by Family Hub's wall
 * panel and by Home Remote (the phone app). Edit it only in Family Hub; Home
 * Remote copies it with tools/sync-hub-theme.js, as it does hub-theme.css, so
 * a change to how rooms look is made once and reaches both. Its styles are in
 * home-view.css.
 *
 * Plain script, no build step: in a page it defines globals; under Node
 * (tests, Home Remote's service) it exports them. Nothing here reads either
 * app's state: callers pass in what to draw.
 */

// [name pattern, Lucide icon, kind]. The kind picks the room's color family.
const HA_ROOM_ICONS = [
  [/kitchen|dining|pantry/i, 'utensils', 'kitchen'],
  [/living|lounge|sitting/i, 'sofa', 'living'],
  [/family|den|media|theater|tv/i, 'tv', 'living'],
  [/bath|powder|toilet/i, 'bath', 'bath'],
  [/play/i, 'blocks', 'play'],
  [/gym|exercise|workout/i, 'dumbbell', 'gym'],
  [/laundry|utility/i, 'washing-machine', 'bath'],
  [/kid|boy|girl|nursery|child|['’]s room/i, 'toy-brick', 'kids'],
  [/bed|master|guest/i, 'bed-double', 'bed'],
  [/garage|carport|driveway/i, 'car', 'garage'],
  [/hall|stair|entry|foyer|landing|mudroom/i, 'door-open', 'hall'],
  [/sun ?room|conservatory/i, 'sun-medium', 'sun'],
  [/office|study|desk/i, 'lamp-desk', 'office'],
  [/front/i, 'fence', 'outside'],
  [/yard|garden|deck|patio|porch|outside|lawn|pool/i, 'trees', 'outside'],
];

// Each kind of room draws its color from its own family of swatches (all dark
// enough for white text), so a house of warm-white bulbs still gets a varied
// panel: bedrooms in blues, outdoors in greens and so on.
const HA_ROOM_HUES = {
  kitchen: ['#D9692A', '#A27F11'],
  living:  ['#D14836', '#C2477F', '#D9692A'],
  bed:     ['#5B4FC4', '#3F5FBF'],
  kids:    ['#8E44AD', '#357BB8', '#C2477F', '#8A6FCF'],
  bath:    ['#1F8A8A', '#357BB8', '#5E8C61'],
  play:    ['#357BB8', '#8A6FCF'],
  gym:     ['#D14836', '#1F8A8A'],
  garage:  ['#616A75', '#3F5FBF'],
  hall:    ['#A27F11', '#9C8A5A', '#8B5A3C'],
  sun:     ['#A27F11', '#D9692A'],
  office:  ['#3F5FBF', '#5B4FC4'],
  outside: ['#2E8B57', '#5E8C61', '#7C8A2E'],
  other:   ['#1F8A8A', '#8A6FCF', '#357BB8', '#2E8B57', '#C2477F', '#D9692A', '#5B4FC4', '#7C8A2E', '#8B5A3C', '#3F5FBF', '#A27F11', '#D14836', '#9C8A5A', '#5E8C61', '#8E44AD', '#616A75'],
};

// The Lucide icons the Home view draws (ISC license, lucide-static 0.468.0),
// as the inside of each <svg>. hvInstallIcons() puts any the page lacks into
// a hidden sprite, so markup can use <use href="#i-name">.
const HV_ICONS = {
  'sofa': '<path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3"/><path d="M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/><path d="M4 18v2"/><path d="M20 18v2"/><path d="M12 4v9"/>',
  'bed-double': '<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M12 4v6"/><path d="M2 18h20"/>',
  'car': '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  'trees': '<path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z"/><path d="M7 16v6"/><path d="M13 19v3"/><path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5"/>',
  'bath': '<path d="M10 4 8 6"/><path d="M17 19v2"/><path d="M2 12h20"/><path d="M7 19v2"/><path d="M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
  'dumbbell': '<path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z"/><path d="m21.5 21.5-1.4-1.4"/><path d="M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z"/>',
  'door-open': '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/>',
  'blocks': '<rect width="7" height="7" x="14" y="3" rx="1"/><path d="M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3"/>',
  'toy-brick': '<rect width="18" height="12" x="3" y="8" rx="1"/><path d="M10 8V5c0-.6-.4-1-1-1H6a1 1 0 0 0-1 1v3"/><path d="M19 8V5c0-.6-.4-1-1-1h-3a1 1 0 0 0-1 1v3"/>',
  'sun-medium': '<circle cx="12" cy="12" r="4"/><path d="M12 3v1"/><path d="M12 20v1"/><path d="M3 12h1"/><path d="M20 12h1"/><path d="m18.364 5.636-.707.707"/><path d="m6.343 17.657-.707.707"/><path d="m5.636 5.636.707.707"/><path d="m17.657 17.657.707.707"/>',
  'washing-machine': '<path d="M3 6h3"/><path d="M17 6h.01"/><rect width="18" height="20" x="3" y="2" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5"/>',
  'lamp-ceiling': '<path d="M12 2v5"/><path d="M6 7h12l4 9H2l4-9Z"/><path d="M9.17 16a3 3 0 1 0 5.66 0"/>',
  'lamp-desk': '<path d="m14 5-3 3 2 7 8-8-7-2Z"/><path d="m14 5-3 3-3-3 3-3 3 3Z"/><path d="M9.5 6.5 4 12l3 6"/><path d="M3 22v-2c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v2H3Z"/>',
  'fence': '<path d="M4 3 2 5v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/><path d="M6 8h4"/><path d="M6 18h4"/><path d="m12 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/><path d="M14 8h4"/><path d="M14 18h4"/><path d="m20 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/>',
  'thermometer': '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  'flame': '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  'snowflake': '<line x1="2" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="22"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/>',
  'utensils': '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" fill="none"/><path d="M7 2v20" fill="none"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" fill="none"/>',
  'tv': '<rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/>',
  'lightbulb': '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>'
};

/** The Lucide icon for a room, from its name. */
function haRoomIcon(name) {
  const hit = HA_ROOM_ICONS.find(([re]) => re.test(String(name || '')));
  return hit ? hit[1] : 'lamp-ceiling';
}

/**
 * A color for each room ({ id: hex }), from its kind's family, taking the
 * first one the house hasn't used yet so two bedrooms don't match.
 */
function haRoomColors(rooms) {
  const used = new Set(), out = {};
  rooms.forEach(r => {
    const hit = HA_ROOM_ICONS.find(([re]) => re.test(String(r.name || '')));
    const family = HA_ROOM_HUES[hit ? hit[2] : 'other'];
    const pick = family.find(c => !used.has(c)) || HA_ROOM_HUES.other.find(c => !used.has(c)) || family[0];
    used.add(pick);
    out[r.id] = pick;
  });
  return out;
}

/** The text color for a room color: white unless white would read poorly on it. */
function hvInkOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return '#fff';
  const lin = v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [0, 2, 4].map(i => lin(parseInt(m[1].slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.30 ? '#1f2328' : '#fff';
}

/** True for a light set to a real color, false for white or warm white. */
function haIsColored(rgb) {
  const max = Math.max(...rgb), min = Math.min(...rgb);
  return max > 0 && (max - min) / max > 0.35;
}

/**
 * A light's color as [r, g, b] only when it's in a color mode (not white or
 * a color temperature) and the color is a real one; else null.
 */
function haLightColor(st) {
  const a = (st && st.attributes) || {};
  if (!['rgb', 'rgbw', 'rgbww', 'hs', 'xy'].includes(a.color_mode)) return null;
  const rgb = Array.isArray(a.rgb_color) && a.rgb_color.length === 3 ? a.rgb_color.map(Number) : null;
  return rgb && haIsColored(rgb) ? rgb : null;
}

/**
 * The average color of the lights that are on, weighted by brightness, as
 * "r g b", or '' when none is on or none is set to a real color.
 */
function haRoomGlow(ids, states) {
  let r = 0, g = 0, b = 0, w = 0;
  ids.forEach(id => {
    const st = states[id];
    if (!st || st.state !== 'on') return;
    const rgb = haLightColor(st);
    if (!rgb) return;
    const weight = Math.max(0.15, (Number(st.attributes && st.attributes.brightness) || 255) / 255);
    r += rgb[0] * weight; g += rgb[1] * weight; b += rgb[2] * weight; w += weight;
  });
  return w ? [r, g, b].map(v => Math.round(v / w)).join(' ') : '';
}

// ── Renderers: markup for home-view.css ──

function hvEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function hvIcon(name) {
  return `<svg class="ic" aria-hidden="true"><use href="#i-${hvEsc(name)}"/></svg>`;
}

/** Add any Home view icon the page's sprite lacks, in a hidden sprite of its own. */
function hvInstallIcons(doc) {
  doc = doc || (typeof document !== 'undefined' ? document : null);
  if (!doc) return;
  const missing = Object.keys(HV_ICONS).filter(n => !doc.getElementById('i-' + n));
  if (!missing.length) return;
  const wrap = doc.createElement('div');
  wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">${
    missing.map(n => `<symbol id="i-${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${HV_ICONS[n]}</symbol>`).join('')}</svg>`;
  doc.body.appendChild(wrap.firstChild);
}

/**
 * One room tile. `t` holds what to draw:
 *   id, name, icon        the room and its Lucide icon
 *   color                 the room's color (hex), from haRoomColors()
 *   glow                  'r g b' from haRoomGlow(), or ''
 *   anyOn, onFrac         whether any light is on, and the share on (0 to 1)
 *   sum, meta             the summary line ("2 of 3 lights on") and "70° · 48%"
 *   scenes                [{ id, label, active }], up to the ones to show
 *   moreScenes            how many scenes didn't fit
 *   lights                [{ id, label, on, rgb }], rgb from haLightColor() or null
 *   loose, wide           the "No room yet" tile; a double-wide tile
 *   compact               a one-line tile for a room with one light and no scenes:
 *                         the power button sits beside the name and no light
 *                         buttons are drawn (the power button is that light)
 *   offline               the room's lights are all unreachable
 *   fans                  the room's fans as chip rows, each { id, name, named,
 *                         live, chips: [{ label, act, pct, active }], season }:
 *                         first one chip that shows the season and switches to
 *                         the other, then chips in the scene chips' style.
 *                         season is { now: 'summer' | 'winter' | null, summer,
 *                         winter } (the directions), or null for a fan that
 *                         can't reverse; with now null both seasons show
 *   pills                 the ids of the lights that get a button (default:
 *                         every light). With none, the power button is the
 *                         room's on and off, the fan chips take the light
 *                         buttons' place in the bottom row, and the scenes get
 *                         two rows; hvFitScenes() puts what doesn't fit
 *                         behind a "+N" that opens the room
 * Taps are data-act attributes for the caller to handle: room (open it),
 * roomall (all lights, data-svc), toggle (one light, data-eid), scene, and on a
 * fan row (its data-eid) whatever each chip's act says, and fandir (data-dir).
 */
function hvRoomTileHtml(t) {
  const style = [t.color && `--room: ${t.color}; --room-ink: ${hvInkOn(t.color)}`, t.glow && `--room-glow: rgb(${t.glow})`,
    t.onFrac != null && `--room-on: ${Number(t.onFrac).toFixed(2)}`].filter(Boolean).join('; ');
  const scenes = (t.scenes || []).length ? `<div class="ha-rtile-scenes">${t.scenes.map(s =>
    `<button class="ha-scene${s.active ? ' active' : ''}" data-act="scene" data-eid="${hvEsc(s.id)}">${hvEsc(s.label)}</button>`).join('')}${
    `<button class="ha-scene-more" data-act="room" data-area="${hvEsc(t.id)}" hidden>+0</button>`}</div>` : '';
  const lights = t.lights || [];
  const seasonChips = f => {
    const s = f.season, off = f.live ? '' : ' disabled';
    if (!s) return '';
    const chip = (key, dir, label) => `<button class="ha-scene ha-fan-season" data-act="fandir" data-dir="${hvEsc(dir)}" aria-label="${label}"${off}>${
      hvIcon(key === 'summer' ? 'sun-medium' : 'snowflake')}${key === 'summer' ? 'Summer' : 'Winter'}</button>`;
    if (s.now === 'summer') return chip('summer', s.winter, `${hvEsc(f.name)} set for summer. Switch to winter`);
    if (s.now === 'winter') return chip('winter', s.summer, `${hvEsc(f.name)} set for winter. Switch to summer`);
    return chip('summer', s.summer, `Set ${hvEsc(f.name)} for summer`) + chip('winter', s.winter, `Set ${hvEsc(f.name)} for winter`);
  };
  const fanRows = (t.fans || []).map(f => `<div class="ha-rtile-fan" data-eid="${hvEsc(f.id)}" role="group" aria-label="${hvEsc(f.name)}">${
    f.named ? `<span class="ha-fan-name">${hvEsc(f.name)}</span>` : ''}${seasonChips(f)}${
    (f.chips || []).map(c => `<button class="ha-scene${c.active ? ' active' : ''}" data-act="${hvEsc(c.act)}"${c.pct != null ? ` data-pct="${Number(c.pct)}"` : ''} aria-pressed="${!!c.active}"${f.live ? '' : ' disabled'}>${hvEsc(c.label)}</button>`).join('')}${
    `<button class="ha-scene-more" data-act="room" data-area="${hvEsc(t.id)}" hidden>+0</button>`}</div>`).join('');
  const pillLights = t.pills ? lights.filter(l => t.pills.includes(l.id)) : lights;
  const noPills = !pillLights.length;
  const pills = pillLights.map(l =>
    `<button class="ha-lpill${l.on ? ' on' : ''}" data-act="toggle" data-eid="${hvEsc(l.id)}"${l.rgb ? ` style="--pill-dot: rgb(${l.rgb.join(' ')})"` : ''} aria-pressed="${!!l.on}"><span class="ha-lpill-label">${hvEsc(l.label)}</span></button>`).join('');
  const lightRow = `<div class="ha-rtile-lights">${pills}${pillLights.length ? `<button class="ha-lpill-more" data-act="room" data-area="${hvEsc(t.id)}" hidden>+0</button>` : ''}</div>`;
  const power = lights.length
    ? `<button class="ha-rtile-power${t.anyOn ? ' on' : ''}" data-act="roomall" data-svc="${t.anyOn ? 'turn_off' : 'turn_on'}" aria-label="${t.anyOn ? 'Turn off' : 'Turn on'} the lights in ${hvEsc(t.name)}">${hvIcon('lightbulb')}</button>` : '';
  const cls = ['ha-rtile', t.anyOn && 'has-on', t.loose && 'is-loose', t.wide && 'is-wide', t.compact && 'is-compact', t.offline && 'is-offline', noPills && 'no-pills'].filter(Boolean).join(' ');
  return `<div class="${cls}" data-area="${hvEsc(t.id)}" data-span="${t.wide ? 2 : 1}" data-size="${t.compact ? 'compact' : 'full'}" data-act="room" role="button" tabindex="0"${style ? ` style="${style}"` : ''}>
    <div class="ha-rtile-top">
      <span class="ha-rtile-icon">${hvIcon(t.icon || 'lamp-ceiling')}</span>
      <span class="ha-rtile-titles">
        <span class="ha-rtile-head">
          <span class="ha-rtile-name">${hvEsc(t.name)}</span>
          ${t.meta ? `<span class="ha-rtile-meta">${hvEsc(t.meta)}</span>` : ''}
        </span>
        <span class="ha-rtile-sum">${hvEsc(t.sum)}</span>
      </span>
      ${t.compact ? power : ''}
    </div>
    ${t.compact ? '' : `${scenes}${noPills ? '' : fanRows}
    <div class="ha-rtile-foot">
      ${noPills ? (fanRows ? `<div class="ha-rtile-fans">${fanRows}</div>` : '<div class="ha-rtile-lights"></div>') : lightRow}
      ${power}
    </div>`}
  </div>`;
}

/** A status chip: { icon (emoji or markup), name, value, tone, act, eid, list }. A chip with act is a button. */
function hvChipHtml({ icon: ic, name, value, tone = '', act = '', eid = '', list = '' }) {
  const attrs = [act && `data-act="${hvEsc(act)}"`, eid && `data-eid="${hvEsc(eid)}"`, list && `data-list="${hvEsc(list)}"`].filter(Boolean).join(' ');
  const tag = act ? 'button' : 'div';
  return `<${tag} class="ha-schip${tone ? ' tone-' + tone : ''}" ${attrs}>
    <span class="ha-schip-icon">${ic}</span>
    <span class="ha-schip-text"><span class="ha-schip-name">${hvEsc(name)}</span>${value ? `<span class="ha-schip-value">${hvEsc(value)}</span>` : ''}</span>
  </${tag}>`;
}

/** The lights card: { on, lit, rooms }: lights on, rooms lit, rooms in all. */
function hvHeroLightsHtml({ on, lit, rooms }) {
  return `<div class="ha-hero-card ha-hero-lights${on ? ' has-on' : ''}">
    <span class="ha-hero-icon">${hvIcon('lightbulb')}</span>
    <span class="ha-hero-big">${Number(on) || 0}</span>
    <span class="ha-hero-sub">${on === 1 ? 'light' : 'lights'} on<br>${lit ? `in ${lit} of ${rooms} rooms` : 'Everything is off'}</span>
  </div>`;
}

/**
 * A thermostat card: { id, name, temp (number or null), live, doing
 * ('heating', 'cooling' or anything else), sub (the mode and setpoint line) }.
 * A tap is data-act="sheet" with data-eid.
 */
function hvHeroClimateHtml(c) {
  const tone = !c.live ? 'warn' : c.doing === 'heating' ? 'heat' : c.doing === 'cooling' ? 'cool' : '';
  const ic = c.doing === 'cooling' ? 'snowflake' : c.doing === 'heating' ? 'flame' : 'thermometer';
  return `<button class="ha-hero-card ha-hero-climate${tone ? ' tone-' + tone : ''}" data-act="sheet" data-eid="${hvEsc(c.id)}">
      <span class="ha-hero-name">${hvEsc(c.name)}</span>
      <span class="ha-hero-big">${c.live && c.temp != null ? Math.round(c.temp) + '°' : '–'}</span>
      <span class="ha-hero-sub">${c.live ? hvEsc(c.sub) : 'Offline'}</span>
      <span class="ha-hero-icon">${hvIcon(ic)}</span>
    </button>`;
}

// ── Solar ──

// Integrations whose sensors report the house's solar panels, and the two
// sensors read from them: what the panels make now (watts) and so far today
// (kWh). APsystems' ECU Reader (HAEdwin's) names them "<ECU> Current Power"
// and "<ECU> Today Energy", so their entity ids end as below.
const HV_SOLAR_PLATFORMS = ['apsystems_ecu_reader'];
const HV_SOLAR_SENSORS = {
  power: /^sensor\.[a-z0-9_]+_current_power$/,
  today: /^sensor\.[a-z0-9_]+_today_energy$/,
  lifetime: /^sensor\.[a-z0-9_]+_lifetime_energy$/,
  peak: /^sensor\.[a-z0-9_]+_lifetime_maximum_power$/,
};
const HV_SOLAR_CHANNEL = /^sensor\.[a-z0-9_]+_power_ch_\d+$/;   // one of an inverter's panels

/**
 * The solar sensors among `ids`: { power, today, lifetime, peak }, each an
 * entity id or '', and inverters: [{ device, channels }], one per inverter
 * device with its channels' power sensor ids. `platformOf(id)` names an
 * entity's integration (Home Assistant's entity registry), so a light's power
 * sensor never passes for the panels. `deviceOf(id)` names its device.
 */
function hvSolarIds(ids, platformOf, deviceOf = () => '') {
  const ours = (ids || []).filter(id => HV_SOLAR_PLATFORMS.includes(platformOf(id) || '')).sort();
  const out = { inverters: [] };
  Object.entries(HV_SOLAR_SENSORS).forEach(([key, re]) => { out[key] = ours.find(id => re.test(id)) || ''; });
  const byDevice = {};
  ours.filter(id => HV_SOLAR_CHANNEL.test(id)).forEach(id => {
    const dev = deviceOf(id) || id.replace(/_power_ch_\d+$/, '');
    if (!byDevice[dev]) out.inverters.push(byDevice[dev] = { device: dev, channels: [] });
    byDevice[dev].channels.push(id);
  });
  return out;
}

/** Watts as "640 W" or "2.4 kW". */
function hvSolarPower(w) {
  const r = Math.round(w);
  return r >= 1000 ? (r / 1000).toFixed(1) + ' kW' : r + ' W';
}

/** Kilowatt hours as "6.4 kWh", or "18,234 kWh" from 100 up. */
function hvSolarEnergy(kwh) {
  return (kwh >= 99.95 ? Math.round(kwh).toLocaleString('en-US') : kwh.toFixed(1)) + ' kWh';
}

/**
 * What the solar card says: { producing, big, unit, sub (lines) }, from
 * { watts, todayKwh } (numbers or null) and live (the reader answers). While
 * the panels make power it shows the power now. After dark it shows what they
 * made today, so 0 W never reads as a fault. A power sensor that doesn't
 * answer (watts null) never claims the panels have stopped.
 */
function hvSolarText({ watts, todayKwh, live }) {
  const kwh = v => (v >= 99.95 ? String(Math.round(v)) : v.toFixed(1));
  const today = todayKwh != null && Number.isFinite(todayKwh) ? Math.max(0, todayKwh) : null;
  const w = watts != null && Number.isFinite(watts) ? Math.round(watts) : null;   // null: the power sensor doesn't answer
  if (!live || (w == null && today == null)) return { producing: false, big: '–', unit: '', sub: ['Offline'] };
  if (w > 0) {
    return {
      producing: true, big: w >= 1000 ? (w / 1000).toFixed(1) : String(w), unit: w >= 1000 ? 'kW' : 'W',
      sub: ['Producing now', ...(today != null ? [kwh(today) + ' kWh today'] : [])],
    };
  }
  if (today != null) return { producing: false, big: kwh(today), unit: 'kWh', sub: ['made today', ...(w === 0 ? ['Not producing now'] : [])] };
  return { producing: false, big: '0', unit: 'W', sub: ['Not producing now'] };
}

/** The solar card, from hvSolarText()'s answer and live. A tap is data-act="solar" (the detail sheet). */
function hvHeroSolarHtml(s, live = true) {
  const cls = ['ha-hero-card', 'ha-hero-solar', s.producing && 'has-on', !live && 'is-offline'].filter(Boolean).join(' ');
  const said = [s.big !== '–' && [s.big, s.unit].filter(Boolean).join(' '), ...(s.sub || [])].filter(Boolean).join(', ');
  return `<button class="${cls}" data-act="solar" aria-label="${hvEsc('Solar: ' + said + '. Show details')}">
      <span class="ha-hero-name">Solar</span>
      <span class="ha-hero-big">${hvEsc(s.big)}${s.unit ? `<span class="ha-hero-unit">${hvEsc(s.unit)}</span>` : ''}</span>
      <span class="ha-hero-sub">${(s.sub || []).map(hvEsc).join('<br>')}</span>
      <span class="ha-hero-icon">${hvIcon('sun-medium')}</span>
    </button>`;
}

/**
 * What the solar sheet says, from numbers (null when a sensor is missing or
 * doesn't answer): { now (the line under its title), totals: [{ label, value }],
 * inverters: [{ name, value }] }. `inverters` are [{ name, watts }], watts the
 * sum of the channels that answer, or null when none do.
 */
function hvSolarDetail({ watts, todayKwh, lifetimeKwh, peakW, live, inverters }) {
  const ok = v => v != null && Number.isFinite(v);
  const t = hvSolarText({ watts, todayKwh, live });
  const now = t.producing ? 'Producing ' + hvSolarPower(watts) + ' now' : !live ? 'Offline' : ok(watts) ? 'Not producing now' : '';
  const totals = [
    ok(todayKwh) && { label: 'Today', value: hvSolarEnergy(Math.max(0, todayKwh)) },
    ok(lifetimeKwh) && { label: 'Lifetime', value: hvSolarEnergy(Math.max(0, lifetimeKwh)) },
    ok(peakW) && { label: 'Best output so far', value: hvSolarPower(Math.max(0, peakW)) },
  ].filter(Boolean);
  const rows = (inverters || []).slice().sort((x, y) => String(x.name).localeCompare(String(y.name), 'en', { numeric: true }))
    // After dark the inverters stop reporting, so a missing reading then isn't a fault.
    .map(i => ({ name: i.name, value: ok(i.watts) ? hvSolarPower(Math.max(0, i.watts)) : t.producing ? 'Offline' : 'No reading' }));
  return { now, totals, inverters: rows };
}

// ── Solar trends ──

// The solar sheet's charts: what the panels made by day, week, month and
// year, from Home Assistant's long-term statistics (its live connection's
// recorder/statistics_during_period, types ['change']) for the ECU's energy
// sensor. Years are summed from months, since Home Assistant has no yearly
// period. Each app asks for the rows; these only lay them out.
const HV_SOLAR_PERIODS = [
  { key: 'day', label: 'Days', ha: 'day', bars: 14 },
  { key: 'week', label: 'Weeks', ha: 'week', bars: 12 },
  { key: 'month', label: 'Months', ha: 'month', bars: 12 },
  { key: 'year', label: 'Years', ha: 'month', bars: 0 },   // every year with data
];
// The solar sheet's tabs: what's happening now, then each trend.
const HV_SOLAR_VIEWS = [{ key: 'now', label: 'Now' }, ...HV_SOLAR_PERIODS];
const HV_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function hvSolarKey(d, period) {
  const p2 = n => String(n).padStart(2, '0');
  if (period === 'year') return String(d.getFullYear());
  if (period === 'month') return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
  if (period === 'week') d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));   // its Monday
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/**
 * Where a chart starts, as a local Date, and the Home Assistant period to
 * ask for. Weeks start on Monday, as Home Assistant's do. Months reach back
 * a year further than they show, for last year's bars; years reach back to 2000.
 */
function hvSolarWindow(period, now = new Date()) {
  const p = HV_SOLAR_PERIODS.find(x => x.key === period) || HV_SOLAR_PERIODS[0];
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p.key === 'day') d.setDate(d.getDate() - (p.bars - 1));
  else if (p.key === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * (p.bars - 1));
  else if (p.key === 'month') { d.setDate(1); d.setMonth(d.getMonth() - (p.bars - 1) - 12); }
  else return { start: new Date(2000, 0, 1), ha: p.ha };
  return { start: d, ha: p.ha };
}

/**
 * A chart from Home Assistant's rows ([{ start (ms or ISO time), change
 * (kWh) }]) for one period: { bars: [{ label, title, kwh, prev }], max, note,
 * yoy, empty }. A bucket with no row has kwh null and draws no bar. Months
 * carry prev, the same month a year earlier, and yoy says the chart shows
 * last year beside this one. The current day, week, month or year is still
 * running, so the note calls it "so far".
 */
function hvSolarTrend(period, rows, now = new Date()) {
  const p = HV_SOLAR_PERIODS.find(x => x.key === period) || HV_SOLAR_PERIODS[0];
  const byKey = {};
  (rows || []).forEach(r => {
    const t = typeof r.start === 'number' ? r.start : Date.parse(r.start);
    const v = Number(r.change);
    if (!Number.isFinite(t) || !Number.isFinite(v)) return;
    const k = hvSolarKey(new Date(t), p.key);
    byKey[k] = (byKey[k] || 0) + Math.max(0, v);
  });
  const { start } = hvSolarWindow(p.key, now);
  const bars = [];
  if (p.key === 'year') {
    const years = Object.keys(byKey).map(Number).sort((a, b) => a - b);
    for (let y = years.length ? years[0] : now.getFullYear(); y <= now.getFullYear(); y++) {
      bars.push({ label: String(y), title: String(y), kwh: byKey[String(y)] ?? null, prev: null });
    }
  } else {
    const d = new Date(start);
    if (p.key === 'month') d.setMonth(d.getMonth() + 12);   // the first shown month, after last year's
    for (let i = 0; i < p.bars; i++) {
      const k = hvSolarKey(d, p.key);
      let label, title, prev = null;
      if (p.key === 'month') {
        label = HV_MONTHS[d.getMonth()];
        title = `${label} ${d.getFullYear()}`;
        prev = byKey[hvSolarKey(new Date(d.getFullYear() - 1, d.getMonth(), 1), 'month')] ?? null;
      } else if (p.key === 'week') {
        label = `${d.getMonth() + 1}/${d.getDate()}`;
        title = `Week of ${HV_MONTHS[d.getMonth()]} ${d.getDate()}`;
      } else {
        label = String(d.getDate());
        title = `${HV_MONTHS[d.getMonth()]} ${d.getDate()}`;
      }
      bars.push({ label, title, kwh: byKey[k] ?? null, prev });
      if (p.key === 'day') d.setDate(d.getDate() + 1);
      else if (p.key === 'week') d.setDate(d.getDate() + 7);
      else d.setMonth(d.getMonth() + 1);
    }
  }
  const vals = bars.flatMap(b => [b.kwh, b.prev]).filter(v => v != null);
  const max = vals.length ? Math.max(...vals) : 0;
  const empty = !bars.some(b => b.kwh != null);
  const total = bars.reduce((t, b) => t + (b.kwh || 0), 0);
  const last = bars[bars.length - 1];
  let note;
  if (empty) note = 'No history yet.';
  else if (p.key === 'day') note = `Today so far: ${hvSolarEnergy(last.kwh || 0)}. Last 14 days: ${hvSolarEnergy(total)}.`;
  else if (p.key === 'week') note = `This week so far: ${hvSolarEnergy(last.kwh || 0)}. Last 12 weeks: ${hvSolarEnergy(total)}.`;
  else if (p.key === 'month') note = `${last.title} so far: ${hvSolarEnergy(last.kwh || 0)}.` + (last.prev != null ? ` ${HV_MONTHS[now.getMonth()]} ${now.getFullYear() - 1}: ${hvSolarEnergy(last.prev)}.` : '');
  else {
    const before = bars.length > 1 ? bars[bars.length - 2] : null;
    note = `${last.label} so far: ${hvSolarEnergy(last.kwh || 0)}.` + (before && before.kwh != null ? ` ${before.label}: ${hvSolarEnergy(before.kwh)}.` : '');
  }
  return { bars, max, note, yoy: p.key === 'month' && bars.some(b => b.prev != null), empty };
}

/** A bar's heights, 0 to 1 (or null for no bar): { v, p } for this period and a year earlier. */
function hvSolarHeights(trend, bar) {
  const f = x => (x == null || !trend.max ? null : Math.max(0.02, x / trend.max));
  return { v: f(bar.kwh), p: f(bar.prev) };
}

/** A chart as markup for home-view.css (Home Remote builds the same with h()). */
function hvSolarChartHtml(trend) {
  const cols = trend.bars.map(b => {
    const { v, p } = hvSolarHeights(trend, b);
    const tip = `${b.title}: ${b.kwh != null ? hvSolarEnergy(b.kwh) : 'no data'}${b.prev != null ? `, a year earlier ${hvSolarEnergy(b.prev)}` : ''}`;
    return `<div class="ha-solar-col" title="${hvEsc(tip)}"><div class="ha-solar-bars">${
      trend.yoy ? `<span class="ha-solar-prev"${p != null ? ` style="--v: ${p.toFixed(3)}"` : ''}></span>` : ''}<span class="ha-solar-bar"${v != null ? ` style="--v: ${v.toFixed(3)}"` : ''}></span></div><span class="ha-solar-x">${hvEsc(b.label)}</span></div>`;
  }).join('');
  const said = trend.bars.filter(b => b.kwh != null).map(b => `${b.title} ${hvSolarEnergy(b.kwh)}`).join(', ');
  return `<p class="ha-solar-note">${hvEsc(trend.note)}</p>${trend.empty ? '' : `<div class="ha-solar-chart" role="img" aria-label="${hvEsc(said)}"><span class="ha-solar-max">${hvEsc(hvSolarEnergy(trend.max))}</span>${cols}</div>${
    trend.yoy ? '<div class="ha-solar-legend"><span class="ha-solar-key">This year</span><span class="ha-solar-key is-prev">A year earlier</span></div>' : ''}`}`;
}

/**
 * The one rule every row of buttons on a room tile follows when the tile is
 * too small for it: hide buttons from the end until the rest fit, and show the
 * row's "+N" button in their place (it opens the room's sheet, which has them
 * all). `over()` says whether the row still overflows; `keep` buttons never
 * hide (a fan's summer or winter switch). A row of one button never hides it.
 */
function hvFitRow(items, more, over, keep = () => false) {
  items.forEach(el => { el.hidden = false; });
  if (more) more.hidden = true;
  if (items.length < 2 || !over()) return;   // a lone button always shows: "+1" in its place says less
  let hidden = 0;
  if (more) more.hidden = false;
  for (let i = items.length - 1; i >= 0 && over(); i--) {
    if (keep(items[i])) continue;
    items[i].hidden = true;
    hidden++;
    if (more) more.textContent = `+${hidden}`;
  }
}

/**
 * Fit each tile's light buttons into their row (hvFitRow()). Needs layout:
 * call it after drawing and on resize.
 */
function hvFitLightPills(root) {
  (root || document).querySelectorAll('.ha-rtile-lights').forEach(box => {
    const pills = [...box.querySelectorAll('.ha-lpill')];
    const more = box.querySelector('.ha-lpill-more');
    pills.forEach(p => { p.hidden = false; });
    if (more) more.hidden = true;
    if (!box.clientHeight) return;
    // The row is bottom-aligned, so buttons that don't fit spill out of its
    // top, where scrollHeight doesn't count them: check where each one sits.
    hvFitRow(pills, more, () => {
      if (box.scrollHeight > box.clientHeight + 1) return true;
      const top = box.getBoundingClientRect().top;
      return [...box.children].some(el => !el.hidden && el.getBoundingClientRect().top < top - 1);
    });
  });
}

/**
 * Fit each tile's scenes into their rows, and each fan's chips into one line,
 * by the same rule (hvFitRow()). Needs layout, so call it after drawing, as
 * hvFitLightPills().
 */
function hvFitScenes(root) {
  (root || document).querySelectorAll('.ha-rtile-scenes').forEach(box => {
    const chips = [...box.querySelectorAll('.ha-scene')];
    const more = box.querySelector('.ha-scene-more');
    chips.forEach(c => { c.hidden = false; });
    if (more) more.hidden = true;
    if (!box.clientHeight) return;
    hvFitRow(chips, more, () => {
      if (box.scrollHeight > box.clientHeight + 1) return true;
      const bottom = box.getBoundingClientRect().bottom;
      return [...box.children].some(el => !el.hidden && el.getBoundingClientRect().bottom > bottom + 1);
    });
  });
  (root || document).querySelectorAll('.ha-rtile-fan').forEach(row => {
    const chips = [...row.querySelectorAll('.ha-scene')];
    const more = row.querySelector('.ha-scene-more');
    const name = row.querySelector('.ha-fan-name');
    if (name) name.hidden = false;
    if (!row.clientWidth) { chips.forEach(c => { c.hidden = false; }); if (more) more.hidden = true; return; }
    // One line, by the scenes' rule: anything below or past the row's edge is over.
    const over = () => {
      const r = row.getBoundingClientRect();
      return [...row.children].some(el => { if (el.hidden) return false; const b = el.getBoundingClientRect(); return b.bottom > r.bottom + 1 || b.right > r.right + 1; });
    };
    chips.forEach(c => { c.hidden = false; });
    if (more) more.hidden = true;
    if (name && over()) name.hidden = true;   // the fan's name gives way first; its sheet has it
    hvFitRow(chips, more, over, el => el.classList.contains('ha-fan-season'));
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    HA_ROOM_ICONS, HA_ROOM_HUES, HV_ICONS, haRoomIcon, haRoomColors, hvInkOn, haIsColored, haLightColor, haRoomGlow,
    hvEsc, hvIcon, hvInstallIcons, hvRoomTileHtml, hvChipHtml, hvHeroLightsHtml, hvHeroClimateHtml, hvFitLightPills, hvFitScenes, hvFitRow,
    HV_SOLAR_PLATFORMS, HV_SOLAR_SENSORS, HV_SOLAR_CHANNEL, hvSolarIds, hvSolarPower, hvSolarEnergy, hvSolarText, hvHeroSolarHtml, hvSolarDetail,
    HV_SOLAR_PERIODS, HV_SOLAR_VIEWS, hvSolarWindow, hvSolarTrend, hvSolarHeights, hvSolarChartHtml,
  };
}
