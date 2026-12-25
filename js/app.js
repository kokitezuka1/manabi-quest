'use strict';
// ===== 画面 =====

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (a, b) => Math.max(0, Math.min(100, (a / b) * 100)) + '%';
const APP_TITLE = '学びクエスト';

let current = { name: 'home', params: {} };
let timerHandle = null, wakeLock = null;
const SCREENS = {};

function go(name, params = {}) {
  leaveTimer();
  current = { name, params };
  render();
  window.scrollTo(0, 0);
}

function render() {
  ensureDaily();
  const full = ['onboard', 'timer', 'result', 'setup', 'quiz', 'evcards', 'evfinal', 'year'].includes(current.name);
  document.body.classList.toggle('fullmode', full);
  renderTopbar();
  renderNav();
  const el = $('#screen');
  el.innerHTML = '';
  el.className = 'screen-' + current.name;
  const shown = current, ret = SCREENS[current.name](el, current.params);
  // 演出の途中で別の画面に移ったときは、残った演出のエラーは気にしない
  if (ret && ret.catch) ret.catch(e => { if (current === shown) throw e; });
}

// ---------- 部品 ----------
function icon(name, cls = '') {
  return `<svg class="gi ${cls}" viewBox="0 0 512 512" aria-hidden="true"><path d="${ICONS[name] || ''}"/></svg>`;
}
function avatar(id, { size = 72, lv } = {}) {
  const c = CHAR_BY_ID[id];
  const level = lv ?? charLevel(id);
  const st = charStage(level);
  return `<div class="avatar st${st} r${c.r}" style="--el:${ELEMENTS[c.el].color};--sz:${size}px">
    ${icon(charIcon(id, level))}${st >= 2 ? '<span class="crown"><i class="i i-crown"></i></span>' : ''}</div>`;
}
function rarityTag(r) { return `<span class="rank r${r}">${RARITY[r].label}</span>`; }
// 限界突破の回数（◆が突破した回数）
function lbTag(lb) { return `<span class="lb">${'◆'.repeat(lb)}${'◇'.repeat(LIMIT_BREAK.max - lb)}</span>`; }
function elTag(el) { const e = ELEMENTS[el]; return `<span class="eltag" style="background:${e.color}">${e.icon}${e.name}</span>`; }
function subjChip(id) { const s = SUBJECT_BY_ID[id]; return `<span class="chip" style="background:${s.color}">${s.icon} ${s.name}</span>`; }

function renderTopbar() {
  const tb = $('#topbar');
  const p = S.player;
  if (!p || document.body.classList.contains('fullmode')) { tb.innerHTML = ''; return; }
  tb.innerHTML = `<div class="tb">
    <button class="tb-me" id="tb-me">${avatar(S.partner, { size: 40 })}
      <div class="tb-info"><div class="tb-name">${esc(p.name)} <span class="lv">Lv.${p.level}</span></div>
      <div class="bar xp"><i style="width:${pct(p.xp, xpNeed(p.level))}"></i></div></div></button>
    <div class="tb-cur">
      <span class="pill" title="スター"><i class="i i-star"></i><b>${p.stars}</b></span>
      <span class="pill" title="ガチャチケット"><i class="i i-ticket"></i><b>${p.tickets}</b></span>
      <span class="pill fire" title="連続日数"><i class="i i-flame"></i><b>${currentStreak()}</b></span>
    </div>
    <button class="icon-btn" id="gear" aria-label="設定">${icon('cog')}</button>
  </div>`;
  $('#gear').onclick = () => { Sound.tap(); openSettings(); };
  $('#tb-me').onclick = () => { Sound.tap(); go('zukan'); };
}

function renderNav() {
  const nav = $('#nav');
  if (!S.player || document.body.classList.contains('fullmode')) { nav.innerHTML = ''; return; }
  const items = [
    ['home', 'castle', 'ホーム', claimableCount()],
    ['adventure', 'treasure-map', '冒険', 0],
    ['gacha', 'open-treasure-chest', 'ガチャ', S.player.tickets > 0 || S.player.stars >= GACHA.cost1 || contractCount() > 0 ? '!' : 0],
    ['zukan', 'battle-gear', '仲間', 0],
    ['records', 'scroll-unfurled', '記録', 0],
  ];
  if (typeof SW !== 'undefined' && SW.active()) items.push(['event', 'laurel-crown', 'イベント', swNavBadge()]);
  nav.innerHTML = items.map(([id, ic, label, badge]) =>
    `<button class="nav-btn ${current.name === id ? 'on' : ''}" data-go="${id}">
      <span class="nav-ic">${icon(ic)}</span><span>${label}</span>${badge ? `<i class="badge">${badge}</i>` : ''}</button>`).join('');
  $$('.nav-btn', nav).forEach(b => b.onclick = () => { Sound.tap(); go(b.dataset.go); });
}

// ---------- モーダル ----------
function openModal(html, { cls = '', dismiss = false } = {}) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${cls}">${html}</div>`;
  $('#modal-root').appendChild(back);
  let resolve;
  const done = new Promise(r => resolve = r);
  const close = v => {
    if (back.classList.contains('out')) return;
    back.classList.add('out');
    setTimeout(() => back.remove(), 200);
    resolve(v);
  };
  back.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (b) { Sound.tap(); close(b.dataset.v); }
    else if (dismiss && e.target === back) close(null);
  });
  return { el: back.querySelector('.modal'), close, done };
}
const modal = (html, opts) => openModal(html, opts).done;

async function runEvents(events) {
  for (const ev of events) {
    if (ev.type === 'login') {
      Sound.coin();
      await modal(`<div class="m-emo fire">${icon('flame')}</div>
        <h2>${ev.streak >= 2 ? `連続${ev.streak}日目！` : '今日も勉強おつかれさま！'}</h2>
        <p>${ev.streak >= 2 ? '毎日続けていてえらい！' : '毎日続けるとボーナスが増えていくぞ'}</p>
        <div class="rw-big"><i class="i i-star"></i>+${ev.stars}${ev.tickets ? ` <i class="i i-ticket"></i>+${ev.tickets}` : ''}</div>
        ${(nx => nx.left <= 10 ? `<p class="small">あと${nx.left}日で <b>${CONTRACTS[nx.kind].name}</b></p>` : '')(nextStreakContract(ev.streak))}
        <button class="btn gold wide" data-v="ok">受け取る</button>`);
    } else if (ev.type === 'streakgift') {
      Sound.levelup(); FX.confetti(140);
      await modal(`<div class="m-emo fire">${icon('flame')}</div>
        <h2>連続記録の特別な契約書</h2>
        <p><b>${ev.streak}日</b>続けたごほうび。よく続けたね</p>
        ${contractGotHtml(ev.contracts)}
        <button class="btn gold wide" data-v="ok">受け取る</button>`, { cls: 'shine' });
    } else if (ev.type === 'target') {
      Sound.levelup(); FX.confetti(140);
      await modal(`<div class="m-emo gold">${icon('laurel-crown')}</div>
        <h2>今日の目標時間を達成！</h2>
        <p>おうちの人と決めた<b>${fmtMin(ev.target)}</b>をクリアした！</p>
        <div class="rw-big"><i class="i i-star"></i>+${ev.stars}</div>
        <button class="btn gold wide" data-v="ok">やったー！</button>`, { cls: 'shine' });
    } else if (ev.type === 'levelup') {
      Sound.levelup(); FX.confetti(140);
      await modal(`<div class="lvup">レベルアップ</div>
        <div class="lv-big">Lv.${ev.from} → <b>Lv.${ev.to}</b></div>
        ${ev.newTitle ? `<div class="new-title">称号<br>「${ev.newTitle}」を獲得！</div>` : ''}
        <div class="rw-big"><i class="i i-star"></i>+${ev.stars}${ev.tickets ? ` <i class="i i-ticket"></i>+${ev.tickets}` : ''}</div>
        <button class="btn gold wide" data-v="ok">やったー！</button>`, { cls: 'shine' });
    } else if (ev.type === 'charlv') {
      const evolving = charStage(ev.to) > charStage(ev.from);
      const showLv = evolving ? ev.from : ev.to;
      Sound.levelup();
      await modal(`<div class="m-av bounce">${avatar(ev.id, { size: 110, lv: showLv })}</div>
        <h2>${charName(ev.id, showLv)}がレベルアップ！</h2>
        <div class="lv-big">Lv.${ev.from} → <b>Lv.${ev.to}</b></div>
        <p>強さが上がった！ ${charPower(ev.id)}</p>
        <button class="btn gold wide" data-v="ok">OK</button>`);
    } else if (ev.type === 'evolve') {
      const m = openModal(`<p class="evo-msg" id="evo-msg">おや…？ ${charName(ev.id, ev.fromLv)}の様子が…！</p>
        <div class="evo-box"><div id="evo-av" class="evo-flash">${avatar(ev.id, { size: 130, lv: ev.fromLv })}</div></div>
        <button class="btn gold wide hidden" data-v="ok" id="evo-ok">すごい！</button>`, { cls: 'evo' });
      Sound.evolve();
      await sleep(1900);
      $('#evo-av', m.el).className = 'pop';
      $('#evo-av', m.el).innerHTML = avatar(ev.id, { size: 150, lv: ev.toLv });
      $('#evo-msg', m.el).innerHTML = `<b>${charName(ev.id, ev.toLv)}</b>に進化した！`;
      $('#evo-ok', m.el).classList.remove('hidden');
      FX.confetti(160); FX.burstAt($('#evo-av', m.el), 60, true);
      await m.done;
    } else if (ev.type === 'streakfix') {
      Sound.levelup(); FX.confetti(120);
      await modal(`<div class="m-emo fire">${icon('flame')}</div>
        <h2>連続記録がつながった！</h2>
        <p>入れ忘れた日が認められて、<b>連続${ev.streak}日</b>になったよ</p>
        ${ev.tickets ? `<div class="rw-big"><i class="i i-ticket"></i>+${ev.tickets}</div>` : ''}
        <button class="btn gold wide" data-v="ok">やったー！</button>`, { cls: 'shine' });
    } else if (ev.type === 'clear') {
      Sound.win(); FX.confetti(100);
      const nw = ev.newWorld;
      await modal(`<div class="m-emo gold">${icon('trophy')}</div><h2>ステージクリア！</h2>
        <div class="defeated">${ev.clears.map(i => { const s = stageInfo(i); return `<span>${icon(s.enemy.e)}<small>${s.enemy.n}</small></span>`; }).join('')}</div>
        <p>を倒した！</p>
        <div class="rw-big"><i class="i i-star"></i>+${ev.stars}${ev.tickets ? ` <i class="i i-ticket"></i>+${ev.tickets}` : ''}</div>
        ${ev.contracts && ev.contracts.length ? contractGotHtml(ev.contracts) : ''}
        ${nw ? `<div class="new-world" style="--b1:${nw.region.bg[0]};--b2:${nw.region.bg[1]}">新しい地域へ出発！<br>
          <b>${nw.region.flag} ${nw.region.name}</b>${nw.loop ? `<br><small>伝説モード ループ${nw.loop + 1}</small>` : ''}</div>` : ''}
        <button class="btn gold wide" data-v="ok">次の街へ </button>`, { cls: 'shine' });
      Sound.levelup();
      await cityModal(ev.arrive, { arrive: true });
    }
  }
  renderTopbar(); renderNav();
}

function contractGotHtml(kinds) {
  return `<div class="contract-got">${kinds.map(k => `<span class="ct ${k}"><i class="i i-scroll"></i> ${CONTRACTS[k].name}</span>`).join('')}<small>ガチャ画面で使えるよ</small></div>`;
}

