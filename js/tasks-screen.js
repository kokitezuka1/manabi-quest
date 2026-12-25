'use strict';
// ===== やること・一年のふり返り（画面） =====

// ---------- ホームの「今日やること」 ----------
function taskMeta(t) {
  const due = dueLabel(t.due);
  return [SUBJECT_BY_ID[t.subject].name, TASK_SIZES[t.size].name, due && `<b class="${t.due < today() ? 'late' : t.due === today() ? 'near' : ''}">${due}</b>`,
    t.by === 'parent' ? 'おうちの人から' : ''].filter(Boolean).join('・');
}
function taskRowHtml(t) {
  return `<li class="task"><button class="tick" data-done="${t.id}" aria-label="「${esc(t.title)}」を終わった"></button>
    <button class="t-main" data-open="${t.id}"><span class="t-title">${esc(t.title)}</span><small>${taskMeta(t)}</small>
      ${t.redo ? `<small class="t-redo">やり直し${t.comment ? '：' + esc(t.comment) : ''}</small>` : ''}</button>
    <span class="t-star"><i class="i i-star"></i>${todoStars(t)}</span></li>`;
}
function morningRowsHtml() {
  const list = morningList(), both = list.find(m => m.bonus), now = morningNow(), streak = morningStreak();
  if (!now && !list.some(m => m.done)) return '';
  const row = m => `<li class="task ${m.done ? 'done' : ''}">${m.done ? '<span class="tick on"></span>' : `<button class="tick" data-am="${m.topic}" aria-label="${esc(m.label)}を終わった"></button>`}
    <span class="t-main"><span class="t-title">${esc(m.label)}</span>${m.done ? '' : `<small><button class="textlink" data-amtimer="${m.topic}">タイマーでやる</button></small>`}</span>
    ${m.claimed ? '<span class="t-got">受け取った</span>' : m.done ? `<button class="btn mini" data-mclaim="${m.id}">受け取る</button>` : `<span class="t-star"><i class="i i-star"></i>${m.reward.stars}</span>`}</li>`;
  return `<div class="am"><p class="am-head"><b>朝の勉強</b><span>${now && !both.done ? `${morningEndText()}まで あと${fmtMin(morningLeftMin())}` : both.done ? '今日の分は終わり' : ''}${streak > 1 ? `　${streak}日続いている` : ''}</span></p>
    <ul class="tasks">${list.filter(m => !m.bonus).map(row).join('')}</ul>
    ${both.claimed ? '' : both.done ? `<p class="am-both">漢字も計算も終わった <button class="btn mini" data-mclaim="am-both">受け取る</button></p>`
      : `<p class="am-both">両方終わると <i class="i i-ticket"></i>${both.reward.tickets}・<i class="i i-star"></i>${both.reward.stars}</p>`}</div>`;
}
function todoSheetHtml() {
  const open = openTodos(), wait = waitingTodos().length;
  return `<section class="sheet" id="sheet"><h2>やること<button class="textlink" id="todo-all">${wait ? `確認待ち${wait}・` : ''}一覧</button></h2>
    ${morningRowsHtml()}
    <ul class="tasks">${open.slice(0, 6).map(taskRowHtml).join('')}</ul>
    ${open.length > 6 ? `<p class="small muted">ほかに${open.length - 6}件</p>` : ''}
    <form class="quick" id="quick"><input id="q-title" maxlength="${TASK_TITLE_MAX}" placeholder="${open.length ? 'やることを足す' : '宿題や急に出た用事など'}" autocomplete="off" enterkeyhint="done" aria-label="やることを足す">
      <button class="btn mini ghost" type="submit">足す</button></form></section>`;
}
function bindSheet(root) {
  const el = $('#sheet', root);
  $('#todo-all', el).onclick = () => { Sound.tap(); go('todos'); };
  $('#quick', el).onsubmit = e => {
    e.preventDefault();
    const title = $('#q-title', el).value.trim();
    if (!title) { $('#q-title', el).focus(); return; }
    openTodoModal({ title });
  };
  bindTasks(el);
  $$('[data-am]', el).forEach(b => b.onclick = async () => {
    const events = [];
    if (!markMorning(b.dataset.am, events)) { render(); return; }
    Sound.coin();
    b.classList.add('on');
    await runEvents(events);
    render();
  });
  $$('[data-amtimer]', el).forEach(b => b.onclick = () => {
    const m = MORNING_TOPICS.find(x => x.id === b.dataset.amtimer);
    Sound.coin(); startActive(m.subject, MORNING_MIN, m.id); go('timer');
  });
  $$('[data-mclaim]', el).forEach(b => b.onclick = () => {
    const rw = claimMorning(b.dataset.mclaim);
    if (!rw) return;
    Sound.coin(); FX.burstAt(b, 24, true);
    floatText(b, rewardHtml(rw), 'gold');
    setTimeout(() => { if (current.name === 'home') render(); }, 500);
  });
}
function rewardHtml(rw) {
  return [rw.tickets && `<i class="i i-ticket"></i>+${rw.tickets}`, rw.stars && `<i class="i i-star"></i>+${rw.stars}`].filter(Boolean).join(' ');
}
function bindTasks(el) {
  $$('[data-done]', el).forEach(b => b.onclick = () => { Sound.tap(); openDoneModal(b.dataset.done); });
  $$('[data-open]', el).forEach(b => b.onclick = () => { Sound.tap(); openTodoDetail(b.dataset.open); });
}

