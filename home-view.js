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

/**
 * Who a find_<someone>_phone script rings, from its name in Home Assistant:
 * "Find mommy's phone" reads "Mommy", "Find Sam’s phone" reads "Sam". The
 * Find… chip's picker lists people by this name.
 */
function hvFindWho(name) {
  const who = String(name || '').trim().replace(/^script\.find_(.+)_phone$/i, '$1').replace(/_/g, ' ')
    .replace(/^find\s+/i, '').replace(/\s+(i?phone|mobile|cell)$/i, '').replace(/['’]s?$/i, '').trim();
  return who ? who[0].toUpperCase() + who.slice(1) : 'Phone';
}

/**
 * The one Find… chip for everyone's find-my-phone scripts. `people` is
 * [{ name, live, ringing }]. The chip reads just "Find…" with a phone; its dot
 * shows when a phone is ringing (or that none can be reached). A tap opens
 * the picker either way.
 */
function hvFindChip(people) {
  if (people.some(p => p.ringing)) return { value: '', tone: 'on' };
  if (!people.some(p => p.live)) return { value: '', tone: 'warn' };
  return { value: '', tone: '' };
}

/**
 * An appliance chip's value: { word, left } ("Rinsing", "32 min left"). While
 * it's running the time left says enough on its own (the chip's dot shows
 * it's busy), so a narrow chip isn't cut to "Running · 13 mi…".
 */
function hvApplianceValue({ word, left }) {
  if (left && hvApplianceBusy({ word, left })) return left;
  return [word, left].filter(Boolean).join(' · ');
}

/** Is an appliance running? A picked cycle that hasn't started (Ready) reports its length too, so time left alone doesn't count. */
function hvApplianceBusy({ word, left }) {
  if (/^(ready|done|off|offline|standby|initial|end)$/i.test(word || '')) return false;
  return !!left || /run|wash|dry|rins|spin|cook|heat/i.test(word || '');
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
    .map(i => ({ name: i.name, full: String(i.name), value: ok(i.watts) ? hvSolarPower(Math.max(0, i.watts)) : t.producing ? 'Offline' : 'No reading' }));
  // Short names, with more digits wherever two would read the same.
  for (let keep = 4; keep <= 12; keep += 2) {
    const short = rows.map(r => hvSolarShortName(r.full, keep));
    if (new Set(short).size === short.length || keep === 12) { rows.forEach((r, i) => { r.name = short[i]; }); break; }
  }
  return { now, totals, stats: totals.map(x => hvSolarStatView(x.label === 'Best output so far' ? 'Best output' : x.label, x.value)), inverters: rows };
}

/** A long serial number in a name, cut to its last `keep` digits: "Inverter 123456789012" reads "Inverter …9012". */
function hvSolarShortName(name, keep = 4) {
  return String(name).replace(/\d{8,}/g, d => '…' + d.slice(-keep));
}

/** "10.8 kWh" as { num: '10.8', unit: 'kWh' }, for a big number with a small unit. */
function hvSolarSplit(value) {
  const m = /^(.*\S)\s+(kWh|kW|W)$/.exec(String(value));
  return m ? { num: m[1], unit: m[2] } : { num: String(value), unit: '' };
}

/**
 * A headline number on the solar sheet: { label, num, unit, sub, chips, fine }.
 * Each chip is { tone ('up', 'down' or 'same'), text, title }; fine is small print under them.
 */
function hvSolarStatView(label, value, sub = '', chips = []) {
  const { num, unit } = hvSolarSplit(value);
  return { label, num, unit, sub, chips, fine: '' };
}

/** A chip for a change against something: "▲ 12% vs last year". Null when there's nothing to compare. */
function hvSolarChip(cur, prev, what, title = '') {
  if (!(prev > 0)) return null;
  const pct = Math.round((cur - prev) / prev * 100);
  if (Math.abs(pct) < 1) return { tone: 'same', text: `Same as ${what}`, title };
  return { tone: pct > 0 ? 'up' : 'down', text: `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}% vs ${what}`, title };
}

/** Headline numbers as markup for home-view.css (Home Remote builds the same with h()); label names the group for a screen reader. */
function hvSolarStatsHtml(stats, label = '') {
  if (!stats || !stats.length) return '';
  return `<div class="ha-solar-stats"${label ? ` role="group" aria-label="${hvEsc(label)}"` : ''}>${stats.map(s => `<div class="ha-solar-stat"><span class="ha-solar-stat-label">${hvEsc(s.label)}</span><span class="ha-solar-stat-big">${hvEsc(s.num)}${
    s.unit ? `<span class="ha-solar-stat-unit">${hvEsc(s.unit)}</span>` : ''}</span>${s.sub ? `<span class="ha-solar-stat-sub">${hvEsc(s.sub)}</span>` : ''}${
    s.chips.length ? `<span class="ha-solar-chips">${s.chips.map(c => `<span class="ha-solar-chip is-${hvEsc(c.tone)}"${c.title ? ` title="${hvEsc(c.title)}"` : ''}>${hvEsc(c.text)}</span>`).join('')}</span>` : ''}${
    s.fine ? `<span class="ha-solar-stat-fine">${hvEsc(s.fine)}</span>` : ''}</div>`).join('')}</div>`;
}

// ── Solar sky ──

// A small picture of the sky for the solar sheet's Now tab, from Home
// Assistant's weather entity (its condition, one of a fixed list) and its sun
// entity (above or below the horizon). Shapes are fixed here, never data, as
// [tag, attributes] pairs, so each app draws them its own way: the Hub as
// markup (hvSkySvg), Home Remote with createElementNS. Static, so it costs
// the wall panel nothing between redraws. Colors are in home-view.css.
const HV_SKY_WORDS = {
  sunny: 'Sunny', 'clear-night': 'Clear', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy',
  rainy: 'Rain', pouring: 'Heavy rain', snowy: 'Snow', 'snowy-rainy': 'Sleet', hail: 'Hail',
  lightning: 'Storms', 'lightning-rainy': 'Storms', fog: 'Fog', windy: 'Windy', 'windy-variant': 'Windy', exceptional: 'Unusual weather',
};
const HV_SKY_PARTS = (() => {
  const line = (x1, y1, x2, y2, cls) => ['line', { x1, y1, x2, y2, class: cls }];
  const rays = [];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), r = n => Math.round(n * 10) / 10;
    rays.push(line(r(42 + 18 * c), r(32 + 18 * s), r(42 + 23 * c), r(32 + 23 * s), 'sky-ray'));
  }
  return {
    sun: [['circle', { cx: 42, cy: 32, r: 22, class: 'sky-glow' }], ['circle', { cx: 42, cy: 32, r: 13, class: 'sky-sun' }], ...rays],
    moon: [['path', { d: 'M44 17 A15 15 0 1 0 58 40 A12 12 0 1 1 44 17 Z', class: 'sky-moon' }]],
    back: [['path', { d: 'M72 40 H101 A8 8 0 0 0 101 24 A11 11 0 0 0 81 20 A9 9 0 0 0 72 40 Z', class: 'sky-cloud is-back' }]],
    cloud: [['path', { d: 'M48 64 H90 A11 11 0 0 0 90 42 A15 15 0 0 0 62 36 A14 14 0 0 0 48 64 Z', class: 'sky-cloud' }]],
    rain: [line(56, 68, 53, 76, 'sky-rain'), line(68, 68, 65, 76, 'sky-rain'), line(80, 68, 77, 76, 'sky-rain')],
    pour: [line(62, 70, 59, 78, 'sky-rain'), line(74, 70, 71, 78, 'sky-rain')],
    snow: [['circle', { cx: 56, cy: 72, r: 2, class: 'sky-snow' }], ['circle', { cx: 68, cy: 75, r: 2, class: 'sky-snow' }], ['circle', { cx: 80, cy: 72, r: 2, class: 'sky-snow' }]],
    bolt: [['path', { d: 'M70 60 L62 71 H68 L64 80 L76 67 H70 L74 60 Z', class: 'sky-bolt' }]],
    fog: [line(30, 62, 92, 62, 'sky-fog'), line(38, 70, 100, 70, 'sky-fog')],
    wind: [line(20, 52, 50, 52, 'sky-wind'), line(26, 60, 62, 60, 'sky-wind')],
  };
})();