// ---------- 講座チェック ----------
function courseLabel(id) { const c = COURSE_BY_ID[id]; return c ? `${GROUP_BY_ID[c.group].short} ${c.name} ${c.desc}` : '講座'; }
// まだ受けていない、いちばん前の講座
function nextCourse(log = courseLog()) { return COURSES.find(c => !log[c.id] || !(log[c.id].ok + log[c.id].pending)); }
SCREENS.courses = (el, params) => {
  const log = courseLog(), nx = nextCourse(log);
  const gid = params.g || (nx ? nx.group : COURSE_GROUPS[0].id);
  const list = COURSES.filter(c => c.group === gid);
  el.innerHTML = `<h2 class="page-title">講座チェック</h2>
    <p class="small muted">受けた講座をタップしてチェック → おうちの人が確認したら<i class="i i-star"></i>がもらえるよ。何回でもチェックできる</p>
    <div class="course-tabs">${COURSE_GROUPS.map(g => {
      const n = COURSES.filter(c => c.group === g.id), d = n.filter(c => log[c.id] && log[c.id].ok).length;
      return `<button class="${g.id === gid ? 'on' : ''}" data-g="${g.id}">${esc(g.short)}<small>${d}/${n.length}</small></button>`;
    }).join('')}</div>
    <div class="course-list">${list.map(c => {
      const l = log[c.id] || { ok: 0, pending: 0 };
      const st = l.pending ? 'wait' : l.ok ? 'done' : '';
      return `<button class="course ${st} ${nx && nx.id === c.id ? 'next' : ''}" data-c="${c.id}">
        <span class="cbox">${l.pending ? '<i class="i i-wait"></i>' : l.ok ? '<i class="i i-check"></i>' : ''}</span>
        <span class="cinfo"><b>${esc(c.name)}</b><span>${esc(c.desc)}</span>
          <small>${c.page ? esc(c.page) + '・' : ''}${c.min ? fmtMin(c.min) + '・' : ''}<i class="i i-star"></i>${courseStarsFor(c.id)}${l.ok > 1 ? `・${l.ok}回` : ''}${l.pending ? '・確認待ち' : ''}</small></span>
        ${nx && nx.id === c.id ? '<em class="tag">次はこれ</em>' : ''}</button>`;
    }).join('')}</div>`;
  $$('.course-tabs button', el).forEach(b => b.onclick = () => { Sound.tap(); go('courses', { g: b.dataset.g }); });
  $$('.course', el).forEach(b => b.onclick = () => { Sound.tap(); checkCourse(b.dataset.c); });
};
async function checkCourse(id) {
  const c = COURSE_BY_ID[id], l = courseLog()[id];
  const m = openModal(`<h2>この講座を受けた？</h2>
    <p class="course-title"><small>${esc(GROUP_BY_ID[c.group].short)}</small><b>${esc(c.name)}</b>${esc(c.desc)}${c.page ? `<small>${esc(c.page)}</small>` : ''}</p>
    ${l && l.ok ? `<p class="small">前にも${l.ok}回受けているよ。もう一度受けたならチェックしてね</p>` : ''}
    <label class="lbl">いつ受けた？</label>
    <select id="cday" class="input">${lateDayOptions()}</select>
    <label class="lbl">かかった時間</label>
    <div class="min-row"><input id="cmin" class="input" type="number" inputmode="numeric" min="1" max="${COURSE_MAX_MIN}" value="${c.min || ''}" placeholder="分"><span>分</span></div>
    <p class="small err" id="cerr"></p>
    <p class="small">おうちの人が確認すると <b><i class="i i-star"></i>${courseStarsFor(id)}</b> もらえるよ</p>
    <div class="m-btns"><button class="btn ghost" data-v="">やめる</button><button class="btn gold" id="cgo"><i class="i i-check"></i> チェックして申請</button></div>`, { dismiss: true });
  const inp = $('#cmin', m.el);
  if (!c.min) inp.focus();
  $('#cgo', m.el).onclick = () => {
    const v = Math.round(+inp.value);
    if (!(v >= 1 && v <= COURSE_MAX_MIN)) { $('#cerr', m.el).textContent = `1〜${COURSE_MAX_MIN}分で入力してね`; inp.focus(); return; }
    const day = $('#cday', m.el).value;
    if (day !== today()) {   // 前の日に受けた講座は、入れ忘れとして申請する
      m.close('ok');
      sendLate({ date: day, subject: c.subject, minutes: v, course: id });
      return;
    }
    if (S.active) { $('#cerr', m.el).textContent = 'タイマーで勉強中だよ。終わってからチェックしてね'; return; }
    m.close('ok');
    Sound.levelup();
    const r = finishSession(c.subject, v, v, false, id);
    go('result', r);
  };
}

// ---------- 入れ忘れ ----------
function lateDayOptions(sel = today()) {
  return Array.from({ length: LATE_DAYS + 1 }, (_, i) => {
    const k = dayOffset(today(), -i), [, m, d] = k.split('-').map(Number);
    const label = i === 0 ? '今日' : i === 1 ? '昨日' : `${i}日前`;
    return `<option value="${k}" ${k === sel ? 'selected' : ''}>${label}（${m}/${d}）</option>`;
  }).join('');
}
async function sendLate(opts) {
  const s = addLateSession(opts);
  if (!s) return;
  Sound.coin();
  await modal(`<div class="m-emo gold"></div><h2>おうちの人に申請したよ</h2>
    <p>${s.course ? `${esc(courseLabel(s.course))}` : `${SUBJECT_BY_ID[s.subject].icon} ${SUBJECT_BY_ID[s.subject].name}`}　${fmtMin(s.minutes)}</p>
    <p class="small">おうちの人が確認すると、<i class="i i-star"></i>${s.stars}・経験値・冒険のダメージが入るよ。連続記録もつながるよ</p>
    <button class="btn gold wide" data-v="ok">OK</button>`);
  render();
}
// 記録の画面から：タイマーをつけ忘れた勉強や、チェックし忘れた講座を足す
async function openLateModal() {
  let kind = 'subject';
  const nx = nextCourse();
  const m = openModal(`<h2>入れ忘れを追加</h2>
    <p class="small">タイマーをつけ忘れた勉強や、チェックし忘れた講座を、${LATE_DAYS}日前まで足せるよ。おうちの人が確認したら入るよ</p>
    <label class="lbl">いつ？</label>
    <div class="min-row"><select id="lday" class="input">${lateDayOptions(dayOffset(today(), -1))}</select>
      <input id="lend" class="input" type="time" value="19:00" aria-label="終わった時刻"></div>
    <div class="late-kind"><button class="on" data-k="subject">教科</button><button data-k="course">講座</button></div>
    <div id="lsub" class="late-subjects">${SUBJECTS.map((s, i) => `<button class="${i === 0 ? 'on' : ''}" data-s="${s.id}" style="--c:${s.color}">${s.icon}${s.name}</button>`).join('')}</div>
    <select id="lcourse" class="input gone">${COURSE_GROUPS.map(g => `<optgroup label="${esc(g.short)}">${COURSES.filter(c => c.group === g.id).map(c =>
      `<option value="${c.id}" ${nx && nx.id === c.id ? 'selected' : ''}>${esc(c.name)} ${esc(c.desc)}</option>`).join('')}</optgroup>`).join('')}</select>
    <label class="lbl">かかった時間</label>
    <div class="min-row"><input id="lmin" class="input" type="number" inputmode="numeric" min="1" max="${COURSE_MAX_MIN}" placeholder="分"><span>分</span></div>
    <p class="small err" id="lerr"></p>
    <div class="m-btns"><button class="btn ghost" data-v="">やめる</button><button class="btn gold" id="lgo">申請する</button></div>`, { dismiss: true });
  const el = m.el;
  let subject = SUBJECTS[0].id;
  const setCourseMin = () => { const c = COURSE_BY_ID[$('#lcourse', el).value]; if (c && c.min) $('#lmin', el).value = c.min; };
  $$('.late-kind button', el).forEach(b => b.onclick = () => {
    kind = b.dataset.k;
    $$('.late-kind button', el).forEach(x => x.classList.toggle('on', x === b));
    $('#lsub', el).classList.toggle('gone', kind !== 'subject');
    $('#lcourse', el).classList.toggle('gone', kind !== 'course');
    if (kind === 'course') setCourseMin();
  });
  $$('#lsub button', el).forEach(b => b.onclick = () => { subject = b.dataset.s; $$('#lsub button', el).forEach(x => x.classList.toggle('on', x === b)); });
  $('#lcourse', el).onchange = setCourseMin;
  $('#lgo', el).onclick = () => {
    const v = Math.round(+$('#lmin', el).value);
    if (!(v >= 1 && v <= COURSE_MAX_MIN)) { $('#lerr', el).textContent = `時間は1〜${COURSE_MAX_MIN}分で入力してね`; $('#lmin', el).focus(); return; }
    const course = kind === 'course' ? $('#lcourse', el).value : null;
    m.close('ok');
    sendLate({ date: $('#lday', el).value, subject: course ? COURSE_BY_ID[course].subject : subject, minutes: v, course, endTime: $('#lend', el).value || '19:00' });
  };
}

// ---------- おうちの人の承認 ----------
let showingNews = false;
async function showReviewNews() {
  if (showingNews || !S.reviewNews || !S.reviewNews.length || $('.modal-back') || $('.g-overlay') || current.name !== 'home') return;
  showingNews = true;
  const news = S.reviewNews;
  S.reviewNews = [];
  save();
  const total = news.reduce((a, n) => a + n.stars, 0);
  const row = n => {
    const sub = SUBJECT_BY_ID[n.subject], d = new Date(n.at);
    const what = n.todo ? esc(n.title) : n.course ? esc(courseLabel(n.course))
      : `${sub.name} ${n.okMin ? `<s>${fmtMin(n.minutes)}</s> ${fmtMin(n.okMin)}` : fmtMin(n.minutes)}`;
    return `<li class="${n.review === 'ok' ? '' : 'ng'}"><span><small>${d.getMonth() + 1}/${d.getDate()}${n.late ? ' 入れ忘れ' : ''}</small>${what}
      ${gradeSeal(n.grade)}${n.comment ? `<span class="quote">${esc(n.comment)}</span>` : ''}</span>
      <b>${n.review === 'ok' ? `<i class="i i-star"></i>+${n.stars}` : n.review === 'redo' ? 'やり直し' : '見送り'}</b></li>`;
  };
  if (total) { Sound.levelup(); FX.confetti(100); } else Sound.tap();
  await modal(`<div class="m-emo gold">${icon('laurel-crown')}</div>
    <h2>おうちの人の評価が届いた</h2>
    <ul class="review-list">${news.map(row).join('')}</ul>
    ${total ? `<div class="rw-big"><i class="i i-star"></i>+${total}</div>` : ''}
    <button class="btn gold wide" data-v="ok">OK</button>`, { cls: total ? 'shine' : '' });
  await runQueuedEvents();
  showingNews = false;
  renderTopbar(); renderNav();
  if (current.name === 'home') render();
}
// 承認されたときに起きたできごと（入れ忘れの分のレベルアップ・ステージクリア・連続記録）
async function runQueuedEvents() {
  if (!S.eventQueue || !S.eventQueue.length) return;
  const q = S.eventQueue;
  S.eventQueue = [];
  save();
  await runEvents(q);
}
// ---------- 仲間のリセット ----------
async function showResetNews() {
  const n = S.resetNews;
  if (showingNews || !n || $('.modal-back') || $('.g-overlay') || current.name !== 'home') return;
  showingNews = true;
  S.resetNews = null;
  save();
  const st = stageInfo(n.stage);
  await modal(`<div class="m-av bounce">${avatar(n.id, { size: 110 })}</div>
    <h2>おうちの人が仲間をリセットしたよ</h2>
    <p><b>${charName(n.id)}</b>と一緒に、もう一度強くなろう！</p>
    <p class="small">冒険は ${st.region.flag} ${st.city.name} から。ガチャで新しい仲間を集めよう</p>
    <button class="btn gold wide" data-v="ok">がんばる！</button>`);
  showingNews = false;
  render();
}
// ---------- ⭐のプレゼント ----------
async function showGiftNews() {
  if (showingNews || !S.giftNews || !S.giftNews.length || $('.modal-back') || $('.g-overlay') || current.name !== 'home') return;
  showingNews = true;
  const news = S.giftNews;
  S.giftNews = [];
  save();
  const total = news.reduce((a, g) => a + g.stars, 0);
  Sound.levelup(); FX.confetti(140);
  await modal(`<div class="m-emo gold"></div>
    <h2>おうちの人から<i class="i i-star"></i>のプレゼント！</h2>
    ${news.filter(g => g.msg).map(g => `<p class="gift-msg">「${esc(g.msg)}」</p>`).join('')}
    <div class="rw-big"><i class="i i-star"></i>+${total}</div>
    <button class="btn gold wide" data-v="ok">ありがとう！</button>`, { cls: 'shine' });
  showingNews = false;
  renderTopbar(); renderNav();
  if (current.name === 'home') render();
}

