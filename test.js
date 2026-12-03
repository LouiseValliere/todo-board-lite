/* test.js — 纯逻辑层自测（node test.js，零依赖） */
'use strict';
const C = require('./core.js');

let pass = 0, fail = 0;
function eq(name, got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) { pass++; }
  else { fail++; console.error('FAIL ' + name + '\n  got  ' + a + '\n  want ' + b); }
}
function ok(name, cond) { eq(name, !!cond, true); }

// 1 规范化
eq('空标题被拒绝', C.normalizeTask({ title: '   ' }), null);
const t1 = C.normalizeTask({ title: ' 写周报 ', priority: 'bogus', column: 'x', due: '12/9' });
eq('标题去空格', t1.title, '写周报');
eq('非法优先级回落 medium', t1.priority, 'medium');
eq('非法列回落 todo', t1.column, 'todo');
eq('非法日期清空', t1.due, '');
ok('自动补 id/createdAt', t1.id && t1.createdAt > 0);

// 2 排序：优先级 → 截止日 → 创建时间
const base = { note: '', column: 'todo' };
const list = [
  C.normalizeTask({ ...base, title: '低', priority: 'low', createdAt: 3 }),
  C.normalizeTask({ ...base, title: '高无期', priority: 'high', createdAt: 2 }),
  C.normalizeTask({ ...base, title: '高有期晚', priority: 'high', due: '2026-12-20', createdAt: 1 }),
  C.normalizeTask({ ...base, title: '高有期早', priority: 'high', due: '2026-12-05', createdAt: 9 })
];
eq('待办排序', C.sortTasks(list, 'todo').map(x => x.title), ['高有期早', '高有期晚', '高无期', '低']);

const doneList = [
  C.normalizeTask({ ...base, title: '先完', column: 'done', doneAt: 100 }),
  C.normalizeTask({ ...base, title: '后完', column: 'done', doneAt: 200 })
];
eq('已完成按完成时间倒序', C.sortTasks(doneList, 'done').map(x => x.title), ['后完', '先完']);

// 3 统计
eq('统计', C.stats(list.concat(doneList)), { total: 6, todo: 4, doing: 0, done: 2, rate: 33 });
eq('空统计不除零', C.stats([]), { total: 0, todo: 0, doing: 0, done: 0, rate: 0 });

// 4 逾期
ok('逾期命中', C.isOverdue({ due: '2026-12-01', column: 'todo' }, '2026-12-03'));
ok('今天到期不算逾期', !C.isOverdue({ due: '2026-12-03', column: 'todo' }, '2026-12-03'));
ok('已完成不算逾期', !C.isOverdue({ due: '2026-12-01', column: 'done' }, '2026-12-03'));

// 5 搜索
eq('搜索标题/备注不区分大小写',
  C.filterTasks([{ title: 'Fix BUG', note: '' }, { title: '写文档', note: 'SQL 优化' }, { title: '其他', note: '' }], 'sql').map(x => x.title),
  ['写文档']);
eq('空关键词返回全部', C.filterTasks(list, '  ').length, list.length);

// 6 导出 Markdown
const md = C.toMarkdown([
  C.normalizeTask({ ...base, title: '写周报', priority: 'high', due: '2026-12-05' }),
  C.normalizeTask({ ...base, title: '已完事', column: 'done' })
], '2026-12-03T10:00:00');
ok('标题含日期', md.indexOf('# 待办看板（2026-12-03）') === 0);
ok('含完成率', md.indexOf('完成 1/2（50%）') > 0);
ok('表格含任务与截止日', md.indexOf('| 写周报 | 高 | 2026-12-05 |') > 0);
ok('已完成列列出条目', md.indexOf('- 已完事') > 0);
ok('管道符被转义', C.toMarkdown([C.normalizeTask({ ...base, title: 'A|B' })]).indexOf('A\\|B') > 0);

// 7 存储容错
eq('损坏 JSON 不抛异常', C.parseStore('{oops').tasks, []);
ok('损坏标记', C.parseStore('{oops').recovered);
const rec = C.parseStore(JSON.stringify([{ title: 'ok' }, { title: '' }]));
eq('跳过空条目', rec.tasks.length, 1);
ok('缺字段条目可用', rec.tasks[0].priority === 'medium' && rec.tasks[0].column === 'todo');

console.log('\n' + (fail === 0 ? 'PASS' : 'FAIL') + '  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);