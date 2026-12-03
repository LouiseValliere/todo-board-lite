/* app.js — DOM 层：渲染 / 拖拽 / 本地存储 / 导出 */
(function () {
  'use strict';
  var C = window.TodoCore;
  var STORE_KEY = 'todo-board-lite:v1';
  var state = { tasks: [], keyword: '' };
  var dragId = null;

  var $ = function (id) { return document.getElementById(id); };

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
    var r = C.parseStore(raw);
    state.tasks = r.tasks;
    if (r.recovered) toast(raw ? '本地数据有损坏条目，已跳过' : '');
    // ?demo=1 仅在本地无数据时载入演示任务（不写入存储，仅用于预览/截图）
    if (!state.tasks.length && new URLSearchParams(location.search).get('demo') === '1') {
      state.tasks = demoTasks();
    }
  }

  function demoTasks() {
    var t = C.todayStr();
    return [
      C.normalizeTask({ title: '整理本周迭代验收结论', priority: 'high', due: t, column: 'doing' }),
      C.normalizeTask({ title: '修复导出 Markdown 时表格转义', priority: 'high', due: '2026-12-05', column: 'todo' }),
      C.normalizeTask({ title: '补充存储损坏的容错测试', priority: 'medium', due: '2026-12-08', column: 'todo' }),
      C.normalizeTask({ title: '写一版使用说明', priority: 'low', note: '含截图与常见问题', column: 'todo' }),
      C.normalizeTask({ title: '三列拖拽联调', priority: 'medium', column: 'done' }),
      C.normalizeTask({ title: '优先级排序规则定稿', priority: 'high', column: 'done' })
    ];
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state.tasks)); }
    catch (e) { toast('保存失败：浏览器存储不可用'); }
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!msg) { el.classList.remove('show'); return; }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function render() {
    var today = C.todayStr();
    var s = C.stats(state.tasks);
    $('stats').innerHTML = '共 <b>' + s.total + '</b> 项 · 进行中 <b>' + s.doing + '</b> · 完成率 <b>' + s.rate + '%</b>';
    C.COLUMNS.forEach(function (col) {
      var listEl = $('list-' + col);
      listEl.innerHTML = '';
      var items = C.sortTasks(state.tasks, col);
      var shown = C.filterTasks(items, state.keyword);
      $('count-' + col).textContent = String(items.length);
      if (!shown.length) {
        listEl.appendChild(el('li', 'empty', state.keyword ? '没有匹配任务' : '暂无任务'));
        return;
      }
      shown.forEach(function (t) { listEl.appendChild(renderTask(t, today)); });
    });
  }

  function renderTask(t, today) {
    var li = el('li', 'task' + (t.column === 'done' ? ' done' : ''));
    li.draggable = true;
    li.dataset.id = t.id;
    li.dataset.priority = t.priority;

    li.appendChild(el('div', 'title', t.title));
    if (t.note) li.appendChild(el('div', 'note', t.note));

    var meta = el('div', 'meta');
    meta.appendChild(el('span', 'badge ' + t.priority, C.PRIORITY_LABEL[t.priority] + '优先'));
    if (t.due) {
      var overdue = C.isOverdue(t, today);
      meta.appendChild(el('span', overdue ? 'overdue' : '', (overdue ? '已逾期 ' : '截止 ') + t.due));
    }

    var ops = el('div', 'ops');
    if (t.column !== 'done') {
      var next = t.column === 'todo' ? 'doing' : 'done';
      var btn = el('button', 'mini', t.column === 'todo' ? '开始' : '完成');
      btn.type = 'button';
      btn.dataset.act = 'move';
      btn.dataset.to = next;
      btn.setAttribute('aria-label', '移动到' + C.COLUMN_LABEL[next]);
      ops.appendChild(btn);
    } else {
      var back = el('button', 'mini', '重开');
      back.type = 'button';
      back.dataset.act = 'move';
      back.dataset.to = 'todo';
      ops.appendChild(back);
    }
    var del = el('button', 'mini', '删除');
    del.type = 'button';
    del.dataset.act = 'delete';
    ops.appendChild(del);
    meta.appendChild(ops);
    li.appendChild(meta);

    li.addEventListener('dragstart', function (e) {
      dragId = t.id;
      li.classList.add('dragging');
      try { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
    });
    li.addEventListener('dragend', function () {
      dragId = null;
      li.classList.remove('dragging');
      document.querySelectorAll('.col.drag-over').forEach(function (c) { c.classList.remove('drag-over'); });
    });
    return li;
  }

  function moveTask(id, column) {
    var t = state.tasks.find(function (x) { return x.id === id; });
    if (!t || t.column === column) return;
    t.column = column;
    t.doneAt = column === 'done' ? Date.now() : null;
    save(); render();
  }

  function addTask(title, priority, due) {
    var t = C.normalizeTask({ title: title, priority: priority, due: due, column: 'todo' });
    if (!t) { toast('任务标题不能为空'); return; }
    state.tasks.push(t);
    save(); render();
  }

  function bind() {
    $('new-form').addEventListener('submit', function (e) {
      e.preventDefault();
      addTask($('new-title').value, $('new-priority').value, $('new-due').value);
      $('new-title').value = ''; $('new-due').value = '';
      $('new-title').focus();
    });

    $('search').addEventListener('input', function () {
      state.keyword = this.value;
      render();
    });

    $('export').addEventListener('click', function () {
      var md = C.toMarkdown(state.tasks);
      var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'todo-' + C.todayStr() + '.md';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      toast('已导出 Markdown');
    });

    $('clear-done').addEventListener('click', function () {
      var n = state.tasks.filter(function (t) { return t.column === 'done'; }).length;
      if (!n) { toast('没有已完成任务'); return; }
      if (!window.confirm('删除 ' + n + ' 条已完成任务？该操作不可撤销。')) return;
      state.tasks = state.tasks.filter(function (t) { return t.column !== 'done'; });
      save(); render(); toast('已清理 ' + n + ' 条');
    });

    document.getElementById('board').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var li = btn.closest('.task');
      if (!li) return;
      if (btn.dataset.act === 'move') moveTask(li.dataset.id, btn.dataset.to);
      if (btn.dataset.act === 'delete') {
        state.tasks = state.tasks.filter(function (t) { return t.id !== li.dataset.id; });
        save(); render();
      }
    });

    C.COLUMNS.forEach(function (col) {
      var zone = document.querySelector('.col[data-col="' + col + '"]');
      zone.addEventListener('dragover', function (e) {
        e.preventDefault();
        try { e.dataTransfer.dropEffect = 'move'; } catch (err) {}
        zone.classList.add('drag-over');
      });
      zone.addEventListener('dragleave', function (e) {
        if (!zone.contains(e.relatedTarget)) zone.classList.remove('drag-over');
      });
      zone.addEventListener('drop', function (e) {
        e.preventDefault();
        zone.classList.remove('drag-over');
        var id = dragId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
        if (id) moveTask(id, col);
      });
    });
  }

  load();
  bind();
  render();
})();