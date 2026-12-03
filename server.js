// Сервер: HTTP (раздаёт клиент) + WebSocket (мультиплеер). Запуск: npm i && npm start
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const PORT = process.env.PORT || 3000, LIM = 158, TICK = 15;
const server = http.createServer((req, res) => {
  fs.readFile(path.join(__dirname, 'public', 'index.html'), (e, d) => {
    res.writeHead(e ? 500 : 200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(e ? 'error' : d);
  });
});
const wss = new WebSocketServer({ server });
const players = new Map(); let nextId = 1;
const rnd = (a, b) => a + Math.random() * (b - a);
function newCoin() { // монеты лежат на дорогах (дороги на кратных 40)
  const k = 40 * Math.round(rnd(-4, 4)), s = rnd(-150, 150);
  return Math.random() < .5 ? { x: k, z: s } : { x: s, z: k };
}
const coins = Array.from({ length: 25 }, newCoin);
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const all = (m, except) => wss.clients.forEach(c => c !== except && send(c, m));

wss.on('connection', ws => {
  const p = { id: nextId++, name: 'Игрок' + (nextId - 1), x: 0, z: 0, ry: 0, money: 0, last: Date.now() };
  players.set(ws, p);
  send(ws, { t: 'init', id: p.id, coins, players: [...players.values()].map(({ id, name, x, z, ry }) => ({ id, name, x, z, ry })) });
  all({ t: 'join', id: p.id, name: p.name, x: 0, z: 0, ry: 0 }, ws);

  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'join' && typeof m.name === 'string') {
      p.name = m.name.slice(0, 16) || p.name;
      all({ t: 'join', id: p.id, name: p.name, x: p.x, z: p.z, ry: p.ry });
    } else if (m.t === 'move' && [m.x, m.z, m.ry].every(Number.isFinite)) {
      const now = Date.now(), dt = Math.min((now - p.last) / 1000, 1); p.last = now;
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d > 16 * dt + 3 || Math.abs(m.x) > LIM || Math.abs(m.z) > LIM) return send(ws, { t: 'fix', x: p.x, z: p.z }); // анти-чит
      Object.assign(p, { x: m.x, z: m.z, ry: m.ry });
      coins.forEach((c, i) => { // сбор монет решает сервер
        if (Math.hypot(c.x - p.x, c.z - p.z) < 2.2) {
          p.money += 100; coins[i] = newCoin();
          all({ t: 'coin', i, x: coins[i].x, z: coins[i].z, by: p.id, money: p.money });
        }
      });
    } else if (m.t === 'chat' && typeof m.text === 'string' && m.text.trim()) {
      all({ t: 'chat', id: p.id, name: p.name, text: m.text.slice(0, 120) });
    }
  });
  ws.on('close', () => { players.delete(ws); all({ t: 'leave', id: p.id }); });
});
setInterval(() => { // снапшот мира
  const s = [...players.values()].map(p => [p.id, +p.x.toFixed(2), +p.z.toFixed(2), +p.ry.toFixed(2)]);
  all({ t: 'state', p: s, online: s.length });
}, 1000 / TICK);
server.listen(PORT, () => console.log('Сервер: http://localhost:' + PORT));
