/*
 * ha-voice.js — the fence between the Assistant and Home Assistant's own voice
 * assistant (Assist). When someone tells the Assistant to work the house
 * ("turn off the kitchen lights"), family-hub.js passes the words to Assist
 * through POST /api/conversation/process, and Assist does the understanding
 * and the acting.
 *
 * Locks, doors, the garage and the alarm stay off voice. This file is the
 * second fence. The real one is Home Assistant's exposed list (Settings >
 * Voice assistants > Expose), because Assist acts on whatever is exposed
 * there and understands wordings no word list can catch.
 *
 * The same rules as Home Remote's Siri Shortcut (mattohara42/home-remote,
 * service/src/app.ts), so the house answers the phone and the panel alike.
 *
 * Plain script, no build step: in a page it defines globals; under Node
 * (tests) it exports them. Nothing here touches the network or the page.
 */

const HA_VOICE_MAX = 200;   // a spoken command, not a paragraph

// Words that ask for a lock, a door, the garage or the alarm. Two checks:
// these words, and (haVoiceCheck) the names of such devices themselves,
// since Assist turns "turn off the front door" into locking it.
const HA_VOICE_REFUSED = new RegExp([
  String.raw`\b(un)?lock(s|ed|ing)?\b`,
  String.raw`\b(dis)?arm(s|ed|ing)?\b`,
  String.raw`\bthe alarm\b(?!\s+clock)`,
  String.raw`\b(alarm|security)\s+(system|panel)\b`,
  String.raw`\bgarage\s+doors?\b`,
  String.raw`\b(open|close|shut|raise|lower)\s+(the\s+)?(\w+\s+)?(garage|doors?|gates?)\b`,
].join('|'), 'i');

const HA_VOICE_REFUSAL = 'Locks, doors, the garage and the alarm stay off voice control. Use the Home view for those.';

/** True for a device voice shouldn't reach: a lock, the alarm, a garage door, a door or a gate. */
function haVoiceShy(st) {
  const id = String((st && st.entity_id) || '');
  if (/^(lock|alarm_control_panel)\./.test(id)) return true;
  if (!id.startsWith('cover.')) return false;
  const cls = st.attributes && st.attributes.device_class;
  return ['garage', 'door', 'gate'].includes(cls) || /garage|door|gate/.test(id);
}

function haVoiceName(st) {
  const n = st && st.attributes && st.attributes.friendly_name;
  return typeof n === 'string' ? n.trim().toLowerCase() : '';
}

/**
 * Whether these words may go to Assist. texts is every wording of the command
 * (what was said, and what the Assistant passed on), states the house's
 * states from GET /api/states. Returns { ok: true } or { refuse: message }.
 * A command that names a lock, an alarm or a garage door is refused, unless
 * the name sits inside a longer one that holds it, like "Front Door Light".
 */
function haVoiceCheck(texts, states) {
  const list = (Array.isArray(texts) ? texts : [texts]).map(t => String(t || '').trim()).filter(Boolean);
  if (!list.length) return { refuse: "I didn't hear a command for the house." };
  if (list.some(t => t.length > HA_VOICE_MAX)) return { refuse: 'That was too long for the house. Try a shorter command.' };
  if (list.some(t => HA_VOICE_REFUSED.test(t))) return { refuse: HA_VOICE_REFUSAL };
  const all = Array.isArray(states) ? states : [];
  const shy = all.filter(haVoiceShy).map(haVoiceName).filter(n => n.length >= 3);
  const others = all.filter(st => !haVoiceShy(st)).map(haVoiceName).filter(Boolean);
  for (const t of list) {
    const lower = ` ${t.toLowerCase()} `;
    const named = shy.filter(n => lower.includes(n));
    const longer = others.filter(o => lower.includes(o));
    if (named.some(n => !longer.some(o => o.length > n.length && o.includes(n)))) return { refuse: HA_VOICE_REFUSAL };
  }
  return { ok: true };
}

/**
 * Assist's answer cut down to what the panel needs: what to say, the kind of
 * answer (action_done, query_answer or error) and the ids it reports acting on.
 */
function haVoiceReply(out) {
  const r = out && out.response;
  const speech = r && r.speech && r.speech.plain && typeof r.speech.plain.speech === 'string'
    ? r.speech.plain.speech.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 400) : '';
  const kind = r && typeof r.response_type === 'string' ? r.response_type : 'unknown';
  const success = r && r.data && Array.isArray(r.data.success) ? r.data.success : [];
  const targets = success.map(t => t && t.id).filter(id => typeof id === 'string');
  return { speech, kind, targets };
}

/**
 * The ids Assist says it acted on that voice shouldn't reach. Any here means
 * such a device is still on Assist's exposed list.
 */
function haVoiceStrays(targets, states) {
  const shyIds = new Set((Array.isArray(states) ? states : []).filter(haVoiceShy).map(s => s.entity_id));
  return (targets || []).filter(id => shyIds.has(id) || /^(lock|alarm_control_panel)\./.test(id));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { HA_VOICE_MAX, HA_VOICE_REFUSED, HA_VOICE_REFUSAL, haVoiceShy, haVoiceCheck, haVoiceReply, haVoiceStrays };
}
