// Golden tests for the Home Assistant helpers in family-hub.js
// (no-build monolith has no harness). Run: node --test tests/home-assistant.test.js
// ponytail: deliberate duplication so the entity/service logic has a runnable check.
//
// The definitions below are spliced verbatim from family-hub.js. If you change
// them there, change them here. What they protect: which service call flips an
// entity (getting this wrong unlocks a door instead of locking it), and refusing an
// http:// base URL the browser would silently never call.

const test = require('node:test');
const a = require('assert');

const HA_TOGGLE_DOMAINS = ['light', 'switch', 'fan', 'input_boolean'];

function haEntityDomain(entityId) {
  const s = String(entityId || '');
  const i = s.indexOf('.');
  return i > 0 ? s.slice(0, i) : '';
}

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

// Full-screen Home view helpers. What they protect: a thermostat −/+ that walks
// past its limits or drifts off its step, a heat/cool range sent as one
// setpoint, and fan speed buttons that don't match the fan's own steps.
const HA_VIEW_SECTIONS = [
  { key: 'climate', title: 'Climate',        domains: ['climate'] },
  { key: 'camera',  title: 'Cameras',        domains: ['camera'] },
  { key: 'lock',    title: 'Locks',          domains: ['lock'] },
  { key: 'power',   title: 'Lights & fans',  domains: ['light', 'fan', 'switch', 'input_boolean'] },
  { key: 'media',   title: 'TVs & speakers', domains: ['media_player'] },
  { key: 'cover',   title: 'Shades & doors', domains: ['cover'] },
];

function haViewSectionFor(entityId) {
  const d = haEntityDomain(entityId);
  const sec = HA_VIEW_SECTIONS.find(s => s.domains.includes(d));
  return sec ? sec.key : '';
}

function haClimateSetpoints(st) {
  const a = (st && st.attributes) || {};
  if (!st || st.state === 'off') return [];
  if (a.temperature != null) return [{ key: 'temperature', value: Number(a.temperature) }];
  const out = [];
  if (a.target_temp_low  != null) out.push({ key: 'target_temp_low',  value: Number(a.target_temp_low) });
  if (a.target_temp_high != null) out.push({ key: 'target_temp_high', value: Number(a.target_temp_high) });
  return out;
}

function haStepSetpoint(value, dir, st) {
  const a = (st && st.attributes) || {};
  const step = Number(a.target_temp_step) || 1;
  let next = Math.round((Number(value) + dir * step) / step) * step;
  if (a.min_temp != null) next = Math.max(Number(a.min_temp), next);
  if (a.max_temp != null) next = Math.min(Number(a.max_temp), next);
  return Math.round(next * 10) / 10;   // keep 0.5 steps free of float noise
}

// fan supported_features bits (FanEntityFeature)
const HA_FAN_SPEED = 1, HA_FAN_DIRECTION = 4;
// Which way a ceiling fan turns in summer, as Home Assistant names it. Most
// ceiling fans call the summer way (counterclockwise from below, pushing air
// down) forward. If a fan does it the other way round, change this one word.
const HA_FAN_SUMMER = 'forward';
const HA_FAN_WINTER = HA_FAN_SUMMER === 'forward' ? 'reverse' : 'forward';

function haSupports(st, bit) {
  const f = Number(st && st.attributes && st.attributes.supported_features) || 0;
  return (f & bit) === bit;
}

function haFanSpeeds(st) {
  const a = (st && st.attributes) || {};
  const step = Number(a.percentage_step);
  const steps = step > 0 ? Math.round(100 / step) : 0;
  const n = steps >= 2 && steps <= 6 ? steps : (steps === 0 || steps > 10) && haSupports(st, HA_FAN_SPEED) ? 3 : 0;
  if (!n) return null;
  return Array.from({ length: n }, (_, i) => Math.floor((i + 1) * 100 / n));
}

function haFanSpeedOf(pct, n) {
  return pct > 0 ? Math.min(n, Math.max(1, Math.ceil(pct * n / 100 - 1e-6))) : 0;
}

/** A fan's speeds by name: three are Low, Medium and High, any other count is numbered. */
function haFanSpeedNames(n) {
  return n === 3 ? ['Low', 'Medium', 'High'] : Array.from({ length: n }, (_, i) => String(i + 1));
}

function haFanSeason(st) {
  if (!haSupports(st, HA_FAN_DIRECTION)) return null;
  const dir = st.attributes.direction;
  return dir === HA_FAN_SUMMER ? 'summer' : dir === HA_FAN_WINTER ? 'winter' : null;
}

let haAll = {};
function haExtraLights(ids) {
  const groupOf = id => { const m = haAll[id] && haAll[id].attributes && haAll[id].attributes.entity_id; return Array.isArray(m) ? m : null; };
  const groups = ids.filter(id => groupOf(id));
  if (!groups.length) return [];
  const inGroup = new Set(groups.flatMap(groupOf));
  return ids.filter(id => !groupOf(id) && !inGroup.has(id));
}


function haLightDims(st) {
  const modes = st && st.attributes && st.attributes.supported_color_modes;
  return Array.isArray(modes) && modes.some(m => m !== 'onoff');
}

// ── Tests ──

// Rooms (spliced from family-hub.js)
const HA_ROOM_DOMAINS  = ['light', 'fan', 'switch', 'input_boolean', 'media_player', 'cover'];
const HA_HOUSE_COVERS  = ['garage', 'gate'];   // cover device_class values that read as house-wide
const HA_DOOR_CLASSES   = ['door', 'garage_door', 'opening'];   // binary_sensor classes shown as doors
const HA_SAFETY_CLASSES = ['smoke', 'carbon_monoxide', 'gas', 'safety', 'moisture'];
const HA_APPLIANCE_PLATFORMS = ['lg_thinq'];   // integrations whose devices get one strip chip each
// LG ThinQ states that read oddly as they come: "initial" is a cycle picked
// and waiting to start, "end" a finished one.
const HA_APPLIANCE_WORDS = { power_off: 'Off', initial: 'Ready', end: 'Done' };
const HA_FIND_PHONE = /^script\.find_[a-z0-9_]{1,60}_phone$/;

function haWsUrl(baseUrl) {
  return String(baseUrl || '').replace(/^http/i, 'ws').replace(/\/+$/, '') + '/api/websocket';
}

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