// リセットが届いたら、仲間の画面などを開き直す（勉強中・結果の画面はそのまま）
function afterReset() {
  renderTopbar(); renderNav();
  if (['timer', 'result', 'setup'].includes(current.name)) return;
  if ($('.g-overlay')) return;
  $$('.modal-back').forEach(m => m.remove());
  go('home');
}

// 承認が届いたら、⭐の表示を更新してお知らせする
function afterReviews() {
  renderTopbar(); renderNav();
  if (current.name === 'home') { if ($('.modal-back') || $('.g-overlay') || typing()) return; render(); }
  else if (['gacha', 'records', 'todos'].includes(current.name) && !$('.modal-back') && !$('.g-overlay')) render();
}

// ---------- 初回 ----------
SCREENS.onboard = (el, params) => {
  if (!params.step || params.step === 1) {
    el.innerHTML = `<div class="onboard">
      <div class="logo"><span class="logo-emo">${icon('winged-sword')}</span><h1>学び<br>クエスト</h1></div>
      <p class="lead">勉強した時間で仲間を育て、<br>ボスを倒して世界を救え！</p>
      <div class="card"><label class="lbl">プレイヤー名</label>
      <input id="name" class="input" maxlength="10" placeholder="名前を入力" autocomplete="off"></div>
      <button class="btn big gold" id="next">次へ </button>
      ${cloudOn() && !S.cloud ? '<button class="link small" id="restore">おうちの人と連携して、前の記録を引き継ぐ</button>' : ''}</div>`;
    if ($('#restore')) $('#restore').onclick = () => { Sound.tap(); openLinkModal(); };
    const inp = $('#name');
    $('#next').onclick = () => {
      const name = inp.value.trim();
      if (!name) { inp.classList.add('shake'); setTimeout(() => inp.classList.remove('shake'), 400); inp.focus(); return; }
      Sound.tap();
      go('onboard', { step: 2, name });
    };
    inp.onkeydown = e => { if (e.key === 'Enter') $('#next').click(); };
    return;
  }
  el.innerHTML = `<div class="onboard">
    <h2 class="center">${esc(params.name)}さん、<br>最初の仲間を選ぼう！</h2>
    <div class="starters">${STARTERS.map(id => {
      const c = CHAR_BY_ID[id], sub = SUBJECT_BY_EL[c.el];
      return `<button class="starter" data-id="${id}" style="--c:${ELEMENTS[c.el].color}">
        ${avatar(id, { size: 84, lv: 1 })}<b>${c.names[0]}</b>${elTag(c.el)}
        <small>${sub.icon}${sub.name}で<br>よく育つ</small></button>`;
    }).join('')}</div></div>`;
  $$('.starter', el).forEach(b => b.onclick = async () => {
    const id = b.dataset.id;
    Sound.unlock();
    startGame(params.name, id);
    Sound.levelup(); FX.confetti(150);
    await modal(`<div class="m-av bounce">${avatar(id, { size: 120 })}</div>
      <h2>${charName(id)}が仲間になった！</h2>
      <p>冒険開始ボーナス</p><div class="rw-big"><i class="i i-ticket"></i> ガチャチケット ×1</div>
      <button class="btn gold wide" data-v="ok">冒険に出発！</button>`, { cls: 'shine' });
    go('home');
  });
};

// ---------- ホーム ----------
function sceneHtml(st) {
  const left = st.hp - (st.i === S.stage.i ? S.stage.dmg : 0);
  const ws = SUBJECT_BY_EL[st.enemy.weak];
  const { dmg } = damagePerMin(ws.id, st);
  return `<div class="scene" style="--b1:${st.world.bg[0]}">
    <div class="scene-head"><div class="place"><small>${st.region.name} ${st.sub + 1}/6${st.loop ? `　${st.loop + 1}周目` : ''}</small>
      <b>${st.city.name}</b></div><button class="trivia-btn" id="trivia">この街のこと</button></div>
    <div class="stand"><div class="ally">${avatar(S.partner, { size: 84 })}</div>
      <div class="foe ${st.boss ? 'boss' : ''}" id="foe"><div class="foe-emo" id="foe-emo">${icon(st.enemy.e)}</div></div></div>
    <div class="scene-foot"><div class="foe-name">${st.boss ? 'ボス ' : ''}${st.enemy.n}<span>弱点は${ws.name}。あと${ws.name}${fmtMin(Math.max(1, Math.ceil(left / dmg)))}ぶん</span></div>
      <div class="hp"><i id="foe-hp" style="width:${pct(left, st.hp)}"></i><span id="foe-hptext">${left} / ${st.hp}</span></div></div>
  </div>`;
}

// 保護者ページで決めた「今日の目標時間」と「おすすめ教科」
function promiseHtml(t) {
  const target = targetFor(today());
  const prio = S.parent.priority;
  if (!target && !prio.length) return '';
  const left = Math.max(0, target - t.minutes);
  return `<div class="promise">
    ${target ? `<div class="pr-row"><span>おうちの人との約束 <b>${fmtMin(target)}</b></span><span>${left ? `あと${fmtMin(left)}` : '達成'}</span></div>
      <div class="bar promise-bar"><i style="width:${pct(t.minutes, target)}"></i></div>` : ''}
    ${prio.length ? `<div class="pr-subs"><span class="small">おすすめ（<i class="i i-star"></i>${PRIORITY_STAR_RATE}倍）</span>
      ${prio.map(id => `<button class="chip pr-chip" data-s="${id}" style="background:${SUBJECT_BY_ID[id].color}">${SUBJECT_BY_ID[id].name}</button>`).join('')}</div>` : ''}
  </div>`;
}

function missionsHtml() {
  return missionList().map(m => `<div class="mission ${m.done ? 'done' : ''} ${m.bonus ? 'bonus' : ''}"><span class="m-text">${m.label}</span>
    ${m.max > 1 && !m.claimed ? `<span class="m-cnt">${m.cur}/${m.max}</span>` : ''}
    ${m.claimed ? '<span class="claimed">受け取った</span>' : m.done ? `<button class="btn mini" data-claim="${m.id}">受け取る</button>` : `<span class="rw">${rewardHtml(m.reward)}</span>`}</div>`).join('');
}

SCREENS.home = el => {
  const st = currentStage(), t = todayStats();
  const log = courseLog(), nx = nextCourse(log), miss = Quiz.missCount(S), focus = Quiz.focus(S).slice(0, 2).map(x => x.name);
  const row = (id, title, sub, side = '') => `<button class="row" id="${id}"><span class="r-main"><b>${title}</b><small>${sub}</small></span><span class="r-side">${side}</span></button>`;
  const ps = pendingSessions(), wt = waitingTodos();
  el.innerHTML = `${sceneHtml(st)}
    <button class="btn big gold" id="start">勉強をはじめる</button>
    ${todoSheetHtml()}
    <nav class="rows">
      ${yearSeason() ? row('yr-go', `${reviewYear()}年のふり返り`, S.yearGot.includes(reviewYear()) ? 'もう一度見る' : '今年やったことを見てみよう', S.yearGot.includes(reviewYear()) ? '' : '<em class="tag">新しい</em>') : ''}
      ${contractCount() ? row('ghint', '契約書がある', 'ガチャの画面で仲間にできる', `${contractCount()}枚`) : S.player.tickets ? row('ghint', 'ガチャチケットがある', '新しい仲間を呼べる', `${S.player.tickets}枚`) : ''}
      ${row('courses', '講座チェック', nx ? `次は ${esc(GROUP_BY_ID[nx.group].short)} ${esc(nx.name)} ${esc(nx.desc)}` : '全部の講座を受けた', `${COURSES.filter(c => log[c.id] && log[c.id].ok).length}/${COURSES.length}`)}
      ${row('quiz-go', 'きみ専用ドリル', miss ? `まちがえた問題が${miss}問、出番を待っている` : `今日のねらいは ${focus.map(esc).join('と')}`, miss ? `<em class="tag hot">復習${miss}</em>` : '')}
    </nav>
    ${swHomeCardHtml()}
    <section class="sheet"><h2>今日の勉強<b class="today-min">${fmtMin(t.minutes)}</b></h2>
      ${t.minutes ? `<div class="today-bar">${t.bySubject.filter(x => x.min).map(x => `<i style="flex:${x.min};background:${x.sub.color}" title="${x.sub.name}">${x.sub.name.slice(0, 1)}</i>`).join('')}</div>` : ''}
      ${ps.length + wt.length ? `<p class="small muted">おうちの人の確認待ち ${ps.length + wt.length}件（<i class="i i-star"></i>およそ${ps.reduce((a, s) => a + (s.stars || 0), 0) + wt.reduce((a, x) => a + todoStars(x), 0)}）</p>` : ''}
      ${promiseHtml(t)}
      <div id="missions">${missionsHtml()}</div></section>`;
  const on = (id, f) => { const b = $('#' + id); if (b) b.onclick = () => { Sound.tap(); f(); }; };
  on('start', () => go('setup')); on('trivia', () => cityModal(st.i)); on('ghint', () => go('gacha')); on('courses', () => go('courses'));
  on('sw-go', () => go('event')); on('quiz-go', () => go('quiz')); on('yr-go', () => go('year'));
  $$('.pr-chip', el).forEach(b => b.onclick = () => { Sound.tap(); go('setup', { subject: b.dataset.s }); });
  bindSheet(el);
  if (S.resetNews) setTimeout(showResetNews, 300);
  else if (S.giftNews && S.giftNews.length) setTimeout(showGiftNews, 300);
  else if (S.reviewNews && S.reviewNews.length) setTimeout(showReviewNews, 300);
  else if (S.todoNews && S.todoNews.length) setTimeout(showTodoNews, 300);
  else if (SW.active() && !S.sw.intro) setTimeout(showSwIntro, 300);
  else if (S.eventQueue && S.eventQueue.length) setTimeout(async () => {
    if (showingNews || $('.modal-back') || current.name !== 'home') return;
    showingNews = true; await runQueuedEvents(); showingNews = false; render();
  }, 300);
  $('#missions').onclick = e => {
    const b = e.target.closest('[data-claim]');
    if (!b) return;
    const rw = claimMission(b.dataset.claim);
    if (!rw) return;
    Sound.coin(); FX.burstAt(b, 24, true);
    floatText(b, rewardHtml(rw), 'gold');
    $('#missions').innerHTML = missionsHtml();
    renderTopbar(); renderNav();
  };
};

// ---------- 準備 ----------
SCREENS.setup = (el, params) => {
  let subj = params.subject || S.settings.lastSubject || SUBJECTS[0].id;
  let goal = S.settings.lastGoal || 15;
  let topic = params.topic || null;
  const st = currentStage();
  const pel = CHAR_BY_ID[S.partner].el;
  const draw = () => {
    const { dmg, weak } = damagePerMin(subj, st);
    el.innerHTML = `<div class="setup">
      <button class="link back" id="back">← 戻る</button>
      <h2>何を勉強する？</h2>
      <p class="muted small">${st.region.flag} ${st.city.name}の守護者「${st.enemy.n}」は <b style="color:${SUBJECT_BY_ID[st.city.subject].color}">${SUBJECT_BY_ID[st.city.subject].name}</b> が弱点</p>
      <div class="subj-grid">${SUBJECTS.map(s => `<button class="subj ${s.id === subj ? 'sel' : ''}" data-s="${s.id}" style="--c:${s.color}">
        <span class="si">${s.icon}</span><span class="sn">${s.name}</span>
        ${isPriority(s.id) ? `<em class="tag prio">おすすめ <i class="i i-star"></i>×${PRIORITY_STAR_RATE}</em>` : ''}
        ${s.el === st.enemy.weak ? '<em class="tag hot">この街の弱点 ×2</em>' : ''}
        ${s.el === pel ? '<em class="tag">仲間が育つ</em>' : ''}</button>`).join('')}</div>
      ${MORNING_TOPICS.filter(m => m.subject === subj && morningNow()).map(m => `<button class="topic ${topic === m.id ? 'sel' : ''}" data-t="${m.id}">朝の勉強：${esc(morningTask(m.id))}<small>${morningEndText()}までに${MORNING_MIN}分やると <i class="i i-star"></i>+${m.reward.stars}</small></button>`).join('')}
      <h2>何分がんばる？</h2>
      <div class="goal-row">${GOAL_OPTIONS.map(g => `<button class="goal ${g === goal ? 'sel' : ''}" data-g="${g}">${g}<small>分</small></button>`).join('')}</div>
      <div class="card preview">
        <div>目標を達成すると獲得できる報酬</div>
        <div class="pv-row"><span><i class="i i-star"></i> <b>${starsFor(goal, true, subj)}</b></span><span>経験値 <b>${Math.round(goal * 12)}</b></span><span>ダメージ <b>${dmg * goal}</b>${weak ? '<em class="tag hot">×2</em>' : ''}</span></div>
      </div>
      <button class="btn big gold pulse" id="go">スタート！</button></div>`;
    $('#back').onclick = () => { Sound.tap(); go('home'); };
    $$('.subj', el).forEach(b => b.onclick = () => { Sound.tap(); subj = b.dataset.s; topic = null; draw(); });
    $$('.topic', el).forEach(b => b.onclick = () => { Sound.tap(); topic = topic === b.dataset.t ? null : b.dataset.t; draw(); });
    $$('.goal', el).forEach(b => b.onclick = () => { Sound.tap(); goal = +b.dataset.g; draw(); });
    $('#go').onclick = () => { Sound.coin(); startActive(subj, goal, topic); go('timer'); };
  };
  draw();
};

