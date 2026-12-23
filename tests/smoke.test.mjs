// Smoke tests for the static pages (no build step). Runs with Node 18+ or Bun.
//
//   npm install && npx playwright install chromium
//   npm test                     (or: bun tests/smoke.test.mjs)
//   CHROME=/usr/bin/google-chrome THREE_DIR=/dir/with/three.min.js+GLTFLoader.js npm test   # offline
//
// Checks every language version of the ski and snowboard pages (no JS errors, every level,
// tabs, joint panel, time series, turn phases, experiments, predicted path, entry-fee calculator, carving angulation selector, boot flex selector (ski), mistake-flow drill button, no overflow at 390 px), the
// resort-skills page (every module, lesson and step, Prev/Next, illustration, completion,
// scenario quiz, language switch), the gym page (every move, snowboard home-plan buttons, follow-along player) and the landing pages.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['index.html', 'en.html', 'zh-tw.html', 'zh-cn.html'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const fails = [];
const check = (name, ok, msg = '') => { if (!ok) { fails.push(`${name}: ${msg}`); console.log('  FAIL', name, msg); } };

function serve() {
  const srv = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    try {
      const body = await readFile(join(ROOT, p));
      res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

async function openPage(b, url, { webgl = true } = {}) {
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = [];
  pg.on('pageerror', e => errs.push(String(e)));
  const td = process.env.THREE_DIR;
  if (td) {
    await pg.route('**/three.min.js', r => r.fulfill({ path: join(td, 'three.min.js') }));
    await pg.route('**/GLTFLoader.js', r => r.fulfill({ path: join(td, 'GLTFLoader.js') }));
  }
  await pg.goto(url);
  await pg.waitForTimeout(webgl ? 3500 : 400);
  const folds = await pg.evaluate(() => [...document.querySelectorAll('details.fold')].map(d => d.open));   // why-tab cards start folded; open them so later checks can click inside
  if (folds.some(Boolean)) errs.push('fold open at load');
  await pg.evaluate(() => document.querySelectorAll('details.fold').forEach(d => d.open = true));
  return { pg, errs };
}
const overflow = pg => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function pick(pg, lv) {
  await pg.evaluate(l => {
    const b = document.querySelector(`[data-l="${l}"]`), box = b.closest('[data-tierbox]');
    if (box) document.querySelector(`[data-tier="${box.dataset.tierbox}"]`).click();
    b.click();
  }, lv);
  await pg.waitForTimeout(250);
}

async function coachPage(b, url, name) {
  const { pg, errs } = await openPage(b, url);
  const levels = await pg.evaluate(() => [...new Set([...document.querySelectorAll('[data-l]')].map(b => b.dataset.l))]);
  for (const lv of levels) await pick(pg, lv);
  check(name + ' levels', !errs.length, errs.slice(0, 2).join('; '));
  // tabs: every pane opens, only one shows at a time
  const tabs = await pg.$$eval('[data-tab]', bs => bs.map(b => b.dataset.tab));
  check(name + ' tabs', tabs.join() === 'watch,why,learn,set', tabs.join());
  for (const t of tabs) {
    await pg.click(`[data-tab="${t}"]`);
    const vis = await pg.$$eval('[data-pane]', ps => ps.filter(p => !p.hidden).map(p => p.dataset.pane));
    check(`${name} tab ${t}`, vis.join() === t, vis.join());
  }
  await pg.click('[data-mode="detail"]');
  if (await pg.$('#liftCard')) {   // ski only: lift drill stages open their level
    await pg.click('[data-tab="learn"]'); await pg.click('#liftCard [data-lv="lift"]'); await pg.waitForTimeout(200);
    check(name + ' lift drill stages', await pg.evaluate(() => document.querySelector('[data-l].on')?.dataset.l) === 'lift', 'lift not selected');
  }
  await pick(pg, 'carve'); await pg.waitForTimeout(600);
  { // joint panel: every view shows numbers; tapping cycles the views and comes back
    const titles = [];
    for (let i = 0; i < 4; i++) {
      await pg.waitForTimeout(150);
      const t = await pg.$eval('#joints', e => e.textContent);
      titles.push(t.split('⟳')[0]);
      check(`${name} joint view ${i}`, (t.match(/-?\d+°/g) || []).length >= 2, t);
      await pg.click('#joints');
    }
    const n = new Set(titles).size;
    check(name + ' joint views cycle', n >= 2 && titles[n] === titles[0], titles.join(' | '));
  }
  await pg.click('[data-tab="why"]');
  const edge = async () => (await pg.innerText('#c4Tbl')).split('\n').filter(l => l.includes('Edge') && l.includes('°')).pop() || '';
  await pg.selectOption('#anguSel', '0'); await pg.waitForTimeout(900); const e0 = await edge();
  await pg.selectOption('#anguSel', '30'); await pg.waitForTimeout(900); const e30 = await edge();
  check(name + ' angulation', e0 && e30 && e0 !== e30, `${e0} vs ${e30}`);
  await pg.selectOption('#anguSel', '');
  if (await pg.$('#eflOut')) {   // ski only: edge force line is green for the model carve and not green at 0° angulation
    const col = async () => { await pg.waitForTimeout(800); const seen = new Set(); for (let i = 0; i < 24; i++) { await pg.waitForTimeout(200); seen.add([...(await pg.innerText('#eflOut'))].find(c => '🟢🟡🔴'.includes(c)) || ''); } return [...seen].join(''); };
    await pg.selectOption('#anguSel', ''); const cDef = await col();
    await pg.selectOption('#anguSel', '0'); const c0 = await col();
    check(name + ' edge force line', cDef.includes('🟢') && !cDef.includes('🔴') && !c0.includes('🟢'), `default ${cDef} / 0° ${c0}`);
    await pg.selectOption('#anguSel', '');
  }
  if (await pg.$('#flexSel')) {   // ski only: boot flex changes the ankle angle
    const ank = async () => +((await pg.innerText('#flexOut')).match(/(-?\d+)°/) || [])[1];
    await pg.selectOption('#flexSel', ''); await pg.waitForTimeout(900); const a0 = await ank();
    await pg.selectOption('#flexSel', 'stiff'); await pg.waitForTimeout(900); const aS = await ank();
    await pg.selectOption('#flexSel', 'soft'); await pg.waitForTimeout(900); const aF = await ank();
    check(name + ' boot flex', aS < a0 && a0 < aF, `ankle flex stiff ${aS}° / default ${a0}° / soft ${aF}°`);
    console.log(`  ankle flex: stiff ${aS}° default ${a0}° soft ${aF}°`);
    await pg.selectOption('#flexSel', '');
  }
  if (await pg.$('[data-cue]')) {   // ski only: cue breakdown buttons open the level and stance
    await pg.click('[data-cue-st="back"]'); await pg.waitForTimeout(300);
    const st = await pg.evaluate(() => [document.querySelector('[data-l].on')?.dataset.l, document.querySelector('[data-st].on')?.dataset.st]);
    check(name + ' cue buttons', st[0] === 'trav' && st[1] === 'back', st.join());
    await pg.click('[data-tab="watch"]'); await pg.click('[data-st="ok"]'); await pick(pg, 'carve'); await pg.click('[data-tab="why"]');
  }
  if (await pg.$('[data-geo]')) {   // ski only: three-joint card opens the back-seat comparison; joint panel shows less ankle flex
    await pg.click('[data-geo]'); await pg.waitForTimeout(400);
    const on = await pg.evaluate(() => [document.body.classList.contains('cmp'), document.querySelector('[data-st].on')?.dataset.st]);
    check(name + ' three-joint compare', on[0] && on[1] === 'back', on.join());
    await pg.click('#cmpBtn'); await pg.click('[data-tab="watch"]'); await pg.click('[data-st="ok"]'); await pick(pg, 'carve'); await pg.click('[data-tab="why"]');
  }
  if (await pg.$('#shortCard')) {   // ski only: short-turn card: tighter turn needs more steering, a wide slow one none, a silly one warns
    const at = async (v, r) => { for (const [id, x] of [['#shV', v], ['#shR', r]]) { await pg.fill(id, String(x)); await pg.dispatchEvent(id, 'input'); } return pg.$eval('#shMsg', e => e.dataset.k); };
    const k = [await at(22, 5), await at(12, 12), await at(45, 4)];
    check(name + ' short-turn theory', k.join() === 'steer,carve,fast', k.join());
    await pg.click('[data-shgo="mist"]'); await pg.waitForTimeout(200);
    const n = await pg.$$eval('#stgBody .stgRow', r => r.length);
    check(name + ' short-turn mistakes', n === 8, n + ' rows'); await pg.click('[data-tab="why"]');
  }
  if (await pg.$('#stgCard')) {   // ski only: stage-by-stage mistakes card: every stage renders rows, and a 3D button opens the comparison
    await pg.click('[data-tab="learn"]');
    const ids = await pg.$$eval('[data-stg]', bs => bs.map(b => b.dataset.stg));
    const counts = [];
    for (const id of ids){ await pg.click('[data-stg="' + id + '"]'); counts.push(await pg.$$eval('#stgBody .stgRow', r => r.length)); }
    await pg.click('[data-stg="s4"]'); await pg.click('[data-sgo="2"]'); await pg.waitForTimeout(400);
    const st = await pg.evaluate(() => [document.body.classList.contains('cmp'), document.querySelector('[data-st].on')?.dataset.st]);
    check(name + ' stage mistakes', ids.length === 9 && counts.every(n => n >= 3) && st[0] && st[1] === 'split', ids.length + '|' + counts.join() + '|' + st.join());
    await pg.click('#cmpBtn'); await pg.click('[data-tab="watch"]'); await pg.click('[data-st="ok"]'); await pick(pg, 'carve'); await pg.click('[data-tab="why"]');
  }
  if (await pg.$('[data-hipv]')) {   // ski only: hip rotation overlay turns on and writes its line into the HUD
    await pg.click('[data-hipv]'); await pg.waitForTimeout(1500);
    const st = await pg.evaluate(() => [!!document.querySelector('[data-t="hip"].on'), [...document.querySelectorAll('#hud span')].some(x => x.style.color === 'rgb(255, 159, 28)' && /\d+°|\S/.test(x.textContent))]);
    check(name + ' hip rotation overlay', st[0] && st[1], st.join());
    await pg.evaluate(() => ['hip', 'com', 'force', 'efl'].forEach(k => document.querySelector('[data-t="' + k + '"]').click())); await pg.click('[data-tab="why"]');
  }
  if (await pg.$('[data-mv]')) {   // what-actually-moves card opens the upper-body-twist comparison
    await pg.click('[data-mv]'); await pg.waitForTimeout(400);
    const on = await pg.evaluate(() => [document.body.classList.contains('cmp'), document.querySelector('[data-st].on')?.dataset.st]);
    check(name + ' what moves card', on[0] && on[1] === 'rot', on.join());
    await pg.click('#cmpBtn'); await pg.click('[data-tab="watch"]'); await pg.click('[data-st="ok"]'); await pick(pg, 'carve'); await pg.click('[data-tab="why"]');
  }
  if (await pg.$('[data-par]')) {   // ski only: non-parallel card opens each variant in compare; the stance button stays lit and the sub-toggle switches variant
    await pg.click('[data-par="stemP"]'); await pg.waitForTimeout(400);
    const on = await pg.evaluate(() => [document.body.classList.contains('cmp'), document.querySelector('[data-st].on')?.dataset.st, document.querySelector('[data-sub].on')?.dataset.sub]);
    await pg.click('[data-tab="watch"]'); await pg.click('[data-sub="split"]'); await pg.waitForTimeout(300);
    const sub = await pg.evaluate(() => document.querySelector('[data-sub].on')?.dataset.sub);
    check(name + ' non-parallel skis', on[0] && on[1] === 'split' && on[2] === 'stemP' && sub === 'split', on.join() + '|' + sub);
    await pg.click('#cmpBtn'); await pg.click('[data-st="ok"]'); await pick(pg, 'carve'); await pg.click('[data-tab="why"]');
  }
  if (await pg.$('#feeTbl')) {   // ski only: entry-fee calculator goes up a tier as lean grows
    const tierAt = async lean => { await pg.fill('#feeL', String(lean)); await pg.dispatchEvent('#feeL', 'input'); return (await pg.$eval('#feeTbl a', a => a.getAttribute('href'))) + '|' + (await pg.innerText('#feeTbl')); };
    const t20 = await tierAt(20), t60 = await tierAt(60);
    check(name + ' entry fee', t20.includes('#ski_sl_squat') && t60.includes('#bss') && t20 !== t60, `${t20.slice(0, 80)} / ${t60.slice(0, 80)}`);
  }
  if (await pg.$('#phaseTbl')) {   // science layer: phases, experiments, predicted path, time series
    check(name + ' turn phases', (await pg.$$('#phaseTbl tr')).length === 3, await pg.innerText('#phaseTbl'));
    await pg.click('[data-xp="exp2:1"]');
    await pg.fill('#exp2S', '20'); await pg.dispatchEvent('#exp2S', 'input'); const lo = await pg.innerText('#exp2R');
    await pg.fill('#exp2S', '90'); await pg.dispatchEvent('#exp2S', 'input'); const hi = await pg.innerText('#exp2R');
    check(name + ' experiment', lo.includes('🟢') && hi.includes('🔴'), `${lo} / ${hi}`);
    await pg.click('[data-tab="watch"]'); await pg.waitForTimeout(300);
    check(name + ' predicted path', /\d/.test(await pg.innerText('#predInfo')), 'no prediction text');
    const tsEl = await pg.$('#tsChart'); await tsEl.scrollIntoViewIfNeeded(); await pg.waitForTimeout(200);
    const box = await tsEl.boundingBox();
    await pg.mouse.click(box.x + box.width*.75, box.y + box.height*.5); await pg.waitForTimeout(200);
    const sv = await pg.$eval('#scrub', e => +e.value);
    check(name + ' time-series click', sv > 600 && sv < 900, 'scrub ' + sv);
  }
  await pg.click('[data-tab="watch"]');
  const st = await pg.evaluate(() => [...document.querySelectorAll('[data-st]')].map(b => b.dataset.st).find(k => k !== 'ok'));
  await pg.click(`[data-st="${st}"]`); await pg.waitForTimeout(300);
  const fx = pg.locator('[data-fix]').first(), target = await fx.getAttribute('data-fix');
  await fx.click(); await pg.waitForTimeout(400);
  const on = await pg.evaluate(() => document.querySelector('[data-l].on')?.dataset.l);
  check(name + ' mistake flow', on === target, `${on} != ${target}`);
  const ov = await overflow(pg); check(name + ' overflow', ov <= 1, `${ov}px wider than the screen`);
  check(name + ' js errors', !errs.length, errs.slice(0, 2).join('; '));
  await pg.close();
}

async function resortPage(b, url, name) {
  const { pg, errs } = await openPage(b, url, { webgl: false });
  const mods = await pg.$$eval('[data-mod]', bs => bs.map(b => b.dataset.mod));
  check(name + ' modules', mods.length === 5, `${mods.length} modules`);
  for (const m of mods) {
    await pg.click(`[data-mod="${m}"]`);
    const lessons = await pg.$$eval('[data-les]', bs => bs.map(b => b.dataset.les));
    check(`${name} ${m} lessons`, lessons.length > 0, 'no lessons');
    for (const l of lessons) {
      await pg.click(`[data-les="${l}"]`);
      const n = await pg.$$eval('#dots span', s => s.length);
      const first = await pg.innerText('#stepTitle');
      const titles = new Set([first]);
      for (let i = 1; i < n; i++) { await pg.click('#next'); titles.add(await pg.innerText('#stepTitle')); }
      check(`${name} ${l} next`, titles.size === n, `${titles.size} distinct titles for ${n} steps`);
      await pg.waitForTimeout(150);
      check(`${name} ${l} illustration`, (await pg.$eval('#scene', s => s.childElementCount)) > 0, 'empty scene');
      for (let i = 1; i < n; i++) await pg.click('#prev');
      check(`${name} ${l} prev`, (await pg.innerText('#stepTitle')) === first, 'did not return to step 1');
      const lists = await pg.evaluate(() => ['okList', 'badList'].map(id => document.getElementById(id).children.length));
      check(`${name} ${l} content`, lists.every(x => x > 0) && (await pg.innerText('#why')).length > 0, 'missing correct/mistake/why');
      const done = await pg.$$eval('#dots span.done', s => s.length);
      check(`${name} ${l} completion`, done === n, `${done}/${n} marked done`);
    }
  }
  const answers = await pg.$$eval('[data-q]', bs => bs.length);
  check(name + ' quiz', answers >= 3, 'quiz missing');
  if (answers) { await pg.click('[data-q="1"]'); check(name + ' quiz feedback', (await pg.$('[data-q="1"].right')) !== null, 'answer 2 should be marked right'); }
  const ov = await overflow(pg); check(name + ' overflow', ov <= 1, `${ov}px wider than the screen`);
  // the language menu lists every language in its own script, so leave it out
  const txt = await pg.evaluate(() => { const c = document.body.cloneNode(true); c.querySelector('#langSel')?.remove(); c.querySelectorAll('script,style').forEach(e => e.remove()); return c.textContent; });
  check(name + ' no Japanese kana', !/[぀-ヿ]/.test(txt), 'kana found');
  if (name.endsWith('en.html')) {
    const left = txt.match(/[^\n]*[一-鿿][^\n]*/);
    check(name + ' english only', !left, 'Chinese left: ' + (left || [''])[0].slice(0, 60));
  }
  check(name + ' local-rules note', /staff|工作人員|工作人员/.test(txt), 'missing');
  check(name + ' js errors', !errs.length, errs.slice(0, 2).join('; '));
  await pg.close();
}

const srv = await serve();
const base = `http://127.0.0.1:${srv.address().port}/`;
const b = await chromium.launch({
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
});
try {
  for (const l of LANGS) { console.log('checking resort', l); await resortPage(b, base + `resort/${l}`, `resort/${l}`); }
  {
    const { pg } = await openPage(b, base + 'resort/en.html', { webgl: false });
    await pg.selectOption('#langSel', 'zh-tw.html');
    await pg.waitForURL(/zh-tw\.html$/);
    const h1 = await pg.innerText('h1');
    check('resort language switch', h1.includes('雪場實用技能'), h1);
    await pg.close();
  }
  for (const l of LANGS) {
    const name = `wax/${l}`; console.log('checking', name);
    const { pg, errs } = await openPage(b, base + name, { webgl: false });
    for (const g of ['sb', 'ski']) {
      await pg.click(`[data-g="${g}"]`);
      for (const f of await pg.$$eval('[data-flow]', bs => bs.map(x => x.dataset.flow))) {
        await pg.click(`[data-flow="${f}"]`);
        const n = await pg.$$eval('#dots span', x => x.length), seen = new Set();
        for (let i = 0; i < n; i++) {
          seen.add(await pg.innerText('#stepTitle'));
          const full = await pg.evaluate(() => ['okList', 'badList', 'why', 'chk', 'scene'].every(id => document.getElementById(id).textContent.trim()));
          check(`${name} ${f} ${i + 1}`, full, 'empty section');
          if (i < n - 1) await pg.click('#next');
        }
        check(`${name} ${g} ${f} steps`, seen.size === n && await pg.isDisabled('#next'), `${seen.size}/${n}`);
      }
    }
    const ov = await overflow(pg); check(name + ' overflow', ov <= 1, ov + 'px');
    const txt = await pg.evaluate(() => { const c = document.body.cloneNode(true); c.querySelector('#langSel')?.remove(); c.querySelectorAll('script,style').forEach(e => e.remove()); return c.textContent; });
    check(name + ' no kana', !/[\u3041-\u3096\u30a1-\u30fa]/.test(txt), 'kana found');
    if (l === 'en.html') check(name + ' english only', !/[一-鿿]/.test(txt), (txt.match(/.*[一-鿿].*/) || [''])[0].slice(0, 60));
    check(name + ' js errors', !errs.length, errs.slice(0, 2).join('; ')); await pg.close();
  }
  for (const d of ['ski', 'snowboard']) for (const l of LANGS) { console.log('checking', d, l); await coachPage(b, base + `${d}/${l}`, `${d}/${l}`); }
  console.log('checking gym');
  const { pg, errs } = await openPage(b, base + 'gym/index.html');
  for (const t of await pg.$$eval('[data-c]', bs => bs.map(b => b.dataset.c))) {
    await pg.click(`[data-c="${t}"]`); await pg.waitForTimeout(200);
    for (const m of await pg.$$eval('[data-m]', bs => bs.map(b => b.dataset.m))) { await pg.click(`[data-m="${m}"]`); await pg.waitForTimeout(120); }
  }
  for (const id of await pg.$$eval('[data-go]', bs => bs.map(b => b.dataset.go))) {   // snowboard home plan buttons open their move
    const ok = await pg.evaluate(id => { document.querySelector(`[data-go="${id}"]`).click(); return !!document.querySelector(`[data-m="${id}"].on`); }, id);
    check('gym plan button ' + id, ok, 'move not selected');
  }
  { // band version changes the plan
    await pg.selectOption('#cSport', 'ski'); await pg.selectOption('#cWeek', '3'); await pg.selectOption('#cGear', 'band');
    const e1 = await pg.innerText('#cEst'); await pg.click('#cGo'); await pg.waitForTimeout(200);
    const names = []; for (let i = 0; i < 6; i++) { names.push(await pg.innerText('#cName')); await pg.click('#cC'); await pg.waitForTimeout(100); }
    await pg.click('#cExit'); await pg.selectOption('#cGear', 'none');
    check('gym coach band plan', /\d/.test(e1) && names.some(n => n.includes('彈力帶')), names.join(' | '));
  }
  for (const sport of ['ski', 'sb']) { // follow-along mode: get-ready -> start now -> counter -> done -> next get-ready -> exit
    await pg.selectOption('#cSport', sport); await pg.selectOption('#cWeek', '3'); await pg.selectOption('#cRounds', '1');
    check(`gym coach ${sport} estimate`, /\d+/.test(await pg.innerText('#cEst')), await pg.innerText('#cEst'));
    await pg.click('#cGo'); await pg.waitForTimeout(300);
    const prep = await pg.innerText('#cName');
    await pg.click('#cB'); await pg.waitForTimeout(300);
    const cnt = await pg.innerText('#cCount'), btns = await pg.$$eval('#coach .cBtns button', bs => bs.map(b => b.textContent).join('|'));
    await pg.click('#cB'); const paused = await pg.$eval('#coach', e => e.classList.contains('paused')); await pg.click('#cB');
    await pg.click('#cC'); await pg.waitForTimeout(200);
    const next = await pg.innerText('#cName');
    check(`gym coach ${sport} player`, !(await pg.$eval('#coach', e => e.hidden)) && /^0 \/ \d+$/.test(cnt) && paused && next !== prep && next.length > 2, `${prep} / ${cnt} / ${btns} / ${next}`);
    await pg.click('#cExit');
    check(`gym coach ${sport} exit`, await pg.$eval('#coach', e => e.hidden), 'still visible');
  }
  check('gym js errors', !errs.length, errs.slice(0, 2).join('; '));
  { const g2 = await openPage(b, base + 'gym/index.html#bss');
    check('gym hash opens move', await g2.pg.evaluate(() => document.querySelector('[data-m].on')?.dataset.m) === 'bss', 'gym/#bss');
    await g2.pg.close(); }
  check('gym overflow', (await overflow(pg)) <= 1);
  await pg.close();
  for (const l of LANGS) {
    console.log('checking landing', l);
    const { pg, errs } = await openPage(b, base + l, { webgl: false });
    check(l + ' landing', !errs.length, errs.slice(0, 2).join('; '));
    const href = await pg.getAttribute('a[href^="resort/"]', 'href');
    check(l + ' landing resort link', href === `resort/${l}`, String(href));
    await pg.close();
  }
} finally {
  await b.close();
  srv.close();
}
console.log('\n' + (fails.length ? `${fails.length} FAILED:\n` + fails.join('\n') : 'ALL PASSED'));
process.exit(fails.length ? 1 : 0);