function haShortName(name, room) {
  const n = String(name || ''), r = String(room || '').trim();
  if (!r || n.length <= r.length + 1) return n;
  const fold = s => s.toLowerCase().replace(/[’‘`]/g, "'");   // "Boys' Room" names under a "Boys’ Room" area
  if (fold(n.slice(0, r.length)) !== fold(r)) return n;
  if (!/^[\s:–—-]/.test(n.slice(r.length))) return n;   // "Kitchenette" isn't in "Kitchen"
  const rest = n.slice(r.length).replace(/^[\s:–—-]+/, '');
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : n;
}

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

test('haEntityDomain splits on the first dot only', () => {
  a.equal(haEntityDomain('light.kitchen'), 'light');
  a.equal(haEntityDomain('sensor.outside.temp'), 'sensor');
  a.equal(haEntityDomain('nodots'), '');
  a.equal(haEntityDomain('.leading'), '');
  a.equal(haEntityDomain(''), '');
  a.equal(haEntityDomain(null), '');
});

test('toggle domains flip on their current state', () => {
  a.deepEqual(haServiceForToggle('light.kitchen', 'on'),  { domain: 'light',  service: 'turn_off' });
  a.deepEqual(haServiceForToggle('light.kitchen', 'off'), { domain: 'light',  service: 'turn_on'  });
  a.deepEqual(haServiceForToggle('switch.coffee', 'off'), { domain: 'switch', service: 'turn_on'  });
  a.deepEqual(haServiceForToggle('fan.bedroom',   'on'),  { domain: 'fan',    service: 'turn_off' });
});

test('locks use lock/unlock, and an unknown state locks rather than unlocks', () => {
  a.deepEqual(haServiceForToggle('lock.front_door', 'locked'),   { domain: 'lock', service: 'unlock' });
  a.deepEqual(haServiceForToggle('lock.front_door', 'unlocked'), { domain: 'lock', service: 'lock'   });
  // Anything we can't read resolves to locking. Failing safe matters more here
  // than round-tripping the button label.
  a.deepEqual(haServiceForToggle('lock.front_door', 'unknown'),  { domain: 'lock', service: 'lock'   });
  a.deepEqual(haServiceForToggle('lock.front_door', undefined),  { domain: 'lock', service: 'lock'   });
});

test('everything else is display-only', () => {
  a.equal(haServiceForToggle('sensor.outside_temp', '54'), null);
  a.equal(haServiceForToggle('climate.hallway', 'heat'),   null);
  a.equal(haServiceForToggle('binary_sensor.garage', 'off'), null);
  a.equal(haServiceForToggle('notanentity', 'on'), null);
});

test('haFormatState prefers units, then domain shape, then a friendly word', () => {
  a.equal(haFormatState('sensor.outside_temp', { state: '54', attributes: { unit_of_measurement: '°F' } }), '54 °F');
  a.equal(haFormatState('climate.hallway', { state: 'heat', attributes: { current_temperature: 68 } }), 'heat · 68°');
  a.equal(haFormatState('climate.hallway', { state: 'off', attributes: {} }), 'Off');
  a.equal(haFormatState('light.kitchen', { state: 'on' }),  'On');
  a.equal(haFormatState('lock.front_door', { state: 'locked' }), 'Locked');
  a.equal(haFormatState('light.x', { state: 'unavailable' }), 'unavailable');
  a.equal(haFormatState('light.x', { error: 'not found' }), 'not found');
  a.equal(haFormatState('light.x', null), '—');
  // A state we have no friendly word for passes through rather than vanishing
  a.equal(haFormatState('media_player.tv', { state: 'playing' }), 'playing');
});

test('a climate reading of 0 still renders (guards against a falsy check)', () => {
  a.equal(haFormatState('climate.hallway', { state: 'heat', attributes: { current_temperature: 0 } }), 'heat · 0°');
});

test('haNormalizeBaseUrl strips trailing slashes', () => {
  a.deepEqual(haNormalizeBaseUrl('https://pi.tail1234.ts.net/'),   { url: 'https://pi.tail1234.ts.net' });
  a.deepEqual(haNormalizeBaseUrl('  https://pi.ts.net///  '),      { url: 'https://pi.ts.net' });
  a.deepEqual(haNormalizeBaseUrl(''),                              { url: '' });
});

test('haNormalizeBaseUrl refuses what the browser would refuse anyway', () => {
  a.ok(haNormalizeBaseUrl('homeassistant.local:8123').error, 'bare host needs a scheme');
  a.ok(haNormalizeBaseUrl('http://homeassistant.local:8123').error, 'plain http on the LAN is unreachable from an HTTPS page');
  a.ok(haNormalizeBaseUrl('http://192.168.1.40:8123').error, 'so is a plain http IP');
  a.ok(haNormalizeBaseUrl('ftp://nope').error, 'non-http scheme');
});

test('haNormalizeBaseUrl allows http on localhost, for the mock server', () => {
  a.deepEqual(haNormalizeBaseUrl('http://localhost:8123'), { url: 'http://localhost:8123' });
  a.deepEqual(haNormalizeBaseUrl('http://127.0.0.1:8123'), { url: 'http://127.0.0.1:8123' });
});

test('Home view sections: by domain, sensors only when pinned', () => {
  a.equal(haViewSectionFor('climate.downstairs'), 'climate');
  a.equal(haViewSectionFor('camera.driveway'), 'camera');
  a.equal(haViewSectionFor('fan.ceiling'), 'power');
  a.equal(haViewSectionFor('switch.coffee'), 'power');
  a.equal(haViewSectionFor('media_player.tv'), 'media');
  a.equal(haViewSectionFor('sensor.washer_remaining'), '');
  a.equal(haViewSectionFor('nonsense'), '');
});

test('haClimateSetpoints: one setpoint, a heat/cool pair, or none when off', () => {
  a.deepEqual(haClimateSetpoints({ state: 'heat', attributes: { temperature: 69 } }), [{ key: 'temperature', value: 69 }]);
  a.deepEqual(haClimateSetpoints({ state: 'heat_cool', attributes: { target_temp_low: 66, target_temp_high: 76 } }),
    [{ key: 'target_temp_low', value: 66 }, { key: 'target_temp_high', value: 76 }]);
  a.deepEqual(haClimateSetpoints({ state: 'off', attributes: { temperature: 69 } }), []);
  a.deepEqual(haClimateSetpoints(null), []);
});

test('haStepSetpoint follows the thermostat step and stays inside its limits', () => {
  const f = { attributes: { target_temp_step: 1, min_temp: 50, max_temp: 90 } };
  a.equal(haStepSetpoint(69, 1, f), 70);
  a.equal(haStepSetpoint(69, -1, f), 68);
  a.equal(haStepSetpoint(90, 1, f), 90);
  a.equal(haStepSetpoint(50, -1, f), 50);
  const c = { attributes: { target_temp_step: 0.5, min_temp: 9, max_temp: 32 } };
  a.equal(haStepSetpoint(20.5, 1, c), 21);
  a.equal(haStepSetpoint(20.3, 1, c), 21);   // snaps back onto the step
  a.equal(haStepSetpoint(69, 1, { attributes: {} }), 70);   // no step given: 1
});

test('haFanSpeeds: a button per step for 2 to 6 steps, rounded down as Home Assistant does', () => {
  a.deepEqual(haFanSpeeds({ attributes: { percentage_step: 33.333333 } }), [33, 66, 100]);
  a.deepEqual(haFanSpeeds({ attributes: { percentage_step: 16.666666 } }), [16, 33, 50, 66, 83, 100]);
  a.equal(haFanSpeeds({ attributes: { percentage_step: 1 } }), null);
  a.equal(haFanSpeeds({ attributes: {} }), null);
  // Home Assistant reads 66 as the middle of three speeds and 67 as the top one.
  const speedOf = (pct, n) => { for (let i = 1; i <= n; i++) if (pct <= Math.floor(i * 100 / n)) return i; return n; };
  a.deepEqual(haFanSpeeds({ attributes: { percentage_step: 33.333333 } }).map(p => speedOf(p, 3)), [1, 2, 3]);
});

test('haFanSpeeds: a fan that takes any percentage, like a fan group, gets Low, Medium and High', () => {
  const group = { attributes: { percentage_step: 1, supported_features: 53 } };
  a.deepEqual(haFanSpeeds(group), [33, 66, 100]);
  a.deepEqual(haFanSpeedNames(3), ['Low', 'Medium', 'High']);
  a.deepEqual(haFanSpeedNames(4), ['1', '2', '3', '4']);
  a.equal(haFanSpeeds({ attributes: { supported_features: 48 } }), null);   // on and off only
  a.equal(haFanSpeeds({ attributes: { percentage_step: 100, supported_features: 53 } }), null);   // one speed: no buttons
  a.equal(haFanSpeeds({ attributes: { percentage_step: 12.5, supported_features: 53 } }), null);   // 8 steps: as before, none
});

test('haFanSpeedOf: reads a percentage as Home Assistant does', () => {
  a.deepEqual([0, 16, 33, 34, 66, 67, 83, 100].map(p => haFanSpeedOf(p, 3)), [0, 1, 1, 2, 2, 3, 3, 3]);
});

test('haFanSeason: summer or winter only for a fan that can reverse', () => {
  a.equal(haFanSeason({ attributes: { supported_features: 53, direction: HA_FAN_SUMMER } }), 'summer');
  a.equal(haFanSeason({ attributes: { supported_features: 53, direction: HA_FAN_WINTER } }), 'winter');
  a.equal(haFanSeason({ attributes: { supported_features: 49, direction: 'forward' } }), null);
  a.equal(haFanSeason({ attributes: { supported_features: 53, direction: 'up' } }), null);
  a.notEqual(HA_FAN_SUMMER, HA_FAN_WINTER);
});

test('haExtraLights: only lights outside a room\'s groups, and none in a room with no group', () => {
  haAll = {
    'light.boys_overhead': { attributes: { entity_id: ['light.boys_bulb1', 'light.boys_bulb2'] } },
    'light.boys_closet': { attributes: {} },
    'light.kate1': { attributes: {} }, 'light.kate2': { attributes: {} },
  };
  a.deepEqual(haExtraLights(['light.boys_overhead', 'light.boys_closet']), ['light.boys_closet']);
  a.deepEqual(haExtraLights(['light.boys_overhead']), []);
  a.deepEqual(haExtraLights(['light.kate1', 'light.kate2']), []);
});

test('haLightDims: only lights that list a mode other than onoff', () => {
  a.equal(haLightDims({ attributes: { supported_color_modes: ['onoff'] } }), false);
  a.equal(haLightDims({ attributes: { supported_color_modes: ['brightness'] } }), true);
  a.equal(haLightDims({ attributes: {} }), false);
});

test("haWsUrl swaps the scheme and adds the WebSocket path", () => {
  a.equal(haWsUrl("https://home.tail1.ts.net:8446"), "wss://home.tail1.ts.net:8446/api/websocket");
  a.equal(haWsUrl("http://localhost:8123/"), "ws://localhost:8123/api/websocket");
});

test("haBuildRegistry: an entity takes its own area, else its device's; config and HA-hidden ones are skipped", () => {
  const reg = haBuildRegistry(
    [{ area_id: "kitchen", name: "Kitchen", floor_id: "main" }, { area_id: "den", name: "Den" }],
    [{ floor_id: "up", name: "Upstairs", level: 1 }, { floor_id: "main", name: "Main", level: 0 }],
    [{ id: "d1", area_id: "den" }],
    { entities: [{ ei: "light.a", ai: "kitchen", di: "d1" }, { ei: "media_player.tv", di: "d1" },
                 { ei: "light.b" }, { ei: "sensor.sig", ai: "kitchen", ec: 1 }, { ei: "light.strip", hb: true }] });
  a.equal(reg.areaOf["light.a"], "kitchen");
  a.equal(reg.areaOf["media_player.tv"], "den");
  a.equal(reg.areaOf["light.b"], undefined);
  a.ok(reg.skip.has("sensor.sig") && reg.skip.has("light.strip") && !reg.skip.has("light.a"));
  a.deepEqual(reg.floors.map(f => f.id), ["up", "main"]);   // HA's order, not by level
});

test("haShortName drops a leading room name, and only a whole leading one", () => {
  a.equal(haShortName("Kitchen Island", "Kitchen"), "Island");
  a.equal(haShortName("kitchen - pendants", "Kitchen"), "Pendants");
  a.equal(haShortName("Kitchen", "Kitchen"), "Kitchen");
  a.equal(haShortName("Reading Lamp", "Living Room"), "Reading Lamp");
  a.equal(haShortName("Kitchenette Light", "Kitchen"), "Kitchenette Light");
});

test("haRoomPlan: a status strip by kind, rooms with their scenes in HA order under floors, and a no-room list", () => {
  const reg = haBuildRegistry(
    [{ area_id: "kitchen", name: "Kitchen", floor_id: "main" }, { area_id: "bed", name: "Bedroom", floor_id: "up" },
     { area_id: "empty", name: "Empty", floor_id: "up" }, { area_id: "garage", name: "Garage" }, { area_id: "den", name: "Den" }],
    [{ floor_id: "up", name: "Upstairs" }, { floor_id: "main", name: "Main" }],
    [{ id: "w", name: "Washer" }],
    { entities: [{ ei: "light.k", ai: "kitchen" }, { ei: "sensor.kt", ai: "kitchen" }, { ei: "light.bed", ai: "bed" },
                 { ei: "cover.garage", ai: "garage" }, { ei: "cover.shade", ai: "garage" }, { ei: "climate.t", ai: "kitchen" },
                 { ei: "scene.k_bright", ai: "kitchen" }, { ei: "scene.den_movie", ai: "den" },
                 { ei: "sensor.washer_current_status", di: "w", pl: "lg_thinq" }, { ei: "vacuum.r", pl: "roomba" },
                 { ei: "binary_sensor.smoke", ai: "kitchen" }, { ei: "binary_sensor.win", ai: "bed" }] });
  const states = {
    "light.k": { state: "on" }, "light.bed": { state: "off" }, "light.porch": { state: "on" },
    "sensor.kt": { state: "70.6", attributes: { device_class: "temperature", unit_of_measurement: "°F" } },
    "cover.garage": { state: "closed", attributes: { device_class: "garage" } },
    "cover.shade": { state: "open", attributes: { device_class: "shade" } },
    "climate.t": { state: "heat", attributes: {} }, "sensor.other": { state: "1" },
    "scene.k_bright": { state: "unknown" }, "scene.den_movie": { state: "unknown" },
    "sensor.washer_current_status": { state: "running" }, "vacuum.r": { state: "docked" },
    "binary_sensor.smoke": { state: "off", attributes: { device_class: "smoke" } },
    "binary_sensor.win": { state: "on", attributes: { device_class: "window" } },
  };
  const plan = haRoomPlan(Object.keys(states), reg, states);
  a.deepEqual(plan.status.climate, ["climate.t"]);
  a.deepEqual(plan.status.door, ["cover.garage"]);
  a.deepEqual(plan.status.safety, ["binary_sensor.smoke"]);
  a.deepEqual(plan.status.window, ["binary_sensor.win"]);
  a.deepEqual(plan.status.appliance, ["sensor.washer_current_status"]);
  a.deepEqual(plan.status.vacuum, ["vacuum.r"]);
  a.deepEqual(plan.floors.map(f => [f.name, f.rooms.map(r => r.name)]),
    [["Upstairs", ["Bedroom"]], ["Main", ["Kitchen"]], ["Other rooms", ["Garage", "Den"]]]);
  a.equal(plan.floors[1].rooms[0].temp, "71°");
  a.deepEqual(plan.floors[1].rooms[0].scenes, ["scene.k_bright"]);
  a.deepEqual(plan.floors[2].rooms[0].ids, ["cover.shade"]);
  a.deepEqual(plan.floors[2].rooms[1].ids, []);   // a room with only a scene still shows
  a.deepEqual(plan.loose, ["light.porch"]);
});

test("haRoomPlan: find_<someone>_phone scripts go to the strip, whatever their room; no other script shows", () => {
  const reg = haBuildRegistry([{ area_id: "k", name: "Kitchen" }], [], [],
    { entities: [{ ei: "light.k", ai: "k" }, { ei: "script.find_alexs_phone", ai: "k" }, { ei: "script.find_sams_phone" }, { ei: "script.unlock_everything", ai: "k" }] });
  const states = { "light.k": { state: "on" }, "script.find_alexs_phone": { state: "off" }, "script.find_sams_phone": { state: "on" },
    "script.unlock_everything": { state: "off" }, "script.find_phone": { state: "off" } };
  const plan = haRoomPlan(Object.keys(states), reg, states);
  a.deepEqual(plan.status.phone, ["script.find_alexs_phone", "script.find_sams_phone"]);
  a.deepEqual(plan.floors[0].rooms[0].ids, ["light.k"]);
  a.deepEqual(plan.loose, []);
});

test("haRoomPlan with no floors set: one unnamed group", () => {
  const reg = haBuildRegistry([{ area_id: "k", name: "Kitchen" }], [], [], { entities: [{ ei: "light.k", ai: "k" }] });
  const plan = haRoomPlan(["light.k"], reg, { "light.k": { state: "on" } });
  a.deepEqual(plan.floors.map(f => f.name), [""]);
});

test("haApplianceChips: one chip per device, with what it's doing and the time left", () => {
  const reg = haBuildRegistry([], [], [{ id: "w", name: "Washer" }, { id: "d", name: "Dryer" }, { id: "x", name: "Fridge" }],
    { entities: [{ ei: "sensor.washer_current_status", di: "w" }, { ei: "sensor.washer_remaining_time", di: "w" },
                 { ei: "sensor.dryer_current_status", di: "d" }, { ei: "sensor.fridge_temp", di: "x" }] });
  const states = {
    "sensor.washer_current_status": { state: "rinsing" },
    "sensor.washer_remaining_time": { state: "32", attributes: { unit_of_measurement: "min" } },
    "sensor.dryer_current_status": { state: "power_off" },
    "sensor.fridge_temp": { state: "37" },
  };
  const chips = haApplianceChips(Object.keys(states), reg, states);
  a.deepEqual(chips.map(c => [c.name, c.word, c.left]), [["Washer", "Rinsing", "32 min left"], ["Dryer", "Off", ""]]);
});

test("haFitGrid picks the split with the biggest tiles", () => {
  a.deepEqual((({ cols, rows }) => ({ cols, rows }))(haFitGrid(6, 1880, 820)), { cols: 3, rows: 2 });
  a.deepEqual((({ cols, rows }) => ({ cols, rows }))(haFitGrid(12, 1880, 820)), { cols: 4, rows: 3 });
  a.equal(haFitGrid(1, 1880, 820).cols, 1);
  a.ok(haFitGrid(100, 1880, 820).tileH < 96);   // too many to read: the caller lets it scroll
});

test("haShortName treats straight and curly apostrophes as the same", () => {
  a.equal(haShortName("Boys' Room Ceiling1", "Boys’ Room"), "Ceiling1");
  a.equal(haShortName("Kate’s Room Lamp", "Kate's Room"), "Lamp");
});

test("haApplianceChips: an appliance Home Assistant can't reach reads Offline", () => {
  const reg = haBuildRegistry([], [], [{ id: "w", name: "Washer" }], { entities: [{ ei: "sensor.washer_current_status", di: "w" }] });
  const chips = haApplianceChips(["sensor.washer_current_status"], reg, { "sensor.washer_current_status": { state: "unavailable" } });
  a.deepEqual(chips.map(c => [c.name, c.word]), [["Washer", "Offline"]]);
});

// Room colors and tiles: home-view.js, shared with Home Remote
const { HA_ROOM_HUES, haRoomColors, haLightColor, hvRoomTileHtml, hvInkOn } = require('../home-view.js');

test("haRoomColors: a color per room from its kind, never the same twice", () => {
  const rooms = ["Kitchen", "Master Bedroom", "Guest Bedroom", "Front Yard", "Back Deck", "Kids Bathroom", "Downstairs Bathroom", "Den"].map((name, i) => ({ id: "a" + i, name }));
  const colors = haRoomColors(rooms);
  a.equal(colors.a0, HA_ROOM_HUES.kitchen[0]);
  a.equal(colors.a1, HA_ROOM_HUES.bed[0]);
  a.equal(colors.a2, HA_ROOM_HUES.bed[1]);
  a.ok(HA_ROOM_HUES.outside.includes(colors.a3) && HA_ROOM_HUES.outside.includes(colors.a4));
  a.equal(new Set(Object.values(colors)).size, rooms.length);
});

test("haLightColor: only a light in a color mode with a real color", () => {
  a.deepEqual(haLightColor({ attributes: { color_mode: "hs", rgb_color: [220, 40, 40] } }), [220, 40, 40]);
  a.equal(haLightColor({ attributes: { color_mode: "color_temp", rgb_color: [255, 167, 87] } }), null);
  a.equal(haLightColor({ attributes: { color_mode: "rgb", rgb_color: [255, 245, 235] } }), null);
  a.equal(haLightColor({ attributes: { color_mode: "brightness" } }), null);
});

test("hvRoomTileHtml: color, light buttons and escaping", () => {
  const html = hvRoomTileHtml({ id: "kitchen", name: "Kitchen <b>", icon: "utensils", color: "#D9692A", glow: "", anyOn: true, onFrac: 0.5,
    sum: "1 of 2 lights on", meta: "70°", scenes: [{ id: "scene.k", label: "Bright", active: true }], moreScenes: 0,
    lights: [{ id: "light.a", label: "Table", on: true, rgb: null }, { id: "light.b", label: "Coffee", on: false, rgb: [200, 30, 30] }] });
  a.match(html, /--room: #D9692A; --room-ink: #fff/);
  a.match(html, /--room-on: 0\.50/);
  a.match(html, /Kitchen &lt;b&gt;/);
  a.match(html, /class="ha-lpill on" data-act="toggle" data-eid="light.a"/);
  a.match(html, /--pill-dot: rgb\(200 30 30\)/);
  a.match(html, /class="ha-scene active"/);
  a.match(html, /#i-utensils/);
  a.equal(hvInkOn("#F5E663"), "#1f2328");
});

test("hvRoomTileHtml: fan chips and the season switch, in place of fan-only light buttons", () => {
  const base = { id: "den", name: "Den", icon: "tv", color: "#8E4A7B", anyOn: true, onFrac: 1, sum: "2 of 2 lights on",
    scenes: [{ id: "scene.d", label: "Movie", active: false }], lights: [{ id: "light.den_fan1", label: "Fan 1 Light", on: true }] };
  const fan = { id: "fan.den_fans", name: "Ceiling <Fans>", named: false, live: true,
    chips: [{ label: "Off", act: "fanoff", active: false }, { label: "Low", act: "fan", pct: 33, active: false }, { label: "Medium", act: "fan", pct: 66, active: true }],
    season: { now: "winter", summer: "forward", winter: "reverse" } };
  const html = hvRoomTileHtml({ ...base, fans: [fan], pills: [] });
  a.doesNotMatch(html, /ha-lpill"|class="ha-lpill /);
  a.match(html, /class="ha-rtile-power on"/);   // the power button stays
  a.match(html, /<div class="ha-rtile-fans"><div class="ha-rtile-fan" data-eid="fan.den_fans" role="group" aria-label="Ceiling &lt;Fans&gt;"><button class="ha-scene ha-fan-season"/);
  a.match(html, /class="ha-scene active" data-act="fan" data-pct="66" aria-pressed="true">Medium</);
  a.match(html, /data-act="fanoff"/);
  a.match(html, /data-act="fandir" data-dir="forward" aria-label="Ceiling &lt;Fans&gt; set for winter. Switch to summer"/);
  a.match(html, /#i-snowflake/);
  // With light buttons kept, the fan row sits above the bottom row, and an offline fan's chips are disabled.
  const kept = hvRoomTileHtml({ ...base, fans: [{ ...fan, live: false, season: null }] });
  a.match(kept, /class="ha-lpill on"/);
  a.match(kept, /<\/div><div class="ha-rtile-fan"[^>]*>[\s\S]*<div class="ha-rtile-foot">/);
  a.match(kept, /aria-pressed="false" disabled>Off/);
  a.doesNotMatch(kept, /fandir/);
  // A fan group with its fans off reports no direction: both seasons show, each setting its own.
  const both = hvRoomTileHtml({ ...base, fans: [{ ...fan, season: { now: null, summer: "forward", winter: "reverse" } }], pills: [] });
  a.match(both, /data-dir="forward" aria-label="Set Ceiling &lt;Fans&gt; for summer"[\s\S]*data-dir="reverse" aria-label="Set Ceiling &lt;Fans&gt; for winter"/);
});

test("hvRoomTileHtml: every scene, a hidden +N for the fit, and buttons only for the chosen lights", () => {
  const scenes = ['Christmas', 'Flamingo', 'Halloween', 'Morning', 'Night', 'Rainbow', 'Unicorn', "Valentine's", 'Very Pink'].map(l => ({ id: 'scene.k_' + l.length, label: l, active: false }));
  const lights = [1, 2, 3].map(i => ({ id: 'light.k' + i, label: 'Kate' + i, on: true }));
  const kate = hvRoomTileHtml({ id: 'kates_room', name: "Kate's Room", icon: 'bed', color: '#7A4FA0', anyOn: true, onFrac: 1, sum: '3 of 3 lights on', scenes, lights, pills: [] });
  a.equal((kate.match(/class="ha-scene( active)?" data-act="scene"/g) || []).length, 9);
  a.match(kate, /<button class="ha-scene-more" data-act="room" data-area="kates_room" hidden>\+0<\/button>/);
  a.doesNotMatch(kate, /ha-lpill"|class="ha-lpill /);
  a.match(kate, /class="ha-rtile has-on no-pills"/);
  a.match(kate, /ha-rtile-power on/);   // the power button stays
  const boys = hvRoomTileHtml({ id: 'boys', name: "Boys' Room", icon: 'bed', color: '#2F6FA8', sum: 'Lights off', scenes: [],
    lights: [{ id: 'light.overhead', label: 'Overhead', on: false }, { id: 'light.closet', label: 'Closet Light', on: false }], pills: ['light.closet'] });
  a.match(boys, /data-eid="light.closet"/);
  a.doesNotMatch(boys, /data-eid="light.overhead"/);
  a.doesNotMatch(boys, /no-pills/);
});

test("home-view.css uses theme tokens, not literal colors", () => {
  const css = require("fs").readFileSync(require("path").join(__dirname, "..", "home-view.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  a.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  a.doesNotMatch(css, /rgba?\(\s*\d/);
});

// ── Color and warmth (spliced verbatim from family-hub.js) ──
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


test('haLightColors and haLightWarmth: only from the modes a light lists', () => {
  a.equal(haLightColors({ attributes: { supported_color_modes: ['color_temp', 'rgbww'] } }), true);
  a.equal(haLightColors({ attributes: { supported_color_modes: ['hs'] } }), true);
  a.equal(haLightColors({ attributes: { supported_color_modes: ['color_temp'] } }), false);
  a.equal(haLightColors({ attributes: { supported_color_modes: ['brightness'] } }), false);
  a.equal(haLightColors({ attributes: {} }), false);
  a.deepEqual(haLightWarmth({ attributes: { supported_color_modes: ['color_temp'], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 } }), { min: 2200, max: 6500 });
  a.deepEqual(haLightWarmth({ attributes: { supported_color_modes: ['color_temp'] } }), { min: 2000, max: 6535 });   // HA's defaults
  a.equal(haLightWarmth({ attributes: { supported_color_modes: ['hs'] } }), null);
});

test('haWhitesFor: presets move into the light\'s range without repeats', () => {
  a.deepEqual(haWhitesFor({ min: 2200, max: 6500 }).map(w => w.k), [2700, 4000, 5500]);
  a.deepEqual(haWhitesFor({ min: 2700, max: 4000 }).map(w => w.k), [2700, 4000]);
});

test('haLightTint: the current white or color, only while on', () => {
  a.deepEqual(haLightTint({ state: 'on', attributes: { color_mode: 'color_temp', color_temp_kelvin: 2702.4 } }), { kelvin: 2702 });
  a.deepEqual(haLightTint({ state: 'on', attributes: { color_mode: 'rgbww', hs_color: [255.4, 68.6] } }), { hs: [255, 69] });
  a.deepEqual(haLightTint({ state: 'off', attributes: { color_mode: 'hs', hs_color: [10, 90] } }), {});
  a.deepEqual(haLightTint({ state: 'on', attributes: { color_mode: 'hs', hs_color: ['x', 90] } }), {});
});

test('haHsRgb and haKelvinRgb: swatch colors', () => {
  a.deepEqual(haHsRgb(0, 100), [255, 0, 0]);
  a.deepEqual(haHsRgb(240, 100), [0, 0, 255]);
  const warm = haKelvinRgb(2200), cool = haKelvinRgb(6500);
  a.ok(warm[2] < 120 && cool[2] > 240);
});

// Solar: home-view.js, shared with Home Remote
const { hvSolarIds, hvSolarText, hvHeroSolarHtml, hvSolarDetail } = require('../home-view.js');

test("hvSolarIds: the ECU's sensors and each inverter's channels, never another integration's", () => {
  const pl = { 'sensor.ecu_1_current_power': 'apsystems_ecu_reader', 'sensor.ecu_1_today_energy': 'apsystems_ecu_reader',
    'sensor.ecu_1_lifetime_energy': 'apsystems_ecu_reader', 'sensor.ecu_1_lifetime_maximum_power': 'apsystems_ecu_reader',
    'sensor.inverter_8_power_ch_1': 'apsystems_ecu_reader', 'sensor.inverter_8_power_ch_2': 'apsystems_ecu_reader',
    'sensor.inverter_8_temperature': 'apsystems_ecu_reader', 'sensor.lamp_current_power': 'tplink' };
  const dev = { 'sensor.inverter_8_power_ch_1': 'd8', 'sensor.inverter_8_power_ch_2': 'd8' };
  a.deepEqual(hvSolarIds(Object.keys(pl), id => pl[id], id => dev[id]), {
    power: 'sensor.ecu_1_current_power', today: 'sensor.ecu_1_today_energy',
    lifetime: 'sensor.ecu_1_lifetime_energy', peak: 'sensor.ecu_1_lifetime_maximum_power',
    inverters: [{ device: 'd8', channels: ['sensor.inverter_8_power_ch_1', 'sensor.inverter_8_power_ch_2'] }],
  });
  a.deepEqual(hvSolarIds(['sensor.lamp_current_power'], id => pl[id]), { power: '', today: '', lifetime: '', peak: '', inverters: [] });
});

test("hvSolarDetail: totals and each inverter for the solar sheet", () => {
  const d = hvSolarDetail({ watts: 2350, todayKwh: 6.42, lifetimeKwh: 18234.5, peakW: 5210, live: true,
    inverters: [{ name: 'Inverter 10', watts: null }, { name: 'Inverter 9', watts: 1175 }] });
  a.equal(d.now, 'Producing 2.4 kW now');
  a.deepEqual(d.totals, [{ label: 'Today', value: '6.4 kWh' }, { label: 'Lifetime', value: '18,235 kWh' }, { label: 'Best output so far', value: '5.2 kW' }]);
  a.deepEqual(d.inverters, [{ name: 'Inverter 9', full: 'Inverter 9', value: '1.2 kW' }, { name: 'Inverter 10', full: 'Inverter 10', value: 'Offline' }]);
  a.deepEqual(d.stats.map(x => [x.label, x.num, x.unit]), [['Today', '6.4', 'kWh'], ['Lifetime', '18,235', 'kWh'], ['Best output', '5.2', 'kW']]);
  a.equal(hvSolarDetail({ watts: 0, todayKwh: 3, live: true }).now, 'Not producing now');
  a.deepEqual(hvSolarDetail({ watts: 0, todayKwh: 3, live: true, inverters: [{ name: 'Inverter 1', watts: null }] }).inverters, [{ name: 'Inverter 1', full: 'Inverter 1', value: 'No reading' }]);
  // A long serial reads as its last four digits; the full name stays for a tooltip.
  a.deepEqual(hvSolarDetail({ watts: 5, todayKwh: 3, live: true, inverters: [{ name: 'Inverter 123456789012', watts: 5 }] }).inverters[0],
    { name: 'Inverter …9012', full: 'Inverter 123456789012', value: '5 W' });
  // Two serials that end the same keep more digits, so their short names still differ.
  a.deepEqual(hvSolarDetail({ watts: 5, todayKwh: 3, live: true, inverters: [{ name: 'Inverter 111111119012', watts: 5 }, { name: 'Inverter 222222229012', watts: 5 }] }).inverters.map(r => r.name),
    ['Inverter …119012', 'Inverter …229012']);
  a.equal(hvSolarDetail({ watts: null, todayKwh: 3, live: true }).now, '');
  a.equal(hvSolarDetail({ watts: null, todayKwh: null, live: false }).now, 'Offline');
});

test("hvSolarText: power by day, today's total after dark, offline when the reader is down", () => {
  a.deepEqual(hvSolarText({ watts: 2350, todayKwh: 6.42, live: true }), { producing: true, big: '2.4', unit: 'kW', sub: ['Producing now', '6.4 kWh today'] });
  a.deepEqual(hvSolarText({ watts: 640, todayKwh: null, live: true }), { producing: true, big: '640', unit: 'W', sub: ['Producing now'] });
  a.deepEqual(hvSolarText({ watts: 0, todayKwh: 18.27, live: true }), { producing: false, big: '18.3', unit: 'kWh', sub: ['made today', 'Not producing now'] });
  a.deepEqual(hvSolarText({ watts: 0.2, todayKwh: null, live: true }), { producing: false, big: '0', unit: 'W', sub: ['Not producing now'] });
  a.equal(hvSolarText({ watts: 500, todayKwh: 3, live: false }).sub[0], 'Offline');
  // A power sensor that doesn't answer never says the panels stopped.
  a.deepEqual(hvSolarText({ watts: null, todayKwh: 4, live: true }), { producing: false, big: '4.0', unit: 'kWh', sub: ['made today'] });
  a.equal(hvSolarText({ watts: 0, todayKwh: 99.96, live: true }).big, '100');
  const html = hvHeroSolarHtml(hvSolarText({ watts: 2350, todayKwh: 6.42, live: true }));
  a.ok(html.includes('has-on') && html.includes('data-act="solar"') && html.includes('aria-label="Solar: 2.4 kW, Producing now, 6.4 kWh today. Show details"') && html.includes('2.4<span class="ha-hero-unit">kW</span>'));
});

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

test("haCamAgo: how old a camera column picture is", () => {
  const now = Date.UTC(2026, 11, 31, 15, 0);
  a.equal(haCamAgo(now - 20 * 1000, now), 'Just now');
  a.equal(haCamAgo(now - 4 * 60000, now), '4 min ago');
  a.equal(haCamAgo(now - 59 * 60000, now), '59 min ago');
  a.equal(haCamAgo(now - 2 * 3600000, now), '2 hr ago');
  a.equal(haCamAgo(now - 30 * 3600000, now), 'Yesterday');
  a.equal(haCamAgo(now + 60000, now), 'Just now');   // a clock a little ahead never reads as the future
  a.ok(/Dec/.test(haCamAgo(now - 4 * 86400000, now)));
});

test("hvFitRow: hides from the end behind +N, never a kept button", () => {
  const { hvFitRow } = require('../home-view.js');
  const mk = n => Array.from({ length: n }, (_, i) => ({ hidden: false, i, keep: i === 0 }));
  // A row with room for three buttons (the +N counts as one once it shows).
  const run = (items, room) => {
    const more = { hidden: true, textContent: '' };
    hvFitRow(items, more, () => items.filter(x => !x.hidden).length + (more.hidden ? 0 : 1) > room, x => x.keep);
    return { shown: items.filter(x => !x.hidden).map(x => x.i), more: more.hidden ? '' : more.textContent };
  };
  a.deepEqual(run(mk(3), 3), { shown: [0, 1, 2], more: '' });
  a.deepEqual(run(mk(5), 3), { shown: [0, 1], more: '+3' });
  a.deepEqual(run(mk(3), 1), { shown: [0], more: '+2' });   // the summer or winter switch stays
  a.deepEqual(run(mk(1), 0), { shown: [0], more: '' });     // a lone button is never swapped for "+1"
});

test("hvSolarTrend: every chart from daily rows, beside a year earlier, with missing days marked", () => {
  const { hvSolarTrend, hvSolarWindow, hvSolarChartHtml, hvSolarVs } = require('../home-view.js');
  const now = new Date(2026, 11, 31, 9, 0);
  // 1 kWh a day in Dec 2024, 2 in 2025, 3 in 2026; Jan 5 to 10, 2025 missing.
  const rows = [];
  for (let d = new Date(2024, 11, 1); d <= now; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d.getFullYear() === 2025 && d.getMonth() === 0 && d.getDate() >= 5 && d.getDate() <= 10) continue;
    rows.push({ start: d.getTime(), change: d.getFullYear() - 2023 });
  }
  const day = hvSolarTrend('day', rows, now);
  a.equal(day.bars.length, 30);
  a.equal(day.dense, true);
  a.deepEqual({ ...day.bars[29], avg: Math.round(day.bars[29].avg * 100) / 100 }, { label: '31', title: 'Dec 31', kwh: 3, prev: 2, avg: 1.99, short: 0, prevShort: 0 });
  a.equal(day.avg, '2024');   // each month's mean day over every year
  a.equal(day.bars[28].label, '');   // a label every fifth day, so 30 fit
  // Finished days only: today isn't counted against last year's whole day.
  a.equal(day.note, "Last 30 days: 90.0 kWh, 3.0 kWh a day. That's up 50% on the same days last year, and up 51% on the average since 2024.");
  const week = hvSolarTrend('week', rows, now);
  a.equal(week.bars.length, 12);
  a.equal(week.bars[11].label, '12/28');   // weeks start on Monday
  a.equal(week.bars[11].kwh, 12);
  a.equal(week.yoy, true);
  const month = hvSolarTrend('month', rows, now);
  a.deepEqual([month.bars[11].kwh, month.bars[11].prev, Math.round(month.bars[11].avg)], [93, 62, 62]);
  a.equal(month.bars[0].prevShort, 6);   // Jan 2025 is missing six days
  a.equal(month.gaps, true);
  a.equal(month.note, "Dec 2026 so far: 93.0 kWh, 3.0 kWh a day. That's up 50% on the same days of Dec 2025, and up 51% on the average since 2024. Nov 2026: 90.0 kWh, 3.0 kWh a day. That's up 50% on Nov 2025, and up 20% on the average since 2024.");
  const year = hvSolarTrend('year', rows, now);
  a.deepEqual(year.bars.map(b => [b.label, b.kwh, b.short]), [['2024', 31, 0], ['2025', 718, 6], ['2026', 1095, 0]]);
  a.equal(year.note, "2026 so far: 1,095 kWh, 3.0 kWh a day. That's up 50% on the same days of 2025 (over the 358 days both years have), and up 22% on the average since 2024.");
  // Early on the 1st, a new month or year has no finished day to compare yet.
  const jan = [...rows, { start: new Date(2027, 0, 1, 6).getTime(), change: 0.2 }], n2 = new Date(2027, 0, 1, 8);
  a.ok(hvSolarTrend('month', jan, n2).note.startsWith('Jan 2027 so far: 0.2 kWh. Dec 2026: 93.0 kWh'));
  a.equal(hvSolarTrend('year', jan, n2).note, '2027 so far: 0.2 kWh.');
  // A row's local day, where the service sends one, wins over its time.
  a.equal(hvSolarTrend('day', [{ day: '2026-12-31', start: 0, change: 5 }], now).bars[29].kwh, 5);
  // Under a year of history there's no average.
  a.equal(hvSolarTrend('day', rows.slice(-100), now).avg, null);
  const html = hvSolarChartHtml(month);
  a.ok(html.includes('class="ha-solar-prev is-partial"') && html.includes('Missing days') && html.includes('6 days missing'));
  a.ok(html.includes('class="ha-solar-avg" style="--a:') && html.includes('Average since 2024'));
  a.ok(hvSolarChartHtml(day).includes('ha-solar-chart is-dense'));
  a.equal(hvSolarTrend('day', [], now).empty, true);
  a.ok(!hvSolarChartHtml(hvSolarTrend('day', [], now)).includes('ha-solar-chart'));
  // Rows reach back a year before the first day shown, a week more for weeks.
  a.deepEqual([hvSolarWindow('month', now).start, hvSolarWindow('month', now).ha], [new Date(2024, 11, 25), 'day']);
  a.equal(hvSolarVs(100, 100, 'x'), 'about the same as x');
  a.equal(hvSolarVs(90, 100, 'x'), 'down 10% on x');
  a.equal(hvSolarVs(5, 0, 'x'), '');
});

test("solar headline numbers: a big total, a day's worth, and a chip each for last year and the average", () => {
  const { hvSolarTrend, hvSolarChartHtml, hvSolarChip, hvSolarStatsHtml, hvSolarSplit } = require('../home-view.js');
  const now = new Date(2026, 11, 31, 9, 0);
  const rows = [];
  for (let d = new Date(2024, 11, 1); d <= now; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d.getFullYear() === 2025 && d.getMonth() === 0 && d.getDate() >= 5 && d.getDate() <= 10) continue;
    rows.push({ start: d.getTime(), change: d.getFullYear() - 2023 });
  }
  const day = hvSolarTrend('day', rows, now);
  a.deepEqual(day.stats, [{ label: 'Last 30 days', num: '90.0', unit: 'kWh', sub: '3.0 kWh a day', chips: [
    { tone: 'up', text: '▲ 50% vs last year', title: 'The same days a year earlier' },
    { tone: 'up', text: '▲ 51% vs average', title: 'The average for these days since 2024' }], fine: '' }]);
  a.deepEqual(hvSolarTrend('month', rows, now).stats.map(x => x.label), ['Dec 2026 so far', 'Nov 2026']);
  const year = hvSolarTrend('year', rows, now);
  a.equal(year.stats[0].chips[0].title, 'Counting the 358 days both years have');
  a.equal(year.stats[0].fine, 'Against last year, over the 358 days both years have');   // a touch screen shows no tooltip
  a.equal(day.stats[0].fine, '');
  a.ok(hvSolarChartHtml(year).includes('<span class="ha-solar-stat-fine">Against last year, over the 358 days'));
  // Years: each bar's total on top, and under its year why it's short.
  a.deepEqual(year.bars.map(b => b.sub), ['', '6 days missing', 'so far']);
  a.equal(year.values, true);
  a.equal(year.avgLabel, 'A typical year (since 2024)');
  const html = hvSolarChartHtml(year);
  a.ok(html.includes('ha-solar-chart has-values') && html.includes('<span class="ha-solar-val">1,095</span>') && html.includes('6 days missing'));
  a.ok(html.includes('class="ha-solar-stats" role="group" aria-label="2026 so far'));   // the note stays for a screen reader
  a.equal(day.values, false);
  a.deepEqual(hvSolarChip(100, 100, 'x'), { tone: 'same', text: 'Same as x', title: '' });
  a.deepEqual(hvSolarChip(96, 100, 'x').text, '▼ 4% vs x');
  a.equal(hvSolarChip(5, 0, 'x'), null);
  a.deepEqual(hvSolarSplit('3.4 kW'), { num: '3.4', unit: 'kW' });
  a.deepEqual(hvSolarSplit('Offline'), { num: 'Offline', unit: '' });
  const evil = hvSolarStatsHtml([{ label: '<b>', num: '<i>', unit: '', sub: '', fine: '<u>', chips: [{ tone: 'up"><x', text: '<s>', title: '"' }] }], '"><q $&');
  a.ok(!/<b>|<i>|<s>|<x|<u>|<q/.test(evil));
});

test("hvSolarRoofParse and hvSolarRoofHtml: a checked layout, each panel filled by its output", () => {
  const { hvSolarRoofParse, hvSolarRoofModel, hvSolarRoofHtml } = require('../home-view.js');
  const layout = hvSolarRoofParse(JSON.stringify({ groups: [{ name: ' Over the garage ', panels: [
    { x: 1, y: 0.5, id: 'sensor.inverter_1_power_ch_1' }, { x: 2, y: 1.5, id: 'sensor.inverter_1_power_ch_2' }, { x: 3, y: 1.26, id: 'sensor.inverter_2_power_ch_1' }] }] }));
  a.equal(layout.panelW, 350);
  a.equal(layout.groups[0].name, 'Over the garage');
  a.equal(layout.groups[0].panels[2].y, 1.5);   // halves only
  a.equal(hvSolarRoofParse(''), null);
  a.throws(() => hvSolarRoofParse('{'), /valid JSON/);
  a.throws(() => hvSolarRoofParse({ groups: [] }), /1 to 8/);
  a.throws(() => hvSolarRoofParse({ groups: [{ name: 'A', panels: [{ x: 0, y: 0, id: 'light.kitchen' }] }] }), /inverter channel/);
  a.throws(() => hvSolarRoofParse({ groups: [{ name: 'A', panels: [{ x: 0, y: 0, id: 'sensor.i_power_ch_1' }, { x: 1, y: 0, id: 'sensor.i_power_ch_1' }] }] }), /already on another panel/);
  a.throws(() => hvSolarRoofParse({ groups: [{ name: 'A', panels: [{ x: -1, y: 0, id: 'sensor.i_power_ch_1' }] }] }), /0 to 40/);
  a.throws(() => hvSolarRoofParse({ panelW: 5, groups: [{ name: 'A', panels: [{ x: 0, y: 0, id: 'sensor.i_power_ch_1' }] }] }), /panelW/);
  const watts = { 'sensor.inverter_1_power_ch_1': 175, 'sensor.inverter_1_power_ch_2': 400.4 };
  const model = hvSolarRoofModel(layout, id => watts[id] ?? null);
  a.deepEqual(model.groups[0], { name: 'Over the garage', watts: 575, cols: 3, rows: 2, gx: null, gy: null,
    panels: [{ x: 0, y: 0, watts: 175 }, { x: 1, y: 1, watts: 400 }, { x: 2, y: 1, watts: null }] });
  const html = hvSolarRoofHtml(model);
  a.ok(html.includes('--f: 0.500') && html.includes('--f: 1.000') && html.includes('is-off') && html.includes('575 W'));
  // Placed sections share one drawing; a name runs only up to the next section on its right.
  const { hvSolarRoofPlace } = require('../home-view.js');
  const placed = hvSolarRoofParse({ groups: [
    { name: 'Tall', x: 0, y: 0, panels: [0, 1, 2, 3, 4, 5].map(y => ({ x: 0, y, id: `sensor.a_power_ch_${y + 1}` })) },
    { name: 'Wide', x: 4, y: 0, panels: [0, 1, 2, 3].map(x => ({ x, y: 0, id: `sensor.b_power_ch_${x + 1}` })) },
    { name: 'Below', x: 4, y: 2, panels: [{ x: 0, y: 0, id: 'sensor.c_power_ch_1' }] }] });
  const pm = hvSolarRoofModel(placed, () => 10);
  a.deepEqual(hvSolarRoofPlace(pm), { w: 8, h: 6, lw: [3.75, 4, 4] });
  a.equal(hvSolarRoofPlace(model), null);   // sections without x and y wrap
  a.ok(hvSolarRoofHtml(pm).includes('class="ha-roof is-placed"') && hvSolarRoofHtml(pm).includes('--gx: 4; --gy: 2; --lw: 4'));
  a.throws(() => hvSolarRoofParse({ groups: [{ name: 'A', x: 0, y: 0, panels: [{ x: 0, y: 0, id: 'sensor.a_power_ch_1' }] }, { name: 'B', panels: [{ x: 0, y: 0, id: 'sensor.b_power_ch_1' }] }] }), /or none of them/);
  const evil = hvSolarRoofModel(hvSolarRoofParse({ groups: [{ name: '<img src=x>', panels: [{ x: 0, y: 0, id: 'sensor.i_power_ch_1' }] }] }), () => 1);
  a.ok(!hvSolarRoofHtml(evil).includes('<img'));
});

test("hvSolarSky: a fixed picture for the weather, and the Now tab's words", () => {
  const { hvSolarSky, hvSkySvg, hvSolarNowText } = require('../home-view.js');
  const pour = hvSolarSky('pouring', true, true);
  a.equal(pour.word, 'Heavy rain');
  a.ok(pour.shapes.some(([, at]) => at.class === 'sky-rain') && pour.shapes.some(([, at]) => at.class === 'sky-cloud is-back'));
  const cls = sky => sky.shapes.map(([, at]) => at.class);
  a.ok(cls(hvSolarSky('partlycloudy', false, false)).includes('sky-moon'));
  a.ok(cls(hvSolarSky('', null, true)).includes('sky-sun'));   // no weather entity: the panels producing means day
  a.deepEqual(hvSolarSky('<b>', true, true).word, '');          // a condition off the list draws a plain sky
  a.ok(!hvSkySvg(hvSolarSky('<b>', true, true)).includes('<b>'));
  a.deepEqual(hvSolarNowText({ watts: 758, todayKwh: 9.94, live: true, word: 'Partly cloudy' }), { big: '758 W', word: false, sub: 'Partly cloudy' });
  a.deepEqual(hvSolarNowText({ watts: 0, todayKwh: 12, live: true, word: 'Clear' }), { big: 'Not producing', word: true, sub: 'Clear' });
  a.equal(hvSolarNowText({ watts: null, todayKwh: null, live: false, word: '' }).big, 'Offline');
  // The backdrop: a warm day, a grey day or night.
  a.deepEqual(['sunny', 'cloudy', 'rainy', 'clear-night'].map(c => hvSolarSky(c, c !== 'clear-night', true).tone), ['day', 'grey', 'grey', 'night']);
  a.equal(hvSolarSky('partlycloudy', false, false).tone, 'night');
  const { hvSolarNowHtml } = require('../home-view.js');
  const lead = hvSolarNowHtml(hvSolarSky('sunny', true, true), hvSolarNowText({ watts: 758, todayKwh: 9.94, live: true, word: 'Sunny' }));
  a.ok(lead.includes('ha-solar-skybox is-day') && lead.includes('758<span class="ha-solar-now-unit">W</span>') && lead.includes('sky-glow'));
});

test("solar sheet tabs: Now first, then each trend", () => {
  const { HV_SOLAR_VIEWS } = require('../home-view.js');
  a.deepEqual(HV_SOLAR_VIEWS.map(v => v.label), ['Now', 'Days', 'Weeks', 'Months', 'Years']);
});

test("solar sheet: Now holds the totals and inverters, a trend tab only its chart", () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'family-hub.js'), 'utf8');
  const body = src.slice(src.indexOf('function haSolarSheet('), src.indexOf('function haHeroHtml('));
  const trend = body.slice(body.indexOf("_haSolarPeriod === 'now'"));
  const after = trend.slice(trend.indexOf("return { now: '', html };") + 1);
  a.ok(!after.includes('Each inverter') && !after.includes('Totals'));
  a.ok(src.includes("if (act === 'solar') { _haSolarPeriod = 'now';"));
  a.ok(body.includes("haSolarLoad('year', statId)") || src.includes("haSolarLoad('year', statId)"));
});

// Find…: one chip for everyone's find-my-phone scripts (home-view.js)
test("hvFindWho names the person a find-my-phone script rings", () => {
  const { hvFindWho } = require('../home-view.js');
  a.equal(hvFindWho("Find mommy's phone"), "Mommy");
  a.equal(hvFindWho("Find Sam’s phone"), "Sam");
  a.equal(hvFindWho("Find daddy's phone"), "Daddy");
  a.equal(hvFindWho("Find Karen's iPhone"), "Karen");
  a.equal(hvFindWho("Find James' phone"), "James");
  a.equal(hvFindWho("script.find_alex_phone"), "Alex");   // no friendly name: the id's middle
  a.equal(hvFindWho(""), "Phone");
});

test("hvFindChip reads just Find…, with a dot while a phone rings or none answers", () => {
  const { hvFindChip } = require('../home-view.js');
  const m = { name: "Mommy", live: true, ringing: false }, d = { name: "Daddy", live: true, ringing: false };
  a.deepEqual(hvFindChip([d, m]), { value: "", tone: "" });
  a.deepEqual(hvFindChip([d, { ...m, ringing: true }]), { value: "", tone: "on" });
  a.deepEqual(hvFindChip([{ ...d, live: false }, m]), { value: "", tone: "" });
  a.deepEqual(hvFindChip([{ ...d, live: false }]), { value: "", tone: "warn" });
});

test("hvApplianceValue: a running appliance shows only its time left", () => {
  const { hvApplianceValue } = require('../home-view.js');
  a.equal(hvApplianceValue({ word: "Running", left: "13 min left" }), "13 min left");
  a.equal(hvApplianceValue({ word: "Ready", left: "28 min left" }), "Ready · 28 min left");
  a.equal(hvApplianceValue({ word: "Off", left: "" }), "Off");
  const { hvApplianceBusy } = require('../home-view.js');
  a.equal(hvApplianceBusy({ word: "Ready", left: "28 min left" }), false);   // a picked cycle, not started
  a.equal(hvApplianceBusy({ word: "Rinsing", left: "" }), true);
  a.equal(hvApplianceBusy({ word: "", left: "5 min left" }), true);
});

test("haApplianceChips: LG's initial and end read as Ready and Done", () => {
  const reg = haBuildRegistry([], [], [{ id: "w", name: "Washer" }, { id: "d", name: "Dryer" }],
    { entities: [{ ei: "sensor.washer_current_status", di: "w" }, { ei: "sensor.dryer_current_status", di: "d" }] });
  const states = { "sensor.washer_current_status": { state: "initial" }, "sensor.dryer_current_status": { state: "end" } };
  a.deepEqual(haApplianceChips(Object.keys(states), reg, states).map(c => c.word), ["Ready", "Done"]);
});