// ---------- タイマー ----------
const RING_LEN = 2 * Math.PI * 96;
function mmss(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  const p = n => String(n).padStart(2, '0');
  return (h ? h + ':' + p(m) : p(m)) + ':' + p(s);
}
async function requestWake() {
  try { if ('wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* 非対応 */ }
}
function leaveTimer() {
  if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  document.title = APP_TITLE;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (current.name === 'timer') { wakeLock = null; requestWake(); }
  else if (current.name === 'home' && S.daily.date !== today()) render();
});

SCREENS.timer = el => {
  const a = S.active;
  if (!a) { go('home'); return; }
  const sub = SUBJECT_BY_ID[a.subject];
  const st = currentStage();
  const { dmg: dpm } = damagePerMin(a.subject, st);
  el.innerHTML = `<div class="timer" style="--c:${sub.color}">
    <div class="t-head">${subjChip(a.subject)}<span class="t-goal">目標 ${fmtMin(a.goal)}</span></div>
    <div class="ring-wrap" id="ringwrap">
      <svg viewBox="0 0 220 220" class="ring"><circle cx="110" cy="110" r="96" class="ring-bg"/>
        <circle cx="110" cy="110" r="96" class="ring-fg" id="ringfg" stroke-dasharray="${RING_LEN}" stroke-dashoffset="${RING_LEN}"/></svg>
      <div class="ring-text"><div id="ttime" class="ttime">00:00</div><div id="tsub" class="t-subtext"></div></div>
    </div>
    <div class="t-buddy"><div class="bubble" id="bubble">一緒にがんばろう！</div><div class="bob">${avatar(S.partner, { size: 92 })}</div></div>
    <div class="t-live">
      <div class="live"><span>スター</span><b id="lstars">0</b></div>
      <div class="live"><span>経験値</span><b id="lxp">0</b></div>
      <div class="live"><span>ダメージ</span><b id="ldmg">0</b></div>
    </div>
    <div class="t-btns"><button class="btn ghost" id="pause"></button><button class="btn gold" id="fin">終わる</button></div>
    <button class="link small" id="cancel">やめる（記録しない）</button>
  </div>`;

  let lastMin = -1, busy = false;
  const ring = $('#ringfg');
  const update = () => {
    if (!S.active) return;
    const sec = activeElapsedSec();
    const min = Math.min(Math.ceil(sec / 60), MAX_SESSION_MIN);
    const goalSec = a.goal * 60;
    const met = sec >= goalSec;
    const paused = !!a.pausedAt;
    $('#ttime').textContent = mmss(sec);
    $('#tsub').textContent = paused ? '休憩中' : met ? '目標達成。続けてもいい' : `残り ${mmss(goalSec - sec)}`;
    ring.setAttribute('stroke-dashoffset', RING_LEN * (1 - Math.min(1, sec / goalSec)));
    $('#ringwrap').classList.toggle('met', met);
    $('#ringwrap').classList.toggle('paused', paused);
    $('#pause').textContent = paused ? '再開' : '休憩';
    document.title = `${mmss(sec)} ${sub.name} | ${APP_TITLE}`;

    if (min !== lastMin) {
      const first = lastMin === -1;
      lastMin = min;
      $('#lstars').textContent = starsFor(min, met, a.subject);
      $('#lxp').textContent = Math.round(min * 10 * (met ? 1.2 : 1));
      $('#ldmg').textContent = min * dpm;
      if (!first && min > 0) {
        $$('.live', el).forEach(x => { x.classList.remove('pop'); void x.offsetWidth; x.classList.add('pop'); });
        $('#bubble').textContent = CHEERS[Math.floor(Math.random() * CHEERS.length)];
        $('#bubble').classList.remove('pop'); void $('#bubble').offsetWidth; $('#bubble').classList.add('pop');
      }
    }
    if (busy) return;
    if (met && !a.goalNotified) {
      a.goalNotified = true; save();
      busy = true;
      Sound.chime(); FX.confetti(100);
      modal(`<div class="m-emo gold">${icon('laurel-crown')}</div><h2>目標達成！</h2>
        <p>${fmtMin(a.goal)}やり切った！<br>続けるとさらに<i class="i i-star"></i>が増えるぞ</p>
        <div class="m-btns"><button class="btn ghost" data-v="fin">終わる</button><button class="btn gold" data-v="cont">続ける！</button></div>`)
        .then(v => { busy = false; if (v === 'fin') finishFlow(true); });
    } else if (min >= MAX_SESSION_MIN && !paused) {
      togglePause();
      busy = true;
      modal(`<div class="m-emo gold">${icon('trophy')}</div><h2>${MAX_SESSION_MIN}分も集中した！</h2><p>すごい集中力！ 少し体を休めよう。</p>
        <button class="btn gold wide" data-v="ok">終わりにする</button>`).then(() => { busy = false; finishFlow(true); });
    }
  };
  $('#pause').onclick = () => { Sound.tap(); togglePause(); update(); };
  $('#fin').onclick = () => { Sound.tap(); finishFlow(false); };
  $('#cancel').onclick = async () => {
    Sound.tap();
    const v = await modal(`<div class="m-emo">${icon('cancel')}</div><h2>本当にやめる？</h2><p>今回の記録は残りません</p>
      <div class="m-btns"><button class="btn ghost" data-v="quit">やめる</button><button class="btn gold" data-v="cont">続ける</button></div>`);
    if (v === 'quit') { cancelActive(); go('home'); }
  };
  update();
  timerHandle = setInterval(update, 250);
  requestWake();
};

async function finishFlow(skipConfirm) {
  const a = S.active;
  if (!a) return;
  const sec = activeElapsedSec();
  const min = Math.min(Math.ceil(sec / 60), MAX_SESSION_MIN);
  if (sec < 10) {
    const v = await modal(`<div class="m-emo">${icon('hourglass')}</div><h2>まだ始めたばかりです</h2><p>少し勉強すると記録できます（1分に満たない分は切り上げ）</p>
      <div class="m-btns"><button class="btn ghost" data-v="quit">やめる</button><button class="btn gold" data-v="cont">続ける</button></div>`);
    if (v === 'quit') { cancelActive(); go('home'); }
    return;
  }
  if (!skipConfirm) {
    const met = sec >= a.goal * 60;
    const v = await modal(`<div class="m-emo">${icon('checkered-flag')}</div><h2>${fmtMin(min)}がんばった！</h2>
      <p>${met ? '終わりにする？' : `目標まであと ${mmss(a.goal * 60 - sec)}！<br>達成するとボーナスがもらえるぞ`}</p>
      <div class="m-btns"><button class="btn ghost" data-v="cont">まだ続ける</button><button class="btn gold" data-v="fin">終わる</button></div>`);
    if (v !== 'fin' || !S.active) return;
  }
  const res = finishSession(a.subject, min, a.goal, activeElapsedSecAt(a) >= a.goal * 60, null, a.topic || null);
  go('result', res);
}
function activeElapsedSecAt(a) {
  const now = a.pausedAt || Date.now();
  return Math.floor((now - a.startedAt - a.pausedTotal) / 1000);
}

// ---------- 結果 ----------
async function animBar(bar, label, from, to, need, maxLv) {
  bar.style.transition = 'none';
  bar.style.width = pct(from.v, need(from.lv));
  void bar.offsetWidth;
  let lv = from.lv;
  const ups = Math.min(to.lv - from.lv, 5);
  for (let k = 0; k < ups; k++) {
    bar.style.transition = 'width .45s ease-out'; bar.style.width = '100%';
    await sleep(470);
    lv = k === ups - 1 ? to.lv : lv + 1;
    label.textContent = 'Lv.' + lv;
    label.classList.remove('pop'); void label.offsetWidth; label.classList.add('pop');
    Sound.coin();
    bar.style.transition = 'none'; bar.style.width = '0%'; void bar.offsetWidth;
  }
  bar.style.transition = 'width .6s ease-out';
  bar.style.width = to.lv >= (maxLv || Infinity) ? '100%' : pct(to.v, need(to.lv));
  await sleep(620);
}

SCREENS.result = async (el, r) => {
  const sub = SUBJECT_BY_ID[r.subject];
  const b = r.battle;
  const st = stageInfo(b.start);
  const hp0 = st.hp - b.startDmg;
  const cleared = b.clears.length > 0;
  const p = S.player, pc = S.chars[r.partner];
  el.innerHTML = `<div class="result">
    <div class="res-title">おつかれさま</div>
    ${r.course ? `<div class="res-course">${esc(courseLabel(r.course))}</div>` : ''}
    <div class="res-sub">${subjChip(r.subject)}を <b class="big-num" id="rmin">0</b> 分がんばった！</div>
    ${r.goalMet ? '<div class="goal-badge">目標達成ボーナス！</div>' : ''}
    <div class="card rewards">
      <div class="rw-row" id="row1"><span class="rw-ic"><i class="i i-star"></i></span><span class="rw-l">スター <em class="tag wait">承認待ち</em>${r.prio ? ` <em class="tag prio">おすすめ ×${PRIORITY_STAR_RATE}</em>` : ''}</span><b>+<span id="rstars">0</span></b>
        <small class="rw-note">おうちの人が確認したら入るよ</small></div>
      <div class="rw-row" id="row2"><span class="rw-ic"></span><span class="rw-l">経験値 <span class="lvl" id="plv">Lv.${r.xpBefore.level}</span></span><b>+<span id="rxp">0</span></b>
        <div class="bar xp"><i id="pbar"></i></div></div>
      <div class="rw-row" id="row3"><span class="rw-ic" style="color:${ELEMENTS[CHAR_BY_ID[r.partner].el].color}">${icon(charIcon(r.partner, r.charBefore.level))}</span><span class="rw-l">${charName(r.partner, r.charBefore.level)} <span class="lvl" id="clv">Lv.${r.charBefore.level}</span>
        ${r.match ? '<em class="tag">得意 ×1.5</em>' : ''}</span><b>+<span id="rcexp">0</span></b>
        <div class="bar cexp"><i id="cbar"></i></div>
        ${r.shared ? `<small class="rw-note">上限であふれた分を${charName(r.shared.id)}へ +${r.shared.exp}</small>` : ''}</div>
    </div>
    <div class="card battle" id="battle" style="--b1:${st.world.bg[0]};--b2:${st.world.bg[1]}">
      
      <div class="arena">
        <div class="ally" id="ally">${avatar(r.partner, { size: 70, lv: r.charBefore.level })}</div>
        <div class="foe ${st.boss ? 'boss' : ''}" id="rfoe"><div class="foe-name">${st.enemy.n}</div><div class="foe-emo" id="rfoe-emo">${icon(st.enemy.e)}</div>
          <div class="hp"><i id="rhp" style="width:${pct(hp0, st.hp)}"></i><span id="rhptext">${hp0} / ${st.hp}</span></div></div>
      </div>
      <div class="bt-msg" id="btmsg">&nbsp;</div>
    </div>
    <section class="sheet note-sheet"><h2>何をやった？</h2>
      ${pickRow('self', Object.entries(SELF_LABELS), '')}
      <textarea id="rnote" class="input" rows="2" maxlength="${TASK_MEMO_MAX}" placeholder="例：漢字2ページ。「績」をまちがえたので5回書いた"></textarea>
      <p class="small muted">おうちの人が読んで評価する。「すばらしい」なら <i class="i i-star"></i>+${GRADES[3].bonus}</p></section>
    <button class="btn big gold" id="next" disabled>次へ</button></div>`;
  const memo = {};
  bindPicks(el, memo);

  await sleep(400);
  Sound.coin();
  await countUp($('#rmin'), 0, r.minutes, 700);

  $('#row1').classList.add('show'); Sound.coin();
  await countUp($('#rstars'), 0, r.stars, 600);
  FX.burstAt($('#row1'), 16, true);

  $('#row2').classList.add('show'); Sound.tick();
  countUp($('#rxp'), 0, r.xp, 700);
  await animBar($('#pbar'), $('#plv'), { lv: r.xpBefore.level, v: r.xpBefore.xp }, { lv: p.level, v: p.xp }, xpNeed);

  $('#row3').classList.add('show'); Sound.tick();
  countUp($('#rcexp'), 0, r.cexp, 700);
  await animBar($('#cbar'), $('#clv'), { lv: r.charBefore.level, v: r.charBefore.exp }, { lv: pc.level, v: pc.exp }, charExpNeed, charMaxLv(r.partner));

  // バトル
  $('#battle').classList.add('show');
  $('#battle').scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(600);
  const hits = Math.max(3, Math.min(8, Math.ceil(r.minutes / 4)));
  const foe = $('#rfoe-emo'), hpBar = $('#rhp'), hpText = $('#rhptext'), ally = $('#ally');
  const toFirst = cleared ? hp0 : b.total;
  let shown = 0, hpNow = hp0;
  for (let k = 0; k < hits; k++) {
    const dmgShow = Math.round(b.total * (k + 1) / hits) - shown;
    shown += dmgShow;
    hpNow = Math.max(0, hp0 - Math.round(toFirst * (k + 1) / hits));
    ally.classList.remove('attack'); void ally.offsetWidth; ally.classList.add('attack');
    await sleep(150);
    b.firstWeak ? Sound.crit() : Sound.hit();
    foe.classList.remove('hurt'); void foe.offsetWidth; foe.classList.add('hurt');
    floatText(foe, '-' + dmgShow, b.firstWeak ? 'crit' : 'dmg');
    hpBar.style.width = pct(hpNow, st.hp);
    hpText.textContent = `${hpNow} / ${st.hp}`;
    await sleep(Math.max(220, 900 / hits));
  }
  const critMsg = b.firstWeak ? '<span class="crit-msg">効果は抜群だ！</span><br>' : '';
  if (critMsg) $('#btmsg').innerHTML = critMsg;
  await sleep(500);
  if (cleared) {
    foe.classList.add('defeated');
    $('#rfoe').insertAdjacentHTML('beforeend', '<div class="stamp">撃破！</div>');
    Sound.win(); FX.confetti(120);
    $('#btmsg').innerHTML = critMsg + `${st.enemy.n}を倒した！${b.clears.length > 1 ? `<br>さらに${b.clears.length - 1}体倒したぞ！` : ''}`;
  } else {
    $('#btmsg').innerHTML = critMsg + `${b.total}のダメージ！ あと<b>${st.hp - b.endDmg}</b>で倒せる！`;
  }
  await sleep(400);
  const next = $('#next');
  next.disabled = false;
  next.classList.add('pulse');
  next.onclick = async () => {
    next.disabled = true;
    Sound.tap();
    const note = $('#rnote').value.trim();
    if (note || memo.self) noteSession(r.at, { note, self: memo.self ? +memo.self : null });
    await runEvents(r.events);
    const nx = r.topic && morningNow() ? morningNext() : null;
    if (nx) {
      const v = await modal(`<h2>次は「${esc(morningTask(nx.id))}」</h2><p>${morningEndText()}まであと${fmtMin(morningLeftMin())}</p>
        <div class="m-btns"><button class="btn ghost" data-v="no">あとで</button><button class="btn gold" data-v="go">やる！</button></div>`);
      if (v === 'go') { startActive(nx.subject, MORNING_MIN, nx.id); go('timer'); return; }
    }
    go('home');
  };
};

// ---------- 冒険（世界一周マップ） ----------
function cityState(i) { return i < S.stage.i ? 'cleared' : i === S.stage.i ? 'now' : 'locked'; }

// 地図データ（約0.5MB）は冒険画面を開いたときに読み込む
const ASSET_V = (document.currentScript && new URL(document.currentScript.src).searchParams.get('v')) || '';
let mapsLoading = null;
function loadMaps() {
  if (typeof MAPS !== 'undefined') return Promise.resolve();
  if (!mapsLoading) mapsLoading = new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'js/maps.js?v=' + ASSET_V;
    sc.onload = res;
    sc.onerror = () => { mapsLoading = null; sc.remove(); rej(new Error('map')); };
    document.head.appendChild(sc);
  });
  return mapsLoading;
}

