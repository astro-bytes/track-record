// Rules and scoring. This runs on the host's phone, which is the only copy of the game that counts.
const Game = (() => {
const MAX_PLAYERS = 5;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const TRAINS = 45, LAST = 2;   // everyone gets one last turn when someone has this few trains left
const LONGEST = 10, STATION = 4;
const POINTS = { 1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15, 8: 21 };
const MAPS = {
  usa: { name: 'USA', about: 'Routes of 1 to 6 trains', routes: [1, 2, 3, 4, 5, 6], stations: 0 },
  europe: { name: 'Europe', about: 'Routes of 1 to 4, 6 and 8 trains, plus stations', routes: [1, 2, 3, 4, 6, 8], stations: 3 },
};

class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

const trainsLeft = p => TRAINS - p.moves.reduce((n, m) => n + (m.route || 0), 0);
const stationsLeft = (room, p) => MAPS[room.opts.map].stations - p.moves.filter(m => m.station).length;
const routePoints = p => p.moves.reduce((n, m) => n + (POINTS[m.route] || 0), 0);
const ticketPoints = tickets => tickets.reduce((n, t) => n + (t.made ? t.value : -t.value), 0);

function breakdown(room, p) {
  const parts = {
    routes: routePoints(p), tickets: ticketPoints(p.tickets), stations: stationsLeft(room, p) * STATION,
    longest: room.longest.includes(p.id) ? LONGEST : 0, made: p.tickets.filter(t => t.made).length,
  };
  return { ...parts, total: parts.routes + parts.tickets + parts.stations + parts.longest };
}

// Highest total, then most tickets made, then the longest route.
function winners(room) {
  const ranked = room.players.map(p => ({ id: p.id, ...breakdown(room, p) }));
  const best = ranked.reduce((a, b) => (b.total - a.total || b.made - a.made || b.longest - a.longest) > 0 ? b : a);
  return ranked.filter(p => p.total === best.total && p.made === best.made && p.longest === best.longest).map(p => p.id);
}

function cleanName(value) {
  const name = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  need(name, 'Enter your name first.');
  return name;
}

function join(room, rawName, noPhone = false) {
  const name = cleanName(rawName);
  const same = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  // Someone whose phone lost its place can get back in by typing the same name.
  if (same && !noPhone && !same.online && same.id !== room.host) { same.token = newId(); return same; }
  need(!same, 'Someone already has that name.');
  need(room.players.length < MAX_PLAYERS, `This game is full. It takes up to ${MAX_PLAYERS} players.`);
  need(room.phase === 'lobby' || room.phase === 'play', 'This game is almost over. Join the next one.');
  const player = { id: newId(), token: newId(), name, online: true, noPhone, moves: [], tickets: [], done: false };
  room.players.push(player);
  return player;
}

function create(name) {
  const code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const room = { code, phase: 'lobby', opts: { map: 'usa' }, news: null, longest: [], players: [], host: null, peerToken: newId(), gameId: newId() };
  room.host = join(room, name).id;
  return room;
}

const building = room => room.phase === 'play' || room.phase === 'last';

// The last turn starts, or is called off by an undo, whenever the train counts say so.
function checkLast(room) { room.phase = room.players.some(p => trainsLeft(p) <= LAST) ? 'last' : 'play'; }

const hostOnly = (room, me) => need(room.host === me.id, 'Only the host can do that.');

// Players act for themselves. The host also acts for people without a phone, or whose phone has dropped off.
function actingFor(room, me, id) {
  if (!id || id === me.id) return me;
  hostOnly(room, me);
  const p = room.players.find(x => x.id === id && (x.noPhone || !x.online));
  need(p, 'They can do that on their own phone.');
  return p;
}

const actions = {
  setup(room, me, body) {
    hostOnly(room, me);
    need(room.phase === 'lobby', "The map can't change once the game starts.");
    need(Object.hasOwn(MAPS, body.map), 'Pick a map.');
    room.opts = { map: body.map };
  },
  start(room, me) {
    hostOnly(room, me);
    need(room.phase === 'lobby', 'The game has already started.');
    need(room.players.length >= 2, 'You need at least two players.');
    room.phase = 'play';
  },
  route(room, me, body) {
    const p = actingFor(room, me, body.id);
    need(building(room), 'Routes are closed.');
    need(MAPS[room.opts.map].routes.includes(body.length), 'Pick a route length.');
    need(trainsLeft(p) >= body.length, 'Not enough trains left for that route.');
    p.moves.push({ route: body.length });
    room.news = { who: p.id, route: body.length };
    checkLast(room);
  },
  station(room, me, body) {
    const p = actingFor(room, me, body.id);
    need(building(room), 'Building is closed.');
    need(stationsLeft(room, p) > 0, 'No stations left.');
    p.moves.push({ station: true });
    room.news = { who: p.id, station: true };
  },
  // Takes back a player's own last route or station.
  undo(room, me, body) {
    const p = actingFor(room, me, body.id);
    need(building(room), "Routes are closed. Ask the host to go back.");
    need(p.moves.length, 'There is nothing to undo.');
    const move = p.moves.pop();
    room.news = { who: p.id, undo: true, ...move };
    checkLast(room);
  },
  // Tickets can be noted at any time, but only count as handed in once the building is over.
  tickets(room, me, body) {
    const p = actingFor(room, me, body.id);
    need(building(room) || room.phase === 'tickets', 'Tickets are closed.');
    need(Array.isArray(body.list) && body.list.length <= 40, 'Too many tickets.');
    need(body.list.every(t => t && Number.isInteger(t.value) && t.value >= 1 && t.value <= 50), 'Ticket values go from 1 to 50.');
    p.tickets = body.list.map(t => ({ value: t.value, made: t.made === true }));
    if (room.phase === 'tickets') p.done = true;
  },
  count(room, me) {
    hostOnly(room, me);
    need(building(room), 'The game has already ended.');
    room.phase = 'tickets';
  },
  longest(room, me, body) {
    hostOnly(room, me);
    need(room.phase === 'tickets', 'Pick the longest route after the last turn.');
    need(room.players.some(p => p.id === body.id), "That player isn't in the game.");
    room.longest = room.longest.includes(body.id) ? room.longest.filter(id => id !== body.id) : [...room.longest, body.id];
  },
  reveal(room, me) {
    hostOnly(room, me);
    need(room.phase === 'tickets', 'The scores are already out.');
    need(room.players.every(p => p.done), "Not everyone has handed in their tickets.");
    need(room.longest.length, 'Pick who has the longest route.');
    room.phase = 'over';
  },
  back(room, me) {
    hostOnly(room, me);
    if (room.phase === 'over') room.phase = 'tickets';
    else {
      need(room.phase === 'tickets', 'There is nothing to go back to.');
      for (const p of room.players) p.done = false;
      checkLast(room);
    }
  },
  add(room, me, body) { hostOnly(room, me); join(room, body.name, true); },
  remove(room, me, body) {
    hostOnly(room, me);
    need(body.id !== me.id && room.players.some(p => p.id === body.id), "You can't remove that player.");
    room.players = room.players.filter(p => p.id !== body.id);
    room.longest = room.longest.filter(id => id !== body.id);
    if (room.news?.who === body.id) room.news = null;
    if (building(room)) checkLast(room);
  },
  again(room, me) {
    hostOnly(room, me);
    need(room.phase === 'over', 'The game is still going.');
    for (const p of room.players) Object.assign(p, { moves: [], tickets: [], done: false });
    Object.assign(room, { gameId: newId(), phase: 'lobby', news: null, longest: [] });
  },
};

// What one player may see. Tickets stay hidden from everyone, the host included, until the end.
function view(room, me) {
  const over = room.phase === 'over', best = over ? winners(room) : [];
  return {
    gameId: room.gameId, code: room.code, phase: room.phase, opts: room.opts, news: room.news, longest: room.longest,
    me: me.id, host: room.host, progress: MAPS[room.opts.map].name,
    players: room.players.map(p => ({
      id: p.id, name: p.name, online: p.online, noPhone: !!p.noPhone, done: p.done, won: best.includes(p.id),
      trains: trainsLeft(p), stations: stationsLeft(room, p), moves: p.moves.length, noted: p.tickets.length,
      score: over ? breakdown(room, p).total : routePoints(p), parts: over ? breakdown(room, p) : null,
      tickets: p.id === me.id || over || (room.host === me.id && p.noPhone) ? p.tickets : null,
    })),
  };
}

function act(room, me, name, body) {
  need(Object.hasOwn(actions, name), 'Unknown action.');
  actions[name](room, me, body || {});
}

return { create, join, act, view, ticketPoints, MAPS, POINTS, TRAINS, LONGEST, STATION, GameError };
})();
