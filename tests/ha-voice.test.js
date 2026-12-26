// The fence between the Assistant and Home Assistant's voice assistant:
// ha-voice.js keeps locks, doors, the garage and the alarm off voice.
// Run: node --test tests/ha-voice.test.js

const test = require('node:test');
const a = require('assert');
const { HA_VOICE_REFUSAL, haVoiceShy, haVoiceCheck, haVoiceReply, haVoiceStrays } = require('../ha-voice.js');

const st = (entity_id, friendly_name, extra = {}) => ({ entity_id, state: 'off', attributes: { friendly_name, ...extra } });
const HOUSE = [
  st('light.kitchen', 'Kitchen'),
  st('light.front_door_light', 'Front Door Light'),
  st('lock.front_door', 'Front Door'),
  st('cover.big_one', 'Big One', { device_class: 'garage' }),
  st('cover.living_blinds', 'Living Room Blinds', { device_class: 'blind' }),
  st('alarm_control_panel.home', 'House Alarm'),
  st('climate.downstairs', 'Downstairs'),
];

test('ordinary commands go through', () => {
  for (const t of ['turn off the kitchen lights', 'set downstairs to 68', 'turn on the front door light',
                   'lower the living room blinds', 'is the kitchen light on', 'set an alarm clock style scene']) {
    a.deepStrictEqual(haVoiceCheck([t], HOUSE), { ok: true }, t);
  }
});

test('lock, door, garage and alarm wordings are refused', () => {
  for (const t of ['lock the front door', 'unlock the back', 'open the garage', 'close the garage door',
                   'arm the alarm', 'disarm', 'turn off the security system', 'open the side gate', 'shut the door']) {
    a.deepStrictEqual(haVoiceCheck([t], HOUSE), { refuse: HA_VOICE_REFUSAL }, t);
  }
});

test('naming such a device is refused, unless a longer name holds it', () => {
  // Assist turns "turn off the front door" into locking it.
  a.ok(haVoiceCheck(['turn off the front door'], HOUSE).refuse);
  a.ok(haVoiceCheck(['turn on the big one'], HOUSE).refuse);
  a.ok(haVoiceCheck(['turn off house alarm'], HOUSE).refuse);
  a.deepStrictEqual(haVoiceCheck(['turn off the front door light'], HOUSE), { ok: true });
});

test('every wording is checked: what was said and what the Assistant passed on', () => {
  a.ok(haVoiceCheck(['turn off the kitchen lights', 'kitchen off and lock up'], HOUSE).refuse);
  a.ok(haVoiceCheck(['', ''], HOUSE).refuse);
  a.ok(haVoiceCheck(['x'.repeat(201)], HOUSE).refuse);
  a.deepStrictEqual(haVoiceCheck(['kitchen off', ''], HOUSE), { ok: true });
});

test('which devices are shy', () => {
  a.ok(haVoiceShy(st('lock.back', 'Back')));
  a.ok(haVoiceShy(st('alarm_control_panel.x', 'X')));
  a.ok(haVoiceShy(st('cover.x', 'X', { device_class: 'door' })));
  a.ok(haVoiceShy(st('cover.side_gate', 'Side')));
  a.ok(!haVoiceShy(st('cover.blinds', 'Blinds', { device_class: 'blind' })));
  a.ok(!haVoiceShy(st('light.garage', 'Garage')));
});

test("Assist's answer is read safely", () => {
  a.deepStrictEqual(haVoiceReply({ response: { response_type: 'action_done',
    speech: { plain: { speech: 'Turned off\nthe lights' } },
    data: { success: [{ id: 'light.kitchen' }, { id: 7 }], failed: [] } } }),
    { speech: 'Turned off the lights', kind: 'action_done', targets: ['light.kitchen'] });
  a.deepStrictEqual(haVoiceReply(null), { speech: '', kind: 'unknown', targets: [] });
  a.deepStrictEqual(haVoiceReply({ response: { response_type: 'error', speech: { plain: { speech: "Sorry, I couldn't understand that" } } } }).kind, 'error');
});

test('acting on a shy device is reported', () => {
  a.deepStrictEqual(haVoiceStrays(['light.kitchen', 'lock.front_door', 'cover.big_one'], HOUSE), ['lock.front_door', 'cover.big_one']);
  a.deepStrictEqual(haVoiceStrays(['lock.unknown'], []), ['lock.unknown']);
  a.deepStrictEqual(haVoiceStrays(['light.kitchen'], HOUSE), []);
});

test('family-hub.js wires the home tag to Assist through the fence', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'family-hub.js'), 'utf8');
  a.match(src, /type === 'home'\)\s+confirmMsgs\.push\(\.\.\.await assistantHomeCommand\(value, said\)\)/);
  const fn = src.slice(src.indexOf('async function assistantHomeCommand'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  // The check runs before Assist is called, on both wordings.
  a.ok(body.indexOf('haVoiceCheck([command, said]') < body.indexOf("/api/conversation/process"));
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'family-hub.html'), 'utf8');
  a.ok(html.indexOf('ha-voice.js') > -1 && html.indexOf('ha-voice.js') < html.indexOf('family-hub.js"'));
});
