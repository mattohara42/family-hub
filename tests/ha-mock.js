#!/usr/bin/env node
// A fake Home Assistant, so the hub's Home Assistant card and full-screen Home
// view can be built and exercised with no Home Assistant in the room. Implements
// only the REST endpoints family-hub.js actually calls (plus camera snapshots)
// and the WebSocket commands the Home view uses for rooms and live updates,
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
const crypto = require('crypto');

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
  // More lights and room sensors, so rooms have something to group.
  'light.kitchen_island':   { state: 'on',  attributes: { friendly_name: 'Kitchen Island', brightness: 255, supported_color_modes: ['brightness'] } },
  'light.kitchen_pendants': { state: 'off', attributes: { friendly_name: 'Kitchen Pendants', supported_color_modes: ['brightness'] } },
  'light.family_room':      { state: 'off', attributes: { friendly_name: 'Family Room Lights', supported_color_modes: ['onoff'] } },
  'light.bedside':          { state: 'off', attributes: { friendly_name: 'Bedside Lamp', supported_color_modes: ['brightness'] } },
  'light.porch':            { state: 'on',  attributes: { friendly_name: 'Porch Light', supported_color_modes: ['onoff'] } },
  'light.office_strip':     { state: 'off', attributes: { friendly_name: 'Office Strip' } },
  'sensor.kitchen_temp':    { state: '70.4', attributes: { friendly_name: 'Kitchen Temperature', device_class: 'temperature', unit_of_measurement: '°F' } },
  'sensor.bedroom_temp':    { state: '66.1', attributes: { friendly_name: 'Bedroom Temperature', device_class: 'temperature', unit_of_measurement: '°F' } },
  'sensor.bedroom_humidity':{ state: '41.6', attributes: { friendly_name: 'Bedroom Humidity', device_class: 'humidity', unit_of_measurement: '%' } },
  // Room modes: Home Assistant scenes placed in a room.
  'scene.kitchen_bright':   { state: new Date(Date.now() - 3600000).toISOString(), attributes: { friendly_name: 'Kitchen Bright' } },
  'scene.kitchen_dinner':   { state: 'unknown', attributes: { friendly_name: 'Kitchen Dinner' } },
  'scene.living_room_movie':{ state: 'unknown', attributes: { friendly_name: 'Living Room Movie' } },
  'scene.living_room_reading':{ state: 'unknown', attributes: { friendly_name: 'Living Room Reading' } },
  // The status strip: doors, windows, Nest Protects, LG laundry, a Roomba.
  'binary_sensor.back_door':  { state: 'off', attributes: { friendly_name: 'Back Door', device_class: 'door' } },
  'binary_sensor.office_window': { state: 'on', attributes: { friendly_name: 'Office Window', device_class: 'window' } },
  'binary_sensor.hallway_smoke': { state: 'off', attributes: { friendly_name: 'Hallway Smoke', device_class: 'smoke' } },
  'binary_sensor.hallway_co':    { state: 'off', attributes: { friendly_name: 'Hallway CO', device_class: 'carbon_monoxide' } },
  'sensor.washer_current_status': { state: 'running', attributes: { friendly_name: 'Washer Current status', device_class: 'enum' } },
  'sensor.washer_remaining_time': { state: '32', attributes: { friendly_name: 'Washer Remaining time', device_class: 'duration', unit_of_measurement: 'min' } },
  'sensor.dryer_current_status':  { state: 'power_off', attributes: { friendly_name: 'Dryer Current status', device_class: 'enum' } },
  // Solar, as APsystems' ECU Reader names it (an invented ECU id)
  'sensor.ecu_100000000001_current_power': { state: '2350', attributes: { friendly_name: 'ECU 100000000001 Current Power', device_class: 'power', unit_of_measurement: 'W' } },
  'sensor.ecu_100000000001_today_energy':  { state: '6.42', attributes: { friendly_name: 'ECU 100000000001 Today Energy', device_class: 'energy', unit_of_measurement: 'kWh' } },
  'sensor.ecu_100000000001_lifetime_energy': { state: '18234.5', attributes: { friendly_name: 'ECU 100000000001 Lifetime Energy', device_class: 'energy', unit_of_measurement: 'kWh' } },
  'sensor.ecu_100000000001_lifetime_maximum_power': { state: '5210', attributes: { friendly_name: 'ECU 100000000001 Lifetime Maximum Power', device_class: 'power', unit_of_measurement: 'W' } },
  'sensor.inverter_800000000001_power_ch_1': { state: '590', attributes: { friendly_name: 'Inverter 800000000001 Power Ch 1', device_class: 'power', unit_of_measurement: 'W' } },
  'sensor.inverter_800000000001_power_ch_2': { state: '585', attributes: { friendly_name: 'Inverter 800000000001 Power Ch 2', device_class: 'power', unit_of_measurement: 'W' } },
  'sensor.inverter_800000000002_power_ch_1': { state: 'unavailable', attributes: { friendly_name: 'Inverter 800000000002 Power Ch 1', device_class: 'power', unit_of_measurement: 'W' } },
  'vacuum.roomba':           { state: 'docked', attributes: { friendly_name: 'Roomba', battery_level: 100, supported_features: 8192 | 4 | 16 } },
};

