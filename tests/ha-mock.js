#!/usr/bin/env node
// A fake Home Assistant, so the hub's Home Assistant card and full-screen Home
// view can be built and exercised with no Home Assistant in the room. Implements
// only the REST endpoints family-hub.js actually calls (plus camera snapshots),
// with the CORS headers a real HA sends once you've listed an origin in
// `cors_allowed_origins`.
//
//   node tests/ha-mock.js                    # http://localhost:8123, token 'dev-token'
//   node tests/ha-mock.js --port 9123
//   node tests/ha-mock.js --token secret123
//   node tests/ha-mock.js --reject-auth      # every request 401s (token-rejected path)
//   node tests/ha-mock.js --no-cors          # omit CORS headers (the failure that
//                                            #   looks identical to "host is down")
//
// Then serve the hub (python3 -m http.server 8080), open
// http://localhost:8080/family-hub.html, and point Settings → Home Assistant at
// http://localhost:8123. The CSP in family-hub.html allows that port in dev.

const http = require('http');

const argv  = process.argv.slice(2);
const flag  = (name, fallback) => {
  const i = argv.indexOf('--' + name);
  return i === -1 ? fallback : argv[i + 1];
};
const has   = name => argv.includes('--' + name);

const PORT        = Number(flag('port', 8123));
const TOKEN       = flag('token', 'dev-token');
const REJECT_AUTH = has('reject-auth');
const SEND_CORS   = !has('no-cors');

// Entity IDs and shapes match what a real HA returns closely enough for the UI.
const states = {
  'light.kitchen':        { state: 'on',        attributes: { friendly_name: 'Kitchen',        brightness: 200 } },
  'light.living_room':    { state: 'off',       attributes: { friendly_name: 'Living Room' } },
  'switch.coffee_maker':  { state: 'off',       attributes: { friendly_name: 'Coffee Maker' } },
  'fan.bedroom':          { state: 'on',        attributes: { friendly_name: 'Bedroom Fan' } },
  'lock.front_door':      { state: 'locked',    attributes: { friendly_name: 'Front Door' } },
  'climate.hallway':      { state: 'heat',      attributes: { friendly_name: 'Hallway', current_temperature: 68, temperature: 70 } },
  'sensor.outside_temp':  { state: '54',        attributes: { friendly_name: 'Outside', unit_of_measurement: '°F' } },
  'binary_sensor.garage': { state: 'off',       attributes: { friendly_name: 'Garage Door', device_class: 'door' } },
  'light.broken_bulb':    { state: 'unavailable', attributes: { friendly_name: 'Broken Bulb' } },
  // Shaped like what the full-screen Home view lists on its own: a Nest-style
  // thermostat with eco, one in heat/cool, cameras, a stepped ceiling fan, a
  // dimmable light, a Google TV and a cover.
  'climate.downstairs':   { state: 'heat', attributes: { friendly_name: 'Downstairs', current_temperature: 67,
                            temperature: 69, target_temp_step: 1, min_temp: 50, max_temp: 90,
                            hvac_modes: ['off', 'heat', 'cool', 'heat_cool'], hvac_action: 'heating',
                            preset_modes: ['none', 'eco'], preset_mode: 'none' } },
  'climate.upstairs':     { state: 'heat_cool', attributes: { friendly_name: 'Upstairs', current_temperature: 70,
                            target_temp_low: 66, target_temp_high: 76, target_temp_step: 1, min_temp: 50, max_temp: 90,
                            hvac_modes: ['off', 'heat', 'cool', 'heat_cool'], hvac_action: 'idle' } },
  'camera.driveway':      { state: 'idle', attributes: { friendly_name: 'Driveway', access_token: 'camtoken',
                            entity_picture: '/api/camera_proxy/camera.driveway?token=camtoken' } },
  'camera.front_door':    { state: 'idle', attributes: { friendly_name: 'Front Door Bell' } },
  'fan.ceiling_fan':      { state: 'on', attributes: { friendly_name: 'Ceiling Fan', percentage: 50, percentage_step: 16.666666 } },
  'light.reading_lamp':   { state: 'on', attributes: { friendly_name: 'Reading Lamp', brightness: 128, supported_color_modes: ['brightness'] } },
  'media_player.family_room_tv': { state: 'playing', attributes: { friendly_name: 'Family Room TV', app_name: 'YouTube',
                            media_title: 'Lofi beats', supported_features: 1 | 128 | 256 | 16384 } },
  'cover.garage_door':    { state: 'closed', attributes: { friendly_name: 'Garage Door', device_class: 'garage', supported_features: 1 | 2 | 8 } },
};

// Which service does what, per domain. Mirrors real HA behaviour for the
// handful of domains the widget can operate.
const SERVICE_RESULT = {
  turn_on: 'on', turn_off: 'off', lock: 'locked', unlock: 'unlocked',
  open_cover: 'open', close_cover: 'closed',
};