/**
 * The sky now: { word, shapes } for the weather condition and whether it's
 * day (true, false, or null when Home Assistant has no sun entity, which the
 * condition or the panels producing then stands in for). word is '' with no
 * condition.
 */
function hvSolarSky(condition, day, producing) {
  const c = Object.hasOwn(HV_SKY_WORDS, condition || '') ? condition : '';
  const isDay = day != null ? day : c === 'clear-night' ? false : !!producing || c === 'sunny';
  const P = HV_SKY_PARTS, light = isDay && c !== 'clear-night' ? P.sun : P.moon;
  const parts = {
    sunny: [light], 'clear-night': [P.moon], partlycloudy: [light, P.cloud], cloudy: [P.back, P.cloud],
    rainy: [P.cloud, P.rain], pouring: [P.back, P.cloud, P.rain, P.pour], snowy: [P.cloud, P.snow],
    'snowy-rainy': [P.cloud, P.rain, P.snow], hail: [P.cloud, P.snow], lightning: [P.back, P.cloud, P.bolt],
    'lightning-rainy': [P.back, P.cloud, P.rain, P.bolt], fog: [light, P.fog], windy: [light, P.wind],
    'windy-variant': [P.cloud, P.wind], exceptional: [P.cloud],
  }[c] || [light];
  // The backdrop behind the picture: a warm day, a grey day or night.
  const tone = !isDay || c === 'clear-night' ? 'night' : ['', 'sunny', 'partlycloudy', 'windy'].includes(c) ? 'day' : 'grey';
  return { word: c ? HV_SKY_WORDS[c] : '', shapes: parts.flat(), tone };
}