// Rooms, the way HA's registries describe them over the WebSocket API. The TV
// gets its room from its device, as most integrations do.
const FLOORS = [
  { floor_id: 'upstairs', name: 'Upstairs', level: 1 },
  { floor_id: 'main', name: 'Main floor', level: 0 },
  { floor_id: 'basement', name: 'Basement', level: -1 },
];
const AREAS = [
  { area_id: 'kitchen', name: 'Kitchen', floor_id: 'main' },
  { area_id: 'living_room', name: 'Living Room', floor_id: 'main' },
  { area_id: 'office', name: 'Office', floor_id: 'main' },
  { area_id: 'garage', name: 'Garage', floor_id: 'main' },
  { area_id: 'primary_bedroom', name: 'Primary Bedroom', floor_id: 'upstairs' },
  { area_id: 'family_room', name: 'Family Room', floor_id: 'basement' },
];
const DEVICES = [{ id: 'dev_tv', area_id: 'family_room' }, { id: 'dev_washer', name: 'Washer' }, { id: 'dev_dryer', name: 'Dryer' },
  { id: 'dev_inv1', name: 'Inverter 800000000001' }, { id: 'dev_inv2', name: 'Inverter 800000000002' }];
const ENTITY_REG = [
  { ei: 'light.kitchen', ai: 'kitchen' }, { ei: 'light.kitchen_island', ai: 'kitchen' },
  { ei: 'light.kitchen_pendants', ai: 'kitchen' }, { ei: 'switch.coffee_maker', ai: 'kitchen' },
  { ei: 'sensor.kitchen_temp', ai: 'kitchen' },
  { ei: 'light.living_room', ai: 'living_room' }, { ei: 'light.reading_lamp', ai: 'living_room' },
  { ei: 'fan.ceiling_fan', ai: 'living_room' },
  { ei: 'light.office_strip', ai: 'office', hb: true },                // hidden in HA
  { ei: 'cover.garage_door', ai: 'garage' },
  { ei: 'fan.bedroom', ai: 'primary_bedroom' }, { ei: 'light.bedside', ai: 'primary_bedroom' },
  { ei: 'sensor.bedroom_temp', ai: 'primary_bedroom' }, { ei: 'sensor.bedroom_humidity', ai: 'primary_bedroom' },
  { ei: 'media_player.family_room_tv', di: 'dev_tv' }, { ei: 'light.family_room', ai: 'family_room' },
  { ei: 'sensor.outside_temp', ec: 1 },                                  // a diagnostic entity
  { ei: 'scene.kitchen_bright', ai: 'kitchen' }, { ei: 'scene.kitchen_dinner', ai: 'kitchen' },
  { ei: 'scene.living_room_movie', ai: 'living_room' }, { ei: 'scene.living_room_reading', ai: 'living_room' },
  { ei: 'sensor.washer_current_status', di: 'dev_washer', pl: 'lg_thinq' },
  { ei: 'sensor.washer_remaining_time', di: 'dev_washer', pl: 'lg_thinq' },
  { ei: 'sensor.dryer_current_status', di: 'dev_dryer', pl: 'lg_thinq' },
  { ei: 'sensor.ecu_100000000001_current_power', pl: 'apsystems_ecu_reader' },
  { ei: 'sensor.ecu_100000000001_today_energy', pl: 'apsystems_ecu_reader' },
  { ei: 'sensor.ecu_100000000001_lifetime_energy', pl: 'apsystems_ecu_reader' },
  { ei: 'sensor.ecu_100000000001_lifetime_maximum_power', pl: 'apsystems_ecu_reader' },
  { ei: 'sensor.inverter_800000000001_power_ch_1', di: 'dev_inv1', pl: 'apsystems_ecu_reader' },
  { ei: 'sensor.inverter_800000000001_power_ch_2', di: 'dev_inv1', pl: 'apsystems_ecu_reader' },
  { ei: 'sensor.inverter_800000000002_power_ch_1', di: 'dev_inv2', pl: 'apsystems_ecu_reader' },
  { ei: 'vacuum.roomba', pl: 'roomba' },
];


