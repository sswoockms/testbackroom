(function (root) {
  'use strict';

  var RNG = { random: Math.random };

  function d(n) { return 1 + Math.floor(RNG.random() * n); }

  function parseDice(expr) {
    var m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(expr);
    if (m) {
      var cnt = +m[1], sides = +m[2], add = m[3] ? +m[3] : 0, sum = 0, rolls = [];
      for (var i = 0; i < cnt; i++) { var r = d(sides); rolls.push(r); sum += r; }
      return { value: Math.max(0, sum + add), dice: expr.toUpperCase(), rolls: rolls, add: add };
    }
    return { value: +expr, dice: null };
  }

  function hasBatchim(word) {
    if (!word) return false;
    var c = word.charCodeAt(word.length - 1);
    if (c >= 0xAC00 && c <= 0xD7A3) return (c - 0xAC00) % 28 !== 0;
    if (/[0-9]$/.test(word)) return /[0136789]$/.test(word);
    return null;
  }

  var JOSA = {
    '은': ['은', '는'], '이': ['이', '가'], '을': ['을', '를'], '과': ['과', '와'], '아': ['아', '야'], '으로': ['으로', '로'], '이여': ['이여', '여']
  };

  function josa(word, j) {
    var pair = JOSA[j];
    if (!pair) return word + j;
    var b = hasBatchim(word);
    if (b === null) return word + pair[0] + '(' + pair[1] + ')';
    if (j === '으로' && b) {
      var c = word.charCodeAt(word.length - 1);
      if ((c - 0xAC00) % 28 === 8) return word + '로';
    }
    return word + (b ? pair[0] : pair[1]);
  }

  function others(state, pid) {
    var r = [];
    for (var k in state.players) if (k !== pid) r.push(state.players[k]);
    return r;
  }

  function partnerOf(state, pid) { return others(state, pid)[0] || null; }

  function together(state, p) {
    if (!p || state.mode !== 'duo' || p.ending) return false;
    var pt = partnerOf(state, p.id);
    if (!pt || pt.ending) return false;
    var sc = root.STORY.scenes[state.scene], ap = sc && sc.apart;
    if (ap === 'start') ap = setupOf(state).start !== 'same';
    return !ap;
  }

  function setupOf(state) {
    var s = state.setup || {};
    return { rel: s.rel === 'known' ? 'known' : 'stranger', start: s.start === 'same' ? 'same' : 'apart' };
  }

  function holderOf(state, p, k) {
    if (!p) return null;
    if (p.items[k]) return p;
    if (together(state, p)) { var pt = partnerOf(state, p.id); if (pt.items[k]) return pt; }
    return null;
  }

  function sharedItems(state, p) {
    if (!together(state, p)) return [];
    var pt = partnerOf(state, p.id);
    return Object.keys(pt.items).filter(function (k) { return !p.items[k]; });
  }

  function lendable(p, pt) { return Object.keys(p.items).some(function (k) { return !pt.items[k]; }); }

  function fmt(state, p, text) {
    if (!text) return '';
    var partner = p ? partnerOf(state, p.id) : null;
    return text.replace(/\{(name|origin|memento|partner|place)(?::([^}]+))?\}/g, function (_, key, j) {
      var v;
      if (key === 'place') v = state.players.p1 ? state.players.p1.origin : '그곳';
      else if (key === 'name') v = p ? p.name : '당신';
      else if (key === 'origin') v = p ? p.origin : '그곳';
      else if (key === 'memento') v = p ? p.memento : '소지품';
      else v = partner ? partner.name : '아무도';
      return j ? josa(v, j) : v;
    });
  }

  function active(state) {
    var r = [];
    for (var k in state.players) { var p = state.players[k]; if (!p.ending) r.push(p); }
    return r;
  }

  function test(state, p, cond) {
    if (!cond) return true;
    var parts = cond.split('&');
    for (var i = 0; i < parts.length; i++) {
      var c = parts[i].trim(), neg = false;
      if (c.charAt(0) === '!') { neg = true; c = c.slice(1); }
      var ok;
      var m;
      if (c === 'solo') ok = state.mode === 'solo';
      else if (c === 'duo') ok = state.mode === 'duo';
      else if ((m = /^(rel|start):(.+)$/.exec(c))) ok = state.mode === 'duo' && setupOf(state)[m[1]] === m[2];
      else if (c === 'memento') ok = !!p.hasMemento;
      else if (c === 'partner') { var pt = partnerOf(state, p.id); ok = !!(pt && !pt.ending); }
      else if (c === 'flag:light') { var lh = holderOf(state, p, 'flashlight'); ok = !!(lh && lh.flags.light); }
      else if ((m = /^flag:(.+)$/.exec(c))) ok = !!p.flags[m[1]];
      else if ((m = /^item:(.+)$/.exec(c))) ok = !!holderOf(state, p, m[1]);
      else if ((m = /^shared:(.+)$/.exec(c))) ok = !!state.shared.flags[m[1]];
      else if ((m = /^solved:(.+)$/.exec(c))) ok = !!(state.shared.puzzles[m[1]] && state.shared.puzzles[m[1]].solved);
      else if ((m = /^tried:(.+)$/.exec(c))) { var tp = state.shared.puzzles[m[1]]; ok = !!(tp && !tp.solved && tp.tries >= 1); }
      else if ((m = /^(hp|san|ero)(>=|<=|<|>)(-?\d+)$/.exec(c))) {
        var v = m[1] === 'ero' ? p.ero : p[m[1]], n = +m[3];
        ok = m[2] === '>=' ? v >= n : m[2] === '<=' ? v <= n : m[2] === '<' ? v < n : v > n;
      } else ok = false;
      if (neg) ok = !ok;
      if (!ok) return false;
    }
    return true;
  }

  function log(state, to, kind, text, extra) {
    var e = { i: ++state.seq, to: to, kind: kind, text: text };
    if (extra) for (var k in extra) e[k] = extra[k];
    state.log.push(e);
    return e;
  }

  var STAT_NAME = { hp: '체력', san: '정신력' };

  function applyFx(state, p, fx, quiet) {
    if (!fx) return;
    for (var i = 0; i < fx.length; i++) {
      var f = fx[i], m;
      if ((m = /^(hp|san)([+-])(.+)$/.exec(f))) {
        var st = m[1], sign = m[2] === '+' ? 1 : -1, r = parseDice(m[3]);
        var before = p[st];
        var max = st === 'hp' ? p.hpMax : p.sanMax;
        var nv = before + sign * r.value;
        if (sign > 0) nv = Math.min(max, nv);
        p[st] = nv;
        var diff = nv - before;
        log(state, 'all', 'stat', '', {
          pid: p.id, stat: st, dice: r.dice, rolls: r.rolls, add: r.add, delta: diff, sign: sign, raw: r.value, after: nv
        });
        if (st === 'san' && sign < 0 && before > 10 && nv <= 10) log(state, p.id, 'sys', '정신이 흔들리기 시작합니다. 판정에 불이익이 생깁니다.');
        if (st === 'hp' && sign < 0 && before > 10 && nv <= 10) log(state, p.id, 'sys', '몸이 무겁습니다. 조사할 수 있는 횟수가 줄어듭니다.');
      } else if ((m = /^ero([+-])(\d+)$/.exec(f))) {
        var prevLv = memoryLevel(p.ero);
        p.ero = Math.max(0, p.ero + (m[1] === '+' ? 1 : -1) * +m[2]);
        var lv = memoryLevel(p.ero);
        if (lv !== prevLv && !quiet) log(state, p.id, 'sys', m[1] === '+' ? '무언가가 기억에서 빠져나간 느낌이 듭니다. (기억: ' + lv + ')' : '흐려졌던 무언가가 조금 또렷해졌습니다. (기억: ' + lv + ')');
      } else if (f === 'flag:light') (holderOf(state, p, 'flashlight') || p).flags.light = true;
      else if ((m = /^flag:(.+)$/.exec(f))) p.flags[m[1]] = true;
      else if ((m = /^unflag:(.+)$/.exec(f))) delete p.flags[m[1]];
      else if ((m = /^item:(.+)$/.exec(f))) {
        if (!p.items[m[1]]) {
          p.items[m[1]] = true;
          var it = root.STORY.items[m[1]];
          log(state, p.id, 'sys', '획득: ' + (it ? it.name : m[1]));
        }
      } else if ((m = /^unitem:(.+)$/.exec(f))) {
        var hd = holderOf(state, p, m[1]);
        if (hd) {
          delete hd.items[m[1]];
          var it2 = root.STORY.items[m[1]], nm2 = it2 ? it2.name : m[1];
          if (hd === p) log(state, p.id, 'sys', '잃음: ' + nm2);
          else {
            log(state, p.id, 'sys', '잃음: ' + nm2 + ' (' + josa(hd.name, '이') + ' 소지하던 것)');
            log(state, hd.id, 'sys', fmt(state, hd, '{partner:이} 공유받던 「' + nm2 + '」' + josa(nm2.replace(/\s*\(.*\)$/, ''), '을').slice(nm2.replace(/\s*\(.*\)$/, '').length) + ' 사용했습니다. 더 이상 소지하고 있지 않습니다.'));
          }
        }
      } else if (f === 'memento-') {
        if (p.hasMemento) { p.hasMemento = false; log(state, p.id, 'sys', '잃음: ' + p.memento); }
      } else if (f === 'memento+') {
        if (!p.hasMemento) { p.hasMemento = true; log(state, p.id, 'sys', '되찾음: ' + p.memento); }
      } else if ((m = /^rand-(.+)$/.exec(f))) applyFx(state, p, [(d(2) === 1 ? 'hp' : 'san') + '-' + m[1]], quiet);
      else if ((m = /^retrace:(.+)$/.exec(f))) retrace(state, p, m[1]);
      else if ((m = /^clue:(.+)$/.exec(f))) addClue(state, p, m[1]);
      else if ((m = /^shared:(.+)$/.exec(f))) state.shared.flags[m[1]] = true;
    }
    checkDeath(state, p);
  }

  function memoryLevel(ero) {
    if (ero <= 0) return '선명함';
    if (ero <= 2) return '흐릿함';
    if (ero <= 4) return '희미함';
    return '거의 없음';
  }

  function retrace(state, p, ids) {
    var found = [];
    ids.split('+').forEach(function (sceneId) { var sc = root.STORY.scenes[sceneId]; ((sc && sc.look) || []).forEach(function (pt) {
      var taken = pt.exclusive ? state.shared.taken[sceneId + '/' + pt.id] : null;
      if (taken && taken !== p.id) return;
      [pt.fx, pt.ok && pt.ok.fx, pt.ng && pt.ng.fx].forEach(function (fx) {
        (fx || []).forEach(function (f) {
          var mm = /^clue:(.+)$/.exec(f);
          if (mm && p.clues.indexOf(mm[1]) < 0 && found.indexOf(mm[1]) < 0) found.push(mm[1]);
        });
      });
    }); });
    if (!found.length) { log(state, p.id, 'narr', '한참을 되짚어 보았지만, 새로 떠오르는 것은 없습니다.'); return; }
    log(state, p.id, 'narr', '흐릿했던 장면 하나가 또렷해집니다. 그때는 그냥 지나쳤던 것이 이제야 눈에 들어옵니다.');
    addClue(state, p, found[d(found.length) - 1]);
  }

  function addClue(state, p, id) {
    var c = root.STORY.clues[id];
    if (!c || p.clues.indexOf(id) >= 0) return;
    p.clues.push(id);
    log(state, p.id, 'clue', c.title, { clue: id });
  }

  function checkDeath(state, p) {
    if (p.ending) return;
    if (p.hp <= 0) setEnding(state, p, 'dead', state._cause || 'hp');
  }

  function mods(p, stat) {
    var m = 0;
    if (p.san <= 10) m -= 1;
    if (stat === 'hp' && p.hp <= 10) m -= 1;
    return m;
  }

  function roll(state, p, chk) {
    var r = d(6), m = mods(p, chk.stat), total = r + m, ok = total >= chk.dc;
    log(state, 'all', 'roll', '', { pid: p.id, roll: r, mod: m, total: total, dc: chk.dc, ok: ok, label: chk.label || (chk.stat ? STAT_NAME[chk.stat] + ' 판정' : '판정') });
    return ok;
  }

  function runOutcome(state, p, node, labelForLog) {
    var out = node;
    if (node.vary) {
      for (var i = 0; i < node.vary.length; i++) {
        if (test(state, p, node.vary[i].if)) { out = node.vary[i]; break; }
      }
    }
    var branch = out;
    if (out.check) {
      if (out.text) log(state, p.id, 'narr', fmt(state, p, out.text));
      if (out.fx) applyFx(state, p, out.fx);
      if (p.ending) return out;
      var ok = roll(state, p, out.check);
      branch = ok ? (out.ok || {}) : (out.ng || {});
    }
    if (branch.text) log(state, p.id, 'narr', fmt(state, p, branch.text));
    if (branch.pub) log(state, 'all', 'pub', fmt(state, p, branch.pub), { pid: p.id });
    if (branch.fx) applyFx(state, p, branch.fx);
    return branch;
  }

  function apFor(p) { return p.hp <= 10 ? 2 : 3; }

  function setEnding(state, p, type, cause) {
    if (p.ending) return;
    p.ending = { type: type, cause: cause || null, scene: state.scene };
    p.done = true;
    var E = root.STORY.endings[type];
    var lines = E.text(state, p, cause);
    var vr = root.STORY.variant ? root.STORY.variant(state, p, type, cause) : null;
    if (vr) { p.ending.variant = { key: vr.key, name: vr.name }; lines = lines.concat(vr.lines); }
    log(state, 'all', 'ending', E.title, { pid: p.id, etype: type, sub: E.sub, variant: vr ? vr.name : null, lines: lines.map(function (t) { return fmt(state, p, t); }) });
    delete p.pending;
    var pt = partnerOf(state, p.id);
    if (!pt || pt.ending) return;
    var esc = root.STORY.scenes[state.scene] || {};
    if (lendable(p, pt) && !esc.apart && !esc.final) log(state, pt.id, 'sys', fmt(state, pt, '{partner}의 소지품을 더 이상 공유받을 수 없습니다.'));
    var sc = root.STORY.scenes[state.scene];
    var lostKind = type === 'mind' ? 'mind' : type === 'lost' ? 'lost' : null;
    if (lostKind && !(sc && sc.final) && cause !== 'follow' && cause !== 'stayWith') {
      var PL = root.STORY.partnerLost[lostKind];
      pt.pending = { kind: lostKind, who: p.id };
      PL.text.forEach(function (t) { log(state, pt.id, 'narr', fmt(state, pt, t)); });
      log(state, pt.id, 'pending', fmt(state, pt, PL.prompt));
    } else {
      log(state, pt.id, 'sys', fmt(state, pt, '{partner}의 기척이 끊겼습니다.'));
    }
  }

  function choosePending(state, p, choice) {
    var pd = p.pending, PL = root.STORY.partnerLost[pd.kind];
    var opt = PL.choices.filter(function (c) { return c.id === choice; })[0];
    if (!opt) return;
    delete p.pending;
    log(state, 'all', 'act', fmt(state, p, opt.label), { pid: p.id, act: 'choose' });
    if (opt.text) log(state, p.id, 'narr', fmt(state, p, opt.text));
    if (opt.id === 'go') { p.flags.leftPartner = pd.kind; return; }
    setEnding(state, p, 'lost', opt.id === 'follow' ? 'follow' : 'stayWith');
  }

  function sanityTrigger(state, p, label) {
    if (p.ending) return;
    if (p.san <= 0) {
      log(state, p.id, 'narr', '버티고 있던 마지막 끈이 소리 없이 끊어집니다.');
      setEnding(state, p, 'mind', label);
      return;
    }
    if (p.san <= 3) {
      var r = d(6);
      var ok = r <= p.san + 2;
      log(state, 'all', 'roll', '', { pid: p.id, roll: r, mod: 0, total: r, dc: p.san + 2, ok: ok, label: '붕괴 저항 (정신력 ' + p.san + ')', under: true });
      if (!ok) {
        log(state, p.id, 'narr', '시야의 가장자리부터 노란빛이 번져 들어옵니다. 생각이 더 이상 이어지지 않습니다.');
        setEnding(state, p, 'mind', label);
      } else log(state, p.id, 'narr', '이를 악물고, 무너지려는 생각을 붙잡습니다.');
    }
  }

  function enterScene(state, id) {
    var S = root.STORY, sc = S.scenes[id];
    if (!sc) throw new Error('Unknown scene: ' + id);
    var prev = S.scenes[state.scene];
    var was = {};
    active(state).forEach(function (p) { was[p.id] = together(state, p); });
    state.scene = id;
    state.round++;
    if (!prev || prev.chapter !== sc.chapter || state.round === 1) {
      var ch = S.chapters[sc.chapter];
      log(state, 'all', 'chapter', ch.title, { level: ch.level, sub: ch.sub });
    }
    var anyone = active(state)[0] || null;
    (sc.text || []).forEach(function (t) {
      if (typeof t === 'string') { log(state, 'all', 'narr', fmt(state, state.mode === 'solo' ? anyone : null, t)); return; }
      if (t.if && !test(state, null, t.if)) return;
      if (t.each) { active(state).forEach(function (p) { log(state, p.id, 'narr', fmt(state, p, t.t)); }); return; }
      var who = state.mode === 'solo' ? anyone : null;
      log(state, 'all', t.whisper ? 'whisper' : 'narr', fmt(state, who, t.t), t.fx ? { fx: t.fx } : null);
    });
    if (state.mode === 'duo' && prev && prev.chapter !== 'pro') active(state).forEach(function (p) {
      var now = together(state, p), pt = partnerOf(state, p.id);
      if (now === was[p.id] || !pt || !lendable(pt, p)) return;
      log(state, p.id, 'sys', fmt(state, p, now ? '다시 {partner:과} 같은 공간에 있습니다. {partner}의 소지품을 공유받을 수 있습니다.' : '{partner:과} 떨어져 있습니다. {partner}의 소지품을 공유받을 수 없습니다.'));
    });
    active(state).forEach(function (p) {
      p.ap = apFor(p);
      p.choice = null;
      p.done = false;
      p.seen = {};
      (sc.enter || []).forEach(function (e) {
        if (!test(state, p, e.if)) return;
        runOutcome(state, p, e);
      });
    });
    if (sc.mimic && state.mode === 'duo') {
      active(state).forEach(function (p) {
        var pt = partnerOf(state, p.id);
        if (!pt) return;
        log(state, p.id, 'rp', fmt(state, p, sc.mimic), { pid: pt.id, fake: true });
      });
    }
    if (sc.trigger) active(state).forEach(function (p) { sanityTrigger(state, p, sc.trigger); });
    if (sc.puzzle && !state.shared.puzzles[sc.puzzle.id]) state.shared.puzzles[sc.puzzle.id] = { solved: false, tries: 0, by: null };
    if (sc.puzzle && state.shared.puzzles[sc.puzzle.id].solved === false) log(state, 'all', 'puzzle', sc.puzzle.title, { pz: sc.puzzle.id });
    if (!active(state).length) finish(state);
  }

  function choicesFor(state, p) {
    var sc = root.STORY.scenes[state.scene];
    return (sc.choices || []).filter(function (c) { return test(state, p, c.req); });
  }

  function pointsFor(state, p) {
    var sc = root.STORY.scenes[state.scene];
    return (sc.look || []).filter(function (pt) { return test(state, p, pt.req); }).map(function (pt) {
      var takenBy = pt.exclusive ? state.shared.taken[state.scene + '/' + pt.id] : null;
      return {
        id: pt.id, label: fmt(state, p, pt.label), cost: pt.cost != null ? pt.cost : 1,
        seen: !!p.seen[pt.id],
        taken: takenBy && takenBy !== p.id ? takenBy : null,
        exclusive: !!pt.exclusive,
        check: pt.check || null
      };
    });
  }

  function puzzleBlocks(state) {
    var sc = root.STORY.scenes[state.scene];
    return !!(sc.puzzle && sc.puzzle.blocks && !state.shared.puzzles[sc.puzzle.id].solved);
  }

  function normalize(s) { return String(s || '').toLowerCase().replace(/[\s\-_.,·→>]/g, ''); }

  function dispatch(state, a) {
    if (state.over) return state;
    var S = root.STORY, sc = S.scenes[state.scene];
    var p = state.players[a.pid];
    if (a.type === 'chat') {
      var txt = String(a.text || '').slice(0, 400).trim();
      if (!txt || !p) return state;
      state.chat.push({ i: ++state.cseq, from: a.pid, text: txt, t: Date.now() });
      return state;
    }
    if (!p || p.ending) return state;
    if (a.type === 'share') {
      var cl = typeof a.clue === 'string' ? root.STORY.clues[a.clue] : null;
      var q = partnerOf(state, a.pid);
      if (!cl || p.clues.indexOf(a.clue) < 0 || !q || q.ending) return state;
      p.sent = p.sent || [];
      if (p.sent.indexOf(a.clue) >= 0) return state;
      p.sent.push(a.clue);
      q.shared = q.shared || [];
      if (q.clues.indexOf(a.clue) < 0 && !q.shared.some(function (x) { return x.id === a.clue; })) {
        q.shared.push({ id: a.clue, from: a.pid });
        log(state, q.id, 'sys', fmt(state, q, '{partner:이} 공유한 「' + cl.title + '」 단서가 단서 노트에 추가되었습니다.'));
      }
      log(state, p.id, 'sys', fmt(state, p, '「' + cl.title + '」 단서를 {partner}에게 공유했습니다.'));
      return state;
    }
    if (a.type === 'rp') {
      var t = String(a.text || '').slice(0, 400).trim();
      if (!t) return state;
      log(state, 'all', 'rp', t, { pid: a.pid });
      return state;
    }
    if (p.pending) {
      if (a.type !== 'pending') return state;
      choosePending(state, p, a.choice);
      afterAction(state);
      return state;
    }
    if (p.done && a.type !== 'puzzle') return state;

    if (a.type === 'look') {
      var pt = (sc.look || []).filter(function (x) { return x.id === a.point; })[0];
      if (!pt || !test(state, p, pt.req) || p.seen[pt.id]) return state;
      var cost = pt.cost != null ? pt.cost : 1;
      if (p.ap < cost) return state;
      var key = state.scene + '/' + pt.id;
      if (pt.exclusive && state.shared.taken[key] && state.shared.taken[key] !== p.id) return state;
      p.ap -= cost;
      p.seen[pt.id] = true;
      if (pt.exclusive) state.shared.taken[key] = p.id;
      log(state, 'all', 'act', fmt(state, p, pt.label), { pid: p.id, act: 'look', mim: !!sc.mimic });
      runOutcome(state, p, pt);
      afterAction(state);
      return state;
    }

    if (a.type === 'puzzle') {
      if (!sc.puzzle || sc.puzzle.id !== a.id) return state;
      var ps = state.shared.puzzles[sc.puzzle.id];
      if (ps.solved) return state;
      var ans = normalize(a.answer);
      if (!ans) return state;
      log(state, 'all', 'act', '「' + String(a.answer).slice(0, 40) + '」', { pid: p.id, act: 'puzzle' });
      var good = sc.puzzle.answers.some(function (x) { return normalize(x) === ans; });
      if (good) {
        ps.solved = true; ps.by = p.id;
        log(state, 'all', 'narr', fmt(state, p, sc.puzzle.ok));
        if (sc.puzzle.okFx) active(state).forEach(function (q) { applyFx(state, q, sc.puzzle.okFx); });
      } else {
        ps.tries++;
        log(state, 'all', 'narr', fmt(state, p, sc.puzzle.ng));
        if (sc.puzzle.ngFx) applyFx(state, p, sc.puzzle.ngFx);
        var ha = sc.puzzle.hintAfter || 3;
        if (ps.tries === ha) log(state, 'all', 'hint', sc.puzzle.hint);
        if (ps.tries === ha * 2) log(state, 'all', 'hint', '어디선가 등불 탐사대의 낡은 녹음기가 저절로 켜집니다. 「…답은 ' + sc.puzzle.answers[0] + '…」');
      }
      afterAction(state);
      return state;
    }

    if (a.type === 'choose') {
      if (puzzleBlocks(state)) return state;
      var list = choicesFor(state, p);
      var c = list.filter(function (x) { return x.id === a.choice; })[0];
      if (!c) return state;
      p.choice = c.id;
      p.done = true;
      log(state, 'all', 'act', fmt(state, p, c.label), { pid: p.id, act: 'choose', hidden: state.mode === 'duo', mim: !!sc.mimic });
      tryResolve(state);
      return state;
    }

    if (a.type === 'ready') {
      if (puzzleBlocks(state)) return state;
      if ((sc.choices || []).length && choicesFor(state, p).length) return state;
      p.done = true;
      p.choice = null;
      tryResolve(state);
      return state;
    }
    return state;
  }

  function afterAction(state) {
    if (!active(state).length) finish(state);
    else tryResolve(state);
  }

  function tryResolve(state) {
    var act = active(state);
    if (!act.length) { finish(state); return; }
    for (var i = 0; i < act.length; i++) if (!act[i].done) return;
    resolve(state);
  }

  function resolve(state) {
    var S = root.STORY, sc = S.scenes[state.scene];
    var act = active(state);
    if (state.mode === 'duo') {
      act.forEach(function (p) {
        if (p.choice) {
          var c = (sc.choices || []).filter(function (x) { return x.id === p.choice; })[0];
          log(state, 'all', 'reveal', fmt(state, p, c.label), { pid: p.id });
        }
      });
    }
    act.forEach(function (p) {
      if (!p.choice) return;
      var c = (sc.choices || []).filter(function (x) { return x.id === p.choice; })[0];
      if (c && !c.end) runOutcome(state, p, c);
    });
    if (sc.final) { resolveFinal(state); return; }
    if (sc.checkpoint) {
      active(state).forEach(function (p) {
        if (p.ero >= 5) {
          log(state, p.id, 'narr', '뒤를 돌아봅니다. 지나온 길이 떠오르지 않습니다. 앞으로 갈 길도, 왜 가야 하는지도.');
          setEnding(state, p, 'lost', 'erosion');
        }
      });
    }
    var next = typeof sc.next === 'function' ? sc.next(state) : sc.next;
    if (!active(state).length || !next) { finish(state); return; }
    enterScene(state, next);
  }

  function anchors(state, p) {
    return {
      memento: !!p.hasMemento,
      memory: p.ero < 3,
      truth: !!p.flags.truth
    };
  }

  function anchorCount(a) { return (a.memento ? 1 : 0) + (a.memory ? 1 : 0) + (a.truth ? 1 : 0); }

  function resolveFinal(state) {
    var act = active(state);
    var doorers = act.filter(function (p) { var c = p.choice && findChoice(state, p.choice); return c && c.end === 'door'; });
    var strong = doorers.filter(function (p) { return anchorCount(anchors(state, p)) >= 2; });
    act.forEach(function (p) {
      var c = findChoice(state, p.choice);
      var a = anchors(state, p), n = anchorCount(a);
      p.final = { anchors: a, n: n, choice: c ? c.end : null };
      if (!c) { setEnding(state, p, 'lost', 'stay'); return; }
      if (c.end === 'green') { setEnding(state, p, 'lost', 'green'); return; }
      if (c.end === 'stay') { setEnding(state, p, 'lost', 'stay'); return; }
      if (c.end === 'door') {
        if (n >= 2) { setEnding(state, p, 'outside', 'self'); return; }
        var helper = strong.filter(function (q) { return q.id !== p.id; })[0];
        if (n === 1 && helper) {
          log(state, 'all', 'narr', fmt(state, p, '문이 {name:을} 밀어내려는 순간, {partner:이} 손을 붙잡습니다. 두 사람 몫의 기억이 문턱을 함께 넘습니다.'));
          setEnding(state, p, 'outside', 'pulled');
          return;
        }
        setEnding(state, p, 'lost', 'anchor');
      }
    });
    finish(state);
  }

  function findChoice(state, id) {
    var sc = root.STORY.scenes[state.scene];
    return (sc.choices || []).filter(function (x) { return x.id === id; })[0] || null;
  }

  function finish(state) {
    if (state.over) return;
    state.over = true;
    state.endedAt = Date.now();
    if (state.mode === 'duo' && state.players.p1 && state.players.p2) {
      var ep = root.STORY.epilogue(state, state.players.p1, state.players.p2);
      if (ep) { state.epilogue = ep.title; log(state, 'all', 'epilogue', ep.title, { lines: ep.lines }); }
    }
    var ob = root.STORY.observer(state);
    state.observer = { tag: ob.tag, remark: ob.remark, no: 1000 + (state.started % 9000) };
    log(state, 'all', 'observer', ob.tag, { lines: ob.lines });
    log(state, 'all', 'sys', '— 세션 종료 —');
  }

  function newGame(mode, chars, setup) {
    var state = {
      v: 1, mode: mode, scene: null, round: 0, seq: 0, cseq: 0, over: false,
      players: {}, shared: { flags: {}, puzzles: {}, taken: {} }, log: [], chat: [], started: Date.now()
    };
    if (mode === 'duo') state.setup = setupOf({ setup: setup });
    chars.forEach(function (c, i) {
      var id = 'p' + (i + 1);
      var hp = clamp(+c.hp || 15), san = clamp(+c.san || 15);
      state.players[id] = {
        id: id, name: (c.name || ('플레이어' + (i + 1))).slice(0, 12), origin: (c.origin || '내 방').slice(0, 24),
        memento: (c.memento || '휴대폰').slice(0, 16), note: (c.note || '').slice(0, 200),
        hp: hp, hpMax: hp, san: san, sanMax: san, ero: 0, hasMemento: true,
        flags: {}, items: {}, clues: [], ap: 3, seen: {}, choice: null, done: false, ending: null
      };
    });
    enterScene(state, root.STORY.start);
    return state;
  }

  function clamp(v) { return Math.max(10, Math.min(20, Math.round(v))); }

  function view(state, pid) {
    var p = state.players[pid];
    var sc = root.STORY.scenes[state.scene];
    var pz = sc && sc.puzzle ? { id: sc.puzzle.id, title: sc.puzzle.title, prompt: sc.puzzle.prompt, format: sc.puzzle.format, state: state.shared.puzzles[sc.puzzle.id] } : null;
    return {
      scene: sc,
      points: p && !p.ending ? pointsFor(state, p) : [],
      choices: p && !p.ending ? choicesFor(state, p).map(function (c) { return { id: c.id, label: fmt(state, p, c.label), end: c.end || null }; }) : [],
      puzzle: pz,
      blocked: puzzleBlocks(state),
      memory: p ? memoryLevel(p.ero) : null,
      pending: p && p.pending ? {
        kind: p.pending.kind,
        prompt: fmt(state, p, root.STORY.partnerLost[p.pending.kind].prompt),
        choices: root.STORY.partnerLost[p.pending.kind].choices.map(function (c) { return { id: c.id, label: fmt(state, p, c.label), end: c.id !== 'go' }; })
      } : null
    };
  }

  var API = {
    RNG: RNG, newGame: newGame, dispatch: dispatch, view: view, josa: josa, fmt: fmt,
    memoryLevel: memoryLevel, anchors: anchors, anchorCount: anchorCount, active: active, partnerOf: partnerOf, together: together, sharedItems: sharedItems, setupOf: setupOf
  };
  root.Engine = API;
  if (typeof module !== 'undefined') module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