/** The sky as an SVG string (Home Remote builds the same with createElementNS). */
function hvSkySvg(sky) {
  return `<svg class="ha-solar-sky" viewBox="0 0 120 80" aria-hidden="true">${sky.shapes.map(([tag, attrs]) =>
    `<${tag}${Object.entries(attrs).map(([k, v]) => ` ${k}="${hvEsc(v)}"`).join('')}/>`).join('')}</svg>`;
}

/**
 * The Now tab's lead: { big, sub } beside the sky. big is the power now while
 * the panels produce, else "Not producing" or "Offline" (word: true, set in
 * the body face, not the display face meant for numerals); sub is the weather
 * (today's energy has its own number under the lead).
 */
function hvSolarNowText({ watts, todayKwh, live, word }) {
  const t = hvSolarText({ watts, todayKwh, live });
  const big = t.producing ? hvSolarPower(watts) : !live ? 'Offline' : 'Not producing';
  return { big, word: !t.producing, sub: word || '' };
}

/** The Now tab's lead as markup: the sky on its backdrop, the power now (a big number, a small unit), the weather and today. */
function hvSolarNowHtml(sky, text) {
  const big = text.word ? hvEsc(text.big) : (({ num, unit }) => hvEsc(num) + (unit ? `<span class="ha-solar-now-unit">${hvEsc(unit)}</span>` : ''))(hvSolarSplit(text.big));
  return `<div class="ha-solar-now"><div class="ha-solar-skybox is-${hvEsc(sky.tone || 'day')}">${hvSkySvg(sky)}</div><div class="ha-solar-now-text"><div class="ha-solar-now-big${text.word ? ' is-word' : ''}">${big}</div>${
    text.sub ? `<div class="ha-solar-now-sub">${hvEsc(text.sub)}</div>` : ''}</div></div>`;
}

// ── Solar roof ──

// A diagram of the roof for the solar sheet's Now tab: each panel where it
// sits, filled from the bottom by what it makes now, as the APsystems app
// draws it. Where the panels sit and which inverter channel runs each one is
// house data, so it lives in each app's own settings (Home Remote's
// config.json, the Hub's Settings, Home Assistant tab), never in the code:
// { "panelW": 350, "groups": [{ "name": "Over the garage",
//   "panels": [{ "x": 0, "y": 0, "id": "sensor.<…>_power_ch_1" }, …] }, …] }.
// x and y count panels from the group's top left, in halves for a staggered row.
// A section may also have its own "x" and "y", in panels from the roof's top
// left, to place the sections as they sit (every section or none); without
// them the sections wrap side by side. panelW is the watts that fill a panel
// to the top (350 if left out).
const HV_ROOF_CHANNEL = /^sensor\.[a-z0-9_]{1,100}_power_ch_\d{1,2}$/;