// Which service does what, per domain. Mirrors real HA behaviour for the
// handful of domains the widget can operate.
const SERVICE_RESULT = {
  turn_on: 'on', turn_off: 'off', lock: 'locked', unlock: 'unlocked',
  open_cover: 'open', close_cover: 'closed',
  start: 'cleaning', pause: 'paused', return_to_base: 'returning',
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
      if (id.startsWith('scene.')) { s.state = new Date().toISOString(); return true; }   // a scene's state is its last use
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
      const ids = Array.isArray(data.entity_id) ? data.entity_id : [data.entity_id];
      if (!ids.length || ids.some(id => !id || !states[id])) return send(400, { message: 'Bad service call.' });
      const changed = [];
      for (const id of ids) {
        if (states[id].state === 'unavailable') continue;   // real HA accepts and does nothing
        if (!applyService(id, svc[2], data)) return send(400, { message: 'Bad service call.' });
        changed.push(id);
      }
      console.log(`  ${svc[1]}.${svc[2]} ${JSON.stringify(data)}`);
      changed.forEach(broadcastChange);
      send(200, changed.map(withEntityId));
    });
    return;
  }

  // Assist, just enough for the Assistant's home commands: "turn on/off <name>".
  // A real Assist understands far more; this only shows the round trip.
  if (url === '/api/conversation/process' && req.method === 'POST') {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      let text = '';
      try { text = String(JSON.parse(raw || '{}').text || ''); } catch {}
      console.log(`  conversation.process ${JSON.stringify(text)}`);
      const m = text.toLowerCase().match(/turn (on|off) (?:the )?(.+?)(?: lights?)?$/);
      const id = m && Object.keys(states).find(k => /^(light|switch|fan)\./.test(k)
        && String(states[k].attributes.friendly_name || '').toLowerCase() === m[2].trim());
      if (!id) {
        return send(200, { response: { response_type: 'error', data: { code: 'no_intent_match' },
          speech: { plain: { speech: "Sorry, I couldn't understand that" } } } });
      }
      applyService(id, m[1] === 'on' ? 'turn_on' : 'turn_off', { entity_id: id });
      broadcastChange(id);
      send(200, { response: { response_type: 'action_done',
        data: { success: [{ type: 'entity', id, name: states[id].attributes.friendly_name }], failed: [] },
        speech: { plain: { speech: `Turned ${m[1]} the light` } } } });
    });
    return;
  }

  send(404, { message: 'Not found.' });
});

// ── WebSocket API (/api/websocket) ──
// Just enough RFC 6455 for unfragmented text frames, which is all HA's
// frontend protocol needs here: auth, the registry lists, and state_changed events.
const subscribers = new Set();   // { sock, id }

function wsSend(sock, obj) {
  const data = Buffer.from(JSON.stringify(obj));
  const len = data.length;
  let head;
  if (len < 126) head = Buffer.from([0x81, len]);
  else if (len < 65536) head = Buffer.from([0x81, 126, len >> 8, len & 255]);
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  try { sock.write(Buffer.concat([head, data])); } catch {}
}

function broadcastChange(id) {
  const new_state = withEntityId(id);
  subscribers.forEach(sub => wsSend(sub.sock, {
    id: sub.id, type: 'event',
    event: { event_type: 'state_changed', data: { entity_id: id, new_state } },
  }));
}

