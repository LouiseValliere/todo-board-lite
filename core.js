/*!
 * core.js — 待办看板纯逻辑层（浏览器 / Node 通用，无 DOM 依赖）
 * 规则可解释：排序、统计、导出都可单独测试。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TodoCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PRIORITIES = ['high', 'medium', 'low'];
  var PRIORITY_LABEL = { high: '高', medium: '中', low: '低' };
  var COLUMNS = ['todo', 'doing', 'done'];
  var COLUMN_LABEL = { todo: '待办', doing: '进行中', done: '已完成' };
  var PRIORITY_WEIGHT = { high: 0, medium: 1, low: 2 };

  function uuid(seed) {
    var s = String(seed == null ? Date.now() : seed);
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return 't' + h.toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  }

  /** 规范化一条任务：字段缺失一律补默认值，非法列/优先级回落到安全值 */
  function normalizeTask(t) {
    t = t || {};
    var title = String(t.title == null ? '' : t.title).trim();
    if (!title) return null;
    return {
      id: t.id ? String(t.id) : uuid(title + Math.random()),
      title: title,
      note: String(t.note == null ? '' : t.note),
      priority: PRIORITIES.indexOf(t.priority) >= 0 ? t.priority : 'medium',
      due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : '',
      column: COLUMNS.indexOf(t.column) >= 0 ? t.column : 'todo',
      createdAt: Number(t.createdAt) || Date.now(),
      doneAt: Number(t.doneAt) || null
    };
  }

  /** 列内排序：未完成按 优先级 → 截止日（无日期排后） → 创建时间；已完成按完成先后倒序 */
  function sortTasks(list, column) {
    var arr = list.filter(function (t) { return t.column === column; });
    if (column === 'done') {
      return arr.slice().sort(function (a, b) { return (b.doneAt || b.createdAt) - (a.doneAt || a.createdAt); });
    }
    return arr.slice().sort(function (a, b) {
      var pw = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      if (pw !== 0) return pw;
      if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
      if (a.due && !b.due) return -1;
      if (!a.due && b.due) return 1;
      return a.createdAt - b.createdAt;
    });
  }

  /** 统计：总数、各列数量、完成率（已完成/总数，空列表记 0） */
  function stats(list) {
    var out = { total: list.length, todo: 0, doing: 0, done: 0, rate: 0 };
    list.forEach(function (t) { if (out[t.column] != null) out[t.column]++; });
    out.rate = out.total ? Math.round((out.done / out.total) * 100) : 0;
    return out;
  }

  /** 逾期判断：截止日早于 today（YYYY-MM-DD）且未完成 */
  function isOverdue(task, today) {
    if (!task || !task.due || task.column === 'done') return false;
    return task.due < today;
  }

  /** 搜索：标题与备注大小写不敏感包含 */
  function filterTasks(list, keyword) {
    var k = String(keyword || '').trim().toLowerCase();
    if (!k) return list.slice();
    return list.filter(function (t) {
      return (t.title + ' ' + t.note).toLowerCase().indexOf(k) >= 0;
    });
  }

  /** 导出 Markdown：按列分组，待办表格带优先级与截止日 */
  function toMarkdown(list, now) {
    var d = now ? new Date(now) : new Date();
    var day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    var s = stats(list);
    var out = ['# 待办看板（' + day + '）', '', '完成 ' + s.done + '/' + s.total + '（' + s.rate + '%）', ''];
    COLUMNS.forEach(function (col) {
      var arr = sortTasks(list, col);
      out.push('## ' + COLUMN_LABEL[col] + '（' + arr.length + '）', '');
      if (!arr.length) { out.push('- 无', ''); return; }
      if (col === 'done') {
        arr.forEach(function (t) { out.push('- ' + t.title); });
      } else {
        out.push('| 任务 | 优先级 | 截止 |', '| --- | --- | --- |');
        arr.forEach(function (t) {
          out.push('| ' + esc(t.title) + ' | ' + PRIORITY_LABEL[t.priority] + ' | ' + (t.due || '—') + ' |');
        });
      }
      out.push('');
    });
    return out.join('\n');
  }

  function esc(v) { return String(v).replace(/\|/g, '\\|'); }
  function pad(n) { return n < 10 ? '0' + n : String(n); }

  /** 从 localStorage 原始字符串恢复；损坏数据不抛异常，回落到空列表并标记 */
  function parseStore(raw) {
    if (!raw) return { tasks: [], recovered: false };
    try {
      var data = JSON.parse(raw);
      var arr = Array.isArray(data) ? data : (data && data.tasks) || [];
      var tasks = arr.map(normalizeTask).filter(Boolean);
      return { tasks: tasks, recovered: tasks.length !== arr.length };
    } catch (e) {
      return { tasks: [], recovered: true, error: String(e) };
    }
  }

  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  return {
    PRIORITIES: PRIORITIES, PRIORITY_LABEL: PRIORITY_LABEL,
    COLUMNS: COLUMNS, COLUMN_LABEL: COLUMN_LABEL,
    uuid: uuid, normalizeTask: normalizeTask, sortTasks: sortTasks,
    stats: stats, isOverdue: isOverdue, filterTasks: filterTasks,
    toMarkdown: toMarkdown, parseStore: parseStore, todayStr: todayStr
  };
});