// ---------- 足す・終わらせる ----------
function pickRow(name, items, sel) {
  return `<div class="picks" data-name="${name}">${items.map(([v, label, sub]) => `<button type="button" class="${v === sel ? 'on' : ''}" data-v2="${v}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
}
function bindPicks(el, state) {
  $$('.picks', el).forEach(g => $$('button', g).forEach(b => b.onclick = () => {
    Sound.tap(); state[g.dataset.name] = b.dataset.v2;
    $$('button', g).forEach(x => x.classList.toggle('on', x === b));
  }));
}
function openTodoModal({ title = '' } = {}) {
  const st = { subject: 'other', size: 'm', due: today() };
  const m = openModal(`<h2>やることを足す</h2>
    <label class="lbl">何をやる？</label><input id="td-title" class="input" maxlength="${TASK_TITLE_MAX}" value="${esc(title)}" autocomplete="off">
    <label class="lbl">教科</label>${pickRow('subject', SUBJECTS.map(s => [s.id, s.name]), st.subject)}
    <label class="lbl">大きさ</label>${pickRow('size', Object.entries(TASK_SIZES).map(([k, v]) => [k, v.name, v.hint]), st.size)}
    <label class="lbl">いつまで</label>${pickRow('due', [[today(), '今日'], [dayOffset(today(), 1), '明日'], [dayOffset(today(), 7), '1週間'], ['', '決めない']], st.due)}
    <label class="lbl">日にちで決める<input id="td-date" class="input" type="date" min="${today()}"></label>
    <p class="small muted">期限までに終わらせると、ごほうびが2割ふえる</p>
    <div class="m-btns"><button class="btn ghost" data-v="">やめる</button><button class="btn" id="td-go">足す</button></div>`, { dismiss: true });
  bindPicks(m.el, st);
  $('#td-date', m.el).onchange = e => { if (e.target.value) { st.due = e.target.value; $$('.picks[data-name=due] button', m.el).forEach(x => x.classList.toggle('on', x.dataset.v2 === st.due)); } };
  if (!title) $('#td-title', m.el).focus();
  $('#td-go', m.el).onclick = () => {
    const v = $('#td-title', m.el).value.trim();
    if (!v) { $('#td-title', m.el).focus(); return; }
    if (!addTodo({ title: v, subject: st.subject, size: st.size, due: st.due || null })) { alert(`やることは${TASK_OPEN_MAX}件までです。終わったものから片づけよう`); return; }
    Sound.coin(); m.close('ok'); render();
  };
}
async function openTodoDetail(id) {
  const t = S.todos.find(x => x.id === id);
  if (!t) return;
  const v = await modal(`<h2>${esc(t.title)}</h2><p class="small">${taskMeta(t)}</p>
    ${t.redo && t.comment ? `<p class="quote">${esc(t.comment)}</p>` : ''}
    <p class="small muted">終わらせると、できばえに応じて <i class="i i-star"></i>${todoStars(t, 1)}〜${todoStars(t, 3)}</p>
    <div class="m-btns col"><button class="btn" data-v="done">終わった</button><button class="btn ghost" data-v="timer">タイマーをかけてやる</button>
      ${t.by === 'child' ? '<button class="link danger" data-v="del">消す</button>' : ''}<button class="link" data-v="">閉じる</button></div>`, { dismiss: true });
  if (v === 'done') openDoneModal(id);
  else if (v === 'timer') go('setup', { subject: t.subject });
  else if (v === 'del' && confirm(`「${t.title}」を消しますか？`)) { removeTodo(id); render(); }
}
async function openDoneModal(id) {
  const t = S.todos.find(x => x.id === id);
  if (!t || t.st !== 'todo') return;
  const st = { self: '2' };
  const m = openModal(`<h2>「${esc(t.title)}」を終わった？</h2>
    <label class="lbl">やってみてどうだった？</label>${pickRow('self', Object.entries(SELF_LABELS), st.self)}
    <label class="lbl">やったこと・気づいたこと</label>
    <textarea id="dn-memo" class="input" rows="3" maxlength="${TASK_MEMO_MAX}" placeholder="例：分数のわり算を20問。まちがえた3問はやり直した"></textarea>
    <p class="small muted">おうちの人が読んで評価してくれる。くわしく書くほど伝わる</p>
    <div class="m-btns"><button class="btn ghost" data-v="">まだ</button><button class="btn" id="dn-go">終わった</button></div>`, { dismiss: true });
  bindPicks(m.el, st);
  $('#dn-go', m.el).onclick = async () => {
    const r = completeTodo(id, { self: +st.self, memo: $('#dn-memo', m.el).value });
    m.close('ok');
    if (!r) return;
    Sound.levelup(); FX.confetti(70);
    await modal(`<div class="seal">済</div><h2>${esc(t.title)}</h2>
      <p>おうちの人の評価を待とう。<br><i class="i i-star"></i>${todoStars(t, 1)}〜${todoStars(t, 3)}・経験値・守護者へのダメージが入る</p>
      <button class="btn wide" data-v="ok">OK</button>`);
    await runEvents(r.events);
    render();
  };
}