function mapSvg(region, base) {
  if (typeof MAPS === 'undefined') return '<div class="map-loading">地図を読み込み中…</div>';
  const m = MAPS[region.id];
  const cities = CITIES.filter(c => c.region === region.id);
  const idx = c => base + CITIES.indexOf(c);
  let route = '';
  for (let k = 0; k < cities.length - 1; k++) {
    const [x1, y1] = m.pts[cities[k].id], [x2, y2] = m.pts[cities[k + 1].id];
    route += `<line class="route ${idx(cities[k + 1]) <= S.stage.i ? 'done' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  const dots = cities.map(c => {
    const [x, y] = m.pts[c.id];
    const i = idx(c), stt = cityState(i);
    const [dx, dy, anchor] = c.lab;
    return `<g class="city ${stt}" data-i="${i}">
      <circle cx="${x}" cy="${y}" r="13" fill="transparent"/>
      ${stt === 'now' ? `<circle class="ring2" cx="${x}" cy="${y}" r="6"/>` : ''}
      <circle class="dot" cx="${x}" cy="${y}" r="${c.boss ? 6 : 4.5}"/>
      <text x="${x + dx}" y="${y + dy}" text-anchor="${anchor}" font-size="11">${c.name}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${m.w} ${m.h}" role="img" aria-label="${region.name}の地図">
    <path class="map-grid" d="${m.grid}"/>
    ${m.land.map(l => `<path class="land ${l.main ? 'main' : ''}" d="${l.d}"/>`).join('')}
    ${m.borders ? `<path class="borders" d="${m.borders}"/>` : ''}${m.frames ? `<path class="frames" d="${m.frames}"/>` : ''}
    ${route}${dots}</svg>`;
}

SCREENS.adventure = (el, params) => {
  const cur = S.stage.i;
  const now = stageInfo(cur);
  const base = now.loop * STAGES_PER_LOOP;
  const maxR = now.loop ? REGIONS.length - 1 : now.regionIdx;
  const ri = Math.min(params.r ?? now.regionIdx, maxR);
  const region = REGIONS[ri];
  const cities = CITIES.filter(c => c.region === region.id);
  const cleared = cities.filter(c => base + CITIES.indexOf(c) < cur).length;
  el.innerHTML = `<h2 class="page-title">世界一周の旅 ${now.loop ? `<span class="loop">伝説ループ${now.loop + 1}</span>` : ''}</h2>
    <div class="region-tabs">${REGIONS.map((r, k) => `<button data-r="${k}" class="${k === ri ? 'on' : ''}" ${k > maxR ? 'disabled' : ''}>
      ${k > maxR ? '<i class="i i-lock"></i>' : r.flag} ${r.short || r.name}</button>`).join('')}</div>
    <div class="map-card"><div class="map-title">${region.flag} ${region.name}<small>${cleared} / ${cities.length} 都市クリア</small></div>
      ${mapSvg(region, base)}</div>
    <p class="muted small">街をタップすると、守護者と豆知識が見られます。各地域の6都市で、6教科すべてが弱点として登場します。</p>
    <div class="city-list">${cities.map(c => {
      const i = base + CITIES.indexOf(c), stt = cityState(i), sub = SUBJECT_BY_ID[c.subject];
      const st = stageInfo(i);
      return `<button class="city-row ${stt} ${c.boss ? 'boss' : ''}" data-i="${i}">
        <span class="cr-ic">${icon(c.e)}</span>
        <span class="cr-main"><b>${c.name}</b><small>${c.country}</small></span>
        ${subjChip(c.subject)}
        <span class="cr-state">${stt === 'cleared' ? '<i class="i i-check"></i> 撃破' : stt === 'now' ? `HP ${st.hp - S.stage.dmg}` : '<i class="i i-lock"></i>'}</span></button>`;
    }).join('')}</div>
    <button class="btn big gold" id="adv-go">${icon('crossed-swords', 'btn-ic')} ${now.city.name}で勉強する</button>`;
  $$('.region-tabs button', el).forEach(b => b.onclick = () => { Sound.tap(); go('adventure', { r: +b.dataset.r }); });
  $$('[data-i]', el).forEach(b => b.onclick = () => { Sound.tap(); cityModal(+b.dataset.i); });
  $('#adv-go').onclick = () => { Sound.tap(); go('setup', { subject: now.city.subject }); };
  if (typeof MAPS === 'undefined') loadMaps().then(() => { if (current.name === 'adventure') render(); }, () => {
    const ld = $('.map-loading', el);
    if (ld) ld.textContent = '地図を読み込めませんでした。電波のよい所で開き直してください。';
  });
};

// 街の詳細（守護者・弱点教科・豆知識）
async function cityModal(i, { arrive = false } = {}) {
  const st = stageInfo(i), c = st.city, stt = cityState(i);
  const sub = SUBJECT_BY_ID[c.subject];
  const left = stt === 'now' ? st.hp - S.stage.dmg : stt === 'cleared' ? 0 : st.hp;
  const open = stt !== 'locked';
  const v = await modal(`${arrive ? '<div class="arrive">新しい街に着いた</div>' : ''}
    <div class="city-head"><div class="flag">${st.region.flag}</div><div><h2>${c.name}</h2><small>${c.country}</small></div></div>
    <div class="city-subj"><div>この街の弱点教科<div class="why">${c.why}</div></div>${subjChip(c.subject)}</div>
    <div class="guardian">${icon(c.e)}<div style="flex:1"><b>守護者：${c.n}</b>${c.boss ? ' <span class="tag hot">BOSS</span>' : ''}
      <div class="hp"><i style="width:${pct(left, st.hp)}"></i><span>${left} / ${st.hp}</span></div></div></div>
    ${open ? `<ul class="trivia">${c.facts.map(f => `<li>${f}</li>`).join('')}</ul>`
      : '<p class="muted small" style="margin-top:12px"><i class="i i-lock"></i> この街に到着すると豆知識が読めるようになります</p>'}
    <div class="m-btns">${stt === 'now'
      ? `<button class="btn ghost" data-v="close">閉じる</button><button class="btn gold" data-v="study">${sub.name}で攻撃</button>`
      : '<button class="btn gold" data-v="close">閉じる</button>'}</div>`, { dismiss: true, cls: arrive ? 'shine' : '' });
  if (v === 'study') go('setup', { subject: c.subject });
}

// ---------- ガチャ ----------
SCREENS.gacha = el => {
  const p = S.player;
  const left = GACHA.pityMax - S.gacha.pity;
  const caps = Array.from({ length: 14 }, (_, i) => {
    const colors = ['#ff6b9a', '#4fc3f7', '#ffd54f', '#81c784', '#ba68c8', '#ff8a65'];
    return `<i style="left:${8 + (i * 37) % 78}%;top:${18 + ((i * 53) % 60)}%;background:${colors[i % colors.length]}"></i>`;
  }).join('');
  const owned = CONTRACT_ORDER.filter(k => S.contracts[k] > 0);
  el.innerHTML = `<div class="gacha">
    <h2 class="g-title">召喚ゲート</h2>
    ${eventBannerHtml()}
    <div class="machine" id="machine"><div class="dome">${caps}</div><div class="mbody"><div class="slot"></div><div class="handle" id="handle"></div></div></div>
    <div class="pity">${rarityTag(5)}ランク確定まで あと<b>${left}</b>回</div>
    <div class="g-btns">
      <button class="btn gold" data-k="ticket" ${p.tickets < 1 ? 'disabled' : ''}><i class="i i-ticket"></i> チケットで引く <small>残り${p.tickets}枚</small></button>
      <button class="btn" data-k="one" ${p.stars < GACHA.cost1 ? 'disabled' : ''}><i class="i i-star"></i>${GACHA.cost1}で1回引く</button>
      <button class="btn pink" data-k="ten" ${p.stars < GACHA.cost10 ? 'disabled' : ''}><i class="i i-star"></i>${GACHA.cost10}で10連！<small>${RARITY[GACHA.tenMin].label}ランク以上1体確定</small></button>
    </div>
    <p class="muted small center"><i class="i i-star"></i>は、勉強ややることを終わらせて、おうちの人が確認すると入る${p.stars < GACHA.cost1 ? `（あと${GACHA.cost1 - p.stars}個で1回引ける）` : ''}</p>
    <div class="card contracts"><h3><i class="i i-scroll"></i> 契約書</h3>
      ${owned.length ? owned.map(k => `<div class="ct-row"><span class="ct ${k}"><i class="i i-scroll"></i></span>
        <div class="ct-info"><b>${CONTRACTS[k].name} ×${S.contracts[k]}</b><small>${CONTRACTS[k].desc}</small></div>
        <button class="btn mini gold" data-c="${k}">使う</button></div>`).join('')
        : '<p class="small muted">まだ持っていません</p>'}
      <p class="small muted">ボスを倒すとA契約書、大陸の最後のボスを倒すとS選択契約書、連続記録30日ごとにS契約書、100日ごとにS選択契約書がもらえる</p>
    </div>
    <details class="card rates"><summary>排出確率とルール</summary>
      <p>${RANKS.map(r => `${rarityTag(r)} ${GACHA.rates[r]}%`).join(' ／ ')}</p>
      <p>${GACHA.pityMax}回引くまでに必ずSランクが出ます。10連では最後の1体が${RARITY[GACHA.tenMin].label}ランク以上になります。</p>
      <p><b>限界突破</b>：同じ仲間が出ると限界突破（最大${LIMIT_BREAK.max}回）。1回ごとにレベルの上限が${LIMIT_BREAK.lvPer}上がり、強さが${Math.round(LIMIT_BREAK.powerPer * 100)}%アップ。最大まで突破したあとは経験値に、レベルも上限なら<i class="i i-star"></i>になります。</p>
      <p><b>レベルの上限</b>：${RANKS.map(r => `${RARITY[r].label} Lv${RARITY[r].maxLv}`).join('／')}</p>
      <p>このガチャは勉強でためた<i class="i i-star"></i>と<i class="i i-ticket"></i>だけで引けます（お金は一切かかりません）。</p></details>
  </div>`;
  $$('.g-btns .btn', el).forEach(b => b.onclick = () => doPull(b.dataset.k));
  $$('[data-c]', el).forEach(b => b.onclick = () => doContract(b.dataset.c));
};

async function doPull(kind) {
  const res = pullGacha(kind);
  if (!res) return;
  renderTopbar(); renderNav();
  const handle = $('#handle');
  if (handle) handle.classList.add('turn');
  await showSummon(res);
}

async function doContract(kind) {
  const def = CONTRACTS[kind];
  let pick = null;
  if (def.pick) {
    pick = await pickModal(def);
    if (!pick) return;
  } else if (!confirm(`${def.name}を使いますか？`)) return;
  const res = useContract(kind, pick);
  if (!res) return;
  renderTopbar(); renderNav();
  await showSummon(res, { known: def.pick });
}

// 開催中のイベント（ピックアップガチャ）
function eventBannerHtml() {
  const ev = activeEvent();
  if (!ev) return '';
  const [, em, ed] = ev.end.split('-').map(Number);
  const pick = ev.pickup.filter(id => CHAR_BY_ID[id]);
  return `<div class="event-banner"><div class="ev-head"><span class="ev-tag">イベント</span><b>${esc(ev.name)}</b><small>${em}/${ed}まで</small></div>
    <div class="ev-chars">${pick.map(id => { const c = CHAR_BY_ID[id]; return `<div class="ev-char">
      ${S.chars[id] ? avatar(id, { size: 52 }) : `<div class="avatar r${c.r}" style="--el:${ELEMENTS[c.el].color};--sz:52px">${icon(c.forms[0])}</div>`}
      <small>${rarityTag(c.r)}${c.limited ? '<em class="lim">限定</em>' : ''}</small><small>${esc(S.chars[id] ? charName(id) : c.names[0])}</small></div>`; }).join('')}</div>
    <p class="small">この仲間が出やすくなっているよ！${pick.some(id => CHAR_BY_ID[id].limited) ? '「限定」の仲間は、イベントの間しか出会えない' : ''}</p></div>`;
}

// 選択契約書：仲間を選ぶ
async function pickModal(def) {
  const list = CHARACTERS.filter(c => c.r === def.r && !c.limited);
  const m = openModal(`<h2><i class="i i-scroll"></i> ${def.name}</h2><p class="small">仲間にしたい1体を選んでね（持っている仲間なら限界突破）</p>
    <div class="pick-grid">${list.map(c => {
      const o = S.chars[c.id];
      const full = o && (o.lb || 0) >= LIMIT_BREAK.max;
      return `<button class="pick-cell ${o ? 'has' : ''}" data-p="${c.id}" style="--el:${ELEMENTS[c.el].color}">
        ${o ? avatar(c.id, { size: 52 }) : `<div class="avatar r${c.r}" style="--el:${ELEMENTS[c.el].color};--sz:52px">${icon(c.forms[0])}</div>`}
        <small>${o ? charName(c.id) : c.names[0]}</small>${elTag(c.el)}
        <span class="pick-st">${o ? (full ? '突破MAX' : lbTag(o.lb || 0)) : '<b class="new-t">NEW</b>'}</span></button>`;
    }).join('')}</div>
    <button class="btn ghost wide" data-v="">やめる</button>`, { dismiss: true });
  $$('.pick-cell', m.el).forEach(b => b.onclick = () => {
    const c = CHAR_BY_ID[b.dataset.p];
    if (confirm(`${S.chars[c.id] ? charName(c.id) : c.names[0]}にしますか？`)) { Sound.tap(); m.close(c.id); }
  });
  return m.done;
}

// 召喚の演出。高いランクは、カプセルの色が途中で変わる「昇格演出」が出ることがある
async function showSummon(res, { known = false } = {}) {
  const best = Math.max(...res.results.map(x => x.r));
  let shown = best;
  if (!known && best >= 4 && Math.random() < 0.45) shown = Math.max(2, best - 1 - (best === 5 && Math.random() < 0.5 ? 1 : 0));
  Sound.drum();
  const ov = document.createElement('div');
  ov.className = 'g-overlay';
  ov.innerHTML = `<div class="g-stage"><div class="capsule drop c${shown}" id="cap"><div class="cap-top"></div><div class="cap-bot"></div></div>
    <div class="g-rank hidden" id="grank"></div>
    <div class="g-tap hidden" id="gtap">タップして開けよう！</div></div>`;
  document.body.appendChild(ov);
  await sleep(1400);
  const cap = $('#cap', ov);
  while (shown < best) {
    cap.classList.add('shake');
    await sleep(750);
    cap.classList.remove('shake', 'flash', 'c' + shown);
    shown++;
    void cap.offsetWidth;
    cap.classList.add('c' + shown, 'flash');
    const gr = $('#grank', ov);
    gr.innerHTML = `昇格！ ${rarityTag(shown)}`; gr.classList.remove('hidden', 'pop'); void gr.offsetWidth; gr.classList.add('pop');
    Sound.reveal(shown - 1); FX.burstAt(cap, 30 + shown * 10, true);
    await sleep(600);
  }
  $('#gtap', ov).classList.remove('hidden');
  await new Promise(r => ov.addEventListener('click', r, { once: true }));
  $('#gtap', ov).classList.add('hidden');
  $('#grank', ov).classList.add('hidden');
  cap.classList.add('open');
  ov.classList.add('flashbg', 'rar' + best);
  Sound.reveal(best);
  await sleep(450);
  FX.confetti([0, 20, 40, 80, 140, 220][best]);

  const multi = res.results.length > 1;
  const card = (x, i) => {
    const c = CHAR_BY_ID[x.id];
    return `<div class="g-card r${x.r}" style="animation-delay:${i * 0.12}s">
      ${x.isNew ? '<span class="new">NEW!</span>' : x.lb ? '<span class="new lbup">突破!</span>' : ''}
      ${avatar(x.id, { size: multi ? 54 : 120 })}
      ${rarityTag(x.r)}<b>${charName(x.id)}</b>${multi ? '' : elTag(c.el)}
      ${x.isNew ? '' : x.lb ? `<small>${multi ? lbTag(x.lb) : `限界突破！ ${lbTag(x.lb)}<br>レベル上限 Lv.${x.maxLv}`}</small>` : `<small>${multi ? '' : '突破MAX！ '}${x.back ? `<i class="i i-star"></i>+${x.back}` : `経験値+${x.bonus}`}</small>`}</div>`;
  };
  const single = multi ? null : res.results[0];
  ov.querySelector('.g-stage').innerHTML = `<div class="g-results ${single ? 'single' : 'multi'}">${res.results.map(card).join('')}</div>
    <div class="g-actions">
      ${single && single.id !== S.partner ? `<button class="btn ghost" id="gpart">パートナーにする</button>` : ''}
      <button class="btn gold" id="gok">OK</button></div>`;
  await new Promise(r => {
    $('#gok', ov).onclick = r;
    const gp = $('#gpart', ov);
    if (gp) gp.onclick = () => { S.partner = single.id; save(); Sound.coin(); gp.textContent = ' パートナーになった！'; gp.disabled = true; };
  });
  Sound.tap();
  ov.classList.add('out');
  setTimeout(() => ov.remove(), 200);
  await runEvents(res.events);
  if (current.name === 'gacha') render();
}

// ---------- 仲間 ----------
SCREENS.zukan = el => {
  const owned = Object.keys(S.chars).length;
  const id = S.partner, c = CHAR_BY_ID[id], o = S.chars[id];
  const st = charStage(o.level);
  const nextEvo = st < 2 ? EVOLVE_LV[st] : null;
  const sub = SUBJECT_BY_EL[c.el];
  const max = charMaxLv(id);
  el.innerHTML = `<h2 class="page-title">仲間 <span class="muted">${owned} / ${CHARACTERS.length}</span></h2>
    <div class="card partner-card" style="--el:${ELEMENTS[c.el].color}">
      <div class="pc-tag">パートナー</div>
      <div class="bob">${avatar(id, { size: 110 })}</div>
      <div class="pc-info"><div>${rarityTag(c.r)} ${elTag(c.el)} ${lbTag(o.lb || 0)}</div><h3>${charName(id)} <span class="lvl">Lv.${o.level}<small>/${max}</small></span></h3>
        <div class="bar cexp"><i style="width:${o.level >= max ? '100%' : pct(o.exp, charExpNeed(o.level))}"></i></div>
        <p class="small">強さ ${charPower(id)}　${sub.icon}${sub.name}でよく育つ</p>
        <p class="small">${o.level >= max ? (o.lb || 0) < LIMIT_BREAK.max ? '<i class="i i-lock"></i> レベル上限！ 限界突破でもっと強くなれる' : '<i class="i i-crown"></i> これ以上は育たない' : nextEvo && nextEvo <= max ? `Lv${nextEvo}で進化！` : nextEvo ? `<i class="i i-lock"></i> 進化（Lv${nextEvo}）には限界突破が必要` : '<i class="i i-crown"></i> 最終形態！'}</p></div>
    </div>
    ${RANKS.map(r => {
      const list = CHARACTERS.filter(ch => ch.r === r);
      return `<h3 class="z-rank">${rarityTag(r)} ${RARITY[r].name} <span class="muted">${list.filter(ch => S.chars[ch.id]).length} / ${list.length}</span></h3>
      <div class="zukan">${list.map(ch => {
        const co = S.chars[ch.id];
        return `<button class="z-cell ${co ? '' : 'unknown'} ${ch.id === S.partner ? 'is-partner' : ''}" data-id="${ch.id}" style="--el:${ELEMENTS[ch.el].color}">
          ${co ? avatar(ch.id, { size: 56 }) : `<div class="avatar silhouette" style="--sz:56px">${icon(ch.forms[0])}</div>`}
          <small>${co ? charName(ch.id) : '？？？'}</small>
          <span class="z-meta">${co ? `Lv.${co.level} ${lbTag(co.lb || 0)}` : rarityTag(ch.r)}${ch.limited ? '<em class="lim">限定</em>' : ''}</span></button>`;
      }).join('')}</div>`;
    }).join('')}`;
  $$('.z-cell', el).forEach(b => b.onclick = () => { Sound.tap(); charDetail(b.dataset.id); });
};

async function charDetail(id) {
  const c = CHAR_BY_ID[id], o = S.chars[id];
  if (!o) {
    await modal(`<div class="m-av"><div class="avatar silhouette" style="--sz:110px">${icon(c.forms[0])}</div></div>
      <h2>？？？</h2><p>${rarityTag(c.r)} ${elTag(c.el)}${c.limited ? ' <em class="lim">限定</em>' : ''}</p><p>${c.limited ? (c.event ? '期間限定イベントの報酬でしか出会えない、限定の仲間だよ' : 'イベントのピックアップガチャでしか出会えない、限定の仲間だよ') : 'ガチャや契約書で出会えるかも…！'}</p>
      <button class="btn gold wide" data-v="ok">閉じる</button>`, { dismiss: true });
    return;
  }
  const st = charStage(o.level);
  const sub = SUBJECT_BY_EL[c.el];
  const max = charMaxLv(id);
  const evo = c.forms.map((f, i) => i <= st
    ? `<div class="evo-step" style="color:${ELEMENTS[c.el].color}">${icon(f)}<small>${c.names[i]}</small></div>`
    : `<div class="evo-step locked">${icon(f, 'sil')}<small>Lv${EVOLVE_LV[i - 1]}で進化</small></div>`).join('<span class="path">›</span>');
  const isP = id === S.partner;
  const v = await modal(`<div class="m-av bounce">${avatar(id, { size: 120 })}</div>
    <h2>${charName(id)}</h2><p>${rarityTag(c.r)} ${elTag(c.el)}</p>
    <div class="stat-grid"><div><small>レベル</small><b>${o.level}<small>/${max}</small></b></div><div><small>強さ</small><b>${charPower(id)}</b></div><div><small>限界突破</small><b>${o.lb || 0}<small>/${LIMIT_BREAK.max}</small></b></div></div>
    <div class="bar cexp"><i style="width:${o.level >= max ? '100%' : pct(o.exp, charExpNeed(o.level))}"></i></div>
    <p class="small">${lbTag(o.lb || 0)}　${sub.icon}${sub.name}を勉強すると経験値×1.5</p>
    ${o.level >= max && (o.lb || 0) < LIMIT_BREAK.max ? '<p class="small warn"><i class="i i-lock"></i> レベル上限です。ガチャや契約書で同じ仲間が出ると限界突破して、もっと育てられます</p>' : ''}
    <div class="evo-line">${evo}</div>
    <div class="m-btns"><button class="btn ghost" data-v="close">閉じる</button>
    ${isP ? '<button class="btn" disabled>パートナー</button>' : '<button class="btn gold" data-v="partner">パートナーにする</button>'}</div>`, { dismiss: true });
  if (v === 'partner') {
    S.partner = id; save();
    Sound.coin();
    render();
  }
}

// ---------- 記録 ----------
SCREENS.records = (el, params) => {
  const off = params.m || 0;
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() + off, 1);
  const byDate = {}, studied = studyDays();
  for (const s of S.sessions) byDate[s.date] = (byDate[s.date] || 0) + sessionMin(s);
  const totalMin = S.sessions.reduce((a, s) => a + sessionMin(s), 0);
  const days = studied.size;

  // カレンダー
  const y = base.getFullYear(), m = base.getMonth();
  const firstDow = new Date(y, m, 1).getDay();
  const nDays = new Date(y, m + 1, 0).getDate();
  const t = today();
  let cal = ['日', '月', '火', '水', '木', '金', '土'].map(d => `<div class="cal-h">${d}</div>`).join('');
  for (let i = 0; i < firstDow; i++) cal += '<div></div>';
  let monthMin = 0;
  for (let d = 1; d <= nDays; d++) {
    const k = dateKey(new Date(y, m, d));
    const mins = byDate[k] || 0;
    monthMin += mins;
    const on = studied.has(k);
    cal += `<div class="cal-d ${k === t ? 'today' : ''} ${on ? 'has' : ''} ${mins >= 30 ? 'full' : ''}"><span>${d}</span>${mins ? `<small>${mins}分</small>` : ''}</div>`;
  }

  // 1週間
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const k = dayOffset(t, -i);
    const ss = S.sessions.filter(s => s.date === k);
    week.push({ k, total: ss.reduce((a, s) => a + sessionMin(s), 0),
      parts: SUBJECTS.map(sub => ({ sub, min: ss.filter(s => s.subject === sub.id).reduce((a, s) => a + sessionMin(s), 0) })).filter(x => x.min) });
  }
  const wMax = Math.max(30, ...week.map(w => w.total));
  const dows = ['日', '月', '火', '水', '木', '金', '土'];
  const weekHtml = week.map(w => {
    const [yy, mm, dd] = w.k.split('-').map(Number);
    return `<div class="wk-col"><small class="wk-v">${w.total || ''}</small><div class="wk-bar">${w.parts.map(p =>
      `<i style="height:${(p.min / wMax) * 100}%;background:${p.sub.color}"></i>`).join('')}</div>
      <small>${dows[new Date(yy, mm - 1, dd).getDay()]}</small></div>`;
  }).join('');

  const subTotals = SUBJECTS.map(sub => ({ sub, min: S.sessions.filter(s => s.subject === sub.id).reduce((a, s) => a + sessionMin(s), 0) }));
  const sMax = Math.max(1, ...subTotals.map(x => x.min));
  // 最近の10件と、確認待ちの記録（前の日に足した入れ忘れも見えるように）
  const recent = [...new Set([...S.sessions.slice(-10), ...pendingSessions()])].sort((a, b) => b.at - a.at);

  el.innerHTML = `<h2 class="page-title">記録</h2>
    <button class="btn ghost wide late-btn" id="addlate">入れ忘れを追加（${LATE_DAYS}日前まで）</button>
    <div class="stat-grid big">
      <div><small>合計</small><b>${fmtMin(totalMin)}</b></div>
      <div><small>勉強した日数</small><b>${days}日</b></div>
      <div><small>連続記録</small><b>${currentStreak()}日</b></div>
    </div>
    ${(nx => `<p class="small muted streak-next">最長は${bestStreak()}日。あと${nx.left}日続けると（${nx.at}日）${CONTRACTS[nx.kind].name}</p>`)(nextStreakContract())}
    <nav class="rows"><button class="row" id="rc-year"><span class="r-main"><b>${reviewYear()}年のふり返り</b><small>この一年でやったこと</small></span></button>
      <button class="row" id="rc-todos"><span class="r-main"><b>終わらせた「やること」</b><small>評価とひとことが見られる</small></span><span class="r-side">${S.todos.filter(x => x.st === 'ok').length}件</span></button></nav>
    <div class="card"><div class="cal-nav"><button class="icon-btn" id="prevm">‹</button>
      <h3>${y}年${m + 1}月 <span class="muted small">${fmtMin(monthMin)}</span></h3>
      <button class="icon-btn" id="nextm" ${off >= 0 ? 'disabled' : ''}>›</button></div>
      <div class="cal">${cal}</div><p class="small muted">色のついた日が、連続記録に数える日。濃い日は30分以上</p></div>
    <div class="card"><h3>この1週間</h3><div class="week">${weekHtml}</div></div>
    <div class="card"><h3>教科別</h3>${subTotals.map(x => `<div class="sub-row"><span class="sr-name">${x.sub.icon} ${x.sub.name}</span>
      <div class="sr-bar"><i style="width:${(x.min / sMax) * 100}%;background:${x.sub.color}"></i></div><span class="sr-v">${fmtMin(x.min)}</span></div>`).join('')}</div>
    <div class="card"><h3>最近の記録</h3>${recent.length ? recent.map(s => {
      const d = new Date(s.at);
      return `<div class="recent"><span class="muted">${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</span>
        ${subjChip(s.subject)}${s.course ? `<small class="rc-course">${esc(courseLabel(s.course))}</small>` : ''}<b class="${s.review === 'ng' ? 'ng' : ''}">${s.okMin ? `<s>${s.minutes}</s>→` : ''}${fmtMin(s.okMin ?? s.minutes)}</b>${reviewMark(s)}${s.grade ? gradeSeal(s.grade) : ''}${s.note || s.comment ? `<span class="rc-note">${s.note ? esc(s.note) : ''}${s.comment ? `<span class="quote">${esc(s.comment)}</span>` : ''}</span>` : ''}</div>`;
    }).join('') : '<p class="muted">まだ記録がありません</p>'}</div>`;
  $('#prevm').onclick = () => { Sound.tap(); go('records', { m: off - 1 }); };
  $('#addlate').onclick = () => { Sound.tap(); openLateModal(); };
  $('#rc-year').onclick = () => { Sound.tap(); go('year'); };
  $('#rc-todos').onclick = () => { Sound.tap(); go('todos'); };
  $('#nextm').onclick = () => { Sound.tap(); go('records', { m: off + 1 }); };
};

function reviewMark(s) {
  return (s.late ? '<span class="rv late" title="入れ忘れを足した記録">入れ忘れ</span>' : '') + (s.review === 'pending' ? '<span class="rv wait" title="おうちの人の確認待ち"><i class="i i-wait"></i></span>'
    : s.review === 'ok' ? `<span class="rv ok" title="承認"><i class="i i-star"></i>${s.gotStars}</span>`
    : s.review === 'ng' ? '<span class="rv ng" title="見送り">見送り</span>' : '');
}

// ---------- 設定 ----------
function openSettings() {
  const m = openModal(`<h2>設定</h2>
    <label class="lbl">名前</label><input id="setname" class="input" maxlength="10" value="${esc(S.player.name)}">
    <label class="row-check"><input type="checkbox" id="setsound" ${S.settings.sound ? 'checked' : ''}> 効果音を鳴らす</label>
    <div class="parent">
      <h3>保護者の方へ</h3>
      <p class="small">${S.cloud ? 'データはこのブラウザと、保護者のアカウントに保存されます。' : 'データはこのブラウザ内にのみ保存されます。'}料金は一切かかりません。ガチャは勉強時間でためた<i class="i i-star"></i>と<i class="i i-ticket"></i>だけで引けます。1回の記録は最大${MAX_SESSION_MIN}分です。</p>
      ${cloudOn() ? (S.cloud
        ? `<p class="cloud-state ${S.cloud.lost ? 'lost' : ''}">${S.cloud.lost ? '連携が切れています。保護者ページで新しいコードを出して、連携し直してください。' : '<i class="i i-check"></i> 保護者と連携中（記録は自動で保護者に届きます。ほかの端末でも続きから遊べます）'}</p>
           <div class="m-btns">${S.cloud.lost ? '<button class="btn mini" id="link">連携し直す</button>' : ''}<button class="btn ghost mini" id="unlink">連携を解除</button></div>`
        : `<button class="btn mini wide parent-link" id="link">保護者と連携する</button>
           <p class="small">保護者ページ（${location.host}${location.pathname.replace(/[^/]*$/, '')}parent.html）で Google アカウントにログインし、表示された6桁のコードを入力します。</p>
           <a class="btn ghost mini wide" href="parent.html?local=1">連携せずに、この端末で保護者ページを開く</a>
           <p class="small">勉強の承認や目標時間の設定ができます。</p>`)
      : `<a class="btn mini wide parent-link" href="parent.html">保護者ページを開く</a>
      <p class="small">勉強の承認（承認すると<i class="i i-star"></i>が入ります）や、1日の目標時間・優先する教科の設定ができます。</p>`}
      <div class="m-btns"><button class="btn ghost mini" id="export">データをダウンロード</button><button class="btn ghost mini" id="import">データを読み込む</button></div>
      <input type="file" id="importfile" accept="application/json" hidden>
      <button class="link danger" id="reset">最初からやり直す</button>
    </div>
    <p class="credit">キャラクター・敵アイコン：<a href="https://game-icons.net/" target="_blank" rel="noopener">game-icons.net</a>（Lorc, Delapouite ほか / CC BY 3.0）<br>地図データ：Natural Earth</p>
    <button class="btn gold wide" id="setclose">閉じる</button>`, { dismiss: false });
  const el = m.el;
  if ($('#link', el)) $('#link', el).onclick = () => { m.close(); openLinkModal(); };
  if ($('#unlink', el)) $('#unlink', el).onclick = () => {
    if (!confirm('保護者との連携を解除しますか？（この端末の記録は残ります）')) return;
    Cloud.leave(S.cloud.pid); Cloud.stopChild(); cloudStarted = false; S.cloud = null; saveQuiet(); m.close(); render();
  };
  $('#setclose', el).onclick = () => {
    const name = $('#setname', el).value.trim();
    if (name) S.player.name = name;
    S.settings.sound = $('#setsound', el).checked;
    save(); Sound.tap(); m.close(); render();
  };
  $('#export', el).onclick = () => {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `manabi-quest-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#import', el).onclick = () => $('#importfile', el).click();
  $('#importfile', el).onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d.player || !d.chars) throw new Error('bad');
      if (!confirm('現在のデータを上書きして読み込みますか？')) return;
      S = normalize(d);
      save(); m.close(); go(S.player ? 'home' : 'onboard');
    } catch (err) { alert('読み込めませんでした。ファイルを確認してください。'); }
  };
  $('#reset', el).onclick = () => {
    const ans = prompt('すべてのデータが消えます。やり直す場合は「リセット」と入力してください。');
    if (ans === 'リセット') { localStorage.removeItem(SAVE_KEY); S = defaultState(); m.close(); go('onboard'); }
  };
}