// Services that change attributes rather than (or as well as) the state.
function applyService(id, service, data) {
  const s = states[id];
  const a = s.attributes;
  switch (service) {
    case 'set_temperature':
      ['temperature', 'target_temp_low', 'target_temp_high'].forEach(k => { if (data[k] != null) a[k] = data[k]; });
      return true;
    case 'set_hvac_mode':
      s.state = data.hvac_mode;
      if (data.hvac_mode === 'heat_cool') { delete a.temperature; a.target_temp_low = a.target_temp_low || 66; a.target_temp_high = a.target_temp_high || 76; }
      else if (data.hvac_mode !== 'off') { a.temperature = a.temperature || 68; delete a.target_temp_low; delete a.target_temp_high; }
      return true;
    case 'set_preset_mode':  a.preset_mode = data.preset_mode; return true;
    case 'set_percentage':   a.percentage = data.percentage; s.state = data.percentage ? 'on' : 'off'; return true;
    case 'media_play_pause': s.state = s.state === 'playing' ? 'paused' : 'playing'; return true;
    case 'stop_cover':       return true;
    case 'turn_on':
      if (data.brightness_pct != null) a.brightness = Math.round(data.brightness_pct / 100 * 255);
      s.state = 'on';
      return true;
  }
  const next = SERVICE_RESULT[service];
  if (!next) return false;
  s.state = next;
  return true;
}

// A stand-in snapshot: an SVG with the camera's name and the time.
function snapshotSvg(id) {
  const name = (states[id] && states[id].attributes.friendly_name) || id;
  const t = new Date().toLocaleTimeString();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
<rect width="640" height="360" fill="#2a3340"/><text x="24" y="48" font-family="sans-serif" font-size="28" fill="#fff">${name}</text>
<text x="24" y="330" font-family="monospace" font-size="20" fill="#9fb3c8">${t}</text></svg>`;
}

function withEntityId(id) {
  return { entity_id: id, last_changed: new Date().toISOString(), ...states[id] };
}

const server = http.createServer((req, res) => {
  const send = (code, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (SEND_CORS) {
      headers['Access-Control-Allow-Origin']  = req.headers.origin || '*';
      headers['Access-Control-Allow-Headers'] = 'authorization, content-type';
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    }
    res.writeHead(code, headers);
    res.end(JSON.stringify(body));
  };

  if (req.method === 'OPTIONS') return send(204, {});

  // Camera snapshots authenticate by the ?token= in entity_picture, like real HA,
  // because an <img> can't send an Authorization header.
  const cam = req.url.match(/^\/api\/camera_proxy\/([^?]+)\?token=([^&]+)/);
  if (cam) {
    const id = decodeURIComponent(cam[1]);
    if (!states[id] || states[id].attributes.access_token !== cam[2]) { res.writeHead(401); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' });
    return res.end(snapshotSvg(id));
  }

  const auth = req.headers.authorization || '';
  if (REJECT_AUTH || auth !== `Bearer ${TOKEN}`) {
    return send(401, { message: 'Unauthorized' });
  }

  const url = req.url.replace(/\?.*$/, '');

  if (url === '/api/' || url === '/api') return send(200, { message: 'API running.' });

  if (url === '/api/states') {
    return send(200, Object.keys(states).map(withEntityId));
  }

  const one = url.match(/^\/api\/states\/(.+)$/);
  if (one) {
    const id = decodeURIComponent(one[1]);
    if (!states[id]) return send(404, { message: 'Entity not found.' });
    return send(200, withEntityId(id));
  }

  const svc = url.match(/^\/api\/services\/([^/]+)\/([^/]+)$/);
  if (svc && req.method === 'POST') {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      let data;
      try { data = JSON.parse(raw || '{}'); } catch { data = {}; }
      const id = data.entity_id;
      if (!id || !states[id]) return send(400, { message: 'Bad service call.' });
      if (states[id].state === 'unavailable') return send(200, []);   // real HA accepts and does nothing
      if (!applyService(id, svc[2], data)) return send(400, { message: 'Bad service call.' });
      console.log(`  ${svc[1]}.${svc[2]} ${JSON.stringify(data)}`);
      send(200, [withEntityId(id)]);
    });
    return;
  }

  send(404, { message: 'Not found.' });
});

server.listen(PORT, () => {
  console.log(`Mock Home Assistant on http://localhost:${PORT}`);
  console.log(`  token:  ${REJECT_AUTH ? '(every request will 401)' : TOKEN}`);
  console.log(`  CORS:   ${SEND_CORS ? 'sent' : 'suppressed'}`);
  console.log(`  entities: ${Object.keys(states).join(', ')}`);
});
