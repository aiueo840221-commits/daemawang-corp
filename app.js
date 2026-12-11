/* (주)대마왕컴퍼니 — 사내 업무 시스템
   순수 HTML/CSS/JS. 열쇠(?room=…&k=…#db=…)가 없으면 잠금 화면부터.
   데이터는 Firebase Realtime Database REST(rooms/<방>_<열쇠>/…)에 저장. */
(function () {
  'use strict';

  /* ============ 기본 상수 ============ */
  var LS = {
    cfg: 'dmw.cfg.v1',
    role: 'dmw.role.v1',
    filter: 'dmw.filter.v1',
    cache: 'dmw.cache.v1',
    company: 'dmw.company.v1'
  };

  var STATUS = {
    todo:     { key: 'todo',     label: '오늘 할 일', icon: '🕘', order: 0 },
    doing:    { key: 'doing',    label: '하는 중',    icon: '⚙️', order: 1 },
    review:   { key: 'review',   label: '사장 검수',  icon: '🔎', order: 2 },
    approval: { key: 'approval', label: '회장 결재',  icon: '👑', order: 3 },
    done:     { key: 'done',     label: '완료',       icon: '✅', order: 4 }
  };
  var STATUS_ORDER = ['todo', 'doing', 'review', 'approval', 'done'];

  /* 직급 사다리 — 낮은 순서부터 */
  var RANKS = [
    { key: 'intern',    label: '호출/인턴', short: '인턴', icon: '⚡', level: 1, group: '호출·인턴',     desc: '부를 때만 움직이는 외부 AI' },
    { key: 'staff',     label: '사원',      short: '사원', icon: '📝', level: 2, group: '사원',          desc: '원고·카피·자료를 만드는 사람' },
    { key: 'deputy',    label: '대리',      short: '대리', icon: '🗂️', level: 3, group: '대리',          desc: '실무를 끝까지 챙기는 사람' },
    { key: 'teamlead',  label: '팀장',      short: '팀장', icon: '📌', level: 4, group: '팀장',          desc: '채널 하나를 책임지는 사람' },
    { key: 'president', label: '사장',      short: '사장', icon: '💼', level: 5, group: '사장',          desc: '총괄 · 1차 검수 · 최종 발행' },
    { key: 'chairman',  label: '회장',      short: '회장', icon: '👑', level: 6, group: '회장',          desc: '대표 · 최종 결정' }
  ];
  var RANK_BY = {};
  RANKS.forEach(function (r) { RANK_BY[r.key] = r; });
  var GROUP_ORDER = ['chairman', 'president', 'teamlead', 'deputy', 'staff', 'intern'];

  var PRIORITY_ICON = { '높음': '🔴', '보통': '🟡', '낮음': '🔵' };

  /* ============ 작은 도구들 ============ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function safeUrl(u) {
    var s = String(u || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    return '';
  }
  function uid(prefix) {
    return (prefix || 'x') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function nowIso() {
    var d = new Date();
    var off = -d.getTimezoneOffset();
    var sign = off >= 0 ? '+' : '-';
    var hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0');
    var mm = String(Math.abs(off) % 60).padStart(2, '0');
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + sign + hh + ':' + mm;
  }
  function timeAgo(iso) {
    if (!iso) return '';
    var t = new Date(iso).getTime();
    if (isNaN(t)) return '';
    var diff = Date.now() - t;
    if (diff < 0) diff = 0;
    var m = Math.floor(diff / 60000);
    if (m < 1) return '방금';
    if (m < 60) return m + '분 전';
    var h = Math.floor(m / 60);
    if (h < 24) return h + '시간 전';
    var d = Math.floor(h / 24);
    if (d === 1) return '어제';
    if (d < 7) return d + '일 전';
    var dt = new Date(t);
    return (dt.getMonth() + 1) + '/' + dt.getDate();
  }
  function dateLabel(iso) {
    if (!iso) return '';
    var t = new Date(iso);
    if (isNaN(t.getTime())) return '';
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return (t.getMonth() + 1) + '월 ' + t.getDate() + '일 ' + pad(t.getHours()) + ':' + pad(t.getMinutes());
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { }
  }
  function load(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function forget(key) { try { localStorage.removeItem(key); } catch (e) { } }

  function toast(msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2400);
  }

  function copyText(text) {
    var done = function () { toast('복사했어요. 다른 창에 붙여넣으면 됩니다.'); };
    var fail = function () { toast('복사가 안 됐어요. 길게 눌러 직접 복사해 주세요.', 3200); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text) ? done() : fail(); });
      return;
    }
    legacyCopy(text) ? done() : fail();
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  /* ============ 상태 ============ */
  var state = {
    cfg: null,
    role: null,
    filter: 'all',
    tab: 'board',
    data: { tasks: {}, members: {}, notices: {}, meta: {} },
    online: false,
    lastSync: null,
    loading: false,
    editingTaskId: null,
    detailId: null
  };

  /* ============ 접속 설정 ============ */
  function parseFromUrl() {
    var q = new URLSearchParams(location.search || '');
    var h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    var db = h.get('db') || q.get('db') || '';
    var room = q.get('room') || h.get('room') || '';
    var key = q.get('k') || q.get('key') || h.get('k') || h.get('key') || '';
    if (!db && !room) return null;
    var cfg = {
      db: db ? db.replace(/\/+$/, '') : '',
      room: room || '',
      key: key || ''
    };
    if (!cfg.db || !cfg.room) return null;
    return cfg;
  }
  function loadCfg() {
    var fromUrl = parseFromUrl();
    if (fromUrl) { store(LS.cfg, fromUrl); return fromUrl; }
    var saved = load(LS.cfg);
    if (saved && saved.db && saved.room) return saved;
    return null;
  }
  function roomPath() {
    var c = state.cfg;
    if (!c) return '';
    return c.key ? (c.room + '_' + c.key) : c.room;
  }
  function baseUrl() {
    return state.cfg.db.replace(/\/+$/, '') + '/rooms/' + encodeURIComponent(roomPath());
  }
  function apiUrl(path) {
    return baseUrl() + '/' + path + '.json';
  }
  function siteLink() {
    if (!state.cfg) return '';
    var q = '?room=' + encodeURIComponent(state.cfg.room);
    if (state.cfg.key) q += '&k=' + encodeURIComponent(state.cfg.key);
    return location.origin + location.pathname + q + '#db=' + encodeURIComponent(state.cfg.db);
  }

  /* ============ DB 통신 ============ */
  function request(url, opts) {
    var o = opts || {};
    o.cache = 'no-store';
    o.headers = o.headers || {};
    if (o.body && !o.headers['Content-Type']) o.headers['Content-Type'] = 'application/json';
    return fetch(url, o).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
        if (!res.ok) {
          var msg = (data && data.error) ? data.error : ('HTTP ' + res.status);
          var err = new Error(msg);
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }
  function apiGet(path) { return request(apiUrl(path)); }
  function apiPut(path, value) {
    return request(apiUrl(path), { method: 'PUT', body: JSON.stringify(value) });
  }
  function apiPatch(path, value) {
    return request(apiUrl(path), { method: 'PATCH', body: JSON.stringify(value) });
  }
  function apiDelete(path) {
    return request(apiUrl(path), { method: 'DELETE' });
  }

  function setBadge(kind, text) {
    var el = $('#dbBadge');
    if (!el) return;
    el.classList.remove('ok', 'bad', 'busy');
    el.classList.add(kind);
    $('#dbText').textContent = text;
  }

  /* ============ 데이터 다듬기 ============ */
  function normalizeMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) {
      var v = raw[k];
      if (!v || typeof v !== 'object') return;
      if (!v.id) v.id = k;
      out[v.id] = v;
    });
    return out;
  }
  function commentsOf(t) {
    var c = t && t.comments;
    if (!c) return [];
    var arr = [];
    if (Array.isArray(c)) {
      arr = c.filter(Boolean).slice();
    } else if (typeof c === 'object') {
      arr = Object.keys(c).map(function (k) {
        var v = c[k] || {};
        if (!v.id) v.id = k;
        return v;
      });
    }
    return arr.sort(function (a, b) { return String(a.at || '').localeCompare(String(b.at || '')); });
  }
  function tasksArray() {
    return Object.keys(state.data.tasks).map(function (k) { return state.data.tasks[k]; });
  }
  function membersArray() {
    return Object.keys(state.data.members).map(function (k) { return state.data.members[k]; })
      .sort(function (a, b) {
        var la = (RANK_BY[a.rank] || RANK_BY.intern).level;
        var lb = (RANK_BY[b.rank] || RANK_BY.intern).level;
        if (la !== lb) return lb - la;
        return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
      });
  }
  function rankOf(m) { return RANK_BY[(m && m.rank) || 'intern'] || RANK_BY.intern; }
  function roleName() {
    var m = state.role ? state.data.members[state.role] : null;
    if (!m) return '대마왕 회장';
    return (m.name || '') + ' ' + rankOf(m).short;
  }
  function roleIcon() {
    var m = state.role ? state.data.members[state.role] : null;
    return m ? rankOf(m).icon : '👑';
  }
  function currentMember() {
    if (state.role && state.data.members[state.role]) return state.data.members[state.role];
    var arr = membersArray();
    for (var i = 0; i < arr.length; i++) if (arr[i].rank === 'chairman') return arr[i];
    return arr[0] || null;
  }
  function isChairman() {
    var m = currentMember();
    return !!m && m.rank === 'chairman';
  }
  function counts() {
    var c = { all: 0, todo: 0, doing: 0, review: 0, approval: 0, done: 0 };
    tasksArray().forEach(function (t) {
      c.all++;
      var s = STATUS[t.status] ? t.status : 'todo';
      c[s]++;
    });
    return c;
  }
  function sortedTasks(filter) {
    var arr = tasksArray().filter(function (t) {
      return filter === 'all' || (t.status || 'todo') === filter;
    });
    var prioRank = { '높음': 0, '보통': 1, '낮음': 2 };
    arr.sort(function (a, b) {
      var sa = (STATUS[a.status] || STATUS.todo).order;
      var sb = (STATUS[b.status] || STATUS.todo).order;
      if (sa !== sb) return sa - sb;
      var pa = prioRank[a.priority] == null ? 1 : prioRank[a.priority];
      var pb = prioRank[b.priority] == null ? 1 : prioRank[b.priority];
      if (pa !== pb) return pa - pb;
      return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
    });
    return arr;
  }

  /* ============ 불러오기 ============ */
  function loadData(opts) {
    var silent = opts && opts.silent;
    if (!state.cfg) return Promise.resolve();
    if (state.loading) return Promise.resolve();
    state.loading = true;
    if (!silent) setBadge('busy', '연결 중…');

    var get = function (p) {
      return apiGet(p).catch(function (e) { return { __error: e }; });
    };
    return Promise.all([
      get('tasks'), get('members'), get('notices'), get('meta')
    ]).then(function (res) {
      var tasks = res[0], members = res[1], notices = res[2], meta = res[3];
      var failed = [tasks, members, notices, meta].some(function (r) { return r && r.__error; });
      var denied = [tasks, members, notices, meta].some(function (r) { return r && r.__error && (r.__error.status === 401 || r.__error.status === 403); });

      if (denied) {
        setBadge('bad', '연결 안 됨');
        state.online = false;
        toast('열쇠가 맞지 않아요. 회사에서 받은 링크로 다시 열어 주세요.', 3600);
        if (!Object.keys(state.data.members).length) {
          showGate();
          var ge = $('#gateError');
          if (ge) {
            ge.textContent = '열쇠가 맞지 않아요. 링크를 다시 확인하거나 아래 값을 고쳐 주세요.';
            ge.hidden = false;
          }
        }
        return;
      }
      if (failed && tasks && tasks.__error && !state.lastSync) {
        // 첫 접속인데 통신 자체가 실패 → 저장해 둔 자료라도 보여 줌
        var cached = load(LS.cache);
        if (cached) {
          state.data = cached;
          setBadge('bad', '오프라인');
          renderAll();
          return;
        }
      }

      if (!(tasks && tasks.__error)) state.data.tasks = normalizeMap(tasks);
      if (!(members && members.__error)) state.data.members = normalizeMap(members);
      if (!(notices && notices.__error)) state.data.notices = normalizeMap(notices);
      if (!(meta && meta.__error)) state.data.meta = (meta && typeof meta === 'object') ? meta : {};

      if (failed) {
        state.online = false;
        setBadge('bad', '일부 연결 지연');
      } else {
        state.online = true;
        state.lastSync = Date.now();
        setBadge('ok', '연결됨');
      }

      ensureRole();
      renderAll();
      store(LS.cache, {
        tasks: state.data.tasks,
        members: state.data.members,
        notices: state.data.notices,
        meta: state.data.meta
      });
    }).catch(function () {
      state.online = false;
      setBadge('bad', '오프라인');
    }).then(function () {
      state.loading = false;
    });
  }

  function ensureRole() {
    var saved = state.role || load(LS.role);
    if (saved && state.data.members[saved]) { state.role = saved; renderRoleChip(); return; }
    var arr = membersArray();
    var pick = null;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].name === '대마왕') { pick = arr[i]; break; }
    }
    if (!pick) for (var j = 0; j < arr.length; j++) if (arr[j].rank === 'chairman') { pick = arr[j]; break; }
    if (!pick) pick = arr[0] || null;
    state.role = pick ? pick.id : null;
    if (state.role) store(LS.role, state.role);
    renderRoleChip();
  }

  /* ============ 그리기: 공통 ============ */
  function renderAll() {
    renderRoleChip();
    renderBoard();
    renderApprovals();
    renderOrg();
    renderNotices();
    renderApprovalCount();
  }

  function renderRoleChip() {
    var icon = $('#roleIcon'), name = $('#roleName');
    if (!icon || !name) return;
    icon.textContent = roleIcon();
    name.textContent = roleName();
  }

  function renderApprovalCount() {
    var el = $('#approvalCount');
    if (!el) return;
    var n = tasksArray().filter(function (t) { return t.status === 'approval'; }).length;
    el.textContent = String(n);
    el.classList.toggle('zero', n === 0);
  }

  function memberBadgeHtml(m) {
    if (!m) return '<span class="who"><span class="avatar">❔</span>담당 없음</span>';
    var r = rankOf(m);
    return '<span class="who" title="' + esc(r.label) + '"><span class="avatar">' + r.icon + '</span>' +
      esc(m.name) + ' ' + esc(r.short) + '</span>';
  }

  /* ============ 그리기: 업무 보드 ============ */
  function renderBoard() {
    var c = counts();
    var sum = $('#summary');
    if (sum) {
      sum.innerHTML =
        tile('total', c.all, '전체') +
        tile('s-doing', c.doing, '하는 중') +
        tile('s-review', c.review, '사장 검수') +
        tile('s-approval', c.approval, '회장 결재') +
        tile('s-done', c.done, '완료');
    }
    function tile(cls, n, label) {
      return '<div class="sum-tile ' + cls + '"><div class="n">' + n + '</div><div class="l">' + esc(label) + '</div></div>';
    }

    var chips = $('#statusChips');
    if (chips) {
      var defs = [['all', '전체', c.all]].concat(STATUS_ORDER.map(function (k) {
        return [k, STATUS[k].label, c[k]];
      }));
      chips.innerHTML = defs.map(function (d) {
        return '<button type="button" class="chip' + (state.filter === d[0] ? ' on' : '') + '" data-filter="' + d[0] + '">' +
          (d[0] === 'all' ? '🗂️ ' : STATUS[d[0]].icon + ' ') + esc(d[1]) + '<span class="c">' + d[2] + '</span></button>';
      }).join('');
    }

    var grid = $('#taskGrid');
    var empty = $('#boardEmpty');
    if (!grid) return;
    var list = sortedTasks(state.filter);
    grid.innerHTML = list.map(taskCard).join('');
    if (empty) empty.hidden = list.length > 0;

    var newBtn = $('#newTaskBtn');
    if (newBtn) newBtn.disabled = false;
  }

  function taskCard(t) {
    var m = state.data.members[t.assignee];
    var st = STATUS[t.status] || STATUS.todo;
    var cs = commentsOf(t);
    var link = safeUrl(t.link);
    var noteText = t.note ? String(t.note) : '';
    var shortNote = noteText.length > 120 ? noteText.slice(0, 120) + '…' : noteText;

    var actions = '';
    if (t.status === 'todo') {
      actions = '<button type="button" class="mini-btn" data-act="status" data-id="' + esc(t.id) + '" data-to="doing">▶️ 시작하기</button>';
    } else if (t.status === 'doing') {
      actions = '<button type="button" class="mini-btn" data-act="status" data-id="' + esc(t.id) + '" data-to="review">📤 사장 검수로</button>';
    } else if (t.status === 'review') {
      actions = '<button type="button" class="mini-btn" data-act="toApproval" data-id="' + esc(t.id) + '">👑 회장 결재로</button>';
    } else if (t.status === 'approval') {
      actions = '<button type="button" class="mini-btn ok" data-act="approve" data-id="' + esc(t.id) + '">✅ 승인</button>' +
        '<button type="button" class="mini-btn warn" data-act="revise" data-id="' + esc(t.id) + '">↩️ 수정 요청</button>';
    } else {
      actions = '<button type="button" class="mini-btn" data-act="status" data-id="' + esc(t.id) + '" data-to="doing">↩️ 다시 열기</button>';
    }

    return '<article class="task st-' + esc(t.status || 'todo') + '" data-id="' + esc(t.id) + '">' +
      '<div class="task-top">' +
        memberBadgeHtml(m) +
        (t.channel ? '<span class="tag">#' + esc(t.channel) + '</span>' : '') +
        (t.priority === '높음' ? '<span class="prio">● 높음</span>' : '') +
        '<span class="status st-' + esc(t.status || 'todo') + '">' + st.icon + ' ' + esc(st.label) + '</span>' +
      '</div>' +
      '<h3 data-act="open" data-id="' + esc(t.id) + '">' + esc(t.title || '제목 없음') + '</h3>' +
      (shortNote ? '<p class="note">' + esc(shortNote) + '</p>' : '') +
      (t.result ? '<div class="result"><span class="rlabel">결과물</span>' + esc(String(t.result).slice(0, 220)) +
        (link ? ' <a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">↗ 링크</a>' : '') + '</div>' : '') +
      (t.reviewNote && t.status === 'approval' ? '<div class="review-memo"><b>사장 검수 메모</b>' + esc(String(t.reviewNote).slice(0, 200)) + '</div>' : '') +
      (cs.length ? '<div class="comments-mini">💬 <b>' + esc(cs[cs.length - 1].by || '') + '</b> ' + esc(String(cs[cs.length - 1].text || '').slice(0, 60)) + (cs.length > 1 ? ' 외 ' + (cs.length - 1) : '') + '</div>' : '') +
      '<div class="task-actions">' + actions +
        '<button type="button" class="mini-btn" data-act="open" data-id="' + esc(t.id) + '">자세히</button>' +
      '</div>' +
      '<div class="meta-row"><span>' + esc(dateLabel(t.updatedAt || t.createdAt)) + '</span>' +
        (t.priority ? '<span>' + (PRIORITY_ICON[t.priority] || '') + ' ' + esc(t.priority) + '</span>' : '') +
      '</div>' +
    '</article>';
  }

  /* ============ 그리기: 결재함 ============ */
  function renderApprovals() {
    var wrap = $('#approvalList');
    if (!wrap) return;
    var list = tasksArray().filter(function (t) { return t.status === 'approval'; })
      .sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); });
    var empty = $('#approvalEmpty');
    if (empty) empty.hidden = list.length > 0;
    wrap.innerHTML = list.map(approvalCard).join('');
  }

  function approvalCard(t) {
    var m = state.data.members[t.assignee];
    var link = safeUrl(t.link);
    var cs = commentsOf(t);
    return '<article class="approval" data-id="' + esc(t.id) + '">' +
      '<div class="approval-head">' +
        '<h3>' + esc(t.title || '제목 없음') + '</h3>' +
        memberBadgeHtml(m) +
        (t.channel ? '<span class="tag">#' + esc(t.channel) + '</span>' : '') +
        '<span class="status st-approval">👑 회장 결재</span>' +
      '</div>' +
      '<div class="approval-body">' +
        '<div class="kv"><div class="k">지시 내용</div><div class="v' + (t.note ? '' : ' empty') + '">' + (t.note ? esc(t.note) : '적힌 내용 없음') + '</div></div>' +
        '<div class="kv"><div class="k">결과물</div><div class="v' + (t.result ? '' : ' empty') + '">' +
          (t.result ? esc(t.result) : '아직 결과물이 없어요') +
          (link ? '<br><a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">↗ ' + esc(link) + '</a>' : '') +
        '</div></div>' +
        (t.reviewNote ? '<div class="review-memo"><b>사장 1차 검수 메모</b>' + esc(t.reviewNote) + '</div>' : '') +
        (cs.length ? '<div class="kv"><div class="k">의견</div><div class="v">' + cs.map(function (c) {
          return '<div class="comment"><span class="cby">' + esc(c.by || '') + '</span><span class="ctext">' + esc(c.text || '') + '</span>' +
            '<span class="cat">' + esc(timeAgo(c.at)) + '</span></div>';
        }).join('') + '</div></div>' : '') +
      '</div>' +
      '<div class="approval-foot">' +
        '<button type="button" class="primary-btn green" data-act="approve" data-id="' + esc(t.id) + '">✅ 승인 (완료)</button>' +
        '<button type="button" class="ghost-btn" data-act="revise" data-id="' + esc(t.id) + '">↩️ 수정 요청</button>' +
        '<button type="button" class="ghost-btn" data-act="open" data-id="' + esc(t.id) + '">자세히</button>' +
      '</div>' +
    '</article>';
  }

  /* ============ 그리기: 조직도 ============ */
  function renderOrg() {
    var wrap = $('#orgTree');
    if (!wrap) return;
    var list = membersArray();
    var groups = {};
    list.forEach(function (m) {
      var k = rankOf(m).key;
      (groups[k] = groups[k] || []).push(m);
    });

    var html = GROUP_ORDER.map(function (key) {
      var arr = groups[key];
      if (!arr || !arr.length) return '';
      var r = RANK_BY[key];
      var cardsHtml = arr.map(memberCard).join('');
      return '<div class="org-level">' +
        '<div class="org-level-head"><span class="lvl-badge">' + r.icon + ' ' + esc(r.group) + '</span>' +
        '<span class="lvl-desc">' + esc(r.desc) + '</span></div>' +
        '<div class="org-level-cards">' + cardsHtml + '</div>' +
      '</div>';
    }).join('');

    if (!html) {
      html = '<div class="empty"><div class="empty-ico">🏢</div><p>아직 등록된 직원이 없어요.</p>' +
        '<button class="ghost-btn" type="button" data-act="addMember">+ 직원 추가</button></div>';
    }
    wrap.innerHTML = html;
  }

  function memberCard(m) {
    var r = rankOf(m);
    var duties = Array.isArray(m.duties) ? m.duties : (m.duties ? [m.duties] : []);
    var open = tasksArray().filter(function (t) { return t.assignee === m.id && t.status !== 'done'; });
    var maxOpen = 1;
    membersArray().forEach(function (x) {
      var n = tasksArray().filter(function (t) { return t.assignee === x.id && t.status !== 'done'; }).length;
      if (n > maxOpen) maxOpen = n;
    });
    var pct = Math.round((open.length / maxOpen) * 100);
    var callable = m.callable !== false && (m.callable === true || r.key === 'intern');

    return '<div class="member ' + esc(r.key) + '" data-mid="' + esc(m.id) + '">' +
      '<div class="member-head">' +
        '<div class="member-avatar">' + r.icon + '</div>' +
        '<div style="min-width:0">' +
          '<div class="member-name"><strong>' + esc(m.name) + '</strong>' +
            '<span class="rank-pill ' + esc(r.key) + '">' + esc(r.label) + '</span>' +
            (callable ? '<span class="rank-pill" style="background:#fff4d6;color:#a97c0d">⚡ 호출</span>' :
              '<span class="rank-pill" style="background:#e5f7ee;color:#1f9d63">🟢 상주</span>') +
          '</div>' +
          '<div class="member-role">' + esc(m.role || r.desc) + '</div>' +
        '</div>' +
      '</div>' +
      (duties.length ? '<div class="duty-list">' + duties.map(function (d) {
        return '<span class="duty">' + esc(d) + '</span>';
      }).join('') + '</div>' : '') +
      '<div class="member-stats"><span>맡은 업무 ' + open.length + '건</span><span class="bar"><i style="width:' + pct + '%"></i></span></div>' +
      '<div class="member-actions">' +
        '<button type="button" class="mini-btn" data-act="promote" data-mid="' + esc(m.id) + '"' + (r.key === 'chairman' ? ' disabled' : '') + '>▲ 승진</button>' +
        '<button type="button" class="mini-btn" data-act="demote" data-mid="' + esc(m.id) + '"' + (r.key === 'intern' ? ' disabled' : '') + '>▼ 강등</button>' +
        (callable ? '<button type="button" class="mini-btn" data-act="call" data-mid="' + esc(m.id) + '" style="border-color:#f0dfae;background:#fffaf0;color:#a97c0d">📋 호출 지시 복사</button>' : '') +
        '<button type="button" class="mini-btn" data-act="assign" data-mid="' + esc(m.id) + '">+ 업무 주기</button>' +
      '</div>' +
    '</div>';
  }

  /* ============ 그리기: 공지 ============ */
  function renderNotices() {
    var sel = $('#noticeAuthor');
    if (sel) {
      var cur = sel.value;
      sel.innerHTML = membersArray().map(function (m) {
        return '<option value="' + esc(m.id) + '">' + esc(m.name) + ' ' + esc(rankOf(m).short) + '</option>';
      }).join('');
      if (cur && state.data.members[cur]) sel.value = cur;
      else if (state.role && state.data.members[state.role]) sel.value = state.role;
    }

    var list = $('#noticeList');
    if (!list) return;
    var arr = Object.keys(state.data.notices).map(function (k) { return state.data.notices[k]; })
      .sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); });
    if (!arr.length) {
      list.innerHTML = '<div class="empty"><div class="empty-ico">📢</div><p>첫 공지를 남겨 보세요.</p></div>';
      return;
    }
    list.innerHTML = arr.map(function (n) {
      return '<article class="notice" data-nid="' + esc(n.id) + '">' +
        '<div class="notice-head">' +
          '<h4>' + esc(n.title || '공지') + '</h4>' +
          '<span class="notice-by">' + esc(n.author || '') + '</span>' +
          '<span class="notice-time">' + esc(dateLabel(n.at) || timeAgo(n.at)) + '</span>' +
          '<button type="button" class="mini-btn del" data-act="delNotice" data-nid="' + esc(n.id) + '">삭제</button>' +
        '</div>' +
        (n.body ? '<div class="notice-body">' + esc(n.body) + '</div>' : '') +
      '</article>';
    }).join('');
  }

  /* ============ 업무 상세 ============ */
  function openDetail(id) {
    var t = state.data.tasks[id];
    if (!t) return;
    state.detailId = id;
    renderDetail();
    openModal('detailModal');
  }

  function renderDetail() {
    var t = state.data.tasks[state.detailId];
    if (!t) { closeModal('detailModal'); return; }
    var m = state.data.members[t.assignee];
    var st = STATUS[t.status] || STATUS.todo;
    var cs = commentsOf(t);
    var link = safeUrl(t.link);
    $('#detailTitle').textContent = t.title || '업무';

    var body =
      '<div class="detail-badges">' + memberBadgeHtml(m) +
        (t.channel ? '<span class="tag">#' + esc(t.channel) + '</span>' : '') +
        '<span class="status ' + 'st-' + esc(t.status || 'todo') + '">' + st.icon + ' ' + esc(st.label) + '</span>' +
        (t.priority ? '<span class="tag">' + (PRIORITY_ICON[t.priority] || '') + ' ' + esc(t.priority) + '</span>' : '') +
      '</div>' +
      '<div class="detail-section"><div class="lbl">지시 내용</div>' +
        (t.note ? '<div class="detail-note">' + esc(t.note) + '</div>' : '<div class="detail-note" style="color:#8c97a9">적힌 내용이 없어요.</div>') +
      '</div>' +
      '<div class="detail-section"><div class="lbl">결과물 · 링크 (여기에 적으면 회장님 화면에도 바로 보여요)</div>' +
        '<textarea id="dResult" rows="3" placeholder="결과물 요약 (예: 릴스 1편 업로드 완료, 링크 첨부)">' + esc(t.result || '') + '</textarea>' +
        '<input id="dLink" type="url" placeholder="링크 (https://…)" value="' + esc(link && t.link ? t.link : '') + '">' +
        '<div><button type="button" class="mini-btn" data-act="saveResult" data-id="' + esc(t.id) + '">💾 결과물 저장</button></div>' +
      '</div>' +
      '<div class="detail-section"><div class="lbl">사장 1차 검수 메모</div>' +
        '<textarea id="dReview" rows="2" placeholder="검수하면서 본 것, 회장님이 봐 주셨으면 하는 점">' + esc(t.reviewNote || '') + '</textarea>' +
        '<div><button type="button" class="mini-btn" data-act="saveReview" data-id="' + esc(t.id) + '">💾 검수 메모 저장</button></div>' +
      '</div>' +
      '<div class="detail-section"><div class="lbl">의견 (' + cs.length + ')</div>' +
        (cs.length ? cs.map(function (c) {
          return '<div class="comment"><span class="cby">' + esc(c.by || '') + '</span><span class="ctext">' + esc(c.text || '') + '</span>' +
            '<span class="cat">' + esc(timeAgo(c.at)) + '</span></div>';
        }).join('') : '<div class="hint">아직 의견이 없어요.</div>') +
        '<div class="comment-add">' +
          '<input id="dComment" type="text" placeholder="한 줄 의견 남기기" maxlength="300">' +
          '<button type="button" class="mini-btn" data-act="addComment" data-id="' + esc(t.id) + '">남기기</button>' +
        '</div>' +
      '</div>' +
      '<div class="hint">만든 때 ' + esc(dateLabel(t.createdAt) || '-') + ' · 마지막 수정 ' + esc(dateLabel(t.updatedAt) || '-') + '</div>';

    $('#detailBody').innerHTML = body;

    var foot = '';
    if (t.status === 'todo') foot = '<button type="button" class="ghost-btn" data-act="status" data-id="' + esc(t.id) + '" data-to="doing">▶️ 시작하기</button>';
    else if (t.status === 'doing') foot = '<button type="button" class="primary-btn" data-act="status" data-id="' + esc(t.id) + '" data-to="review">📤 사장 검수로 넘기기</button>';
    else if (t.status === 'review') foot = '<button type="button" class="primary-btn gold" data-act="toApproval" data-id="' + esc(t.id) + '">👑 회장 결재로 올리기</button>';
    else if (t.status === 'approval') foot = '<button type="button" class="primary-btn green" data-act="approve" data-id="' + esc(t.id) + '">✅ 승인 (완료)</button>' +
      '<button type="button" class="ghost-btn" data-act="revise" data-id="' + esc(t.id) + '">↩️ 수정 요청</button>';
    else foot = '<button type="button" class="ghost-btn" data-act="status" data-id="' + esc(t.id) + '" data-to="doing">↩️ 다시 열기</button>';
    foot += '<button type="button" class="ghost-btn danger" data-act="deleteTask" data-id="' + esc(t.id) + '">🗑 삭제</button>';
    foot += '<button type="button" class="ghost-btn" data-close="detailModal">닫기</button>';
    $('#detailFoot').innerHTML = foot;
  }

  /* ============ 쓰기 동작 ============ */
  function setStatus(id, to, extra) {
    var t = state.data.tasks[id];
    if (!t) return Promise.resolve(false);
    var patch = Object.assign({ status: to, updatedAt: nowIso() }, extra || {});
    if (to === 'done') patch.doneAt = nowIso();
    return apiPatch('tasks/' + id, patch).then(function () {
      Object.assign(t, patch);
      toast('“' + STATUS[to].label + '”으로 옮겼어요');
      return loadData({ silent: true });
    }).then(function () {
      if (state.detailId === id) renderDetail();
      return true;
    }).catch(function (e) {
      toast('저장이 안 됐어요: ' + (e.message || e), 3200);
      return false;
    });
  }

  function approveTask(id) {
    var t = state.data.tasks[id];
    if (!t) return;
    if (!isChairman()) {
      var ok = window.confirm('지금은 회장 역할이 아니에요.\n회장 결재는 회장님만 하는 게 원칙인데, 그래도 승인할까요?');
      if (!ok) return;
    }
    setStatus(id, 'done', { approvedBy: roleName(), approvedAt: nowIso() }).then(function (ok) {
      if (ok) toast('승인 완료! 수고했어요 👑', 3000);
    });
  }

  function askText(opts) {
    return new Promise(function (resolve) {
      $('#askTitle').textContent = opts.title || '메모';
      $('#askDesc').textContent = opts.desc || '';
      $('#askText').value = opts.value || '';
      $('#askText').placeholder = opts.placeholder || '';
      $('#askOk').textContent = opts.okText || '확인';
      $('#askModal').dataset.required = opts.required ? '1' : '';
      $('#askModal').hidden = false;
      document.body.style.overflow = 'hidden';
      setTimeout(function () { $('#askText').focus(); }, 60);
      askText._resolve = resolve;
    });
  }
  function closeAsk(ok) {
    var val = $('#askText').value.trim();
    if (ok && $('#askModal').dataset.required && !val) {
      toast('내용을 적어 주세요.');
      return;
    }
    $('#askModal').hidden = true;
    document.body.style.overflow = '';
    var r = askText._resolve;
    askText._resolve = null;
    if (r) r(ok ? val : null);
  }

  function requestRevision(id) {
    var t = state.data.tasks[id];
    askText({
      title: '↩️ 수정 요청',
      desc: '어디를 어떻게 고치면 되는지 적어 주세요. 담당자에게 그대로 전달돼요.',
      placeholder: '예: 2번째 컷 자막이 잘려요. 폰트 키우고 다시 올려 주세요.',
      okText: '수정 요청 보내기',
      required: true
    }).then(function (text) {
      if (text == null) return;
      var cid = uid('c');
      var comment = { by: roleName(), text: text, at: nowIso() };
      return apiPatch('tasks/' + id, {
        status: 'doing',
        updatedAt: nowIso(),
        ['comments/' + cid]: comment
      }).then(function () {
        if (state.data.tasks[id]) Object.assign(state.data.tasks[id], { status: 'doing' });
        toast('수정 요청을 보냈어요');
        return loadData({ silent: true });
      }).then(function () {
        if (state.detailId === id) renderDetail();
      });
    }).catch(function (e) { toast('보내지 못했어요: ' + (e.message || e), 3200); });
  }

  function toApproval(id) {
    var t = state.data.tasks[id];
    if (!t) return;
    askText({
      title: '👑 회장 결재로 올리기',
      desc: '회장님이 보실 1차 검수 메모를 남겨 주세요. (비워도 됩니다)',
      value: t.reviewNote || '',
      placeholder: '예: 릴스 1편 업로드 완료. 링크·자막 확인했습니다.',
      okText: '결재 올리기'
    }).then(function (text) {
      if (text == null) return;
      return setStatus(id, 'approval', { reviewNote: text, reviewedBy: roleName() });
    });
  }

  function saveResult(id) {
    var t = state.data.tasks[id];
    var res = ($('#dResult') || {}).value || '';
    var link = ($('#dLink') || {}).value || '';
    if (link && !safeUrl(link)) { toast('링크는 https:// 로 시작해야 해요.'); return; }
    apiPatch('tasks/' + id, { result: res.trim(), link: link.trim(), updatedAt: nowIso() }).then(function () {
      if (t) Object.assign(t, { result: res.trim(), link: link.trim() });
      toast('결과물을 저장했어요');
      return loadData({ silent: true });
    }).then(function () { if (state.detailId === id) renderDetail(); })
      .catch(function (e) { toast('저장 실패: ' + (e.message || e), 3200); });
  }

  function saveReview(id) {
    var memo = ($('#dReview') || {}).value || '';
    var t = state.data.tasks[id];
    apiPatch('tasks/' + id, { reviewNote: memo.trim(), reviewedBy: roleName(), updatedAt: nowIso() }).then(function () {
      if (t) Object.assign(t, { reviewNote: memo.trim() });
      toast('검수 메모를 저장했어요');
      return loadData({ silent: true });
    }).then(function () { if (state.detailId === id) renderDetail(); })
      .catch(function (e) { toast('저장 실패: ' + (e.message || e), 3200); });
  }

  function addComment(id) {
    var input = $('#dComment');
    var text = input ? input.value.trim() : '';
    if (!text) { toast('남길 의견을 적어 주세요.'); return; }
    var cid = uid('c');
    var comment = { by: roleName(), text: text, at: nowIso() };
    var patch = {};
    patch['comments/' + cid] = comment;
    patch.updatedAt = nowIso();
    apiPatch('tasks/' + id, patch).then(function () {
      var t = state.data.tasks[id];
      if (t) {
        t.comments = t.comments || {};
        t.comments[cid] = comment;
      }
      return loadData({ silent: true });
    }).then(function () { if (state.detailId === id) renderDetail(); })
      .catch(function (e) { toast('의견을 남기지 못했어요: ' + (e.message || e), 3200); });
  }

  function deleteTask(id) {
    var t = state.data.tasks[id];
    if (!t) return;
    if (!window.confirm('“' + (t.title || '업무') + '”를 지울까요?\n지운 업무는 되돌릴 수 없어요.')) return;
    apiDelete('tasks/' + id).then(function () {
      delete state.data.tasks[id];
      closeModal('detailModal');
      toast('업무를 지웠어요');
      return loadData({ silent: true });
    }).catch(function (e) { toast('지우지 못했어요: ' + (e.message || e), 3200); });
  }

  /* ============ 새 업무 ============ */
  function openNewTask(assigneeId) {
    state.editingTaskId = null;
    $('#taskModalTitle').textContent = '새 업무 지시';
    $('#fTitle').value = '';
    $('#fChannel').value = '';
    $('#fNote').value = '';
    $('#fPriority').value = '보통';
    $('#taskFormError').hidden = true;
    fillAssigneeOptions(assigneeId || state.role);
    $('#taskSaveBtn').textContent = '지시 보내기';
    openModal('taskModal');
    setTimeout(function () { $('#fTitle').focus(); }, 80);
  }

  function fillAssigneeOptions(selected) {
    var sel = $('#fAssignee');
    sel.innerHTML = membersArray().map(function (m) {
      return '<option value="' + esc(m.id) + '">' + esc(m.name) + ' ' + esc(rankOf(m).short) + '</option>';
    }).join('');
    if (selected && state.data.members[selected]) sel.value = selected;
  }

  function saveNewTask() {
    var title = $('#fTitle').value.trim();
    var assignee = $('#fAssignee').value;
    var channel = $('#fChannel').value.trim();
    var note = $('#fNote').value.trim();
    var priority = $('#fPriority').value;
    var err = $('#taskFormError');
    if (!title) {
      err.textContent = '업무 제목을 적어 주세요.';
      err.hidden = false;
      $('#fTitle').focus();
      return;
    }
    if (!assignee || !state.data.members[assignee]) {
      err.textContent = '담당자를 골라 주세요. 먼저 조직도에서 직원을 등록해야 해요.';
      err.hidden = false;
      return;
    }
    err.hidden = true;
    var id = uid('t');
    var now = nowIso();
    var task = {
      id: id, title: title, assignee: assignee, channel: channel, note: note,
      priority: priority, status: 'todo', result: '', link: '',
      createdAt: now, updatedAt: now, createdBy: roleName()
    };
    $('#taskSaveBtn').disabled = true;
    apiPut('tasks/' + id, task).then(function () {
      state.data.tasks[id] = task;
      closeModal('taskModal');
      toast('업무를 보냈어요 📤', 2600);
      return loadData({ silent: true });
    }).catch(function (e) {
      err.textContent = '보내지 못했어요: ' + (e.message || e);
      err.hidden = false;
    }).then(function () {
      $('#taskSaveBtn').disabled = false;
    });
  }

  /* ============ 직원 추가 / 승진·강등 ============ */
  function addMember() {
    $('#mName').value = '';
    $('#mRank').value = 'intern';
    $('#mCallable').value = 'true';
    $('#mRole').value = '';
    $('#mDuties').value = '';
    $('#memberFormError').hidden = true;
    openModal('memberModal');
    setTimeout(function () { $('#mName').focus(); }, 80);
  }

  function saveMember() {
    var name = $('#mName').value.trim();
    var err = $('#memberFormError');
    if (!name) {
      err.textContent = '이름을 적어 주세요.';
      err.hidden = false;
      return;
    }
    var id = uid('m');
    var member = {
      id: id,
      name: name,
      rank: $('#mRank').value,
      callable: $('#mCallable').value === 'true',
      role: $('#mRole').value.trim(),
      duties: $('#mDuties').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
      joinedAt: nowIso(),
      order: Object.keys(state.data.members).length + 1
    };
    $('#memberSaveBtn').disabled = true;
    apiPut('members/' + id, member).then(function () {
      state.data.members[id] = member;
      closeModal('memberModal');
      toast(member.name + ' 님을 ' + rankOf(member).label + '으로 등록했어요');
      return loadData({ silent: true });
    }).catch(function (e) {
      err.textContent = '등록하지 못했어요: ' + (e.message || e);
      err.hidden = false;
    }).then(function () {
      $('#memberSaveBtn').disabled = false;
    });
  }

  function changeRank(mid, dir) {
    var m = state.data.members[mid];
    if (!m) return;
    var r = rankOf(m);
    var idx = RANKS.map(function (x) { return x.key; }).indexOf(r.key);
    var next = RANKS[idx + dir];
    if (!next) { toast(dir > 0 ? '이미 가장 높은 직급이에요.' : '이미 가장 낮은 직급이에요.'); return; }
    if (next.key === 'chairman') {
      var hasChair = membersArray().some(function (x) { return x.rank === 'chairman' && x.id !== mid; });
      if (hasChair && !window.confirm('회장이 두 명이 됩니다. ' + m.name + ' 님을 회장으로 올릴까요?')) return;
    }
    apiPatch('members/' + mid, { rank: next.key, rankChangedAt: nowIso() }).then(function () {
      m.rank = next.key;
      toast(m.name + ' → ' + next.label + (dir > 0 ? ' 승진 🎉' : ' 강등'));
      return loadData({ silent: true });
    }).catch(function (e) { toast('직급을 바꾸지 못했어요: ' + (e.message || e), 3200); });
  }

  /* ============ 복사용 글 ============ */
  function memberTasksText(m) {
    var arr = tasksArray().filter(function (t) { return t.assignee === m.id && t.status !== 'done'; });
    if (!arr.length) return '- 지금 맡은 업무 없음 (새 지시를 기다리는 중)';
    return arr.map(function (t) {
      return '- [' + (STATUS[t.status] || STATUS.todo).label + '] ' + (t.title || '') +
        (t.channel ? ' / #' + t.channel : '') +
        (t.result ? '\n    · 결과물: ' + String(t.result).slice(0, 160) : '') +
        (safeUrl(t.link) ? '\n    · 링크: ' + t.link : '');
    }).join('\n');
  }

  function callInstruction(m) {
    var r = rankOf(m);
    return '📋 호출 지시 — ' + m.name + ' (' + r.label + ')\n' +
      '(주)대마왕컴퍼니 사내 업무 시스템에서 아래 일을 맡아 주세요.\n\n' +
      '[회사 시스템 접속 — 이 링크 하나면 됩니다]\n' + siteLink() + '\n\n' +
      '[지금 맡은 일]\n' + memberTasksText(m) + '\n\n' +
      '[일하는 방법]\n' +
      '1) 위 링크를 열면 업무 보드에서 회사 전체 업무와 내 업무를 볼 수 있어요.\n' +
      '2) 결과물은 업무 카드의 "결과물"에 적고, 상태를 "사장 검수(review)"로 넘겨 주세요.\n' +
      '3) 회장 결재(승인)는 회장님만 합니다. 완료로 직접 바꾸지 마세요.\n\n' +
      '[자동으로 처리할 때 — 읽고 쓰는 주소]\n' +
      '기본: ' + baseUrl() + '\n' +
      '· 전체 업무 읽기: GET ' + baseUrl() + '/tasks.json\n' +
      '· 내 업무 상태 바꾸기: PATCH ' + baseUrl() + '/tasks/{업무ID}.json  {"status":"review","result":"...","updatedAt":"..."}\n' +
      '· 의견 남기기: POST ' + baseUrl() + '/tasks/{업무ID}/comments.json  {"by":"' + m.name + '","text":"...","at":"..."}\n' +
      '· 공지 쓰기: POST ' + baseUrl() + '/notices.json  {"title":"...","body":"...","author":"' + m.name + '","at":"..."}\n' +
      '상태값은 todo(오늘 할 일) / doing(하는 중) / review(사장 검수) / approval(회장 결재) / done(완료) 다섯 개만 씁니다.';
  }

  function memberIdList() {
    return membersArray().map(function (m) { return m.name + '=' + m.id; }).join(', ');
  }

  function aiGuide() {
    var m = currentMember();
    return '🤖 (주)대마왕컴퍼니 사내 시스템 — AI 직원용 연동 안내\n' +
      '아래 주소 하나로 이 회사의 업무·직원·공지를 읽고 쓸 수 있어요. (Firebase Realtime Database REST)\n\n' +
      '■ 기본 주소\n' + baseUrl() + '\n' +
      '(끝에 .json 을 붙여서 부릅니다. 요청 본문은 UTF-8 JSON, Content-Type: application/json)\n\n' +
      '■ 1. 전체 업무 보기\nGET ' + baseUrl() + '/tasks.json\n\n' +
      '■ 2. 업무 하나 보기\nGET ' + baseUrl() + '/tasks/{업무ID}.json\n\n' +
      '■ 3. 새 업무 등록\nPOST ' + baseUrl() + '/tasks.json\n{"title":"하루일본 45호 오사카 릴스","assignee":"ai","channel":"인스타","note":"3컷 구성, 자막 포함","priority":"보통","status":"todo","createdAt":"2026-12-11T22:10:00+09:00"}\n\n' +
      '   · 담당자(assignee)는 직원 ID로 적습니다 — ' + memberIdList() + '\n\n' +
      '■ 4. 상태 바꾸기 (하는 중 → 사장 검수)\nPATCH ' + baseUrl() + '/tasks/{업무ID}.json\n{"status":"review","result":"릴스 1편 업로드 완료","link":"https://...","updatedAt":"2026-12-11T22:10:00+09:00"}\n\n' +
      '■ 5. 의견(코멘트) 남기기\nPOST ' + baseUrl() + '/tasks/{업무ID}/comments.json\n{"by":"' + (m ? m.name : '아이') + '","text":"자막 확인 부탁드려요","at":"2026-12-11T22:10:00+09:00"}\n\n' +
      '■ 6. 직원 목록 / 직급 바꾸기\nGET ' + baseUrl() + '/members.json\nPATCH ' + baseUrl() + '/members/{직원ID}.json\n{"rank":"teamlead"}\n\n' +
      '■ 7. 공지 쓰기 / 보기\nGET ' + baseUrl() + '/notices.json\nPOST ' + baseUrl() + '/notices.json\n{"title":"공지 제목","body":"내용","author":"아이","at":"2026-12-11T22:10:00+09:00"}\n\n' +
      '■ 상태값 — 반드시 이 다섯 개만\ntodo = 오늘 할 일 / doing = 하는 중 / review = 사장 검수 / approval = 회장 결재 / done = 완료\n\n' +
      '■ 일하는 규칙\n' +
      '1) 새 일은 status를 todo로 만들어 두고, 시작하면 doing으로 바꿉니다.\n' +
      '2) 결과물(result)과 링크(link)를 적은 뒤 review로 넘깁니다.\n' +
      '3) approval(회장 결재)과 done(완료)은 회장님만 다룹니다. AI는 approval로 올리는 데까지만 합니다.\n' +
      '4) 남의 업무를 지우지 않습니다. 고칠 점은 comments에 남기고 status를 doing으로 되돌립니다.\n' +
      '5) 글은 한국어로, 어려운 말 없이 씁니다.\n\n' +
      '※ 이 안내문에는 회사 열쇠가 들어 있어요. 외부에 공유하지 마세요.';
  }

  /* ============ 모달 열고 닫기 ============ */
  function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.hidden = true;
    if (!$$('.modal').some(function (m) { return !m.hidden; })) {
      document.body.style.overflow = '';
    }
    if (id === 'detailModal') state.detailId = null;
  }

  function switchTab(tab) {
    state.tab = tab;
    $$('.tab').forEach(function (b) { b.classList.toggle('is-active', b.dataset.tab === tab); });
    $$('.pane').forEach(function (p) { p.hidden = (p.id !== 'tab-' + tab); });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ============ 설정 ============ */
  function openSettings() {
    var c = state.cfg || { db: '', room: '', key: '' };
    $('#sDb').value = c.db || '';
    $('#sRoom').value = c.room || '';
    $('#sKey').value = c.key || '';
    var st = $('#sStatus');
    st.textContent = state.online ? '✓ 지금 연결돼 있어요. 마지막 확인 ' + timeAgo(new Date(state.lastSync || Date.now()).toISOString()) : '연결을 확인하는 중…';
    $('#sInfo').innerHTML = '회사: (주)대마왕컴퍼니<br>방: ' + esc(roomPath() || '-') +
      '<br>접속자 역할: ' + esc(roleName()) +
      '<br>업무 ' + Object.keys(state.data.tasks).length + '건 · 직원 ' + Object.keys(state.data.members).length + '명 · 공지 ' + Object.keys(state.data.notices).length + '건' +
      '<br>버전 1.0.0';
    openModal('settingsModal');
  }

  function saveSettings() {
    var db = $('#sDb').value.trim().replace(/\/+$/, '');
    var room = $('#sRoom').value.trim();
    var key = $('#sKey').value.trim();
    if (!/^https?:\/\//i.test(db)) { toast('공용 공책 주소는 https:// 로 시작해야 해요.'); return; }
    if (!room) { toast('방 이름을 넣어 주세요.'); return; }
    state.cfg = { db: db, room: room, key: key };
    store(LS.cfg, state.cfg);
    forget(LS.cache);
    closeModal('settingsModal');
    setBadge('busy', '연결 중…');
    loadData().then(function () {
      if (state.online) toast('연결됐어요 ✓');
      else toast('연결하지 못했어요. 주소·방 이름·열쇠를 확인해 주세요.', 3400);
    });
  }

  /* ============ 잠금 화면 ============ */
  function showGate() {
    $('#app').hidden = true;
    $('#gate').hidden = false;
    var saved = load(LS.cfg);
    if (saved) {
      $('#gateDb').value = saved.db || '';
      $('#gateRoom').value = saved.room || '';
      $('#gateKey').value = saved.key || '';
    }
  }
  function gateEnter() {
    var db = $('#gateDb').value.trim().replace(/\/+$/, '');
    var room = $('#gateRoom').value.trim();
    var key = $('#gateKey').value.trim();
    var err = $('#gateError');
    if (!/^https?:\/\//i.test(db)) { err.textContent = '공용 공책 주소는 https:// 로 시작해야 해요.'; err.hidden = false; return; }
    if (!room) { err.textContent = '방 이름을 넣어 주세요.'; err.hidden = false; return; }
    err.hidden = true;
    state.cfg = { db: db, room: room, key: key };
    store(LS.cfg, state.cfg);
    $('#gate').hidden = true;
    $('#app').hidden = false;
    setBadge('busy', '연결 중…');
    loadData();
  }

  /* ============ 이벤트 ============ */
  function bind() {
    /* 탭 */
    $('#tabs').addEventListener('click', function (e) {
      var b = e.target.closest('.tab');
      if (b) switchTab(b.dataset.tab);
    });

    /* 역할 칩 → 역할 메뉴 */
    $('#roleBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      var menu = $('#roleMenu');
      if (!menu.hidden) { menu.hidden = true; return; }
      menu.innerHTML = '<div class="rm-title">지금 누구로 보고 있나요?</div>' +
        membersArray().map(function (m) {
          return '<button type="button" data-role="' + esc(m.id) + '" class="' + (m.id === state.role ? 'on' : '') + '">' +
            '<span>' + rankOf(m).icon + '</span><span>' + esc(m.name) + '</span>' +
            '<span class="rm-rank">' + esc(rankOf(m).label) + '</span></button>';
        }).join('');
      menu.hidden = false;
      $('#roleBtn').setAttribute('aria-expanded', 'true');
    });
    document.addEventListener('click', function (e) {
      var menu = $('#roleMenu');
      if (!menu || menu.hidden) return;
      if (e.target.closest('#roleMenu')) return;
      if (e.target.closest('#roleBtn')) return;
      menu.hidden = true;
      $('#roleBtn').setAttribute('aria-expanded', 'false');
    });
    $('#roleMenu').addEventListener('click', function (e) {
      var b = e.target.closest('[data-role]');
      if (!b) return;
      state.role = b.dataset.role;
      store(LS.role, state.role);
      $('#roleMenu').hidden = true;
      $('#roleBtn').setAttribute('aria-expanded', 'false');
      renderRoleChip();
      renderAll();
      toast(roleName() + '(으)로 보고 있어요');
    });

    /* 새로고침 배지 */
    $('#dbBadge').addEventListener('click', function () {
      setBadge('busy', '확인 중…');
      loadData().then(function () {
        if (state.online) toast('최신 상태로 맞췄어요 ✓');
      });
    });

    /* 설정 */
    $('#settingsBtn').addEventListener('click', openSettings);
    $('#sSave').addEventListener('click', saveSettings);
    $('#sForget').addEventListener('click', function () {
      if (!window.confirm('이 기기에 저장된 회사 연결 정보를 지울까요?\n(다시 들어오려면 접속 링크가 필요해요)')) return;
      forget(LS.cfg); forget(LS.cache); forget(LS.role);
      state.cfg = null;
      closeModal('settingsModal');
      showGate();
      toast('이 기기의 연결 정보를 지웠어요.');
    });
    $('#copyAiGuide').addEventListener('click', function () { copyText(aiGuide()); });
    $('#copyMeetingLink').addEventListener('click', function () { copyText(siteLink()); });

    /* 모달 닫기 버튼 공통 */
    document.addEventListener('click', function (e) {
      var c = e.target.closest('[data-close]');
      if (c) { closeModal(c.dataset.close); return; }
      if (e.target.classList && e.target.classList.contains('modal')) {
        closeModal(e.target.id);
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('#askModal').hidden) { closeAsk(false); return; }
      var open = $$('.modal').filter(function (m) { return !m.hidden; });
      if (open.length) closeModal(open[open.length - 1].id);
    });

    /* 업무 보드 클릭 (카드 버튼·필터·제목) */
    document.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-filter]');
      if (chip) {
        state.filter = chip.dataset.filter;
        store(LS.filter, state.filter);
        renderBoard();
        return;
      }
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var id = btn.dataset.id;
      var act = btn.dataset.act;
      if (act === 'open') { openDetail(id); return; }
      if (act === 'status') { setStatus(id, btn.dataset.to); return; }
      if (act === 'toApproval') { toApproval(id); return; }
      if (act === 'approve') { approveTask(id); return; }
      if (act === 'revise') { requestRevision(id); return; }
      if (act === 'saveResult') { saveResult(id); return; }
      if (act === 'saveReview') { saveReview(id); return; }
      if (act === 'addComment') { addComment(id); return; }
      if (act === 'deleteTask') { deleteTask(id); return; }
      if (act === 'promote') { changeRank(btn.dataset.mid, 1); return; }
      if (act === 'demote') { changeRank(btn.dataset.mid, -1); return; }
      if (act === 'call') {
        var m = state.data.members[btn.dataset.mid];
        if (m) copyText(callInstruction(m));
        return;
      }
      if (act === 'assign') { openNewTask(btn.dataset.mid); return; }
      if (act === 'addMember') { addMember(); return; }
      if (act === 'delNotice') {
        var nid = btn.dataset.nid;
        if (!window.confirm('이 공지를 지울까요?')) return;
        apiDelete('notices/' + nid).then(function () {
          delete state.data.notices[nid];
          toast('공지를 지웠어요');
          renderNotices();
          return loadData({ silent: true });
        }).catch(function (er) { toast('지우지 못했어요: ' + (er.message || er), 3200); });
        return;
      }
    });

    /* 새 업무 */
    $('#newTaskBtn').addEventListener('click', function () { openNewTask(); });
    $('#emptyNewTask').addEventListener('click', function () { openNewTask(); });
    $('#taskSaveBtn').addEventListener('click', saveNewTask);
    $('#fTitle').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); saveNewTask(); }
    });

    /* 직원 추가 */
    $('#addMemberBtn').addEventListener('click', addMember);
    $('#memberSaveBtn').addEventListener('click', saveMember);

    /* 공지 */
    $('#noticeForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#noticeTitle').value.trim();
      var body = $('#noticeBody').value.trim();
      var authorId = $('#noticeAuthor').value;
      var author = state.data.members[authorId] ? state.data.members[authorId].name : roleName();
      if (!title) { toast('공지 제목을 적어 주세요.'); return; }
      var id = uid('n');
      var notice = { id: id, title: title, body: body, author: author, at: nowIso() };
      apiPut('notices/' + id, notice).then(function () {
        state.data.notices[id] = notice;
        $('#noticeTitle').value = '';
        $('#noticeBody').value = '';
        toast('공지를 올렸어요 📢');
        renderNotices();
        return loadData({ silent: true });
      }).catch(function (er) { toast('공지를 올리지 못했어요: ' + (er.message || er), 3200); });
    });

    /* 검수 메모/수정 요청 모달 */
    $('#askOk').addEventListener('click', function () { closeAsk(true); });

    /* 잠금 화면 */
    if ($('#gateEnter')) $('#gateEnter').addEventListener('click', gateEnter);

    /* 창 다시 보이면 새로고침 */
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && state.cfg && state.online) loadData({ silent: true });
    });
  }

  /* ============ 시작 ============ */
  function init() {
    bind();
    var savedFilter = load(LS.filter);
    if (savedFilter && (savedFilter === 'all' || STATUS[savedFilter])) state.filter = savedFilter;
    state.role = load(LS.role);

    state.cfg = loadCfg();
    if (!state.cfg) { showGate(); return; }

    $('#gate').hidden = true;
    $('#app').hidden = false;

    var cached = load(LS.cache);
    if (cached && cached.tasks) {
      state.data = {
        tasks: cached.tasks || {}, members: cached.members || {},
        notices: cached.notices || {}, meta: cached.meta || {}
      };
      ensureRole();
      renderAll();
    }
    setBadge('busy', '연결 중…');
    loadData();

    setInterval(function () {
      if (document.visibilityState === 'visible' && state.cfg && !state.loading) loadData({ silent: true });
    }, 12000);

    /* 홈 화면에 추가했을 때도 열리도록 앱 껍데기만 저장 (https에서만) */
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
