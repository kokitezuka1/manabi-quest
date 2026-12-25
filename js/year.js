'use strict';
// ===== 一年のふり返り =====
// 記録（勉強・講座・やること・ドリル・冒険）から、その年にやったことをまとめる。
// 12/20〜1/10 はホームに入口を出し、それ以外の時期も「記録」からいつでも見られる。

const YEAR_GIFT = { stars: 200, tickets: 3 };

// いまふり返る年（1月10日までは前の年）
function reviewYear() { const d = new Date(); return d.getMonth() === 0 && d.getDate() <= 10 ? d.getFullYear() - 1 : d.getFullYear(); }
function yearSeason() { const d = new Date(), m = d.getMonth() + 1; return (m === 12 && d.getDate() >= 20) || (m === 1 && d.getDate() <= 10); }

function yearStats(year) {
  const inYear = k => (k || '').startsWith(year + '-');
  const ss = S.sessions.filter(s => inYear(s.date) && s.review !== 'ng');
  const todos = S.todos.filter(t => t.st === 'ok' && inYear(t.day));
  const days = [...studyDays()].filter(inYear).sort();
  if (!days.length) return null;
  const sum = list => list.reduce((a, s) => a + sessionMin(s), 0);
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, '0')}`;
    return { m: i + 1, min: sum(ss.filter(s => s.date.startsWith(m))), days: days.filter(d => d.startsWith(m)).length };
  });
  const byDay = {};
  for (const s of ss) byDay[s.date] = (byDay[s.date] || 0) + sessionMin(s);
  const topDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0] || null;
  const subjects = SUBJECTS.map(sub => ({ sub, min: sum(ss.filter(s => s.subject === sub.id)) })).filter(x => x.min).sort((a, b) => b.min - a.min);
  const courses = [...new Set(ss.filter(s => s.course && s.review === 'ok').map(s => s.course))];
  const praise = [...ss, ...todos].filter(x => x.grade === 3).sort((a, b) => (a.doneAt || a.at) - (b.doneAt || b.at));
  const words = [...ss, ...todos].filter(x => x.comment).sort((a, b) => (b.grade || 0) - (a.grade || 0) || (b.doneAt || b.at) - (a.doneAt || a.at));
  const runs = studyRuns(new Set(days));
  const q = Quiz.totals(S);
  return { year, from: days[0], days: days.length, min: sum(ss), count: ss.length, months, topDay, subjects, courses: courses.length, todos: todos.length,
    praise: praise.length, words, best: Math.max(0, ...runs.map(r => r.len)), quiz: q, tags: Quiz.profile(S).strong.slice(0, 3).map(t => t.name),
    stage: S.stage.best ?? S.stage.i, chars: Object.keys(S.chars).length, early: days.filter(d => MORNING_TOPICS.every(m => morningDone(d)[m.id])).length };
}
// ふり返りを最後まで見たごほうび（1年に1回）
function claimYear(year) {
  if (S.yearGot.includes(year)) return null;
  S.yearGot = [...S.yearGot, year];
  S.player.stars += YEAR_GIFT.stars;
  S.player.tickets += YEAR_GIFT.tickets;
  save();
  return YEAR_GIFT;
}