// 保護者ページ（別のタブ）で設定が変わったら取り込む
window.addEventListener('storage', e => {
  if (e.key !== SAVE_KEY || !e.newValue) return;
  let other;
  try { other = normalize(JSON.parse(e.newValue)); } catch (err) { return; }
  S.parent = other.parent;
  if (applyReset(other.lastReset)) { afterReset(); return; }
  const gifts = applyGifts(other.gifts), todos = applyParentTodos(other.todos.filter(t => t.by === 'parent' || t.st === 'del')) + reviewTodos(todoDecisionsFrom(other.todos));
  if (applyReviews(decisionsFrom(other.sessions)) || gifts || todos) { afterReviews(); return; }
  if (['home', 'setup'].includes(current.name)) render();
});

// ---------- 保護者との連携（Firebase） ----------
function cloudOn() { return !!(window.Cloud && Cloud.enabled); }

async function openLinkModal() {
  const m = openModal(`<h2>保護者と連携</h2>
    <p class="small">保護者ページに表示された6桁のコードを入力してね</p>
    <input id="lcode" class="input code-input" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" placeholder="000000">
    <p class="small err" id="lerr"></p>
    <div class="m-btns"><button class="btn ghost" data-v="close">やめる</button><button class="btn gold" id="lgo">連携する</button></div>`, { dismiss: true });
  const inp = $('#lcode', m.el), btn = $('#lgo', m.el);
  inp.focus();
  btn.onclick = async () => {
    const code = inp.value.trim();
    if (!/^\d{6}$/.test(code)) { $('#lerr', m.el).textContent = '6桁の数字を入力してください'; return; }
    btn.disabled = true; btn.textContent = '連携中…';
    try {
      const { pid, cloudSave, cloudRev } = await Cloud.linkChild(code);
      m.close();
      await finishLink(pid, cloudSave, cloudRev);
    } catch (e) {
      $('#lerr', m.el).textContent = e.message && /[ぁ-ん]/.test(e.message) ? e.message : '連携できませんでした。コードを確かめてください';
      btn.disabled = false; btn.textContent = '連携する';
    }
  };
  inp.onkeydown = e => { if (e.key === 'Enter') btn.click(); };
}