/** A roof layout, checked: { panelW, groups }. Throws an Error that says what's wrong. */
function hvSolarRoofParse(value) {
  let raw = value;
  if (typeof value === 'string') {
    if (!value.trim()) return null;
    try { raw = JSON.parse(value); } catch { throw new Error("The roof layout isn't valid JSON."); }
  }
  if (raw == null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.groups) || !raw.groups.length || raw.groups.length > 8) {
    throw new Error('The roof layout needs "groups": a list of 1 to 8 roof sections.');
  }
  const panelW = raw.panelW == null ? 350 : raw.panelW;
  if (!Number.isInteger(panelW) || panelW < 50 || panelW > 1000) throw new Error('"panelW" must be a whole number of watts from 50 to 1000.');
  let count = 0;
  const seen = new Set();
  const groups = raw.groups.map((g, gi) => {
    const where = `Roof section ${gi + 1}`;
    if (!g || typeof g !== 'object' || typeof g.name !== 'string' || !g.name.trim() || g.name.trim().length > 40) throw new Error(`${where} needs a "name" of up to 40 characters.`);
    if (!Array.isArray(g.panels) || !g.panels.length || g.panels.length > 60) throw new Error(`${where} needs "panels": a list of 1 to 60.`);
    count += g.panels.length;
    const panels = g.panels.map((p, pi) => {
      const ok = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 40;
      if (!p || typeof p !== 'object' || !ok(p.x) || !ok(p.y)) throw new Error(`${where}, panel ${pi + 1}: "x" and "y" must be numbers from 0 to 40.`);
      if (typeof p.id !== 'string' || !HV_ROOF_CHANNEL.test(p.id)) throw new Error(`${where}, panel ${pi + 1}: "id" must be an inverter channel's power sensor, like sensor.inverter_1_power_ch_1.`);
      if (seen.has(p.id)) throw new Error(`${where}, panel ${pi + 1}: ${p.id} is already on another panel.`);
      seen.add(p.id);
      return { x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2, id: p.id };
    });
    const ok = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 40;
    if ((g.x != null || g.y != null) && !(ok(g.x) && ok(g.y))) throw new Error(`${where}: "x" and "y" must be numbers from 0 to 40.`);
    return { name: g.name.trim(), panels, ...(g.x != null ? { x: Math.round(g.x * 2) / 2, y: Math.round(g.y * 2) / 2 } : {}) };
  });
  if (count > 200) throw new Error('The roof layout has more than 200 panels.');
  const placed = groups.filter(g => g.x != null).length;
  if (placed && placed < groups.length) throw new Error('Give every roof section an "x" and "y", or none of them.');
  return { panelW, groups };
}

/**
 * The roof now: { panelW, groups: [{ name, watts, cols, rows, panels: [{ x,
 * y, watts }] }] }. wattsOf(id) gives a channel's power now, or null when it
 * doesn't answer; a section's watts adds up the panels that do.
 */
function hvSolarRoofModel(layout, wattsOf) {
  if (!layout) return null;
  return {
    panelW: layout.panelW,
    groups: layout.groups.map(g => {
      const x0 = Math.min(...g.panels.map(p => p.x)), y0 = Math.min(...g.panels.map(p => p.y));
      const panels = g.panels.map(p => {
        const w = wattsOf(p.id);
        return { x: p.x - x0, y: p.y - y0, watts: w != null && Number.isFinite(w) ? Math.max(0, Math.round(w)) : null };
      });
      const read = panels.filter(p => p.watts != null);
      return {
        name: g.name, watts: read.length ? read.reduce((t, p) => t + p.watts, 0) : null,
        cols: Math.max(...panels.map(p => p.x)) + 1, rows: Math.max(...panels.map(p => p.y)) + 1,
        gx: g.x ?? null, gy: g.y ?? null, panels,
      };
    }),
  };
}

/**
 * Where placed sections sit on one drawing, from each section's gx and gy:
 * { w, h } in panels for the whole drawing, and each section's lw, how many
 * panels wide its name may run before it would reach the next section to its
 * right. Null when the sections aren't placed and simply wrap.
 */
function hvSolarRoofPlace(model) {
  if (!model || !model.groups.length || model.groups.some(g => g.gx == null || g.gy == null)) return null;
  const gs = model.groups;
  return {
    w: Math.max(...gs.map(g => g.gx + g.cols)),
    h: Math.max(...gs.map(g => g.gy + g.rows)),
    lw: gs.map(a => {
      const right = gs.filter(b => b !== a && b.gx > a.gx && b.gy < a.gy + a.rows + 1 && b.gy + b.rows + 1 > a.gy).map(b => b.gx - a.gx - 0.25);
      return right.length ? Math.min(...right) : Math.max(...gs.map(g => g.gx + g.cols)) - a.gx;
    }),
  };
}

/** How full a panel is, 0 to 1 of panelW, or null with no reading. */
function hvSolarRoofFill(model, p) {
  return p.watts == null ? null : Math.min(1, p.watts / model.panelW);
}

/** The roof as markup for home-view.css (Home Remote builds the same with h()). */
function hvSolarRoofHtml(model) {
  if (!model) return '';
  const place = hvSolarRoofPlace(model);
  const groups = model.groups.map((g, i) =>
    `<div class="ha-roof-group"${place ? ` style="--gx: ${g.gx}; --gy: ${g.gy}; --lw: ${place.lw[i]}"` : ''}><div class="ha-roof-head" title="${hvEsc(g.name)}"><span class="ha-roof-name">${hvEsc(g.name)}</span>${
      g.watts != null ? `<span class="ha-roof-w">${hvEsc(hvSolarPower(g.watts))}</span>` : ''}</div><div class="ha-roof-panels" style="--cols: ${g.cols}; --rows: ${g.rows}">${
      g.panels.map(p => {
        const f = hvSolarRoofFill(model, p);
        return `<div class="ha-roof-panel${f == null ? ' is-off' : ''}" style="--x: ${p.x}; --y: ${p.y}${f != null ? `; --f: ${f.toFixed(3)}` : ''}" title="${hvEsc(p.watts != null ? hvSolarPower(p.watts) : 'No reading')}"><span class="ha-roof-fill"></span><span class="ha-roof-pw">${p.watts != null ? p.watts : '–'}</span></div>`;
      }).join('')}</div></div>`).join('');
  return place
    ? `<div class="ha-roof is-placed" role="group" aria-label="Each panel now"><div class="ha-roof-canvas" style="--w: ${place.w}; --h: ${place.h}">${groups}</div></div>`
    : `<div class="ha-roof" role="group" aria-label="Each panel now">${groups}</div>`;
}

