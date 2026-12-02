(function () {
  'use strict';

  var E = window.Engine, S = window.STORY;
  var SAVE_SOLO = 'bkr.noclip.solo', SAVE_DUO = 'bkr.noclip.duo';

  var App = {
    role: null, me: 'p1', state: null, net: null, myChar: null,
    lobby: { p1: null, p2: null }, joinCode: '', rejoin: false,
    logDone: 0, chatDone: 0, tab: 'main', connected: false
  };

  function $(id) { return document.getElementById(id); }
  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function store(key, val) { try { if (val == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
  function load(key) { try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; } }

  function show(id) {
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === id); });
  }

  function modal(node) {
    var body = $('modal-body');
    body.innerHTML = '';
    body.appendChild(node);
    $('modal').classList.remove('hidden');
  }
  function closeModal() { $('modal').classList.add('hidden'); }
  $('modal-x').onclick = closeModal;
  $('modal').addEventListener('click', function (e) { if (e.target.id === 'modal') closeModal(); });

  function rules() {
    var f = document.createElement('div');
    f.appendChild($('tpl-rules').content.cloneNode(true));
    modal(f);
  }

  function confirmBox(msg, okLabel, onOk) {
    var d = h('div');
    d.appendChild(h('h2', null, '확인'));
    d.appendChild(h('p', null, msg));
    var r = h('div', 'row end');
    var no = h('button', 'btn ghost', '취소'); no.onclick = closeModal;
    var ok = h('button', 'btn primary', okLabel); ok.onclick = function () { closeModal(); onOk(); };
    r.appendChild(no); r.appendChild(ok); d.appendChild(r);
    modal(d);
  }

  function toast(msg) {
    var d = h('div');
    d.appendChild(h('p', null, msg));
    var r = h('div', 'row end');
    var ok = h('button', 'btn primary', '확인'); ok.onclick = closeModal;
    r.appendChild(ok); d.appendChild(r);
    modal(d);
  }

  document.querySelectorAll('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () {
      var g = b.getAttribute('data-go');
      if (g === 'rules') return rules();
      if (g === 'title') return backToTitle();
      if (g === 'solo' || g === 'host') {
        App.role = g;
        $('scr-create').classList.toggle('solo', g === 'solo');
        $('create-mode-label').textContent = g === 'solo' ? '혼자 플레이 — 당신만의 캐릭터를 만들어 주세요.' : '2인 플레이 (방장) — 플레이어 정보를 입력한 뒤 방 코드를 동료에게 알려 주세요.';
        return show('scr-create');
      }
      if (g === 'join') { App.role = 'guest'; show('scr-join'); $('join-code').focus(); }
    });
  });

  function refreshTitle() {
    var s = load(SAVE_SOLO), d = load(SAVE_DUO);
    $('btn-continue').classList.toggle('hidden', !((s && !s.over) || (d && d.state && !d.state.over)));
  }

  $('btn-continue').onclick = function () {
    var s = load(SAVE_SOLO), d = load(SAVE_DUO);
    var box = h('div');
    box.appendChild(h('h2', null, '이어하기'));
    var list = h('div', 'menu-list');
    if (s && !s.over) {
      var b1 = h('button', 'btn', '혼자 플레이 — ' + s.players.p1.name + ' · ' + S.chapters[S.scenes[s.scene].chapter].title);
      b1.onclick = function () { closeModal(); App.role = 'solo'; App.me = 'p1'; App.state = s; startGame(); };
      list.appendChild(b1);
    }
    if (d && d.state && !d.state.over) {
      var b2 = h('button', 'btn', '2인 플레이(방장) — ' + d.state.players.p1.name + ' · ' + d.state.players.p2.name);
      b2.onclick = function () { closeModal(); resumeHost(d.state); };
      list.appendChild(b2);
    }
    box.appendChild(list);
    box.appendChild(h('p', 'muted small', '2인 세션은 방장만 이어갈 수 있습니다. 새 방 코드가 발급되며, 동료는 「방 참가 → 진행 중인 세션에 재접속」으로 들어와 주세요.'));
    modal(box);
  };

  var form = $('form-create');
  ['hp', 'san'].forEach(function (k) {
    form[k].addEventListener('input', function () { $('v-' + k).textContent = form[k].value; });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var c = {
      name: form.name.value.trim(), origin: form.origin.value.trim(), memento: form.memento.value.trim(),
      note: form.note.value.trim(), hp: +form.hp.value, san: +form.san.value
    };
    if (!c.name || !c.origin || !c.memento) return;
    App.myChar = c;
    if (App.role === 'solo') {
      App.me = 'p1';
      App.state = E.newGame('solo', [c]);
      store(SAVE_SOLO, App.state);
      startGame(true);
    } else if (App.role === 'host') startHost();
    else if (App.role === 'guest') startGuest(false);
  });

  $('join-code').addEventListener('input', function () { this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  $('btn-join-next').onclick = function () {
    var code = $('join-code').value.trim();
    if (code.length !== 6) { toast('6자리 방 코드를 입력해 주세요.'); return; }
    App.joinCode = code;
    var box = h('div');
    box.appendChild(h('h2', null, '참가 방식'));
    var list = h('div', 'menu-list');
    var a = h('button', 'btn primary', '새 플레이어로 참가'); a.onclick = function () { closeModal(); $('scr-create').classList.remove('solo'); $('create-mode-label').textContent = '2인 플레이 (참가자) — 방 코드 ' + code; show('scr-create'); };
    var b = h('button', 'btn', '진행 중인 세션에 재접속'); b.onclick = function () { closeModal(); startGuest(true); };
    list.appendChild(a); list.appendChild(b); box.appendChild(list);
    modal(box);
  };

  function needNet() {
    if (!window.Net || !Net.available()) { toast('온라인 연결 모듈을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'); return false; }
    return true;
  }

  function netErr(err) {
    var t = err && err.type;
    var msg = t === 'peer-unavailable' ? '해당 코드의 방을 찾을 수 없습니다. 코드를 다시 확인해 주세요.' :
      t === 'network' || t === 'server-error' || t === 'socket-error' ? '연결 서버에 접속할 수 없습니다. 잠시 후 다시 시도해 주세요.' :
        '연결 오류가 발생했습니다. (' + (t || '알 수 없음') + ')';
    setNet(false, '연결 오류');
    toast(msg);
  }

  function startHost() {
    if (!needNet()) return;
    App.me = 'p1';
    App.lobby = { p1: App.myChar, p2: null };
    App.state = null;
    show('scr-lobby');
    $('lobby-code').textContent = '······';
    $('lobby-status').textContent = '방을 여는 중입니다…';
    $('btn-lobby-start').classList.remove('hidden');
    renderLobby();
    App.net = new Net.Host(hostHandlers());
  }

  function resumeHost(state) {
    if (!needNet()) return;
    App.role = 'host'; App.me = 'p1'; App.state = state;
    App.lobby = { p1: state.players.p1, p2: state.players.p2 };
    App.net = new Net.Host(hostHandlers());
    startGame();
    setNet(false, '동료 대기 중');
  }

  function hostHandlers() {
    return {
      onOpen: function (code) {
        $('lobby-code').textContent = code;
        $('lobby-status').textContent = '동료를 기다리는 중입니다. 방 코드를 알려 주세요.';
        if (App.state) {
          var m = h('div');
          m.appendChild(h('h2', null, '방 코드 ' + code));
          m.appendChild(h('p', null, '동료에게 이 코드를 알려 주세요. 동료가 「진행 중인 세션에 재접속」으로 들어오면 이어서 진행됩니다.'));
          modal(m);
          setNet(false, '코드 ' + code);
        }
      },
      onError: netErr,
      onGuest: function () {
        App.connected = true;
        setNet(true, '연결됨');
      },
      onGuestLeft: function () {
        App.connected = false;
        setNet(false, '동료 연결 끊김');
        if (!App.state) { App.lobby.p2 = null; renderLobby(); }
        else sysChat('동료의 연결이 끊겼습니다. 같은 방 코드로 재접속할 수 있습니다.');
      },
      onMsg: function (msg) {
        if (!msg || !msg.t) return;
        if (msg.t === 'hello') {
          if (App.state) { App.net.sync(App.state, true); setNet(true, '연결됨'); return; }
          if (msg.rejoin || !msg.char) { App.net.send({ t: 'nogame' }); return; }
          App.lobby.p2 = msg.char;
          renderLobby();
          App.net.send({ t: 'lobby', lobby: App.lobby });
        } else if (msg.t === 'act' && App.state) {
          var a = msg.a || {};
          a.pid = 'p2';
          act(a);
        }
      }
    };
  }

  function startGuest(rejoin) {
    if (!needNet()) return;
    App.me = 'p2';
    App.rejoin = rejoin;
    App.state = null;
    App.lobby = { p1: null, p2: rejoin ? null : App.myChar };
    show('scr-lobby');
    $('lobby-code').textContent = App.joinCode;
    $('lobby-status').textContent = '방에 접속하는 중입니다…';
    $('btn-lobby-start').classList.add('hidden');
    renderLobby();
    connectGuest();
  }

  function connectGuest() {
    if (App.net) App.net.close();
    App.net = new Net.Guest(App.joinCode, {
      onOpen: function () {
        App.connected = true;
        setNet(true, '연결됨');
        $('lobby-status').textContent = '연결되었습니다. 방장이 세션을 시작하기를 기다리는 중입니다.';
        App.net.send({ t: 'hello', char: App.rejoin || App.state ? null : App.myChar, rejoin: App.rejoin || !!App.state });
      },
      onError: netErr,
      onClose: function () {
        App.connected = false;
        setNet(false, '방장 연결 끊김');
        if (App.state) sysChat('방장과의 연결이 끊겼습니다. 상단의 연결 표시를 눌러 재접속해 주세요.');
        else $('lobby-status').textContent = '연결이 끊겼습니다.';
      },
      onMsg: function (msg) {
        if (!msg || !msg.t) return;
        if (msg.t === 'lobby') { App.lobby = msg.lobby; renderLobby(); }
        else if (msg.t === 'full') toast('이미 두 사람이 참가한 방입니다.');
        else if (msg.t === 'nogame') toast('진행 중인 세션이 없습니다. 「새 플레이어로 참가」를 선택해 주세요.');
        else if (msg.t === 'sync') guestSync(msg);
      }
    });
  }

  function guestSync(msg) {
    var st = msg.s;
    if (msg.priv) App.partnerLog = msg.priv;
    if (msg.full || !App.state) {
      st.log = msg.logs; st.chat = msg.chats;
      var first = !App.state || !$('scr-game').classList.contains('active');
      App.state = st;
      if (first) { startGame(!App.rejoin); return; }
      resetRender();
    } else {
      st.log = App.state.log.concat(msg.logs);
      st.chat = App.state.chat.concat(msg.chats);
      App.state = st;
    }
    render();
  }

  function renderLobby() {
    var ul = $('lobby-list');
    ul.innerHTML = '';
    ['p1', 'p2'].forEach(function (id, i) {
      var c = App.lobby[id];
      var li = h('li', c ? '' : 'empty');
      if (c) {
        var l = h('span'); l.appendChild(h('b', null, c.name)); l.appendChild(h('span', 'muted small', ' · ' + c.origin));
        li.appendChild(l);
        li.appendChild(h('span', 'muted small', (i === 0 ? '방장' : '참가자') + ' · 체력 ' + (c.hp || c.hpMax) + ' / 정신력 ' + (c.san || c.sanMax)));
      } else li.textContent = '빈 자리 — 동료를 기다리는 중';
      ul.appendChild(li);
    });
    $('btn-lobby-start').disabled = !(App.lobby.p1 && App.lobby.p2);
    var su = E.setupOf({ setup: App.lobby.setup }), isHost = App.me === 'p1';
    Array.prototype.forEach.call(document.querySelectorAll('#lobby-setup .seg'), function (g) {
      Array.prototype.forEach.call(g.querySelectorAll('button'), function (b) {
        b.classList.toggle('on', su[g.getAttribute('data-key')] === b.getAttribute('data-v'));
        b.disabled = !isHost;
      });
    });
    var p1 = App.lobby.p1, rel = su.rel === 'known' ? '서로 아는 사이로' : '서로 모르는 사이로';
    var where = su.start === 'same' ? (p1 ? '두 사람 모두 방장의 장소 「' + p1.origin + '」에서' : '두 사람 모두 방장의 장소에서') : '각자의 장소에서';
    $('lobby-setup-note').textContent = rel + ', ' + where + ' 시작합니다.' + (isHost ? '' : ' 설정은 방장이 정합니다.');
  }

  Array.prototype.forEach.call(document.querySelectorAll('#lobby-setup .seg button'), function (b) {
    b.onclick = function () {
      if (App.me !== 'p1' || App.state) return;
      var su = E.setupOf({ setup: App.lobby.setup });
      su[b.parentNode.getAttribute('data-key')] = b.getAttribute('data-v');
      App.lobby.setup = su;
      renderLobby();
      if (App.net && App.lobby.p2) App.net.send({ t: 'lobby', lobby: App.lobby });
    };
  });

  $('btn-copy').onclick = function () {
    var code = $('lobby-code').textContent;
    try { navigator.clipboard.writeText(code); this.textContent = '복사됨'; var b = this; setTimeout(function () { b.textContent = '복사'; }, 1200); } catch (e) {}
  };
  $('btn-lobby-start').onclick = function () {
    if (!(App.lobby.p1 && App.lobby.p2)) return;
    App.state = E.newGame('duo', [App.lobby.p1, App.lobby.p2], App.lobby.setup);
    saveNow();
    App.net.sync(App.state, true);
    startGame(true);
  };
  $('btn-lobby-leave').onclick = function () { backToTitle(); };

  function backToTitle() {
    if (App.net) { App.net.close(); App.net = null; }
    App.state = null; App.connected = false;
    document.body.classList.remove('duo', 'tired', 'shaken');
    stopHum();
    closeModal();
    refreshTitle();
    show('scr-title');
  }

  function act(a) {
    if (!App.state) return;
    if (App.role === 'guest') {
      if (!App.connected) { toast('방장과 연결되어 있지 않습니다. 상단의 연결 표시를 눌러 재접속해 주세요.'); return; }
      App.net.send({ t: 'act', a: a });
      return;
    }
    a.pid = a.pid || App.me;
    E.dispatch(App.state, a);
    saveNow();
    if (App.role === 'host' && App.net) App.net.sync(App.state, false);
    render();
  }

  function saveNow() {
    if (App.role === 'solo') store(SAVE_SOLO, App.state);
    else if (App.role === 'host') store(SAVE_DUO, { state: App.state });
  }

  function setNet(ok, label) {
    var b = $('net-badge');
    if (App.role === 'solo') { b.classList.add('hidden'); return; }
    b.classList.remove('hidden');
    b.classList.toggle('bad', !ok);
    b.textContent = (ok ? '● ' : '○ ') + label;
  }
  $('net-badge').onclick = function () {
    if (App.role === 'guest' && !App.connected) { App.rejoin = true; connectGuest(); }
  };

  function sysChat(text) {
    var log = $('chat-log');
    var m = h('div', 'msg sys', text);
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
  }

  function startGame(fresh) {
    document.body.classList.toggle('duo', App.state.mode === 'duo');
    show('scr-game');
    App.rpDraft = ''; App.pzDraft = ''; App.pzFor = null;
    resetRender();
    renderHead(); renderSheet();
    render(!fresh);
    if (App.role === 'solo') setNet(true, '');
  }

  function resetRender() {
    Q.length = 0; if (busy) skip = true;
    App.logDone = 0; App.chatDone = 0; App.follow = true;
    $('log').innerHTML = '';
    $('chat-log').innerHTML = '';
  }

  function chip(pid) {
    var p = App.state.players[pid];
    var c = h('span', 'chip ' + pid, p ? p.name + (App.state.mode === 'duo' && pid === App.me ? ' (나)' : '') : '?');
    return c;
  }

  function visible(e) { return e.to === 'all' || e.to === App.me; }

  function entryNode(e) {
    var st = App.state, node;
    switch (e.kind) {
      case 'chapter':
        node = h('div', 'e e-chapter');
        node.appendChild(h('small', null, e.level));
        node.appendChild(h('b', null, e.text));
        node.appendChild(h('i', null, e.sub || ''));
        return node;
      case 'narr':
        node = h('p', 'e e-narr' + (e.to !== 'all' && st.mode === 'duo' ? ' private ' + e.to : ''), e.text);
        return node;
      case 'sys':
        return h('div', 'e e-sys', e.text);
      case 'clue':
        node = h('div', 'e e-clue');
        node.appendChild(h('span', 'clue-h', '✎ 단서 노트에 기록 — ' + e.text));
        var cd = S.clues[e.clue];
        if (cd) node.appendChild(h('span', 'clue-t', E.fmt(st, st.players[e.to] || null, cd.text)));
        return node;
      case 'hint':
        return h('div', 'e e-hint', e.text);
      case 'whisper':
        return h('div', 'e e-whisper', e.text);
      case 'pending':
        return h('div', 'e e-hint', e.text);
      case 'epilogue':
        node = h('div', 'e e-ending epilogue');
        var eh = h('h3', null, 'EPILOGUE'); eh.appendChild(h('small', null, e.text));
        node.appendChild(eh);
        e.lines.forEach(function (l) { node.appendChild(h('p', null, l)); });
        return node;
      case 'puzzle':
        return h('div', 'e e-puzzle', e.text);
      case 'pub':
        node = h('div', 'e e-meta'); node.appendChild(chip(e.pid)); node.appendChild(h('span', null, e.text)); return node;
      case 'rp':
        node = h('div', 'e e-rp'); node.appendChild(chip(e.pid)); node.appendChild(document.createTextNode(e.text)); return node;
      case 'act':
        node = h('div', 'e e-meta e-act');
        node.appendChild(h('span', null, '▸'));
        node.appendChild(chip(e.pid));
        if (e.act === 'look') node.appendChild(h('span', null, '조사 — ' + e.text));
        else if (e.act === 'puzzle') node.appendChild(h('span', null, '답 입력 — ' + e.text));
        else if (e.act === 'choose') node.appendChild(h('span', null, e.hidden && e.pid !== App.me ? '선택을 마쳤습니다.' : '선택 — ' + e.text));
        return node;
      case 'reveal':
        if (e.pid === App.me) return null;
        node = h('div', 'e e-meta e-act');
        node.appendChild(h('span', null, '▸'));
        node.appendChild(chip(e.pid));
        node.appendChild(h('span', null, '선택 공개 — ' + e.text));
        return node;
      case 'stat':
        node = h('div', 'e e-meta');
        node.appendChild(chip(e.pid));
        var nm = e.stat === 'hp' ? '체력' : '정신력';
        if (e.dice) {
          node.appendChild(h('span', 'muted', e.dice));
          e.rolls.forEach(function (r) { node.appendChild(h('span', 'die', r)); });
          if (e.add) node.appendChild(h('span', 'muted', (e.add > 0 ? '+' : '') + e.add));
          node.appendChild(h('span', 'muted', '→'));
        }
        var deltaTxt = e.sign > 0 ? (e.delta > 0 ? '+' + e.delta : '+0 (최대)') : (e.delta ? '−' + Math.abs(e.delta) : '감소 없음');
        node.appendChild(h('b', e.stat === 'hp' ? 'hpc' : 'sanc', nm + ' ' + deltaTxt));
        var p = st.players[e.pid];
        node.appendChild(h('span', 'muted', '(' + e.after + '/' + (e.stat === 'hp' ? p.hpMax : p.sanMax) + ')'));
        return node;
      case 'roll':
        node = h('div', 'e e-meta');
        node.appendChild(chip(e.pid));
        node.appendChild(h('span', null, e.label));
        node.appendChild(h('span', 'muted', '1D6'));
        node.appendChild(h('span', 'die', e.roll));
        if (e.under) node.appendChild(h('span', 'muted', '≤ ' + e.dc));
        else {
          if (e.mod) node.appendChild(h('span', 'muted', (e.mod > 0 ? '+' : '−') + Math.abs(e.mod) + ' = ' + e.total));
          node.appendChild(h('span', 'muted', '/ 목표 ' + e.dc));
        }
        node.appendChild(h('b', e.ok ? 'ok' : 'ng', e.under ? (e.ok ? '버텨냄' : '붕괴') : (e.ok ? '성공' : '실패')));
        return node;
      case 'ending':
        node = h('div', 'e e-ending ' + e.etype);
        var hd = h('h3', null, e.text); hd.appendChild(h('small', null, e.sub));
        var top = h('div', 'e-meta'); top.appendChild(chip(e.pid));
        node.appendChild(top);
        node.appendChild(hd);
        if (e.variant) node.appendChild(h('div', 'variant-tag', '숨은 엔딩 — ' + e.variant));
        e.lines.forEach(function (l) { node.appendChild(h('p', null, l)); });
        return node;
    }
    return null;
  }

  var SPEEDS = { slow: 48, normal: 28, fast: 12, instant: 0 };
  var SPEED_LABEL = { slow: '느리게', normal: '보통', fast: '빠르게', instant: '즉시' };
  App.speed = (function () { try { return localStorage.getItem('bkr.noclip.speed') || 'normal'; } catch (e) { return 'normal'; } })();
  if (!SPEEDS.hasOwnProperty(App.speed)) App.speed = 'normal';
  var Q = [], busy = false, skip = false;

  function setSpeed(k) { App.speed = k; try { localStorage.setItem('bkr.noclip.speed', k); } catch (e) {} }
  function charMs() { return skip ? 0 : SPEEDS[App.speed]; }
  function pause(ms) { return skip || App.speed === 'instant' ? 30 : ms; }
  App.follow = true;
  function nearBottom(b) { return b.scrollHeight - b.scrollTop - b.clientHeight < 80; }
  function stickBottom(force) {
    var b = $('log');
    if (force) App.follow = true;
    if (App.follow) { b.scrollTop = b.scrollHeight; $('log-jump').classList.add('hidden'); }
    else { var j = $('log-jump'); j.style.bottom = ($('actions').offsetHeight + 14) + 'px'; j.classList.remove('hidden'); }
  }
  $('log').addEventListener('scroll', function () {
    App.follow = nearBottom(this);
    if (App.follow) $('log-jump').classList.add('hidden');
  });
  $('log-jump').addEventListener('click', function () { stickBottom(true); });

  function typeInto(el, full, done) {
    var ms = charMs();
    if (!ms) { el.textContent = full; stickBottom(); done(); return; }
    el.textContent = '';
    el.classList.add('typing');
    var i = 0;
    (function tick() {
      if (skip || charMs() === 0) { el.textContent = full; el.classList.remove('typing'); stickBottom(); done(); return; }
      i += /[\s.,…]/.test(full.charAt(i)) ? 1 : 1;
      el.textContent = full.slice(0, i);
      if (i % 6 === 0) stickBottom();
      if (i >= full.length) { el.classList.remove('typing'); stickBottom(); done(); return; }
      var ch = full.charAt(i - 1);
      setTimeout(tick, ch === '.' || ch === '?' || ch === '!' ? ms * 7 : ch === ',' || ch === '…' ? ms * 4 : ms);
    })();
  }

  function typeSeq(list, done) {
    var k = 0;
    (function next() {
      if (k >= list.length) { done(); return; }
      var it = list[k++];
      typeInto(it.el, it.text, function () { setTimeout(next, pause(260)); });
    })();
  }

  function shaken() {
    var me = App.state && App.state.players[App.me];
    return !!(me && !me.ending && me.san <= 10);
  }

  function eraseFx(el, hold) {
    if (App.speed === 'instant') return;
    var orig = el.textContent, ch = orig.split(''), idx = [];
    for (var i = 0; i < ch.length; i++) if (ch[i].trim()) idx.push(i);
    idx.sort(function () { return Math.random() - 0.5; });
    var n = 0;
    el.classList.add('fx-erase');
    var t = setInterval(function () {
      for (var r = 0; r < 3 && n < idx.length; r++, n++) ch[idx[n]] = '　';
      el.textContent = ch.join('');
      if (n >= idx.length * 0.88) {
        clearInterval(t);
        setTimeout(function () {
          var m = 0;
          var back = setInterval(function () {
            for (var r2 = 0; r2 < 5 && m < idx.length; r2++, m++) ch[idx[m]] = orig[idx[m]];
            el.textContent = ch.join('');
            if (m >= idx.length) { clearInterval(back); el.textContent = orig; el.classList.remove('fx-erase'); }
          }, 32);
        }, hold || 1100);
      }
    }, 38);
  }

  function dupFx(node, e) {
    if (App.speed === 'instant') return;
    var st = App.state, pt = E.partnerOf(st, App.me);
    var clone = node.cloneNode(true);
    clone.classList.remove('new');
    clone.classList.add('fx-dup');
    var c = clone.querySelector('.chip');
    if (c) {
      if (pt) { c.className = 'chip ' + pt.id; c.textContent = pt.name; }
      else { c.textContent = '???'; }
    }
    node.parentNode.insertBefore(clone, node.nextSibling);
    stickBottom();
    setTimeout(function () { clone.classList.add('gone'); }, 2300);
    setTimeout(function () { if (clone.parentNode) clone.parentNode.removeChild(clone); }, 3100);
  }

  var WHISPERS = ['…들려?', '여기야.', '돌아보지 마.', '{name}…', '왜 멈췄어?', '같이 있자.', '벽이 따뜻해.', '조금만 더 있다 가.', '그건 네 기억이 아니야.', '문은 하나뿐이야.'];
  function randomWhisper() {
    var me = App.state.players[App.me];
    var w = h('div', 'e e-whisper ephemeral', E.fmt(App.state, me, WHISPERS[Math.floor(Math.random() * WHISPERS.length)]));
    w.style.marginLeft = (10 + Math.random() * 50) + '%';
    $('log').appendChild(w);
    stickBottom();
    setTimeout(function () { w.classList.add('gone'); }, 4200);
    setTimeout(function () { if (w.parentNode) w.parentNode.removeChild(w); }, 5600);
  }

  function setLock(on) {
    var a = $('actions');
    a.classList.toggle('locked', on);
    var note = a.querySelector('.lock-note');
    if (on && !note) {
      note = h('div', 'lock-note');
      note.appendChild(h('span', 'ln-full', '지문이 출력되는 중입니다 · 상황창을 누르면 빠르게 넘어갑니다'));
      note.appendChild(h('span', 'ln-short', '지문 출력 중 · 화면을 탭하면 빠르게'));
      var sp = h('span', 'ln-speed');
      Object.keys(SPEEDS).forEach(function (k) {
        var b = h('button', k === App.speed ? 'on' : '', SPEED_LABEL[k]);
        b.type = 'button';
        b.onclick = function () { setSpeed(k); sp.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); }); };
        sp.appendChild(b);
      });
      note.appendChild(sp);
      a.insertBefore(note, a.firstChild);
    } else if (!on && note) note.parentNode.removeChild(note);
  }

  function playItem(e, node, done) {
    var box = $('log');
    if (e.kind === 'observer') {
      App.cinema = true;
      App.afterCinema = done;
      var gate = h('div', 'e e-gate new');
      var gb = h('button', 'gate-end', 'END.');
      gb.type = 'button';
      $('actions').classList.add('at-gate');
      gb.onclick = function (ev) { ev.stopPropagation(); gate.parentNode.removeChild(gate); $('actions').classList.remove('at-gate'); playObserver(e); };
      gate.appendChild(gb);
      box.appendChild(gate);
      stickBottom();
      return;
    }
    node.classList.add('new');
    box.appendChild(node);
    stickBottom();
    if (e.kind === 'narr' || e.kind === 'rp') {
      var target = node, text = e.text;
      if (e.kind === 'rp') { target = h('span'); node.appendChild(target); var tn = node.lastChild.previousSibling; if (tn && tn.nodeType === 3) node.removeChild(tn); }
      typeInto(target, text, function () {
        var after = pause(380);
        if (e.kind === 'narr') {
          if (e.fx === 'erase') { eraseFx(node, 1300); after = pause(2600); }
          else if (shaken() && Math.random() < 0.18) eraseFx(node);
          if (shaken() && Math.random() < 0.14) setTimeout(randomWhisper, 500);
        }
        setTimeout(done, after);
      });
      return;
    }
    if (e.kind === 'ending' || e.kind === 'epilogue') {
      var ps = Array.prototype.slice.call(node.querySelectorAll('p'));
      var list = ps.map(function (p) { var t = p.textContent; p.textContent = ''; return { el: p, text: t }; });
      setTimeout(function () { typeSeq(list, function () { setTimeout(done, pause(700)); }); }, pause(700));
      return;
    }
    if (e.kind === 'clue') {
      var ct = node.querySelector('.clue-t');
      if (ct) { typeInto(ct, ct.textContent, function () { setTimeout(done, pause(350)); }); return; }
    }
    if (e.kind === 'act' && e.pid === App.me && e.act !== 'choose' && (e.mim || (shaken() && Math.random() < 0.35))) setTimeout(function () { dupFx(node, e); }, 500);
    var wait = { chapter: 1100, stat: 520, roll: 620, act: 260, whisper: 1500, pending: 500, puzzle: 400, hint: 500, sys: 320, pub: 320, reveal: 380 }[e.kind] || 300;
    setTimeout(done, pause(wait));
  }

  function pump() {
    if (busy) return;
    if (!Q.length) { drained(); return; }
    busy = true;
    setLock(true);
    var it = Q.shift();
    playItem(it.e, it.node, function () { skip = false; busy = false; pump(); });
  }

  function drained() {
    setLock(false);
    if (!App.state) return;
    if (App.dirty) { App.dirty = false; renderHead(); renderSheet(); renderActions(); }
    if (App.state.over && !App.shownResult && !App.cinema) { App.shownResult = true; setTimeout(showResult, 1200); }
  }

  $('log').addEventListener('click', function () { if (busy) skip = true; });

  function renderLog(initial) {
    var st = App.state, box = $('log');
    var added = false;
    for (var i = 0; i < st.log.length; i++) {
      var e = st.log[i];
      if (e.i <= App.logDone) continue;
      App.logDone = e.i;
      if (!visible(e)) continue;
      if (e.kind === 'observer') {
        if (initial) box.appendChild(observerStatic(e));
        else Q.push({ e: e, node: null });
        continue;
      }
      var n = entryNode(e);
      if (!n) continue;
      if (initial) { box.appendChild(n); added = true; }
      else Q.push({ e: e, node: n });
    }
    if (added) requestAnimationFrame(stickBottom);
    if (!initial) pump();
  }

  function queueBusy() { return busy || Q.length > 0; }

  function two(n) { return (n < 10 ? '0' : '') + n; }

  function renderChat() {
    var st = App.state, box = $('chat-log');
    var added = false;
    st.chat.forEach(function (m) {
      if (m.i <= App.chatDone) return;
      App.chatDone = m.i;
      if (m.to && m.to !== App.me) return;
      var mine = m.from === App.me && !m.fake;
      var d = h('div', 'msg ' + m.from + (mine ? ' me' : '') + (m.share ? ' share' : ''));
      var who = h('div', 'who');
      var p = st.players[m.from];
      who.appendChild(h('b', null, p ? p.name : '?'));
      var dt = new Date(m.t);
      who.appendChild(h('span', null, m.fake ? '??:??' : two(dt.getHours()) + ':' + two(dt.getMinutes())));
      d.appendChild(who);
      d.appendChild(h('div', 'bubble', m.text));
      box.appendChild(d);
      added = true;
      if (!mine && App.tab !== 'chat' && window.innerWidth <= 900) $('chat-dot').classList.remove('hidden');
    });
    if (added) box.scrollTop = box.scrollHeight;
  }

  function bar(cls, label, v, max) {
    var b = h('div', 'bar ' + cls + (v <= 10 ? ' low' : ''));
    var t = h('div', 'bar-top'); t.appendChild(h('span', null, label)); t.appendChild(h('b', null, v + ' / ' + max));
    var tr = h('div', 'bar-track'); var f = h('div', 'bar-fill'); f.style.width = Math.max(0, Math.min(100, v / max * 100)) + '%';
    tr.appendChild(f); b.appendChild(t); b.appendChild(tr);
    return b;
  }

  var END_LABEL = { outside: 'OUTSIDE', lost: 'LOST', mind: 'LOST · 붕괴', dead: 'DEAD' };

  function statusTags(p, mine) {
    var line = h('div', 'status-line');
    if (p.ending) { line.appendChild(h('span', 'st ' + (p.ending.type === 'outside' ? 'done' : 'bad'), END_LABEL[p.ending.type])); return line; }
    if (p.hp <= 10) line.appendChild(h('span', 'st bad', '지침'));
    if (p.san <= 10) line.appendChild(h('span', 'st bad', '불안'));
    if (mine) line.appendChild(h('span', 'st mem', '기억 · ' + E.memoryLevel(p.ero)));
    if (App.state.mode === 'duo') line.appendChild(h('span', 'st' + (p.done ? ' done' : ''), p.done ? '선택 완료' : '행동 중'));
    return line;
  }

  function renderSheet() {
    var st = App.state, me = st.players[App.me], pane = $('pane-sheet');
    pane.innerHTML = '';
    var card = h('div', 'sheet-card me');
    var nm = h('div', 'sheet-name'); nm.appendChild(h('b', null, me.name)); nm.appendChild(h('span', 'chip ' + me.id, st.mode === 'duo' ? (me.id === 'p1' ? '방장' : '참가자') : '플레이어'));
    card.appendChild(nm);
    card.appendChild(h('div', 'sheet-sub', '출발지 · ' + me.origin));
    card.appendChild(bar('hp', '체력', me.hp, me.hpMax));
    card.appendChild(bar('san', '정신력', me.san, me.sanMax));
    card.appendChild(statusTags(me, true));
    if (me.note) card.appendChild(h('div', 'note-rp', me.note));
    pane.appendChild(card);

    if (st.mode === 'duo') {
      var pt = E.partnerOf(st, App.me);
      var c2 = h('div', 'sheet-card');
      var n2 = h('div', 'sheet-name'); n2.appendChild(h('b', null, pt.name)); n2.appendChild(h('span', 'chip ' + pt.id, '동료'));
      c2.appendChild(n2);
      c2.appendChild(h('div', 'sheet-sub', '출발지 · ' + pt.origin));
      c2.appendChild(bar('hp', '체력', pt.hp, pt.hpMax));
      c2.appendChild(bar('san', '정신력', pt.san, pt.sanMax));
      c2.appendChild(statusTags(pt, false));
      pane.appendChild(c2);
    }

    pane.appendChild(h('div', 'sheet-h', '소지품'));
    var inv = h('ul', 'inv');
    var mli = h('li', me.hasMemento ? '' : 'lost', me.memento);
    mli.appendChild(h('small', null, me.hasMemento ? '바깥에서 가져온 물건.' : '더 이상 당신 손에 없다.'));
    inv.appendChild(mli);
    var duo = st.mode === 'duo', ipt = duo ? E.partnerOf(st, App.me) : null;
    function invItem(k, owner, shared) {
      var it = S.items[k];
      var name = it.name, desc = it.desc;
      if (k === 'flashlight' && owner.flags.light) { name = '손전등'; desc = '건전지를 끼운 손전등. 탁한 노란 빛.'; }
      var li = h('li', shared ? 'shared' : null);
      if (duo) li.appendChild(h('span', 'itag ' + (shared ? 'share' : 'own'), shared ? '공유' : '소지'));
      li.appendChild(document.createTextNode(name));
      if (shared) li.appendChild(h('span', 'from', ' · ' + owner.name + ' 소지'));
      li.appendChild(h('small', null, desc));
      inv.appendChild(li);
    }
    Object.keys(me.items).forEach(function (k) { invItem(k, me, false); });
    E.sharedItems(st, me).forEach(function (k) { invItem(k, ipt, true); });
    pane.appendChild(inv);
    if (duo && ipt && !me.ending && !E.together(st, me) && Object.keys(ipt.items).some(function (k) { return !me.items[k]; })) {
      pane.appendChild(h('p', 'muted small inv-note', ipt.ending ? ipt.name + '의 소지품은 더 이상 공유받을 수 없습니다.' : E.josa(ipt.name, '과') + ' 떨어져 있어 소지품을 공유받을 수 없습니다.'));
    }

    var got = (me.shared || []).filter(function (x) { return me.clues.indexOf(x.id) < 0; });
    pane.appendChild(h('div', 'sheet-h', '단서 노트 (' + (me.clues.length + got.length) + ')'));
    if (!me.clues.length && !got.length) pane.appendChild(h('p', 'muted small', '아직 기록한 단서가 없습니다.'));
    var sent = me.sent || [];
    me.clues.slice().reverse().forEach(function (id) {
      var c = S.clues[id];
      var d = h('details', 'clue');
      d.appendChild(h('summary', null, c.title));
      d.appendChild(h('p', null, E.fmt(st, me, c.text)));
      if (st.mode === 'duo' && !me.ending) {
        var pt0 = E.partnerOf(st, App.me);
        var has = pt0 && (pt0.clues.indexOf(id) >= 0);
        var done0 = sent.indexOf(id) >= 0;
        var b = h('button', 'btn small share', done0 ? '공유함' : has ? '동료도 알고 있음' : '동료와 공유');
        b.disabled = done0 || has || !pt0 || !!pt0.ending;
        b.onclick = function () { b.disabled = true; b.textContent = '공유함'; act({ type: 'share', clue: id }); };
        d.appendChild(b);
      }
      pane.appendChild(d);
    });
    got.slice().reverse().forEach(function (x) {
      var c = S.clues[x.id];
      var d = h('details', 'clue shared');
      var sm = h('summary', null, c.title);
      sm.appendChild(h('span', 'from', '· ' + (st.players[x.from] ? st.players[x.from].name : '동료') + ' 공유'));
      d.appendChild(sm);
      d.appendChild(h('p', null, E.fmt(st, st.players[x.from] || me, c.text)));
      pane.appendChild(d);
    });
  }

  function renderActions() {
    var st = App.state, me = st.players[App.me], box = $('actions');
    var fa = document.activeElement, refocus = null;
    if (fa && fa.closest && box.contains(fa)) refocus = fa.closest('.rp-form') ? 'rp' : fa.closest('.puzzle-box') ? 'pz' : null;
    box.innerHTML = '';
    var hd = h('button', 'act-handle');
    hd.type = 'button';
    hd.appendChild(h('span', null, App.actCollapsed ? '행동 펼치기' : '행동 접기'));
    hd.appendChild(h('i', null, App.actCollapsed ? '▴' : '▾'));
    hd.onclick = function () { App.actCollapsed = !App.actCollapsed; box.classList.toggle('collapsed', App.actCollapsed); hd.firstChild.textContent = App.actCollapsed ? '행동 펼치기' : '행동 접기'; hd.lastChild.textContent = App.actCollapsed ? '▴' : '▾'; };
    box.appendChild(hd);
    box.classList.toggle('collapsed', !!App.actCollapsed);
    if (st.over) {
      var s0 = h('div', 'act-sec');
      s0.appendChild(h('div', 'wait-note', '세션이 끝났습니다.'));
      var r = h('div', 'row');
      var rb = h('button', 'btn primary', '결과 보기'); rb.onclick = showResult;
      var tb = h('button', 'btn ghost', '타이틀로'); tb.onclick = backToTitle;
      r.appendChild(rb); r.appendChild(tb); s0.appendChild(r);
      box.appendChild(s0);
      return;
    }
    if (me.ending) {
      var s1 = h('div', 'act-sec');
      s1.appendChild(h('div', 'wait-note', '당신의 이야기는 여기서 끝났습니다. ' + (st.mode === 'duo' ? '사담 탭에서 동료 플레이어와 계속 이야기할 수 있습니다.' : '')));
      box.appendChild(s1);
      return;
    }
    var v = E.view(st, App.me);

    if (v.pending) {
      var ps0 = h('div', 'act-sec');
      var ph = h('div', 'act-head'); ph.appendChild(h('span', null, '동료의 이탈'));
      ps0.appendChild(ph);
      ps0.appendChild(h('div', 'pending-q', v.pending.prompt));
      var pl = h('div', 'choice-list');
      v.pending.choices.forEach(function (c) {
        var b = h('button', 'choice-btn' + (c.end ? ' final' : ''), c.label);
        b.onclick = function () {
          if (c.end) confirmBox('「' + c.label + '」\n이 선택을 하면 당신의 이야기도 여기서 끝납니다. 결정하시겠습니까?', '결정', function () { act({ type: 'pending', choice: c.id }); });
          else act({ type: 'pending', choice: c.id });
        };
        pl.appendChild(b);
      });
      ps0.appendChild(pl);
      box.appendChild(ps0);
      return;
    }

    if (v.points.length) {
      var sec = h('div', 'act-sec');
      var head = h('div', 'act-head');
      head.appendChild(h('span', null, '조사'));
      var ap = h('span', 'ap');
      var max = me.hp <= 10 ? 2 : 3;
      for (var i = 0; i < max; i++) { if (i < me.ap) ap.appendChild(document.createTextNode('●')); else ap.appendChild(h('i', null, '●')); }
      ap.appendChild(h('span', 'muted', ' AP ' + me.ap));
      head.appendChild(ap);
      sec.appendChild(head);
      var g = h('div', 'btn-grid');
      v.points.forEach(function (pt) {
        var b = h('button', 'look-btn', pt.label);
        if (pt.check) b.appendChild(h('span', 'tag', pt.check.stat === 'hp' ? '체력 판정' : '정신력 판정'));
        if (!pt.cost && !pt.seen) b.appendChild(h('span', 'tag', 'AP 소모 없음'));
        if (pt.seen) b.appendChild(h('span', 'tag', '조사함'));
        else if (pt.taken) b.appendChild(h('span', 'tag', st.players[pt.taken].name + '이(가) 가져감'));
        else if (pt.exclusive && st.mode === 'duo') b.appendChild(h('span', 'tag', '한 사람만'));
        b.disabled = pt.seen || !!pt.taken || me.ap < pt.cost || me.done;
        b.onclick = function () { act({ type: 'look', point: pt.id }); };
        g.appendChild(b);
      });
      sec.appendChild(g);
      box.appendChild(sec);
    }

    if (v.puzzle) {
      var ps = h('div', 'act-sec');
      var pb = h('div', 'puzzle-box');
      pb.appendChild(h('b', null, '▣ ' + v.puzzle.title));
      if (v.puzzle.state.solved) {
        pb.appendChild(h('p', 'solved', '✓ 해결됨' + (v.puzzle.state.by ? ' — ' + st.players[v.puzzle.state.by].name : '')));
      } else {
        pb.appendChild(h('p', null, v.puzzle.prompt + ' [' + v.puzzle.format + ']' + (v.puzzle.state.tries ? ' · 시도 ' + v.puzzle.state.tries + '회' : '')));
        var f = h('form');
        var inp = h('input', 'act-input'); inp.maxLength = 30; inp.placeholder = v.puzzle.format;
        if (App.pzFor !== v.puzzle.id) { App.pzFor = v.puzzle.id; App.pzDraft = ''; }
        inp.value = App.pzDraft || '';
        inp.oninput = function () { App.pzDraft = inp.value; };
        var sb = h('button', 'btn small primary', '입력');
        f.appendChild(inp); f.appendChild(sb);
        f.onsubmit = function (e) { e.preventDefault(); var t = inp.value.trim(); if (!t) return; App.pzDraft = ''; act({ type: 'puzzle', id: v.puzzle.id, answer: t }); };
        pb.appendChild(f);
      }
      ps.appendChild(pb);
      box.appendChild(ps);
    }

    var cs = h('div', 'act-sec');
    if (me.done) {
      var w = h('div', 'wait-note');
      w.appendChild(h('span', 'spin', '◐'));
      w.appendChild(document.createTextNode('선택을 마쳤습니다. 동료의 선택을 기다리는 중입니다…'));
      cs.appendChild(w);
    } else {
      var ch = h('div', 'act-head'); ch.appendChild(h('span', null, v.scene.final ? '마지막 선택' : '선택'));
      if (v.points.length && me.ap > 0) ch.appendChild(h('span', null, '선택하면 이 장면의 조사가 끝납니다'));
      cs.appendChild(ch);
      if (v.blocked) cs.appendChild(h('div', 'wait-note', '퍼즐을 풀어야 앞으로 나아갈 수 있습니다.'));
      var list = h('div', 'choice-list');
      if (v.choices.length) {
        v.choices.forEach(function (c) {
          var b = h('button', 'choice-btn' + (c.end ? ' final' : ''), c.label);
          b.disabled = v.blocked;
          b.onclick = function () {
            if (c.end) confirmBox('「' + c.label + '」\n이 선택은 되돌릴 수 없습니다. 이 문으로 가시겠습니까?', '결정', function () { act({ type: 'choose', choice: c.id }); });
            else act({ type: 'choose', choice: c.id });
          };
          list.appendChild(b);
        });
      } else {
        var nb = h('button', 'choice-btn', '계속한다');
        nb.disabled = v.blocked;
        nb.onclick = function () { act({ type: 'ready' }); };
        list.appendChild(nb);
      }
      cs.appendChild(list);
    }
    box.appendChild(cs);

    var rf = h('form', 'rp-form');
    var ri = h('input', 'act-input'); ri.maxLength = 400; ri.placeholder = '말하기 — 캐릭터의 대사나 행동을 적어 주세요';
    ri.value = App.rpDraft || '';
    ri.oninput = function () { App.rpDraft = ri.value; };
    var rb2 = h('button', 'btn small', '말하기');
    rf.appendChild(ri); rf.appendChild(rb2);
    rf.onsubmit = function (e) { e.preventDefault(); var t = ri.value.trim(); if (!t) return; App.rpDraft = ''; ri.value = ''; act({ type: 'rp', text: t }); };
    box.appendChild(rf);
    if (refocus === 'rp') { ri.focus(); try { ri.setSelectionRange(ri.value.length, ri.value.length); } catch (er) {} }
    else if (refocus === 'pz') { var pzi = box.querySelector('.puzzle-box .act-input'); if (pzi) pzi.focus(); }
  }

  function renderHead() {
    var st = App.state, sc = S.scenes[st.scene], ch = S.chapters[sc.chapter];
    $('g-level').textContent = ch.level;
    $('g-chapter').textContent = ch.title;
    var me = st.players[App.me];
    document.body.classList.toggle('tired', me.hp <= 10 && !me.ending);
    document.body.classList.toggle('shaken', me.san <= 10 && !me.ending);
    var ms = document.getElementById('mini-stat');
    ms.innerHTML = '';
    [me].concat(st.mode === 'duo' ? [E.partnerOf(st, App.me)] : []).forEach(function (p) {
      if (!p) return;
      var g = h('span', 'ms-who ' + p.id + (p.ending ? ' ended' : ''));
      if (st.mode === 'duo') g.appendChild(h('b', null, p.id === App.me ? '나' : p.name));
      [['hp', p.hp, p.hpMax], ['san', p.san, p.sanMax]].forEach(function (x) {
        var m = h('span', 'ms ' + x[0] + (x[1] <= 10 ? ' low' : ''));
        m.appendChild(h('i', null, x[0] === 'hp' ? '체' : '정'));
        var tr = h('span', 'ms-tr'); var fl = h('span', 'ms-fl'); fl.style.width = Math.max(0, Math.min(100, x[1] / x[2] * 100)) + '%'; tr.appendChild(fl); m.appendChild(tr);
        m.appendChild(h('em', null, String(Math.max(0, x[1]))));
        g.appendChild(m);
      });
      ms.appendChild(g);
    });
  }

  function render(initial) {
    if (!App.state) return;
    renderLog(initial);
    renderChat();
    if (initial || !queueBusy()) { renderHead(); renderSheet(); renderActions(); if (queueBusy()) setLock(true); }
    else App.dirty = true;
    if (initial && App.state.over && !App.shownResult && !App.cinema) { App.shownResult = true; setTimeout(showResult, 1800); }
  }

  function showResult() {
    var st = App.state;
    var box = h('div');
    box.appendChild(h('h2', null, '세션 결과'));
    var grid = h('div', 'result-grid');
    Object.keys(st.players).forEach(function (id) {
      var p = st.players[id];
      var c = h('div', 'result-card');
      var t = p.ending ? p.ending.type : 'lost';
      var hd = h('h3', t === 'outside' ? 'ok' : t === 'dead' ? 'ng' : '', END_LABEL[t]);
      c.appendChild(chip(id));
      c.appendChild(hd);
      if (p.ending && p.ending.variant) c.appendChild(h('div', 'variant-tag', '숨은 엔딩 — ' + p.ending.variant.name));
      var a = E.anchors(st, p);
      var ul = h('ul');
      ul.appendChild(h('li', null, '체력 ' + Math.max(0, p.hp) + '/' + p.hpMax + ' · 정신력 ' + p.san + '/' + p.sanMax));
      ul.appendChild(h('li', null, '바깥에서 가져온 물건 (' + p.memento + ') — ' + (a.memento ? '지킴' : '잃음')));
      ul.appendChild(h('li', null, '기억 — ' + E.memoryLevel(p.ero)));
      ul.appendChild(h('li', null, '진짜 길에 대한 앎 — ' + (a.truth ? '있음' : '없음')));
      ul.appendChild(h('li', null, '기록한 단서 ' + p.clues.length + '개'));
      c.appendChild(ul);
      grid.appendChild(c);
    });
    box.appendChild(grid);
    if (st.epilogue) box.appendChild(h('p', 'epi-title', '2인 결말 — ' + st.epilogue));
    var mins = Math.round((Date.now() - st.started) / 60000);
    box.appendChild(h('p', 'muted small', '플레이 시간 약 ' + mins + '분'));
    var r = h('div', 'row end');
    var sv = h('button', 'btn', '보고서 이미지 저장'); sv.onclick = function () { saveReport(sv); };
    r.appendChild(sv);
    var lg = h('button', 'btn', '로그 내보내기'); lg.onclick = exportDialog;
    r.appendChild(lg);
    var b = h('button', 'btn primary', '타이틀로'); b.onclick = function () { if (App.role === 'solo') store(SAVE_SOLO, null); if (App.role === 'host') store(SAVE_DUO, null); backToTitle(); };
    var c2 = h('button', 'btn ghost', '닫기'); c2.onclick = closeModal;
    r.appendChild(c2); r.appendChild(b); box.appendChild(r);
    modal(box);
  }

  $('chat-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var i = $('chat-input'), t = i.value.trim();
    if (!t) return;
    act({ type: 'chat', text: t });
    i.value = '';
  });

  $('g-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    App.tab = b.getAttribute('data-tab');
    $('g-body').setAttribute('data-tab', App.tab);
    document.querySelectorAll('#g-tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
    if (App.tab === 'chat') { $('chat-dot').classList.add('hidden'); var cl = $('chat-log'); cl.scrollTop = cl.scrollHeight; }
    if (App.tab === 'main') { var lg = $('log'); lg.scrollTop = lg.scrollHeight; }
  });
  $('g-body').setAttribute('data-tab', 'main');

  $('btn-help').onclick = rules;
  $('btn-menu').onclick = function () {
    var box = h('div');
    box.appendChild(h('h2', null, '메뉴'));
    var l = h('div', 'menu-list');
    var r = h('button', 'btn', '규칙 안내'); r.onclick = rules;
    var sp = h('div', 'speed-row');
    sp.appendChild(h('span', 'muted small', '지문 출력 속도'));
    Object.keys(SPEEDS).forEach(function (k) {
      var b = h('button', 'btn small' + (App.speed === k ? ' primary' : ''), SPEED_LABEL[k]);
      b.onclick = function () { setSpeed(k); sp.querySelectorAll('button').forEach(function (x) { x.classList.toggle('primary', x === b); }); };
      sp.appendChild(b);
    });
    var q = h('button', 'btn ghost', '타이틀로 나가기'); q.onclick = function () {
      confirmBox(App.role === 'guest' ? '방에서 나가시겠습니까? 방장이 세션을 유지하면 재접속할 수 있습니다.' : '타이틀로 나가시겠습니까? 진행 상황은 자동 저장되어 있습니다.', '나가기', backToTitle);
    };
    l.appendChild(r); l.appendChild(sp); l.appendChild(q); box.appendChild(l);
    modal(box);
  };

  function observerStatic(e) {
    var n = h('div', 'e e-observer');
    n.appendChild(h('div', 'ob-label', '● REC — 관찰 기록'));
    e.lines.forEach(function (l) { n.appendChild(h('p', /^또각/.test(l) ? 'step' : /^「/.test(l) ? 'quote' : null, l)); });
    return n;
  }

  var stepCtx = null, heels = null, heelsLoading = false, heelIdx = 0;
  function audioCtx() {
    var C = window.AudioContext || window.webkitAudioContext;
    if (!stepCtx) stepCtx = new C();
    if (stepCtx.state === 'suspended' && stepCtx.resume) stepCtx.resume();
    return stepCtx;
  }
  function findSteps(buf) {
    var d = buf.getChannelData(0), sr = buf.sampleRate, win = Math.floor(sr * 0.01), env = [], max = 0;
    for (var i = 0; i + win <= d.length; i += win) {
      var m = 0;
      for (var j = i; j < i + win; j++) { var v = Math.abs(d[j]); if (v > m) m = v; }
      env.push(m); if (m > max) max = m;
    }
    var th = max * 0.35, gap = 25, out = [], last = -gap;
    for (var k = 1; k < env.length; k++) {
      if (env[k] >= th && env[k - 1] < th && k - last >= gap) {
        var pk = 0;
        for (var q = k; q < Math.min(env.length, k + 6); q++) if (env[q] > pk) pk = env[q];
        out.push({ at: Math.max(0, (k - 1) * win / sr), peak: pk });
        last = k;
      }
    }
    return out;
  }
  function loadHeels() {
    if (heels || heelsLoading || !window.fetch) return;
    heelsLoading = true;
    try {
      var ctx = audioCtx();
      fetch('audio/heels.mp3').then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (ab) {
        return new Promise(function (ok, ng) { ctx.decodeAudioData(ab, ok, ng); });
      }).then(function (buf) {
        var steps = findSteps(buf);
        if (steps.length) heels = { buf: buf, steps: steps };
      }).catch(function () {});
    } catch (e) {}
  }
  function stepSound(vol) {
    try {
      var ctx = audioCtx(), t = ctx.currentTime;
      if (heels) {
        var s = heels.steps[heelIdx++ % heels.steps.length], len = 0.42;
        var src0 = ctx.createBufferSource(); src0.buffer = heels.buf;
        var g0 = ctx.createGain(), lvl = Math.min(3, (vol * 2) / Math.max(0.05, s.peak));
        g0.gain.setValueAtTime(lvl, t);
        g0.gain.setValueAtTime(lvl, t + len - 0.12);
        g0.gain.linearRampToValueAtTime(0.0001, t + len);
        src0.connect(g0); g0.connect(ctx.destination);
        src0.start(t, s.at, len);
        return;
      }
      var len = Math.floor(ctx.sampleRate * 0.09), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
      var src = ctx.createBufferSource(); src.buffer = buf;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 3;
      var g = ctx.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(t);
      var o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = 180; og.gain.setValueAtTime(vol * 0.5, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t + 0.13);
    } catch (e) {}
  }

  function playObserver(e) {
    loadHeels();
    var log = $('log');
    var seq = [' ', ' ', ' ', '.', '.', '.'];
    var i = 0;
    (function blank() {
      if (i < seq.length) {
        log.appendChild(h('p', 'e e-narr e-void new', seq[i]));
        log.scrollTop = log.scrollHeight;
        i++;
        setTimeout(blank, i <= 3 ? 650 : 1100);
        return;
      }
      setTimeout(function () { openMonitor(e); }, 1300);
    })();
  }

  function openMonitor(e) {
    var ov = $('observer'), body = $('ob-body'), foot = $('ob-foot');
    body.innerHTML = '';
    foot.classList.add('hidden');
    $('ob-no').textContent = '관찰 기록 No.' + (App.state.observer ? App.state.observer.no : '----');
    ov.classList.remove('hidden', 'off');
    ov.classList.add('on');
    var idx = 0, timer = null, done = false;
    function add(l, quick) {
      var step = /^또각/.test(l);
      var p = h('p', (step ? 'step' : /^「/.test(l) ? 'quote' : '') + (quick ? '' : ' new'), l);
      body.appendChild(p);
      if (step && !quick) stepSound(0.35);
      body.scrollTop = body.scrollHeight;
    }
    function next() {
      if (idx >= e.lines.length) { finish(); return; }
      var l = e.lines[idx++];
      add(l, false);
      var wait = /^또각/.test(l) ? 1100 : Math.min(6500, 1400 + l.length * 42);
      timer = setTimeout(next, wait);
    }
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      while (idx < e.lines.length) add(e.lines[idx++], true);
      foot.classList.remove('hidden');
    }
    ov.onclick = function (ev) { if (ev.target.closest('#ob-foot')) return; if (!done) finish(); };
    $('ob-report').onclick = function () { closeMonitor(e); showResult(); };
    $('ob-save').onclick = function () { saveReport($('ob-save')); };
    $('ob-log').onclick = exportDialog;
    timer = setTimeout(next, 1600);
  }

  function closeMonitor(e) {
    var ov = $('observer');
    ov.classList.add('off');
    setTimeout(function () { ov.classList.add('hidden'); ov.classList.remove('on', 'off'); }, 600);
    if (App.cinema) {
      App.cinema = false;
      App.shownResult = true;
      var log = $('log');
      log.appendChild(observerStatic(e));
      log.scrollTop = log.scrollHeight;
    }
    var cb = App.afterCinema; App.afterCinema = null;
    if (cb) setTimeout(cb, 300);
  }

  function wrap(ctx, text, maxW) {
    var out = [], line = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i), test = line + ch;
      if (ctx.measureText(test).width > maxW && line) {
        var sp = line.lastIndexOf(' ');
        if (ch !== ' ' && sp > 0 && sp > line.length - 10) {
          out.push(line.slice(0, sp));
          line = line.slice(sp + 1) + ch;
        } else { out.push(line); line = ch === ' ' ? '' : ch; }
      } else line = test;
    }
    if (line) out.push(line);
    return out;
  }

  var END_SUB = { outside: '탈출 · 생존', lost: '실종', mind: '실종 · 정신 붕괴', dead: '사망' };
  var RP = {
    bg: '#1d1d1f', ink: '#f4f4f2', soft: '#8d8d90', line: '#3a3a3d', yellow: '#ffe500', black: '#0c0c0d', gray: '#e6e6e3'
  };
  var KR = '"Noto Sans KR", sans-serif', MN = '"Manrope", "Noto Sans KR", sans-serif';

  function rrect(c, x, y, w, hh, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + hh - r); c.quadraticCurveTo(x + w, y + hh, x + w - r, y + hh);
    c.lineTo(x + r, y + hh); c.quadraticCurveTo(x, y + hh, x, y + hh - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  function asterisk(c, cx, cy, r, color, lw) {
    c.save(); c.strokeStyle = color; c.lineWidth = lw; c.lineCap = 'round';
    for (var i = 0; i < 3; i++) {
      var a = Math.PI / 2 + i * Math.PI / 3;
      c.beginPath(); c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); c.lineTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r); c.stroke();
    }
    c.restore();
  }

  function cardScheme(t) {
    if (t === 'outside') return { bg: RP.yellow, ink: '#111111', soft: '#5c5400', track: 'rgba(0,0,0,.14)', fill: '#111111', pillBg: '#111111', pillInk: RP.yellow, rule: 'rgba(0,0,0,.25)' };
    if (t === 'dead') return { bg: RP.black, ink: '#f4f4f2', soft: '#8d8d90', track: 'rgba(255,255,255,.12)', fill: RP.yellow, pillBg: RP.yellow, pillInk: '#111111', rule: 'rgba(255,255,255,.2)' };
    return { bg: RP.gray, ink: '#111111', soft: '#6b6b6b', track: 'rgba(0,0,0,.1)', fill: '#111111', pillBg: RP.yellow, pillInk: '#111111', rule: 'rgba(0,0,0,.2)' };
  }

  function subjectCard(c, st, p, n, x, y0, w, minH, draw, endingLines) {
    var t = p.ending ? p.ending.type : 'lost', k = cardScheme(t), pad = 34, iw = w - pad * 2, y = y0 + pad + 18;
    function tx(s, font, color, xx, yy, align) { if (!draw) return; c.font = font; c.fillStyle = color; c.textAlign = align || 'left'; c.fillText(s, xx, yy); }
    if (draw) { c.fillStyle = k.bg; rrect(c, x, y0, w, minH, 30); c.fill(); }
    var ch = p.ending && S.scenes[p.ending.scene] ? S.chapters[S.scenes[p.ending.scene].chapter] : null;
    tx('(0' + (n + 1) + ')  피험체 ' + String.fromCharCode(65 + n), '600 18px ' + MN, k.soft, x + pad, y);
    tx(ch ? ch.level : '', '600 18px ' + MN, k.soft, x + w - pad, y, 'right');
    y += 50;
    tx(p.name, '700 34px ' + KR, k.ink, x + pad, y);
    y += 70;
    c.save(); if (draw) c.letterSpacing = '-2px';
    tx(t === 'outside' ? 'Outside' : t === 'dead' ? 'Dead' : 'Lost', '700 66px ' + MN, k.ink, x + pad - 2, y);
    c.restore();
    y += 34;
    tx(END_SUB[t], '500 20px ' + KR, k.soft, x + pad, y);
    y += 18;
    if (p.ending && p.ending.variant) {
      y += 14;
      c.font = '700 19px ' + KR;
      var label = p.ending.variant.name, pw = c.measureText(label).width + 66;
      if (draw) {
        c.fillStyle = k.pillBg; rrect(c, x + pad, y, pw, 40, 20); c.fill();
        asterisk(c, x + pad + 22, y + 20, 8, k.pillInk, 3);
      }
      tx(label, '700 19px ' + KR, k.pillInk, x + pad + 40, y + 27);
      y += 40;
    }
    y += 34;
    var rows = [
      ['출발지', p.origin],
      ['최종 확인 위치', ch ? ch.title : '알 수 없음'],
      ['바깥의 물건', p.memento + (p.hasMemento ? ' · 지킴' : ' · 잃음')],
      ['기억 상태', E.memoryLevel(p.ero)],
      ['진짜 길에 대한 앎', p.flags.truth ? '있음' : '없음'],
      ['기록한 단서', p.clues.length + '개']
    ];
    rows.forEach(function (r) {
      if (draw) { c.strokeStyle = k.rule; c.lineWidth = 1; c.beginPath(); c.moveTo(x + pad, y - 24); c.lineTo(x + w - pad, y - 24); c.stroke(); }
      tx(r[0], '500 18px ' + KR, k.soft, x + pad, y + 4);
      c.font = '600 19px ' + KR;
      var vl = wrap(c, r[1], iw * 0.55);
      vl.forEach(function (l, i) { tx(l, '600 19px ' + KR, k.ink, x + w - pad, y + 4 + i * 26, 'right'); });
      y += 26 * vl.length + 20;
    });
    y += 8;
    [['체력', p.hp, p.hpMax], ['정신력', p.san, p.sanMax]].forEach(function (b) {
      tx(b[0], '500 18px ' + KR, k.soft, x + pad, y);
      tx(Math.max(0, b[1]) + ' / ' + b[2], '700 18px ' + MN, k.ink, x + w - pad, y, 'right');
      y += 14;
      if (draw) {
        c.fillStyle = k.track; rrect(c, x + pad, y, iw, 8, 4); c.fill();
        var fw = iw * Math.max(0, Math.min(1, b[1] / b[2]));
        if (fw > 0) { c.fillStyle = k.fill; rrect(c, x + pad, y, Math.max(8, fw), 8, 4); c.fill(); }
      }
      y += 38;
    });
    if (endingLines && endingLines.length) {
      y += 6;
      c.font = '400 19px ' + KR;
      wrap(c, endingLines[0], iw).forEach(function (l) { tx(l, '400 19px ' + KR, k.ink, x + pad, y); y += 30; });
    }
    y += 40;
    var numTop = Math.max(y, y0 + minH - 150);
    c.save(); if (draw) c.letterSpacing = '-4px';
    tx('0' + (n + 1), '500 112px ' + MN, k.ink, x + pad - 4, numTop + 100);
    c.restore();
    if (draw) { c.fillStyle = k.ink; c.fillRect(x + pad, numTop + 118, 120, 3); }
    return numTop + 118 + pad + 6 - y0;
  }

  function drawReport(st) {
    var W = 1080, P = 64, CW = W - P * 2;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = 6000;
    var c = cv.getContext('2d');
    c.fillStyle = RP.bg; c.fillRect(0, 0, W, cv.height);
    function tx(s, font, color, x, y, align) { c.font = font; c.fillStyle = color; c.textAlign = align || 'left'; c.fillText(s, x, y); }
    var ob = st.observer || { tag: '기록 완료', remark: '', no: 1000 + (st.started % 9000) };
    var ps = Object.keys(st.players).map(function (k) { return st.players[k]; });
    var dt = new Date(st.started), mins = Math.max(1, Math.round(((st.endedAt || Date.now()) - st.started) / 60000));
    var dstr = dt.getFullYear() + '.' + two(dt.getMonth() + 1) + '.' + two(dt.getDate());
    var y = P + 10;

    asterisk(c, P + 9, y - 7, 9, RP.yellow, 3);
    tx('BACKROOMS', '800 20px ' + MN, RP.ink, P + 26, y);
    tx('Observation Division', '500 14px ' + MN, RP.soft, 420, y - 8);
    tx(dstr + ' · ' + two(dt.getHours()) + ':' + two(dt.getMinutes()), '500 14px ' + MN, RP.soft, 420, y + 10);
    tx('Observation Log', '500 14px ' + MN, RP.soft, 640, y - 8);
    tx('No.' + ob.no, '500 14px ' + MN, RP.soft, 640, y + 10);
    tx(String(dt.getFullYear()), '700 20px ' + MN, RP.ink, W - P, y, 'right');
    y += 70;

    var leftW = 300;
    tx('벽이 끝나는 곳에서,', '500 22px ' + KR, RP.ink, P, y + 8);
    tx('기록이 시작됩니다.', '500 22px ' + KR, RP.soft, P, y + 40);
    tx(String(ps.length), '600 52px ' + MN, RP.ink, P, y + 132);
    tx('피험체', '500 15px ' + KR, RP.soft, P, y + 160);
    tx(mins + 'm', '600 52px ' + MN, RP.ink, P + 130, y + 132);
    tx('관찰 시간', '500 15px ' + KR, RP.soft, P + 130, y + 160);
    c.save(); c.letterSpacing = '-5px';
    tx('Observation', '700 104px ' + MN, RP.ink, W - P, y + 70, 'right');
    tx('-Report', '700 104px ' + MN, RP.ink, W - P, y + 170, 'right');
    c.restore();
    tx('관찰 기록 보고서', '500 18px ' + KR, RP.soft, W - P, y + 206, 'right');
    y += 250;

    var heroH = 250;
    c.save();
    rrect(c, P, y, CW, heroH, 30); c.clip();
    c.fillStyle = RP.black; c.fillRect(P, y, CW, heroH);
    var g = c.createRadialGradient(P + CW * 0.72, y + heroH * 0.2, 10, P + CW * 0.72, y + heroH * 0.2, 420);
    g.addColorStop(0, 'rgba(255,255,255,.18)'); g.addColorStop(0.35, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(P, y, CW, heroH);
    c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 1.5;
    for (var i = 0; i < 7; i++) { c.beginPath(); c.arc(P + CW * 0.78, y + heroH + 40, 120 + i * 46, Math.PI, Math.PI * 2); c.stroke(); }
    c.restore();
    c.strokeStyle = RP.ink; c.lineWidth = 1.5;
    c.font = '600 15px ' + MN;
    var pill = 'Test Result', pW = c.measureText(pill).width + 36;
    rrect(c, P + 30, y + 30, pW, 34, 17); c.stroke();
    tx(pill, '600 15px ' + MN, RP.ink, P + 48, y + 53);
    asterisk(c, W - P - 52, y + 54, 20, RP.yellow, 7);
    tx(ob.tag, '800 54px ' + KR, RP.ink, P + 30, y + heroH - 48);
    c.font = '400 17px ' + KR;
    var rl = wrap(c, ob.remark.replace(/^「|」$/g, ''), 360);
    var ry = y + heroH - 40 - (rl.length - 1) * 26;
    rl.forEach(function (l) { tx(l, '400 17px ' + KR, '#c9c9cb', W - P - 30 - 360, ry); ry += 26; });
    y += heroH + 28;

    var endings = {};
    st.log.forEach(function (e) { if (e.kind === 'ending') endings[e.pid] = e.lines; });
    var gap = 24, cw = ps.length === 1 ? CW : (CW - gap) / 2;
    var hs = ps.map(function (p, n) { return subjectCard(c, st, p, n, 0, 0, cw, 0, false, endings[p.id]); });
    var ch = Math.max.apply(null, hs);
    ps.forEach(function (p, n) { subjectCard(c, st, p, n, P + n * (cw + gap), y, cw, ch, true, endings[p.id]); });
    y += ch + 28;

    if (st.epilogue) {
      var ep = st.log.filter(function (e) { return e.kind === 'epilogue'; })[0];
      c.font = '400 20px ' + KR;
      var el = ep && ep.lines[0] ? wrap(c, ep.lines[0], CW * 0.56) : [];
      var eh = Math.max(170, 70 + el.length * 32 + 40);
      c.fillStyle = '#2a2a2d'; rrect(c, P, y, CW, eh, 30); c.fill();
      tx('(Epilogue)', '600 16px ' + MN, RP.soft, P + 34, y + 50);
      c.save(); c.letterSpacing = '-1px';
      tx(st.epilogue, '800 40px ' + KR, RP.ink, P + 34, y + 104);
      c.restore();
      var ey = y + 50;
      el.forEach(function (l) { tx(l, '400 20px ' + KR, '#c9c9cb', W - P - 34 - CW * 0.56, ey); ey += 32; });
      y += eh + 28;
    }

    c.fillStyle = RP.yellow; rrect(c, P, y, 64, 64, 14); c.fill();
    asterisk(c, P + 32, y + 32, 15, '#111111', 6);
    tx('본 기록은 외부 반출을 금합니다.', '500 17px ' + KR, RP.ink, P + 88, y + 28);
    tx('열람 후 즉시 폐기하십시오.', '500 17px ' + KR, RP.soft, P + 88, y + 54);
    tx('© Backrooms Observation Division', '500 15px ' + MN, RP.soft, W - P, y + 54, 'right');
    y += 64 + P;

    var out = document.createElement('canvas');
    out.width = W; out.height = Math.ceil(y);
    out.getContext('2d').drawImage(cv, 0, 0);
    return out;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function partnerLogReady() {
    var st = App.state;
    if (!st || st.mode !== 'duo') return false;
    return App.role !== 'guest' || !!App.partnerLog;
  }

  function exportDialog() {
    var st = App.state;
    if (!st) return;
    var duo = st.mode === 'duo';
    var box = h('div', 'export-box');
    box.appendChild(h('h2', null, '로그 내보내기'));
    box.appendChild(h('p', 'muted small', '플레이한 내용을 HTML 파일로 저장합니다. 저장한 파일은 브라우저로 열어 볼 수 있습니다.'));
    var opts = {};
    function check(key, label, on, disabled, note) {
      var l = h('label', 'export-opt' + (disabled ? ' off' : ''));
      var c = document.createElement('input'); c.type = 'checkbox'; c.checked = on && !disabled; c.disabled = !!disabled;
      opts[key] = c;
      l.appendChild(c); l.appendChild(h('span', null, label));
      if (note) l.appendChild(h('small', null, note));
      box.appendChild(l);
    }
    var view = 'mine';
    if (duo) {
      var pt = E.partnerOf(st, App.me), me0 = st.players[App.me], ready = partnerLogReady();
      var vg = h('div', 'export-view');
      vg.appendChild(h('span', 'ls-q', '조사 내용 시점'));
      var seg = h('div', 'seg');
      [['mine', me0.name + ' (나)'], ['partner', pt.name], ['both', '둘 다']].forEach(function (o) {
        var b = h('button', o[0] === view ? 'on' : null, o[1]); b.type = 'button';
        b.disabled = o[0] !== 'mine' && !ready;
        b.onclick = function () { view = o[0]; Array.prototype.forEach.call(seg.children, function (x) { x.classList.toggle('on', x === b); }); };
        seg.appendChild(b);
      });
      vg.appendChild(seg);
      vg.appendChild(h('small', null, ready ? '각자에게만 보였던 조사 결과와 지문을 어느 쪽 것까지 담을지 고릅니다. 함께 본 장면은 항상 들어갑니다.' : '방장과 연결된 상태에서 세션이 끝나야 상대 시점을 담을 수 있습니다.'));
      box.appendChild(vg);
      check('chat', '사담 탭의 내용 포함', true);
    }
    check('dice', '판정·수치 기록 포함', true, false, '주사위 결과와 체력·정신력 변화를 담습니다.');
    check('spoiler', '스포일러 가리기', false, false, '엔딩, 숨은 엔딩, 퍼즐 답을 누르기 전까지 가려 둡니다. 아직 플레이하지 않은 사람에게 공유할 때 좋습니다.');
    var r = h('div', 'row end');
    var no = h('button', 'btn ghost', '취소'); no.onclick = closeModal;
    var ok = h('button', 'btn primary', '저장');
    ok.onclick = function () {
      var o = { view: view };
      Object.keys(opts).forEach(function (k) { o[k] = opts[k].checked; });
      downloadLog(o);
      closeModal();
    };
    r.appendChild(no); r.appendChild(ok); box.appendChild(r);
    modal(box);
  }

  function downloadLog(opt) {
    var st = App.state, html = buildLogHtml(opt);
    var d = new Date(st.endedAt || Date.now());
    var stamp = d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '_' + two(d.getHours()) + two(d.getMinutes());
    var names = Object.keys(st.players).map(function (k) { return st.players[k].name; }).join('_').replace(/[\\/:*?"<>|\s]/g, '');
    try {
      var u = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })), a = document.createElement('a');
      a.href = u; a.download = '백룸_로그_' + names + '_' + stamp + '.html'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      toast('로그 파일을 저장했습니다.');
    } catch (e) { toast('로그 파일을 저장하지 못했습니다.'); }
  }

  function buildLogHtml(opt) {
    var st = App.state, me = App.me, duo = st.mode === 'duo';
    var pt = duo ? E.partnerOf(st, me) : null;
    var view = duo ? (opt.view || 'mine') : 'mine';
    var wantMine = view !== 'partner', wantPartner = view !== 'mine' && !!pt;
    var all = st.log.slice();
    if (wantPartner && App.role === 'guest' && App.partnerLog) all = all.concat(App.partnerLog);
    var seenI = {};
    all = all.filter(function (e) { if (seenI[e.i]) return false; seenI[e.i] = true; return true; }).sort(function (a, b) { return a.i - b.i; });
    var list = all.filter(function (e) {
      if (e.kind === 'reveal') return false;
      if (!opt.dice && (e.kind === 'stat' || e.kind === 'roll')) return false;
      return e.to === 'all' || (wantMine && e.to === me) || (wantPartner && e.to === pt.id);
    });
    function sp(x) { return opt.spoiler ? '<span class="sp" tabindex="0">' + x + '</span>' : x; }
    function spBlock(x, label) { return opt.spoiler ? '<details class="spoil"><summary>스포일러 — ' + label + ' (눌러서 보기)</summary>' + x + '</details>' : x; }
    function nm(pid) { var p = st.players[pid]; return '<span class="chip ' + esc(pid) + '">' + esc(p ? p.name : '?') + '</span>'; }
    function pov(e) { return duo && e.to !== 'all' ? ' pov ' + esc(e.to) : ''; }
    function povTag(e) { return duo && e.to !== 'all' ? '<span class="pov-tag ' + esc(e.to) + '">' + esc((st.players[e.to] || {}).name || '') + '의 시점</span>' : ''; }
    var out = [];
    list.forEach(function (e) {
      switch (e.kind) {
        case 'chapter': out.push('<div class="chapter"><small>' + esc(e.level) + '</small><b>' + esc(e.text) + '</b><i>' + esc(e.sub || '') + '</i></div>'); break;
        case 'narr': out.push('<p class="narr' + pov(e) + '">' + povTag(e) + esc(e.text) + '</p>'); break;
        case 'whisper': out.push('<p class="whisper">' + esc(e.text) + '</p>'); break;
        case 'sys': out.push('<div class="sys' + pov(e) + '">' + povTag(e) + esc(e.text) + '</div>'); break;
        case 'hint': case 'pending': out.push('<div class="hint' + pov(e) + '">' + povTag(e) + (e.kind === 'hint' ? sp(esc(e.text)) : esc(e.text)) + '</div>'); break;
        case 'puzzle': out.push('<div class="puzzle">▣ ' + esc(e.text) + '</div>'); break;
        case 'clue':
          var cd = S.clues[e.clue];
          out.push('<div class="clue' + pov(e) + '">' + povTag(e) + '<span>✎ 단서 — ' + esc(e.text) + '</span>' + (cd ? '<p>' + esc(E.fmt(st, st.players[e.to] || null, cd.text)) + '</p>' : '') + '</div>');
          break;
        case 'rp':
          out.push('<div class="rp' + pov(e) + '">' + nm(e.pid) + esc(e.text) + (e.fake ? '<small class="fake">※ 이 말은 ' + esc((st.players[e.pid] || {}).name || '동료') + '의 것이 아니었습니다.</small>' : '') + '</div>');
          break;
        case 'pub': out.push('<div class="meta">' + nm(e.pid) + '<span>' + esc(e.text) + '</span></div>'); break;
        case 'act':
          var what = e.act === 'look' ? '조사 — ' : e.act === 'puzzle' ? '답 입력 — ' : '선택 — ';
          out.push('<div class="meta act">▸ ' + nm(e.pid) + '<span>' + what + (e.act === 'puzzle' ? sp(esc(e.text)) : esc(e.text)) + '</span></div>');
          break;
        case 'stat':
          var p = st.players[e.pid], stn = e.stat === 'hp' ? '체력' : '정신력';
          var dl = e.sign > 0 ? (e.delta > 0 ? '+' + e.delta : '+0 (최대)') : (e.delta ? '−' + Math.abs(e.delta) : '감소 없음');
          out.push('<div class="meta">' + nm(e.pid) + (e.dice ? '<span class="mut">' + esc(e.dice) + '</span>' + e.rolls.map(function (r) { return '<span class="die">' + esc(r) + '</span>'; }).join('') + (e.add ? '<span class="mut">' + (e.add > 0 ? '+' : '') + esc(e.add) + '</span>' : '') + '<span class="mut">→</span>' : '') + '<b class="' + e.stat + '">' + stn + ' ' + dl + '</b><span class="mut">(' + esc(e.after) + '/' + (e.stat === 'hp' ? p.hpMax : p.sanMax) + ')</span></div>');
          break;
        case 'roll':
          out.push('<div class="meta">' + nm(e.pid) + '<span>' + esc(e.label) + '</span><span class="mut">1D6</span><span class="die">' + esc(e.roll) + '</span>' + (e.under ? '<span class="mut">≤ ' + esc(e.dc) + '</span>' : (e.mod ? '<span class="mut">' + (e.mod > 0 ? '+' : '−') + Math.abs(e.mod) + ' = ' + esc(e.total) + '</span>' : '') + '<span class="mut">/ 목표 ' + esc(e.dc) + '</span>') + '<b class="' + (e.ok ? 'ok' : 'ng') + '">' + (e.under ? (e.ok ? '버텨냄' : '붕괴') : (e.ok ? '성공' : '실패')) + '</b></div>');
          break;
        case 'ending':
          out.push(spBlock('<div class="ending ' + esc(e.etype) + '"><div>' + nm(e.pid) + '</div><h3>' + esc(e.text) + ' <small>' + esc(e.sub) + '</small></h3>' + (e.variant ? '<div class="variant">숨은 엔딩 — ' + esc(e.variant) + '</div>' : '') + e.lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') + '</div>', esc((st.players[e.pid] || {}).name || '') + '의 엔딩'));
          break;
        case 'epilogue':
          out.push(spBlock('<div class="ending epilogue"><h3>EPILOGUE <small>' + esc(e.text) + '</small></h3>' + e.lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') + '</div>', '에필로그'));
          break;
        case 'observer':
          out.push(spBlock('<div class="observer"><div class="rec">● REC — 관찰 기록</div>' + e.lines.map(function (l) { return '<p' + (/^또각/.test(l) ? ' class="step"' : /^「/.test(l) ? ' class="quote"' : '') + '>' + esc(l) + '</p>'; }).join('') + '</div>', '관찰 기록'));
          break;
      }
    });
    var cast = Object.keys(st.players).map(function (id) {
      var p = st.players[id], t = p.ending ? p.ending.type : 'lost';
      return '<div class="card"><div>' + nm(id) + (duo && id === me ? ' <span class="mut">(저장한 사람)</span>' : '') + '</div>' +
        '<ul><li>출발지 · ' + esc(p.origin) + '</li><li>바깥에서 가져온 물건 · ' + esc(p.memento) + '</li>' +
        (p.note ? '<li>메모 · ' + esc(p.note) + '</li>' : '') +
        '<li>체력 ' + Math.max(0, p.hp) + '/' + p.hpMax + ' · 정신력 ' + p.san + '/' + p.sanMax + '</li>' +
        '<li>결과 · ' + sp('<b>' + esc(END_LABEL[t]) + '</b>' + (p.ending && p.ending.variant ? ' — 숨은 엔딩 「' + esc(p.ending.variant.name) + '」' : '')) + '</li></ul></div>';
    }).join('');
    var started = new Date(st.started), ended = new Date(st.endedAt || Date.now());
    var fmtD = function (d) { return d.getFullYear() + '.' + two(d.getMonth() + 1) + '.' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()); };
    var su = duo ? E.setupOf(st) : null;
    var info = [
      '플레이 · ' + (duo ? '2인' : '혼자'),
      fmtD(started) + ' ~ ' + fmtD(ended) + ' (약 ' + Math.max(1, Math.round((ended - started) / 60000)) + '분)'
    ];
    info = info.map(esc);
    if (su) info.push(esc('관계 · ' + (su.rel === 'known' ? '구면' : '초면') + ' / 출발 위치 · ' + (su.start === 'same' ? '같은 공간' : '다른 공간')));
    if (duo) info.push(esc('조사 내용 시점 · ' + (view === 'both' ? '둘 다' : view === 'partner' ? pt.name : st.players[me].name)));
    if (st.epilogue) info.push('2인 결말 · ' + sp(esc(st.epilogue)));
    if (st.observer) info.push('관찰 기록 · ' + sp(esc(st.observer.tag)));
    var chat = '';
    if (duo && opt.chat) {
      var msgs = st.chat.filter(function (m) { return !m.to || m.to === me; });
      chat = '<section class="chat"><h2>사담</h2>' + (msgs.length ? msgs.map(function (m) {
        var d = new Date(m.t), p = st.players[m.from];
        return '<div class="msg ' + esc(m.from) + '"><div class="who"><b>' + esc(p ? p.name : '?') + '</b> <span class="mut">' + (m.fake ? '??:??' : two(d.getHours()) + ':' + two(d.getMinutes())) + '</span></div><div class="bubble">' + esc(m.text) + '</div></div>';
      }).join('') : '<p class="mut">사담 기록이 없습니다.</p>') + '</section>';
    }
    var css = 'body{margin:0;background:#12110c;color:#ece4c6;font-family:"Noto Sans KR","Malgun Gothic",sans-serif;line-height:1.6}' +
      '.wrap{max-width:760px;margin:0 auto;padding:40px 20px 80px}' +
      'h1{font-family:"Nanum Myeongjo",serif;font-weight:800;color:#f3dc86;font-size:34px;margin:0}' +
      'h2{font-family:"Nanum Myeongjo",serif;color:#f3dc86;font-size:22px;margin:40px 0 12px;border-bottom:1px solid #3a3420;padding-bottom:6px}' +
      '.kicker{font:11px "IBM Plex Mono",monospace;letter-spacing:.25em;color:#857b5c}' +
      '.info{color:#bfb48f;font-size:14px;margin:12px 0 0;padding:0;list-style:none}' +
      '.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-top:20px}' +
      '.card{background:#1a180f;border:1px solid #3a3420;border-radius:6px;padding:12px 14px}.card ul{margin:8px 0 0;padding-left:18px;font-size:13.5px;color:#bfb48f}' +
      '.mut{color:#857b5c}' +
      '.chip{display:inline-block;font-size:12px;font-weight:700;padding:0 7px;border-radius:3px;line-height:20px;margin-right:6px}.chip.p1{background:rgba(232,194,90,.15);color:#e8c25a}.chip.p2{background:rgba(116,199,184,.15);color:#74c7b8}' +
      '.chapter{text-align:center;margin:44px 0 20px;padding:16px 0;border-top:1px solid #3a3420;border-bottom:1px solid #3a3420}.chapter small{display:block;font:11px "IBM Plex Mono",monospace;letter-spacing:.3em;color:#e0bf4f}.chapter b{display:block;font-family:"Nanum Myeongjo",serif;font-size:24px;color:#f3dc86;margin:4px 0}.chapter i{font-style:normal;font-size:13px;color:#857b5c}' +
      '.narr{font-family:"Nanum Myeongjo",serif;font-weight:700;font-size:16px;line-height:1.85;margin:12px 0}' +
      '.pov{border-left:2px solid #4d4429;padding-left:12px}.pov.p1{border-left-color:#e8c25a}.pov.p2{border-left-color:#74c7b8}' +
      '.pov-tag{display:block;font-size:11px;font-family:"Noto Sans KR",sans-serif;font-weight:500;color:#857b5c;margin-bottom:2px}' +
      '.whisper{font-family:"Nanum Myeongjo",serif;font-style:italic;color:#a59a78;opacity:.7;padding-left:8%;letter-spacing:.12em}' +
      '.sys{font:12.5px "IBM Plex Mono","D2Coding",monospace;color:#e0bf4f;margin:8px 0}' +
      '.hint{font-size:13.5px;color:#f3dc86;border:1px dashed #4d4429;padding:8px 12px;border-radius:4px;margin:10px 0}' +
      '.puzzle{font:12px "IBM Plex Mono",monospace;letter-spacing:.1em;color:#e0bf4f;margin:12px 0}' +
      '.clue{background:#1a180f;border:1px solid #3a3420;border-radius:4px;padding:8px 12px;margin:10px 0}.clue span{font-size:12px;color:#b99be0}.clue p{margin:4px 0 0;font-family:"Nanum Myeongjo",serif;font-weight:700;font-size:14.5px}' +
      '.rp{font-family:"Nanum Myeongjo",serif;font-weight:700;font-style:italic;color:#bfb48f;padding:8px 14px;background:rgba(255,255,255,.025);border-radius:4px;margin:10px 0}.rp .fake{display:block;font-style:normal;font-family:"Noto Sans KR",sans-serif;font-weight:500;font-size:11.5px;color:#e06a55;margin-top:4px}' +
      '.meta{font:12.5px "IBM Plex Mono","D2Coding",monospace;color:#bfb48f;display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}.meta .chip{margin:0}' +
      '.die{display:inline-block;min-width:18px;text-align:center;border:1px solid #4d4429;border-radius:3px;color:#ece4c6;padding:0 3px}' +
      'b.hp{color:#d0644a}b.san{color:#7fa8d8}b.ok{color:#8fc27a}b.ng{color:#e06a55}' +
      '.ending{border:1px solid #4d4429;border-radius:6px;padding:16px 18px;margin:20px 0;background:#1a180f}.ending h3{font:600 24px "IBM Plex Mono",monospace;letter-spacing:.2em;margin:6px 0}.ending h3 small{font:14px "Noto Sans KR",sans-serif;letter-spacing:0;color:#bfb48f}.ending p{font-family:"Nanum Myeongjo",serif;font-weight:700;line-height:1.85;margin:8px 0 0}.ending.outside h3{color:#8fc27a}.ending.dead h3{color:#e06a55}.ending.lost h3,.ending.mind h3{color:#b99be0}' +
      '.variant{display:inline-block;font-size:12.5px;font-weight:700;color:#1a1607;background:#e0bf4f;padding:2px 10px;border-radius:3px}' +
      '.observer{background:#0b0f0b;border:1px solid #233023;border-radius:6px;padding:16px 18px;margin:24px 0}.observer .rec{font:11px "IBM Plex Mono",monospace;letter-spacing:.2em;color:#d05a4a}.observer p{font-family:"Nanum Myeongjo",serif;font-weight:700;color:#b9cdb9;line-height:1.9;margin:8px 0 0}.observer p.step{font-family:"IBM Plex Mono",monospace;font-weight:400;letter-spacing:.2em;color:#8aa08a}.observer p.quote{color:#e6efd9;font-style:italic}' +
      '.chat .msg{margin:10px 0;max-width:85%}.chat .msg.' + me + '{margin-left:auto;text-align:right}.chat .who{font-size:12px}.chat .msg.p1 .who b{color:#e8c25a}.chat .msg.p2 .who b{color:#74c7b8}.chat .bubble{display:inline-block;text-align:left;background:#1f1c12;border:1px solid #3a3420;border-radius:8px;padding:6px 12px;font-size:14px;white-space:pre-wrap}.chat .msg.' + me + ' .bubble{background:rgba(232,194,90,.14)}' +
      '.foot{margin-top:48px;text-align:center;font-size:12px;color:#857b5c}' +
      '.sp{filter:blur(6px);cursor:pointer;transition:filter .2s;border-radius:3px;background:rgba(255,255,255,.04)}.sp:hover,.sp:focus{filter:none;outline:none}' +
      '.sp-note{font-size:12.5px;color:#857b5c;margin:8px 0 0}' +
      'details.spoil{margin:20px 0;border:1px dashed #4d4429;border-radius:6px;padding:10px 14px}details.spoil summary{cursor:pointer;color:#e0bf4f;font-size:13.5px}details.spoil[open] summary{margin-bottom:8px}details.spoil .ending,details.spoil .observer{margin:8px 0 0}';
    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>백룸: 노클립 — 플레이 로그</title>' +
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nanum+Myeongjo:wght@400;700;800&family=Noto+Sans+KR:wght@400;500;700&family=IBM+Plex+Mono:wght@400;600&display=swap">' +
      '<style>' + css + '</style></head><body><div class="wrap">' +
      '<div class="kicker">NO-CLIP · PLAY LOG</div><h1>백룸: 노클립</h1>' +
      '<ul class="info">' + info.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' +
      (opt.spoiler ? '<p class="sp-note">가려진 부분은 누르거나 마우스를 올리면 보입니다.</p>' : '') +
      '<div class="cards">' + cast + '</div>' +
      '<h2>기록</h2>' + out.join('') + chat +
      '<div class="foot">백룸: 노클립 플레이 로그 · ' + esc(fmtD(new Date())) + ' 저장</div>' +
      '</div></body></html>';
  }

  function saveReport(btn) {
    var st = App.state;
    if (!st) return;
    var old = btn.textContent;
    btn.disabled = true; btn.textContent = '만드는 중…';
    var fonts = ['700 104px "Manrope"', '500 18px "Manrope"', '800 54px "Noto Sans KR"', '700 34px "Noto Sans KR"', '500 18px "Noto Sans KR"', '400 19px "Noto Sans KR"'];
    Promise.all(fonts.map(function (f) { return document.fonts && document.fonts.load ? document.fonts.load(f, '관찰기록 ABC') : Promise.resolve(); })).catch(function () {}).then(function () {
      var cv = drawReport(st);
      var names = Object.keys(st.players).map(function (k) { return st.players[k].name; }).join('_').replace(/[\\/:*?"<>|\s]/g, '');
      var fname = '백룸_관찰보고서_' + names + '.png';
      cv.toBlob(function (blob) {
        btn.disabled = false; btn.textContent = old;
        try {
          var u = URL.createObjectURL(blob), a = document.createElement('a');
          a.href = u; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
        } catch (e) {}
        var img = h('img', 'report-img'); img.src = cv.toDataURL('image/png'); img.alt = '관찰 기록 보고서';
        var box = h('div');
        box.appendChild(h('h2', null, '관찰 기록 보고서'));
        box.appendChild(h('p', 'muted small', '이미지를 저장했습니다. 저장되지 않았다면 이미지를 길게 누르거나 우클릭해서 저장해 주세요.'));
        box.appendChild(img);
        var r = h('div', 'row end'); var ok = h('button', 'btn primary', '확인'); ok.onclick = closeModal; r.appendChild(ok); box.appendChild(r);
        modal(box);
      }, 'image/png');
    });
  }

  var hum = null;
  function startHum() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      var ctx = new Ctx();
      var g = ctx.createGain(); g.gain.value = 0.0; g.connect(ctx.destination);
      [60, 120, 180].forEach(function (f, i) {
        var o = ctx.createOscillator(); o.type = i ? 'sine' : 'sawtooth'; o.frequency.value = f;
        var og = ctx.createGain(); og.gain.value = [0.05, 0.03, 0.012][i];
        o.connect(og); og.connect(g); o.start();
      });
      var lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
      var lg = ctx.createGain(); lg.gain.value = 0.02; lfo.connect(lg); lg.connect(g.gain); lfo.start();
      g.gain.linearRampToValueAtTime(0.06, ctx.currentTime + 2);
      hum = ctx;
      $('btn-hum').classList.add('on');
    } catch (e) {}
  }
  function stopHum() { if (hum) { try { hum.close(); } catch (e) {} hum = null; } $('btn-hum').classList.remove('on'); }
  $('btn-hum').onclick = function () { if (hum) stopHum(); else startHum(); };

  function fitViewport() {
    var vv = window.visualViewport;
    var hgt = vv ? vv.height : window.innerHeight;
    document.documentElement.style.setProperty('--vvh', Math.round(hgt) + 'px');
    if (vv && window.innerWidth <= 900) window.scrollTo(0, 0);
  }
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', fitViewport); window.visualViewport.addEventListener('scroll', fitViewport); }
  window.addEventListener('resize', fitViewport);
  fitViewport();
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (window.innerWidth > 900 || !t || !/^(INPUT|TEXTAREA)$/.test(t.tagName) || t.type === 'range') return;
    setTimeout(function () {
      fitViewport();
      try { t.scrollIntoView({ block: 'nearest' }); } catch (x) {}
      if (t.id === 'chat-input') { var cl = $('chat-log'); cl.scrollTop = cl.scrollHeight; }
    }, 320);
  });

  window.addEventListener('beforeunload', function () { if (App.state && App.role !== 'guest') saveNow(); });

  refreshTitle();
})();