async function finishLink(pid, cloudSave, cloudRev) {
  let useCloud = false, c = null;
  if (cloudSave) {
    c = normalize(JSON.parse(cloudSave));
    if (c.player && !S.player) useCloud = true;
    else if (c.player && S.player) {
      const v = await modal(`<h2>記録が2つあります</h2>
        <p class="small">どちらの記録で続けますか？ 選ばなかった方は消えます。</p>
        <div class="m-btns col"><button class="btn ghost" data-v="local">この端末の記録<br><small>${esc(S.player.name)} Lv.${S.player.level}</small></button>
        <button class="btn gold" data-v="cloud">保護者に届いている記録<br><small>${esc(c.player.name)} Lv.${c.player.level}</small></button></div>`);
      useCloud = v === 'cloud';
    }
  }
  if (useCloud) S = fromCloud(c);
  // この端末の記録を使うときは、クラウドの記録を上書きする（cloudRev を基準にするので合わせない）
  S.cloud = { pid, rev: cloudRev, dirty: !useCloud && !!S.player };
  saveQuiet();
  await startCloud();
  Sound.levelup(); FX.confetti(80);
  await modal(`<div class="m-emo gold">${icon('linked-rings')}</div><h2>連携できた！</h2>
    <p>勉強の記録がおうちの人に届くようになったよ</p><button class="btn gold wide" data-v="ok">OK</button>`);
  go(!S.player ? 'onboard' : S.active ? 'timer' : 'home');
}