// ── Solar trends ──

// The solar sheet's charts: what the panels made by day, week, month and
// year, each beside the same stretch a year earlier, from Home Assistant's
// long-term statistics (its live connection's recorder/statistics_during_period,
// types ['change'], period 'day') for the ECU's energy sensor. Every chart is
// built from daily rows, so a week, month or year with days missing (the
// reader was offline, or the imported history has gaps) is marked as partial,
// and each "up or down" line compares only the days both years have. Each
// app asks for the rows; these only lay them out.
const HV_SOLAR_PERIODS = [
  { key: 'day', label: 'Days', bars: 30 },
  { key: 'week', label: 'Weeks', bars: 12 },
  { key: 'month', label: 'Months', bars: 12 },
  { key: 'year', label: 'Years', bars: 0 },   // every year with data
];
// The solar sheet's tabs: what's happening now, then each trend.
const HV_SOLAR_VIEWS = [{ key: 'now', label: 'Now' }, ...HV_SOLAR_PERIODS];
const HV_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A local date as YYYY-MM-DD. */
function hvSolarDay(d) {
  const p2 = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/** The same calendar day a year earlier (null for Feb 29). */
function hvSolarYearBack(d) {
  const b = new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
  return b.getMonth() === d.getMonth() ? b : null;
}

/**
 * Where a chart's rows start, as a local Date: a year before the first day it
 * shows, for last year's bars. Years reach back to 2000. Rows are always daily.
 */
function hvSolarWindow(period, now = new Date()) {
  const p = HV_SOLAR_PERIODS.find(x => x.key === period) || HV_SOLAR_PERIODS[0];
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p.key === 'day') d.setDate(d.getDate() - (p.bars - 1));
  else if (p.key === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * (p.bars - 1));
  else if (p.key === 'month') { d.setDate(1); d.setMonth(d.getMonth() - (p.bars - 1)); }
  else return { start: new Date(2000, 0, 1), ha: 'day' };
  d.setFullYear(d.getFullYear() - 1);
  d.setDate(d.getDate() - 7);   // a week's slack for weeks, which go back 364 days
  return { start: d, ha: 'day' };
}

/** "up 12% on …", "down 3% on …" or "about the same as …"; '' when there's nothing to compare. */
function hvSolarVs(cur, prev, what) {
  if (!(prev > 0)) return '';
  const pct = Math.round((cur - prev) / prev * 100);
  return Math.abs(pct) < 1 ? `about the same as ${what}` : `${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}% on ${what}`;
}

/**
 * A chart from Home Assistant's daily rows ([{ start (ms or ISO time), change
 * (kWh), day (optional local YYYY-MM-DD, which wins over start) }]) for one
 * period: { bars, max, note, yoy, empty, gaps, dense, avg }. Pass every row
 * since the history began: the averages read all of it.
 * Each bar is { label, title, kwh, prev, avg, short, prevShort }: kwh is null
 * when the history has no day in it, prev is the same stretch a year earlier
 * (null for years), avg is what the stretch makes on average (each calendar
 * month's mean day over every year, null with under a year of history), and
 * short / prevShort count the days missing inside the history (days before
 * the first one and today don't count). gaps says some bar in view is missing
 * days; dense says there are too many bars to stand side by side, so last
 * year's sits behind this year's; avg names the average's first year.
 */