// ---------- やることの一覧 ----------
function gradeSeal(g) { return g ? `<span class="grade g${g}">${GRADES[g].name}</span>` : ''; }
SCREENS.todos = el => {
  const open = openTodos(), wait = waitingTodos(), done = S.todos.filter(t => t.st === 'ok').sort((a, b) => b.doneAt - a.doneAt);
  const md = k => { const [, m, d] = k.split('-').map(Number); return `${m}/${d}`; };
  el.innerHTML = `<h1 class="page-title">やること</h1>
    <button class="btn wide" id="td-add">やることを足す</button>
    <section class="sheet"><h2>これから</h2><ul class="tasks">${open.map(taskRowHtml).join('') || '<li class="empty">何もない。宿題や急に出た用事を書いておこう</li>'}</ul></section>
    ${wait.length ? `<section class="sheet"><h2>評価を待っている</h2><ul class="tasks">${wait.map(t => `<li class="task"><span class="tick on"></span><span class="t-main"><span class="t-title">${esc(t.title)}</span><small>${md(t.day)}・${SELF_LABELS[t.self]}${t.memo ? '・' + esc(t.memo) : ''}</small></span></li>`).join('')}</ul></section>` : ''}
    <section class="sheet"><h2>終わらせたもの <small>${done.length}件</small></h2><ul class="tasks">${done.slice(0, 40).map(t => `<li class="task"><span class="tick on"></span>
      <span class="t-main"><span class="t-title">${esc(t.title)}</span><small>${md(t.day)}・${gradeSeal(t.grade)}</small>${t.comment ? `<span class="quote">${esc(t.comment)}</span>` : ''}</span>
      <span class="t-star"><i class="i i-star"></i>${t.stars}</span></li>`).join('') || '<li class="empty">まだない</li>'}</ul></section>`;
  $('#td-add').onclick = () => { Sound.tap(); openTodoModal(); };
  bindTasks(el);
};
// 保護者が足したことのお知らせ
async function showTodoNews() {
  if (showingNews || !S.todoNews || !S.todoNews.length || $('.modal-back') || current.name !== 'home') return;
  showingNews = true;
  const news = S.todoNews;
  S.todoNews = [];
  save();
  Sound.chime();
  await modal(`<h2>おうちの人から、やることが届いた</h2><ul class="plain">${news.map(t => `<li>${esc(t)}</li>`).join('')}</ul><button class="btn wide" data-v="ok">見る</button>`);
  showingNews = false;
  if (current.name === 'home') render();
}

