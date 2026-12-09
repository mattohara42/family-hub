// Throwaway test for the Pi 3B+ wall panel: does panel background art make
// Panels + Comic stutter? Loads the real Hub in a same-origin iframe, then runs
// three modes in turn and measures frames inside the Hub's own window.
// Every mode swaps its images every 5 s, standing in for day/night and
// weather changes. Not part of the app; delete with the art PR.
const WARMUP_MS = 15000, MODE_MS = 40000, SWAP_MS = 5000;
const PANELS = {
  hero:     ['#heroCard'],
  weather:  ['#weatherCard'],
  calendar: ['.cal-card'],
  more:     ['#assistantCard', '#haCard', '#choreCard', '#countdownCard'],
  todo:     ['#todoCard'],
  shop:     ['#shopCard'],
  small:    ['#quoteCard', '#dadjokeCard', '#wotdCard', '#budgetCard'],
};
const MODES = [
  { name: 'No art', panels: [] },
  { name: 'Hero + weather (the next PR)', panels: ['hero', 'weather'] },
  { name: 'Every panel (worst case)', panels: Object.keys(PANELS) },
];
const out = document.getElementById('readout');
const frame = document.getElementById('hub');
const results = [];

localStorage.setItem('fh_appLayout', 'panels');
localStorage.setItem('fh_theme', 'comic');
// ?city=Town,State sets the weather location without typing (the panel's
// on-screen keyboard may not come up in a second browser)
const CITY = new URLSearchParams(location.search).get('city');
if (CITY) localStorage.setItem('fh_wlocations', JSON.stringify([CITY]));
frame.src = '/family-hub.html';

// ?review: no timing run; buttons switch day/night and the weather condition
// so every picture can be looked at with the real weather text on top.
const REVIEW = new URLSearchParams(location.search).has('review');

frame.addEventListener('load', () => {
  if (REVIEW) return showReview();
  out.textContent = 'Hub loaded. Settling for 15 seconds…';
  setTimeout(() => runMode(0), WARMUP_MS);
});

function showReview() {
  const win = frame.contentWindow;
  const conds = ['Clear', 'Clouds', 'Rain', 'Snow', 'Thunderstorm', 'Fog'];
  const btn = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.onclick = fn;
    return b;
  };
  out.innerHTML = '<div><b>Art review.</b> No weather? Add ?city=YourTown to this page's address.</div>';
  const row1 = document.createElement('div'), row2 = document.createElement('div');
  row1.append(btn('Day', () => win.applyAppMode('light')), ' ', btn('Night', () => win.applyAppMode('dark')));
  conds.forEach(c => row2.append(btn(c === 'Thunderstorm' ? 'Storm' : c, () => win.setPanelArtWeather(c)), ' '));
  row2.append(btn('Hide', () => { out.style.display = 'none'; }));
  out.append(row1, row2);
}

function setArt(doc, panels, variant) {
  Object.entries(PANELS).forEach(([key, sels]) => sels.forEach(sel => {
    const el = doc.querySelector(sel);
    if (!el) return;
    if (panels.includes(key)) {
      // important: #weatherCard's base rule sets its background with !important
      el.style.setProperty('background-image', `url(/tools/art-test/${key}-${variant}.webp)`, 'important');
      el.style.setProperty('background-size', 'cover', 'important');
      el.style.setProperty('background-position', 'center bottom', 'important');
    } else {
      el.style.removeProperty('background-image');
    }
  }));
}

function runMode(i) {
  if (i >= MODES.length) return show(true);
  const mode = MODES[i];
  const win = frame.contentWindow, doc = frame.contentDocument;
  let variant = 'a';
  setArt(doc, mode.panels, variant);
  const swap = setInterval(() => { variant = variant === 'a' ? 'b' : 'a'; setArt(doc, mode.panels, variant); }, SWAP_MS);
  const gaps = [];
  let last = 0;
  const start = win.performance.now();
  function tick(now) {
    if (last) gaps.push(now - last);
    last = now;
    if (now - start < MODE_MS) { win.requestAnimationFrame(tick); return; }
    clearInterval(swap);
    const secs = (now - start) / 1000;
    const heap = win.performance.memory ? Math.round(win.performance.memory.usedJSHeapSize / 1048576) : null;
    results.push({
      name: mode.name,
      fps: (gaps.length / secs).toFixed(1),
      long: gaps.filter(g => g > 50).length,
      worst: Math.round(Math.max(...gaps)),
      heap,
    });
    show(false, i + 1);
    runMode(i + 1);
  }
  show(false, i);
  win.requestAnimationFrame(tick);
}

function show(done, current) {
  const rows = results.map(r =>
    `<tr><td>${r.name}</td><td>${r.fps}</td><td>${r.long}</td><td>${r.worst} ms</td><td>${r.heap ?? '?'} MB</td></tr>`).join('');
  const status = done ? '<b>Done.</b> Please send a photo of this box.'
    : `Running ${current + 1} of ${MODES.length}: ${MODES[current]?.name ?? ''} (40 s)`;
  out.innerHTML = `<div>${status}</div>` +
    `<table><tr><th>Mode</th><th>FPS</th><th>Frames &gt; 50 ms</th><th>Worst</th><th>JS heap</th></tr>${rows}</table>` +
    (done ? '<button type="button" onclick="location.reload()">Run again</button>' : '');
}
