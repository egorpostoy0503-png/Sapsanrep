// Сервер спільного поїзда для «Сапсан»
const { WebSocketServer } = require('ws');
const PORT = process.env.PORT || 8080;

const vmax = 250 / 3.6, A = 2.4, BK = 2.2, D = 2500, START_DWELL = 10, STOP_DWELL = 12;
const train = { i: 0, s: 0, v: 0, a: 0, phase: 'dwell', timer: START_DWELL, hold: 0, pantoUp: true };
const players = new Map();
let nextId = 1;

function tickTrain(dt) {
  if (train.phase === 'dwell') {
    train.timer -= dt;
    if (train.hold > 0) { train.hold -= dt; train.timer = Math.max(train.timer, 0.05); }
    if (train.timer <= 0 && train.pantoUp) train.phase = 'run';
    return;
  }
  const target = (train.i + 1) * D, dist = target - train.s;
  let vT = dist > 0 ? Math.min(vmax, Math.sqrt(2 * BK * 0.85 * dist)) : 0;
  if (dist > 0.5) vT = Math.max(vT, 2);
  if (!train.pantoUp) vT = 0;
  const held = train.hold > 0;
  if (held) { vT = 0; if (train.v < 0.3) train.hold -= dt; }
  const want = Math.min(A, Math.max(held ? -BK * 6 : -BK, (vT - train.v) * 1.2));
  train.a += (want - train.a) * (1 - Math.exp(-dt * 2.5));
  train.v = Math.max(0, train.v + train.a * dt);
  train.s += train.v * dt;
  if (train.s >= target || (target - train.s < 0.4 && train.v < 5)) {
    train.s = target; train.v = 0; train.a = 0; train.i++;
    train.phase = 'dwell'; train.timer = STOP_DWELL;
  }
}
setInterval(() => tickTrain(1 / 30), 1000 / 30);

const wss = new WebSocketServer({ port: PORT });
wss.on('connection', (ws) => {
  const id = nextId++;
  players.set(id, { x: -24, y: 0, z: 0, yaw: 0, prone: false, dead: false });
  ws.send(JSON.stringify({ t: 'hello', id }));
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'me') {
      const p = players.get(id);
      for (const k of ['x', 'y', 'z', 'yaw']) if (Number.isFinite(m[k])) p[k] = m[k];
      p.prone = !!m.prone; p.dead = !!m.dead;
    } else if (m.t === 'panto') {
      train.pantoUp = !!m.up;
      if (train.pantoUp && train.phase === 'dwell' && train.timer < 3) train.timer = 3;
    } else if (m.t === 'hold') {
      train.hold = Math.min(60, Math.max(0, Number(m.sec) || 0));
    }
  });
  ws.on('close', () => players.delete(id));
});

setInterval(() => {
  const msg = JSON.stringify({
    t: 'world',
    train: { ...train },
    players: [...players].map(([id, p]) => ({ id, ...p })),
  });
  for (const c of wss.clients) if (c.readyState === 1) c.send(msg);
}, 1000 / 15);

console.log(`Спільний поїзд: ws://localhost:${PORT}`);