function wsCommand(sock, msg) {
  const ok = result => wsSend(sock, { id: msg.id, type: 'result', success: true, result });
  switch (msg.type) {
    case 'config/area_registry/list':   return ok(AREAS);
    case 'config/floor_registry/list':  return ok(FLOORS);
    case 'config/device_registry/list': return ok(DEVICES);
    case 'config/entity_registry/list_for_display':
      return ok({ entity_categories: { 0: 'config', 1: 'diagnostic' }, entities: ENTITY_REG });
    // Cameras: the driveway has stills (HLS); the doorbell is WebRTC only, like Nest's newer ones.
    case 'camera/capabilities':
      return ok({ frontend_stream_types: msg.entity_id === 'camera.front_door' ? ['web_rtc'] : ['hls'] });
    case 'camera/webrtc/get_client_config':
      return ok({ configuration: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }, dataChannel: 'dataSendChannel' });
    case 'camera/webrtc/offer': {
      // Signalling only: there's no real camera to answer with video.
      ok(null);
      const ev = event => wsSend(sock, { id: msg.id, type: 'event', event });
      ev({ type: 'session', session_id: 'mock-session' });
      ev({ type: 'answer', answer: 'v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\ns=mock\r\nt=0 0\r\n' });
      console.log(`  camera/webrtc/offer ${msg.entity_id}`);
      return;
    }
    case 'camera/webrtc/candidate': return ok(null);
    // Solar history: invented daily, weekly or monthly kWh, more in summer, for the solar sheet's charts.
    case 'recorder/statistics_during_period': {
      const step = { day: 86400000, week: 7 * 86400000, month: 30.44 * 86400000 }[msg.period];
      const id = (msg.statistic_ids || [])[0];
      if (!step || !id) return ok({});
      const rows = [];
      for (let t = Math.max(Date.parse(msg.start_time), Date.parse('2021-06-01')); t < Date.parse(msg.end_time); t += step) {
        const d = new Date(t);
        const start = msg.period === 'month' ? new Date(d.getFullYear(), d.getMonth(), 1).getTime() : t;
        const sun = 0.55 + 0.45 * Math.sin((d.getMonth() - 2) / 12 * 2 * Math.PI);
        rows.push({ start, end: start + step, change: Math.round(sun * 30 * (step / 86400000) * 10) / 10 });
      }
      return ok({ [id]: rows });
    }
    case 'unsubscribe_events':
      subscribers.forEach(sub => { if (sub.sock === sock && sub.id === msg.subscription) subscribers.delete(sub); });
      console.log(`  unsubscribe_events ${msg.subscription}`);
      return ok(null);
    case 'subscribe_events':
      if (msg.event_type !== 'state_changed') break;
      subscribers.add({ sock, id: msg.id });
      return ok(null);
  }
  wsSend(sock, { id: msg.id, type: 'result', success: false, error: { code: 'unknown_command', message: 'Unknown command.' } });
}

server.on('upgrade', (req, sock) => {
  if (req.url !== '/api/websocket' || !req.headers['sec-websocket-key']) { sock.destroy(); return; }
  const accept = crypto.createHash('sha1')
    .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  let authed = false;
  let buf = Buffer.alloc(0);
  wsSend(sock, { type: 'auth_required', ha_version: 'mock' });
  sock.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const op = buf[0] & 15;
      const masked = buf[1] & 128;
      let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const total = off + (masked ? 4 : 0) + len;
      if (buf.length < total) return;
      const payload = Buffer.from(buf.subarray(off + (masked ? 4 : 0), total));
      if (masked) { const m = buf.subarray(off, off + 4); for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3]; }
      buf = buf.subarray(total);
      if (op === 8) { sock.end(); return; }
      if (op !== 1) continue;
      let msg;
      try { msg = JSON.parse(payload.toString()); } catch { continue; }
      if (!authed) {
        if (msg.type === 'auth' && !REJECT_AUTH && msg.access_token === TOKEN) {
          authed = true;
          wsSend(sock, { type: 'auth_ok', ha_version: 'mock' });
        } else {
          wsSend(sock, { type: 'auth_invalid', message: 'Invalid access token or password' });
          sock.end();
        }
        continue;
      }
      wsCommand(sock, msg);
    }
  });
  const drop = () => subscribers.forEach(s => { if (s.sock === sock) subscribers.delete(s); });
  sock.on('close', drop);
  sock.on('error', drop);
});

server.listen(PORT, () => {
  console.log(`Mock Home Assistant on http://localhost:${PORT}`);
  console.log(`  token:  ${REJECT_AUTH ? '(every request will 401)' : TOKEN}`);
  console.log(`  CORS:   ${SEND_CORS ? 'sent' : 'suppressed'}`);
  console.log(`  entities: ${Object.keys(states).join(', ')}`);
});