// ---- 同期 ----
// 端末ごとの記録はクラウドの「更新番号（rev）」で管理する。
//   この端末に変更がない → クラウドの新しい記録をそのまま使う
//   この端末にも変更がある → 2つを合わせてクラウドに書く（mergeSaves）
let cloudStarted = false, syncing = false, syncTimer = null, changeSeq = 0, queuedRemote = null;
let lastReviews = {};   // 保護者の承認（ほかの端末の記録を受け取ったあとにも当てはめ直す）
let lastReset = null;   // 保護者が押した仲間のリセット（同じ）
let lastGifts = [];     // 保護者からの⭐のプレゼント（同じ）
let lastTodos = [], lastTodoReviews = {};   // 保護者が足したやること・その評価（同じ）
function applyLastTodos() { return applyParentTodos(lastTodos) + reviewTodos(lastTodoReviews); }

// クラウドの記録を使うとき、この端末だけのもの（タイマー・効果音の設定・保護者の設定・連携情報）は残す
function fromCloud(remote) {
  const st = normalize(remote);
  st.active = S.active; st.settings = S.settings; st.parent = S.parent; st.cloud = S.cloud; st.events = S.events;
  return st;
}
function cloudPayload(st) { const { cloud, ...rest } = st; return rest; }

// store.js の save() から呼ばれる
function onCloudSave() {
  if (!S.cloud || S.cloud.lost) return;
  S.cloud.dirty = true;
  changeSeq++;
  saveQuiet();
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 1500);
}

async function syncNow() {
  clearTimeout(syncTimer);
  if (!cloudStarted || !S.cloud || S.cloud.lost || !S.cloud.dirty || syncing) return;
  syncing = true;
  const seq = changeSeq;
  let ok = false;
  try {
    const res = await Cloud.commit(S.cloud.pid, S.cloud.rev || 0,
      newer => cloudPayload(newer ? mergeSaves(normalize(JSON.parse(newer)), S) : S));
    if (res.merged) S = fromCloud(mergeSaves(normalize(res.save), S));
    S.cloud.rev = res.rev;
    if (changeSeq === seq) S.cloud.dirty = false;
    saveQuiet();
    if (res.merged) { applyReset(lastReset); applyGifts(lastGifts); applyReviews(lastReviews); applyLastTodos(); settleAll(); refreshAfterSync(); }
    ok = true;
  } catch (e) { console.warn('クラウド保存に失敗', e); }
  syncing = false;
  if (S.cloud && S.cloud.dirty) syncTimer = setTimeout(syncNow, ok ? 1500 : 15000);
  if (queuedRemote) { const r = queuedRemote; queuedRemote = null; onRemote(r); }
}

// ほかの端末がクラウドに書いた記録を受け取る
function onRemote(r) {
  if (!S.cloud || r.rev <= (S.cloud.rev || 0)) return;
  if (syncing) { queuedRemote = r; return; }
  if (S.cloud.dirty) { syncNow(); return; }   // 書くときに合わせる
  let remote;
  try { remote = JSON.parse(r.save); } catch (e) { return; }
  S = fromCloud(remote);
  S.cloud.rev = r.rev;
  saveQuiet();
  if (applyReset(lastReset)) { afterReset(); return; }
  applyGifts(lastGifts);
  applyReviews(lastReviews);
  applyLastTodos();
  settleAll();
  refreshAfterSync();
}
// 入力の途中で画面を描き直して、書きかけを消さないように
function typing() { const a = document.activeElement; return !!a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) && a.closest('#screen') && !!a.value; }
function refreshAfterSync() {
  if (!S.player) return;
  if ($('.modal-back') || $('.g-overlay')) { renderTopbar(); renderNav(); return; }
  if (['home', 'adventure', 'zukan', 'records', 'gacha', 'event', 'todos'].includes(current.name) && !typing()) render();
  else { renderTopbar(); renderNav(); }
}

// 連携中なら、保護者の設定とほかの端末の記録を受け取り、この端末の記録を送る
async function startCloud() {
  if (!cloudOn() || !S.cloud) return;
  cloudStarted = false;
  const ok = await Cloud.startChild(S.cloud.pid, {
    onParent: parent => {
      if (!parent || !S.cloud) return;
      const next = { ...S.parent, target: { ...S.parent.target, ...(parent.target || {}) }, priority: parent.priority || [],
        courseDefault: parent.courseDefault ?? COURSE_STARS, courseStars: parent.courseStars || {}, morning: { ...MORNING_DEFAULT, ...(parent.morning || {}) } };
      if (JSON.stringify(next) === JSON.stringify(S.parent)) return;
      S.parent = next;
      saveQuiet();
      if (['home', 'setup'].includes(current.name)) render();
    },
    onReviews: reviews => { lastReviews = reviews; if (applyReviews(reviews)) afterReviews(); },
    onReset: cmd => { lastReset = cmd; if (applyReset(cmd)) afterReset(); },
    onGifts: gifts => { lastGifts = gifts; if (applyGifts(gifts)) afterReviews(); },
    onTodos: (list, reviews) => { lastTodos = list; lastTodoReviews = reviews; if (applyLastTodos()) afterReviews(); },
    onEvents: list => {
      const next = (list || []).filter(e => e && e.id && e.start && e.end);
      if (JSON.stringify(next) === JSON.stringify(S.events || [])) return;
      S.events = next;
      saveQuiet();
      if (current.name === 'gacha' && !$('.g-overlay') && !$('.modal-back')) render();
      else renderNav();
    },
    onRemote,
    onUnlinked: () => {
      if (!S.cloud) return;
      Cloud.stopChild(); cloudStarted = false;
      S.cloud = { ...S.cloud, lost: true };
      saveQuiet();
    },
  });
  if (!S.cloud) return;
  if (!ok) { S.cloud = { ...S.cloud, lost: true }; saveQuiet(); return; }
  delete S.cloud.lost;
  cloudStarted = true;
  saveQuiet();
  if (S.cloud.dirty) syncNow();
}
window.addEventListener('cloud-ready', () => {
  if (current.name === 'onboard' && !current.params.step && cloudOn() && !$('#name').value) render();   // 「前の記録を引き継ぐ」を出す
  startCloud();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') syncNow(); });

// ---------- 起動 ----------
document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });
// ホームはドリルやイベントの部品も使うので、すべてのファイルを読み終えてから始める（index.html の最後で呼ぶ）
function boot() {
  settleAll();
  if (!S.player) go('onboard');
  else if (S.active) go('timer');
  else go('home');
}
