/**
 * Password boxes stay inside their own <form>.
 *
 * Run with:  npm test   (Node's built-in test runner, no deps)
 *
 * What it protects: Chromium's password manager treats every field that isn't
 * in a <form> as one page-wide form. With a saved login for the site, it filled
 * the user name into the nearest visible text box before the first password
 * box, which was the Assistant's input, so the wall panel showed a URL there
 * after every reload (2026-12-29). A password box in its own form keeps the
 * page-wide group free of password boxes, so nothing gets filled.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// Comments mention <form class="pw-scope"> too, so drop them before scanning.
const html = fs.readFileSync(path.join(__dirname, '..', 'family-hub.html'), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '');

/** Walks the markup's tags and reports each password input's open <form> depth. */
function passwordInputs(src) {
  const found = [];
  let formDepth = 0;
  const tagRe = /<\/?(form|input)\b[^>]*>/gi;
  let m;
  while ((m = tagRe.exec(src))) {
    const tag = m[0];
    if (/^<\/form/i.test(tag)) formDepth--;
    else if (/^<form/i.test(tag)) formDepth++;
    else if (/\btype\s*=\s*["']?password\b/i.test(tag)) {
      const id = (tag.match(/\bid\s*=\s*["']([^"']+)/) || [])[1] || '(no id)';
      found.push({ id, inForm: formDepth > 0 });
    }
  }
  return found;
}

test('the page has password boxes to check', () => {
  assert.ok(passwordInputs(html).length > 0);
});

test('every password box sits inside a <form>', () => {
  const loose = passwordInputs(html).filter(p => !p.inForm).map(p => p.id);
  assert.deepEqual(loose, [], `password inputs outside a <form>: ${loose.join(', ')}`);
});

test('scoping forms never submit (Enter would reload the page)', () => {
  const forms = html.match(/<form\b[^>]*class="[^"]*\bpw-scope\b[^"]*"[^>]*>/g) || [];
  assert.ok(forms.length > 0);
  for (const f of forms) assert.match(f, /onsubmit="return false"/);
});

test('the Assistant input opts out of autofill', () => {
  const tag = html.match(/<input\b[^>]*id="assistantInput"[^>]*>/s);
  assert.ok(tag, 'assistantInput not found');
  assert.match(tag[0], /autocomplete="off"/);
});
