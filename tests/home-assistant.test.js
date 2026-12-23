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

function haFanSpeeds(st) {
  const a = (st && st.attributes) || {};
  const step = Number(a.percentage_step);
  if (!step || step <= 0 || step >= 100) return null;
  const n = Math.round(100 / step);
  if (n < 2 || n > 6) return null;
  return Array.from({ length: n }, (_, i) => Math.round((i + 1) * 100 / n));
}

function haLightDims(st) {
  const modes = st && st.attributes && st.attributes.supported_color_modes;
  return Array.isArray(modes) && modes.some(m => m !== 'onoff');
}

// ── Tests ──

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

test('haFanSpeeds: buttons only for 2 to 6 steps', () => {
  a.deepEqual(haFanSpeeds({ attributes: { percentage_step: 33.333333 } }), [33, 67, 100]);
  a.deepEqual(haFanSpeeds({ attributes: { percentage_step: 16.666666 } }), [17, 33, 50, 67, 83, 100]);
  a.equal(haFanSpeeds({ attributes: { percentage_step: 1 } }), null);
  a.equal(haFanSpeeds({ attributes: {} }), null);
});

test('haLightDims: only lights that list a mode other than onoff', () => {
  a.equal(haLightDims({ attributes: { supported_color_modes: ['onoff'] } }), false);
  a.equal(haLightDims({ attributes: { supported_color_modes: ['brightness'] } }), true);
  a.equal(haLightDims({ attributes: {} }), false);
});
