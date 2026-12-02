(function (root) {
  'use strict';

  var PREFIX = 'bkrm-noclip-v1-';
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function makeCode() {
    var s = '';
    for (var i = 0; i < 6; i++) s += ALPHA.charAt(Math.floor(Math.random() * ALPHA.length));
    return s;
  }

  function available() { return typeof root.Peer === 'function'; }

  function Host(handlers) {
    this.h = handlers;
    this.conn = null;
    this.code = null;
    this.peer = null;
    this.tries = 0;
    this.open();
  }
  Host.prototype.open = function () {
    var self = this;
    self.code = makeCode();
    var peer = new root.Peer(PREFIX + self.code, { debug: 0 });
    self.peer = peer;
    peer.on('open', function () { self.h.onOpen(self.code); });
    peer.on('error', function (err) {
      if (err && err.type === 'unavailable-id' && self.tries++ < 4) { peer.destroy(); self.open(); return; }
      self.h.onError(err);
    });
    peer.on('disconnected', function () { try { peer.reconnect(); } catch (e) {} });
    peer.on('connection', function (conn) {
      conn.on('open', function () {
        if (self.conn && self.conn.open && self.conn !== conn) {
          conn.send({ t: 'full' });
          setTimeout(function () { conn.close(); }, 300);
          return;
        }
        self.conn = conn;
        conn.sentLog = 0;
        conn.sentChat = 0;
        self.h.onGuest(conn);
      });
      conn.on('data', function (msg) { if (self.conn === conn) self.h.onMsg(msg); });
      conn.on('close', function () { if (self.conn === conn) { self.conn = null; self.h.onGuestLeft(); } });
    });
  };
  Host.prototype.send = function (msg) { if (this.conn && this.conn.open) this.conn.send(msg); };
  Host.prototype.sync = function (state, full) {
    var c = this.conn;
    if (!c || !c.open || !state) return;
    if (full) { c.sentLog = 0; c.sentChat = 0; }
    var logs = state.log.filter(function (e) { return e.i > c.sentLog && (e.to === 'all' || e.to === 'p2'); });
    var chats = state.chat.filter(function (m) { return m.i > c.sentChat && (!m.to || m.to === 'p2'); });
    var lite = {};
    for (var k in state) if (k !== 'log' && k !== 'chat') lite[k] = state[k];
    var msg = { t: 'sync', full: !!full, s: lite, logs: logs, chats: chats };
    if (state.over) msg.priv = state.log.filter(function (e) { return e.to === 'p1'; });
    c.send(msg);
    c.sentLog = state.seq;
    c.sentChat = state.cseq;
  };
  Host.prototype.close = function () { try { if (this.peer) this.peer.destroy(); } catch (e) {} };

  function Guest(code, handlers) {
    var self = this;
    self.h = handlers;
    self.code = code;
    self.peer = new root.Peer({ debug: 0 });
    self.peer.on('open', function () { self.connect(); });
    self.peer.on('error', function (err) { self.h.onError(err); });
    self.peer.on('disconnected', function () { try { self.peer.reconnect(); } catch (e) {} });
  }
  Guest.prototype.connect = function () {
    var self = this;
    var conn = self.peer.connect(PREFIX + self.code, { reliable: true });
    self.conn = conn;
    conn.on('open', function () { self.h.onOpen(); });
    conn.on('data', function (msg) { self.h.onMsg(msg); });
    conn.on('close', function () { self.h.onClose(); });
  };
  Guest.prototype.send = function (msg) { if (this.conn && this.conn.open) this.conn.send(msg); };
  Guest.prototype.close = function () { try { if (this.peer) this.peer.destroy(); } catch (e) {} };

  root.Net = { available: available, Host: Host, Guest: Guest };
})(window);