function hvSolarTrend(period, rows, now = new Date()) {
  const p = HV_SOLAR_PERIODS.find(x => x.key === period) || HV_SOLAR_PERIODS[0];
  const daily = {};
  (rows || []).forEach(r => {
    const t = typeof r.start === 'number' ? r.start : Date.parse(r.start);
    const v = Number(r.change);
    const k = typeof r.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.day) ? r.day : Number.isFinite(t) ? hvSolarDay(new Date(t)) : null;
    if (!k || !Number.isFinite(v)) return;
    daily[k] = (daily[k] || 0) + Math.max(0, v);
  });
  const keys = Object.keys(daily).sort();
  const first = keys[0] || null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = hvSolarDay(today);
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  // Each calendar month's mean day, over every year the history has, from
  // finished days only. Only with a year of history or more, or it's this year again.
  const longRun = first && addDays(new Date(first.slice(0, 4), Number(first.slice(5, 7)) - 1, Number(first.slice(8))), 365) <= today;
  const monthMean = Array(12).fill(null);
  if (longRun) {
    const sum = Array(12).fill(0), n = Array(12).fill(0);
    keys.forEach(k => { if (k < todayKey) { const m = Number(k.slice(5, 7)) - 1; sum[m] += daily[k]; n[m]++; } });
    for (let m = 0; m < 12; m++) if (n[m]) monthMean[m] = sum[m] / n[m];
  }
  // A stretch of days [from, to): what the history made in it, how many days
  // inside the history are missing (today never counts: its first hours may
  // not be in the statistics yet), and its average.
  const span = (from, to) => {
    let kwh = 0, had = 0, short = 0, avg = 0, avgOk = longRun;
    for (let d = from; d < to; d = addDays(d, 1)) {
      const k = hvSolarDay(d);
      if (daily[k] != null) { kwh += daily[k]; had++; } else if (first && k >= first && k < todayKey) short++;
      const mm = monthMean[d.getMonth()];
      if (mm == null) avgOk = false; else avg += mm;
    }
    return { kwh: had ? kwh : null, had, short, avg: avgOk ? avg : null };
  };
  // Finished days in [from, to) against the same days a year earlier and
  // against the average, counting only days both have. Feb 29 has no day a
  // year earlier, so it's left out of the count.
  const matched = (from, to) => {
    let cur = 0, prev = 0, both = 0, all = 0, mine = 0, avg = 0;
    for (let d = from; d < to && d < today; d = addDays(d, 1)) {
      const b = hvSolarYearBack(d);
      const x = daily[hvSolarDay(d)], y = b && daily[hvSolarDay(b)];
      if (x != null && monthMean[d.getMonth()] != null) { mine += x; avg += monthMean[d.getMonth()]; }
      if (!b) continue;
      all++;
      if (x != null && y != null) { cur += x; prev += y; both++; }
    }
    return { cur, prev, both, all, mine, avg };
  };
  const bars = [];
  const push = (label, title, from, to, back, extra) => {
    const a = span(from, to);
    const b = back ? span(back[0], back[1]) : { kwh: null, short: 0 };
    bars.push({ label, title, kwh: a.kwh, prev: b.kwh, avg: a.avg, short: a.short, prevShort: b.short, ...(extra ? extra(a) : {}) });
  };
  if (p.key === 'year') {
    // Few bars, so each says its total and, under its year, why it's short.
    const y0 = first ? Number(first.slice(0, 4)) : today.getFullYear();
    for (let y = y0; y <= today.getFullYear(); y++) {
      push(String(y), String(y), new Date(y, 0, 1), new Date(y + 1, 0, 1), null, a => ({
        sub: a.short ? `${a.short} day${a.short === 1 ? '' : 's'} missing` : y === today.getFullYear() ? 'so far' : '' }));
    }
  } else if (p.key === 'month') {
    for (let i = p.bars - 1; i >= 0; i--) {
      const m = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const next = new Date(m.getFullYear(), m.getMonth() + 1, 1);
      push(HV_MONTHS[m.getMonth()], `${HV_MONTHS[m.getMonth()]} ${m.getFullYear()}`, m, next,
        [new Date(m.getFullYear() - 1, m.getMonth(), 1), new Date(m.getFullYear() - 1, m.getMonth() + 1, 1)]);
    }
  } else if (p.key === 'week') {
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    for (let i = p.bars - 1; i >= 0; i--) {
      const w = addDays(monday, -7 * i);
      push(`${w.getMonth() + 1}/${w.getDate()}`, `Week of ${HV_MONTHS[w.getMonth()]} ${w.getDate()}`, w, addDays(w, 7), [addDays(w, -364), addDays(w, -357)]);
    }
  } else {
    for (let i = p.bars - 1; i >= 0; i--) {
      const d = addDays(today, -i);
      const b = hvSolarYearBack(d);
      // A label every fifth day, ending today, so 30 of them fit.
      push(i % 5 === 0 ? String(d.getDate()) : '', `${HV_MONTHS[d.getMonth()]} ${d.getDate()}`, d, addDays(d, 1), b ? [b, addDays(b, 1)] : null);
    }
  }
  const vals = bars.flatMap(b => [b.kwh, b.prev, b.avg]).filter(v => v != null);
  const max = vals.length ? Math.max(...vals) : 0;
  const empty = !bars.some(b => b.kwh != null);
  const since = longRun ? `the average since ${first.slice(0, 4)}` : '';
  // "That's up 12% on the same days last year, and down 3% on the average since 2023."
  const versus = (m, what) => {
    const vs = [hvSolarVs(m.cur, m.prev, what) + (m.both && m.both < m.all ? ` (over the ${m.both} days both years have)` : ''),
      since ? hvSolarVs(m.mine, m.avg, since) : ''].filter(s => s && !s.startsWith(' ('));
    return vs.length ? ` That's ${vs.join(', and ')}.` : '';
  };
  // "Last 30 days: 185 kWh, 6.2 kWh a day."
  const sofar = (lead, from, to) => {
    const s = span(from, to);
    return `${lead}: ${hvSolarEnergy(s.kwh || 0)}` + (s.had > 1 ? `, ${hvSolarEnergy(s.kwh / s.had)} a day.` : '.');
  };
  // The same as a headline number: the total big, a day's worth under it, and
  // a chip each for last year and the average (their small print in a tooltip).
  const stat = (lead, from, to) => {
    const s = span(from, to), m = matched(from, to);
    const counted = m.both && m.both < m.all ? `Counting the ${m.both} days both years have` : 'The same days a year earlier';
    const chips = [
      hvSolarChip(m.cur, m.prev, 'last year', counted),
      since ? hvSolarChip(m.mine, m.avg, 'average', `The average for these days since ${first.slice(0, 4)}`) : null,
    ].filter(Boolean);
    const view = hvSolarStatView(lead, hvSolarEnergy(s.kwh || 0), s.had > 1 ? `${hvSolarEnergy(s.kwh / s.had)} a day` : '', chips);
    // A tooltip never shows on a touch screen, so a partial comparison says so under the chips.
    view.fine = chips.length && chips[0].title !== 'The same days a year earlier' && m.prev > 0 ? `Against last year, over the ${m.both} days both years have` : '';
    return view;
  };
  let note, stats = [];
  if (empty) note = 'No history yet.';
  else if (p.key === 'day') {
    const from = addDays(today, -(p.bars - 1)), to = addDays(today, 1);
    note = sofar('Last 30 days', from, to) + versus(matched(from, to), 'the same days last year');
    stats = [stat('Last 30 days', from, to)];
  } else if (p.key === 'week') {
    const from = addDays(today, -((today.getDay() + 6) % 7) - 7 * (p.bars - 1)), to = addDays(today, 1);
    note = sofar('Last 12 weeks', from, to) + versus(matched(from, to), 'the same weeks last year');
    stats = [stat('Last 12 weeks', from, to)];
  } else if (p.key === 'month') {
    const m = new Date(today.getFullYear(), today.getMonth(), 1), to = addDays(today, 1);
    const lm = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const label = d => `${HV_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    note = sofar(`${label(m)} so far`, m, to) + versus(matched(m, to), `the same days of ${label(new Date(m.getFullYear() - 1, m.getMonth(), 1))}`)
      + ' ' + sofar(label(lm), lm, m) + versus(matched(lm, m), label(new Date(lm.getFullYear() - 1, lm.getMonth(), 1)));
    stats = [stat(`${label(m)} so far`, m, to), stat(label(lm), lm, m)];
  } else {
    const y = new Date(today.getFullYear(), 0, 1), to = addDays(today, 1);
    note = sofar(`${today.getFullYear()} so far`, y, to) + versus(matched(y, to), `the same days of ${today.getFullYear() - 1}`);
    stats = [stat(`${today.getFullYear()} so far`, y, to)];
  }
  const yoy = bars.some(b => b.prev != null);
  const gaps = bars.some(b => b.short || (yoy && b.prevShort));
  return {
    bars, max, note, stats, yoy, empty, gaps, dense: bars.length > 14, values: p.key === 'year',
    avg: longRun && bars.some(b => b.avg != null) ? first.slice(0, 4) : null,
    avgLabel: longRun ? (p.key === 'year' ? `A typical year (since ${first.slice(0, 4)})` : `Average since ${first.slice(0, 4)}`) : '',
  };
}

/** A bar's total for its label on top: "9,141", or "6.2" under 100 kWh. */
function hvSolarBarValue(kwh) {
  return kwh == null ? '' : hvSolarEnergy(kwh).replace(/ kWh$/, '');
}

/** A bar's, last year's bar's and the average's heights, 0 to 1 of the tallest, or null for none (a sliver for a tiny bar). */
function hvSolarHeights(trend, bar) {
  const f = x => (x == null || !trend.max ? null : Math.max(0.02, x / trend.max));
  return { v: f(bar.kwh), p: f(bar.prev), a: bar.avg == null || !trend.max ? null : bar.avg / trend.max };
}

/** A bar's hover text: what it made, a year earlier, and any days missing. */
function hvSolarTip(b) {
  const miss = n => (n ? ` (${n} day${n === 1 ? '' : 's'} missing)` : '');
  return `${b.title}: ${b.kwh != null ? hvSolarEnergy(b.kwh) + miss(b.short) : 'no data'}${b.prev != null ? `, a year earlier ${hvSolarEnergy(b.prev)}${miss(b.prevShort)}` : ''}${b.avg != null ? `, on average ${hvSolarEnergy(b.avg)}` : ''}`;
}

/** A bar's classes: is-partial when it's missing days. */
function hvSolarBarClass(base, kwh, short) {
  return base + (kwh != null && short ? ' is-partial' : '');
}

/** A chart as markup for home-view.css (Home Remote builds the same with h()). */
function hvSolarChartHtml(trend) {
  const cols = trend.bars.map(b => {
    const { v, p, a } = hvSolarHeights(trend, b);
    return `<div class="ha-solar-col" title="${hvEsc(hvSolarTip(b))}"><div class="ha-solar-bars">${
      a != null ? `<span class="ha-solar-avg" style="--a: ${a.toFixed(3)}"></span>` : ''}${
      trend.yoy ? `<span class="${hvSolarBarClass('ha-solar-prev', b.prev, b.prevShort)}"${p != null ? ` style="--v: ${p.toFixed(3)}"` : ''}></span>` : ''}<span class="${hvSolarBarClass('ha-solar-bar', b.kwh, b.short)}"${v != null ? ` style="--v: ${v.toFixed(3)}"` : ''}>${
      trend.values && b.kwh != null ? `<span class="ha-solar-val">${hvEsc(hvSolarBarValue(b.kwh))}</span>` : ''}</span></div><span class="ha-solar-x">${hvEsc(b.label)}</span>${
      trend.values ? `<span class="ha-solar-x is-sub">${hvEsc(b.sub || '')}</span>` : ''}</div>`;
  }).join('');
  const said = trend.bars.filter(b => b.kwh != null).map(b => `${b.title} ${hvSolarEnergy(b.kwh)}`).join(', ');
  const legend = trend.yoy || trend.gaps || trend.avg ? `<div class="ha-solar-legend"><span class="ha-solar-key">${trend.yoy ? 'This year' : 'Made'}</span>${
    trend.yoy ? '<span class="ha-solar-key is-prev">A year earlier</span>' : ''}${
    trend.avg ? `<span class="ha-solar-key is-avg">${hvEsc(trend.avgLabel || `Average since ${trend.avg}`)}</span>` : ''}${trend.gaps ? '<span class="ha-solar-key is-partial">Missing days</span>' : ''}</div>` : '';
  // The headline numbers say what the note says; the note stays for a screen reader.
  const lead = trend.stats && trend.stats.length ? hvSolarStatsHtml(trend.stats, trend.note) : `<p class="ha-solar-note">${hvEsc(trend.note)}</p>`;
  return `${lead}${trend.empty ? '' : `<div class="ha-solar-chart${trend.dense ? ' is-dense' : ''}${trend.values ? ' has-values' : ''}" role="img" aria-label="${hvEsc(said)}"><span class="ha-solar-max">${hvEsc(hvSolarEnergy(trend.max))}</span>${cols}</div>${legend}`}`;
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
    hvEsc, hvIcon, hvInstallIcons, hvRoomTileHtml, hvChipHtml, hvFindWho, hvFindChip, hvApplianceValue, hvApplianceBusy, hvHeroLightsHtml, hvHeroClimateHtml, hvFitLightPills, hvFitScenes, hvFitRow,
    HV_SOLAR_PLATFORMS, HV_SOLAR_SENSORS, HV_SOLAR_CHANNEL, hvSolarIds, hvSolarPower, hvSolarEnergy, hvSolarText, hvHeroSolarHtml, hvSolarDetail,
    HV_SOLAR_PERIODS, HV_SOLAR_VIEWS, hvSolarWindow, hvSolarTrend, hvSolarHeights, hvSolarChartHtml, hvSolarTip, hvSolarBarClass, hvSolarVs,
    HV_SKY_WORDS, HV_SKY_PARTS, hvSolarSky, hvSkySvg, hvSolarNowText, hvSolarNowHtml,
    hvSolarShortName, hvSolarSplit, hvSolarStatView, hvSolarChip, hvSolarStatsHtml, hvSolarBarValue,
    HV_ROOF_CHANNEL, hvSolarRoofParse, hvSolarRoofModel, hvSolarRoofPlace, hvSolarRoofFill, hvSolarRoofHtml,
  };
}
