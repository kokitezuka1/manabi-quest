'use strict';
// ===== やること（手入力の課題・突然の用事） =====
// 子どもはゲームから、保護者は保護者ページから足せる。
// ごほうびは「かかった時間」ではなく「終わらせたこと」と「できばえ」で決まる：
//   子どもが終わらせる（ふり返りを書く）→ 保護者が3段階で評価する → 大きさ × 評価 のごほうびが入る
//
// S.todos の1件: { id, title, subject, size, due, by: 'child'|'parent', at, st, doneAt, day, self, memo, grade, comment, stars, redo, upd }
//   st: 'todo'（まだ） / 'wait'（終わって確認待ち） / 'ok'（評価済み） / 'del'（消した。ほかの端末にも伝えるため少しの間残す）

const TASK_SIZES = {
  s: { name: 'すぐ終わる', hint: '10分くらい', stars: 15, eq: 10 },   // eq: 冒険のダメージ・経験値を、勉強何分ぶんとして数えるか
  m: { name: 'ふつう',     hint: '30分くらい', stars: 30, eq: 20 },
  l: { name: 'たいへん',   hint: '1時間以上',  stars: 60, eq: 40 },
};
// 保護者の評価。mult: やることのごほうびの倍率、bonus: タイマーや講座の勉強に上乗せする⭐
const GRADES = {
  1: { name: 'もう少し',     mult: 1,   bonus: 0 },
  2: { name: 'よくできた',   mult: 1.3, bonus: 5 },
  3: { name: 'すばらしい',   mult: 1.7, bonus: 15 },
};
const SELF_LABELS = { 1: 'むずかしかった', 2: 'だいたいできた', 3: 'ばっちり' };
const TASK_DUE_RATE = 1.2;     // 期限の日までに終わらせたときの倍率
const TASK_TITLE_MAX = 40, TASK_MEMO_MAX = 120, TASK_OPEN_MAX = 30;

function newTodo({ title, subject = 'other', size = 'm', due = null, by = 'child' }) {
  const now = Date.now();
  return { id: 't' + now.toString(36) + Math.floor(Math.random() * 1296).toString(36), title: String(title).trim().slice(0, TASK_TITLE_MAX),
    subject: SUBJECT_BY_ID[subject] ? subject : 'other', size: TASK_SIZES[size] ? size : 'm', due: due || null, by, at: now, st: 'todo', upd: now };
}
function openTodos() {
  return S.todos.filter(t => t.st === 'todo').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.at - b.at);
}
function waitingTodos() { return S.todos.filter(t => t.st === 'wait'); }
function addTodo(opts) {
  const t = newTodo(opts);
  if (!t.title || openTodos().length >= TASK_OPEN_MAX) return null;
  S.todos.push(t);
  save();
  return t;
}
function removeTodo(id) {
  const t = S.todos.find(x => x.id === id);
  if (!t || t.st !== 'todo') return false;
  t.st = 'del'; t.upd = Date.now();
  save();
  return true;
}
// 終わらせた。ごほうびは保護者の評価を待つ（連続記録には、終わらせた日として数える）
function completeTodo(id, { self = 2, memo = '' } = {}) {
  const t = S.todos.find(x => x.id === id);
  if (!t || t.st !== 'todo') return null;
  const events = [];
  Object.assign(t, { st: 'wait', doneAt: Date.now(), day: today(), self, memo: String(memo).trim().slice(0, TASK_MEMO_MAX), upd: Date.now() });
  touchStreak(events);
  save();
  return { t, events };
}
function todoStars(t, grade = 2) {
  const inTime = t.due && (t.day || today()) <= t.due;
  return Math.round(TASK_SIZES[t.size].stars * GRADES[grade].mult * (inTime ? TASK_DUE_RATE : 1));
}
// 保護者の評価を当てはめる。decisions: { [id]: { st: 'ok'|'redo', grade, comment } }
function reviewTodos(decisions) {
  if (!decisions || !S.player) return 0;
  const news = [], events = [];
  for (const t of S.todos) {
    const d = t.st === 'wait' && decisions[t.id];
    if (!d) continue;
    if (d.at && d.at < t.doneAt) continue;   // やり直す前の判断が残っていたら使わない
    const comment = String(d.comment || '').slice(0, 60);
    if (d.st === 'redo') {
      Object.assign(t, { st: 'todo', redo: true, comment, upd: Date.now() });
      news.push({ todo: true, title: t.title, subject: t.subject, review: 'redo', comment, stars: 0, at: t.doneAt });
      continue;
    }
    const grade = GRADES[d.grade] ? +d.grade : 2;
    const stars = todoStars(t, grade), eq = Math.round(TASK_SIZES[t.size].eq * GRADES[grade].mult);
    Object.assign(t, { st: 'ok', grade, comment, stars, redo: false, upd: Date.now() });
    S.player.stars += stars;
    studyRewards(t.subject, eq, events);
    news.push({ todo: true, title: t.title, subject: t.subject, review: 'ok', grade, comment, stars, at: t.doneAt });
  }
  if (!news.length) return 0;
  S.reviewNews = [...(S.reviewNews || []), ...news].slice(-30);
  S.eventQueue = [...(S.eventQueue || []), ...events].slice(-20);
  save();
  return news.length;
}
// 保護者が足した・消したものを取り込む。list: [{ ...todo } または { id, del: true }]
function applyParentTodos(list) {
  if (!list || !S.player) return 0;
  let n = 0;
  for (const p of list) {
    if (!p || !p.id) continue;
    const mine = S.todos.find(t => t.id === p.id);
    if (p.del || p.st === 'del') {
      if (mine && mine.st === 'todo') { mine.st = 'del'; mine.upd = Date.now(); n++; }
    } else if (!mine) {
      const t = { ...newTodo({ ...p, by: 'parent' }), id: p.id, at: p.at || Date.now() };
      if (!t.title) continue;
      S.todos.push(t);
      S.todoNews = [...(S.todoNews || []), t.title].slice(-10);
      n++;
    }
  }
  if (n) save();
  return n;
}
// ほかのタブで評価されたものを取り出す
function todoDecisionsFrom(todos) {
  const d = {};
  for (const t of todos || []) {
    if (t.st === 'ok') d[t.id] = { st: 'ok', grade: t.grade, comment: t.comment };
    else if (t.st === 'todo' && t.redo) d[t.id] = { st: 'redo', comment: t.comment, at: t.upd };
  }
  return d;
}
// 2つの端末のやることを合わせる。両方にあれば基本は newer のもの。
// ただし、もう片方で「終わらせた・消した」のが後なら、そちらを使う（評価は、あとで届いたものを当てはめ直す）
function mergeTodos(newer, older) {
  const out = new Map(newer.map(t => [t.id, t]));
  for (const o of older) {
    const n = out.get(o.id);
    if (!n) out.set(o.id, o);
    else if (n.st === 'todo' && (o.st === 'wait' || o.st === 'del') && (o.upd || 0) > (n.upd || 0)) out.set(o.id, o);
  }
  return [...out.values()].sort((a, b) => a.at - b.at);
}
// 消したものは30日たったら忘れる
function tidyTodos(list) {
  const old = Date.now() - 30 * 864e5;
  return list.filter(t => t.st !== 'del' || t.upd > old).slice(-2000);
}
function dueLabel(due) {
  if (!due) return '';
  const t = today();
  if (due < t) return '期限をすぎた';
  if (due === t) return '今日まで';
  if (due === dayOffset(t, 1)) return '明日まで';
  const [, m, d] = due.split('-').map(Number);
  return `${m}/${d}まで`;
}