// ---------- 一年のふり返り ----------
SCREENS.year = (el, params) => {
  const year = params.year || reviewYear(), y = yearStats(year);
  if (!y) { el.innerHTML = `<h1 class="page-title">${year}年のふり返り</h1><p>まだ記録がありません</p><button class="btn wide" id="yr-x">戻る</button>`; $('#yr-x').onclick = () => go('records'); return; }
  const [, fm, fd] = y.from.split('-').map(Number), hours = Math.floor(y.min / 60);
  const top = y.subjects[0], cities = y.stage, city = CITIES[Math.max(0, cities - 1) % CITIES.length];
  const maxM = Math.max(1, ...y.months.map(m => m.min)), bestM = y.months.reduce((a, b) => b.min > a.min ? b : a);
  const acc = y.quiz.n ? Math.round(y.quiz.ok / y.quiz.n * 100) : 0;
  const td = y.topDay && y.topDay[0].split('-').map(Number);
  const big = (n, unit) => `<p class="yr-big">${n}<small>${unit}</small></p>`;
  const pages = [
    `<p class="yr-year">${year}</p><h1>一年の<br>ふり返り</h1><p>${esc(S.player.name)}さんが、${fm}月${fd}日から<br>積み上げてきたこと。</p>`,
    `<h2>勉強した日</h2>${big(y.days, '日')}<p>いちばん長く続いたのは <b>${y.best}日</b>。</p>
      <div class="yr-dots">${y.months.filter(m => m.m >= fm).map(m => `<span><i style="--n:${m.days}">${m.days || ''}</i>${m.m}月</span>`).join('')}</div>`,
    `<h2>勉強した時間</h2>${big(hours || y.min, hours ? '時間' : '分')}<p>${bestM.m}月がいちばん多く、<b>${fmtMin(bestM.min)}</b>。${td ? `<br>1日の最高は${td[1]}月${td[2]}日の <b>${fmtMin(y.topDay[1])}</b>。` : ''}</p>
      <div class="yr-bars">${y.months.filter(m => m.m >= fm).map(m => `<span><i style="height:${m.min / maxM * 100}%"></i>${m.m}</span>`).join('')}</div>`,
    top && `<h2>いちばん向き合った教科</h2><p class="yr-sub" style="color:${top.sub.color}">${top.sub.name}</p>
      <ul class="yr-rank">${y.subjects.map(x => `<li><span>${x.sub.name}</span><i style="width:${x.min / top.min * 100}%;background:${x.sub.color}"></i><b>${fmtMin(x.min)}</b></li>`).join('')}</ul>`,
    (y.todos || y.courses || y.quiz.n) && `<h2>終わらせたこと</h2><ul class="yr-list">
      ${y.courses ? `<li><b>${y.courses}</b>講座を受けた</li>` : ''}${y.todos ? `<li><b>${y.todos}</b>個の「やること」を片づけた</li>` : ''}
      ${y.quiz.n ? `<li><b>${y.quiz.n}</b>問のドリルを解いた（正解 ${acc}%）</li>` : ''}${y.early ? `<li><b>${y.early}</b>日、朝のうちに漢字と計算を終えた</li>` : ''}</ul>
      ${y.tags.length ? `<p>得意になったのは <b>${y.tags.map(esc).join('・')}</b>。</p>` : ''}`,
    (y.praise || y.words.length) && `<h2>おうちの人から</h2>${y.praise ? `${big(y.praise, '回')}<p>「すばらしい」をもらった。</p>` : ''}
      ${y.words.slice(0, 3).map(w => `<p class="quote">${esc(w.comment)}<small>${esc(w.title || (w.course ? courseLabel(w.course) : SUBJECT_BY_ID[w.subject].name))}</small></p>`).join('')}`,
    `<h2>世界一周の旅</h2>${big(cities, 'の街')}<p>${cities ? `を越えて、${city.name}まで来た。` : 'これから始まる。'}<br>仲間は <b>${y.chars}体</b>。</p>
      <div class="yr-crew">${Object.keys(S.chars).sort((a, b) => charPower(b) - charPower(a)).slice(0, 5).map(id => avatar(id, { size: 54 })).join('')}</div>`,
    `<h2>来年の${esc(S.player.name)}さんへ</h2><p class="yr-last">${y.days}日、机に向かった。<br>来年は、どんな街まで行けるだろう。</p>
      ${S.yearGot.includes(year) ? '' : `<p class="yr-gift">一年がんばったごほうび<br><i class="i i-star"></i>${YEAR_GIFT.stars}　<i class="i i-ticket"></i>${YEAR_GIFT.tickets}</p>`}`,
  ].filter(Boolean);
  let i = 0;
  const draw = () => {
    const last = i === pages.length - 1;
    el.innerHTML = `<div class="yr yr-${i % 4}"><div class="yr-steps">${pages.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
      <button class="yr-close" id="yr-x" aria-label="閉じる">×</button><div class="yr-page">${pages[i]}</div>
      <div class="yr-nav">${i ? '<button class="btn ghost" id="yr-b">戻る</button>' : ''}<button class="btn" id="yr-n">${last ? S.yearGot.includes(year) ? '終わる' : 'ごほうびを受け取る' : 'つぎへ'}</button></div></div>`;
    $('#yr-x').onclick = () => { Sound.tap(); go('home'); };
    if ($('#yr-b')) $('#yr-b').onclick = () => { Sound.tap(); i--; draw(); };
    $('#yr-n').onclick = () => {
      if (!last) { Sound.tap(); i++; draw(); return; }
      if (claimYear(year)) { Sound.levelup(); FX.confetti(160); } else Sound.tap();
      go('home');
    };
  };
  draw();
};
