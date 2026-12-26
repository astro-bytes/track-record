const VERSION = '11, Dec 25, 2026';   // set when publishing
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

const pairKey = (a, b) => [a, b].sort().join('|');
const ROUTES = {}, TICKETS = {}, CITIES = {};
for (const [map, board] of Object.entries(BOARDS)) {
  ROUTES[map] = new Map(board.routes.map(([a, b, trains, lanes = 1]) => [pairKey(a, b), { a, b, trains, lanes }]));
  TICKETS[map] = board.tickets.map(([a, b, value]) => ({ a, b, value }));
  CITIES[map] = [...new Set(board.routes.flatMap(([a, b]) => [a, b]))].sort((a, b) => a.localeCompare(b));
}

const trainsLeft = p => TRAINS - p.moves.reduce((n, m) => n + (m.route || 0), 0);
const stationsLeft = (room, p) => MAPS[room.opts.map].stations - p.moves.filter(m => m.station).length;
const routePoints = p => p.moves.reduce((n, m) => n + (POINTS[m.route] || 0), 0);
const ticketPoints = tickets => tickets.reduce((n, t) => n + (t.made ? t.value : -t.value), 0);

// ---- Working things out from the map ----
const owned = p => p.moves.filter(m => m.a);
const full = room => room.opts.entry === 'map';

// Why a player can't claim a route, or '' if they can.
function blocked(room, p, a, b) {
  const route = ROUTES[room.opts.map].get(pairKey(a, b));
  if (!route) return 'There is no route between those cities.';
  const takers = room.players.filter(x => owned(x).some(m => pairKey(m.a, m.b) === pairKey(a, b)));
  if (takers.includes(p)) return 'You already have this route.';
  // With 2 or 3 players, only one side of a double route can be used.
  if (takers.length >= (room.players.length > 3 ? route.lanes : 1)) return `Taken by ${takers.map(x => x.name).join(' and ')}`;
  if (trainsLeft(p) < route.trains) return 'Not enough trains left.';
  return '';
}

function connected(edges) {
  const group = new Map(), find = c => { while (group.has(c) && group.get(c) !== c) c = group.get(c); return c; };
  for (const [a, b] of edges) { for (const c of [a, b]) if (!group.has(c)) group.set(c, c); group.set(find(a), find(b)); }
  return (a, b) => group.has(a) && group.has(b) && find(a) === find(b);
}

// Marks each ticket made or missed. Each station borrows one route into its city from another player,
// and the best choice is picked for the player.
function checkTickets(room, p) {
  const mine = owned(p).map(m => [m.a, m.b]), tickets = p.tickets.map(t => ({ ...TICKETS[room.opts.map][t.id], id: t.id }));
  const loans = p.moves.filter(m => m.city).map(({ city }) => [null, ...room.players.filter(x => x !== p).flatMap(owned).filter(m => m.a === city || m.b === city).map(m => [m.a, m.b])]);
  let best = null;
  const attempt = (i, edges) => {
    if (i < loans.length) { for (const loan of loans[i]) attempt(i + 1, loan ? [...edges, loan] : edges); return; }
    const joined = connected(edges), marked = tickets.map(t => ({ ...t, made: joined(t.a, t.b) })), total = ticketPoints(marked);
    if (!best || total > best.total) best = { total, marked };
  };
  attempt(0, mine);
  return best.marked;
}

// The longest path that uses each of a player's routes at most once.
function longestPath(p) {
  const edges = owned(p), at = new Map(), used = new Set();
  edges.forEach((m, i) => { for (const [from, to] of [[m.a, m.b], [m.b, m.a]]) { if (!at.has(from)) at.set(from, []); at.get(from).push([i, to, m.route]); } });
  let best = 0;
  const walk = (city, length) => {
    if (length > best) best = length;
    for (const [i, to, trains] of at.get(city)) if (!used.has(i)) { used.add(i); walk(to, length + trains); used.delete(i); }
  };
  for (const city of at.keys()) walk(city, 0);
  return best;
}

const ticketsOf = (room, p) => full(room) ? checkTickets(room, p) : p.tickets;
function longestOf(room) {
  if (!full(room)) return room.longest;
  const lengths = room.players.map(longestPath), top = Math.max(...lengths);
  return top ? room.players.filter((p, i) => lengths[i] === top).map(p => p.id) : [];
}

function breakdown(room, p) {
  const tickets = ticketsOf(room, p);
  const parts = {
    routes: routePoints(p), tickets: ticketPoints(tickets), stations: stationsLeft(room, p) * STATION,
    longest: longestOf(room).includes(p.id) ? LONGEST : 0, made: tickets.filter(t => t.made).length,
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
  // Someone whose phone lost its place, or who was playing without one, can get in by typing the same name.
  if (same && !noPhone && (same.noPhone || !same.online) && same.id !== room.host) { same.noPhone = false; same.token = newId(); return same; }
  need(!same || !noPhone, `${same?.name} is already in the game. They can get back in on their own phone.`);
  need(!same, `${same?.name} is already playing. If that's you, close your other tab and try again. If not, pick another name.`);
  need(room.players.length < MAX_PLAYERS, `This game is full. It takes up to ${MAX_PLAYERS} players.`);
  need(room.phase === 'lobby' || room.phase === 'play', 'This game is almost over. Join the next one.');
  const player = { id: newId(), token: newId(), name, online: true, noPhone, moves: [], tickets: [], done: false };
  room.players.push(player);
  return player;
}

function create(name) {
  const code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const room = { code, phase: 'lobby', opts: { map: 'usa', entry: 'map' }, news: null, longest: [], players: [], host: null, peerToken: newId(), gameId: newId() };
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
    room.opts = { map: body.map, entry: body.entry === 'quick' ? 'quick' : 'map' };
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
    if (full(room)) {
      const why = blocked(room, p, String(body.a), String(body.b));
      need(!why, why);
      p.moves.push({ route: ROUTES[room.opts.map].get(pairKey(body.a, body.b)).trains, a: body.a, b: body.b });
      room.news = { who: p.id, ...p.moves.at(-1) };
      return checkLast(room);
    }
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
    if (full(room)) {
      need(CITIES[room.opts.map].includes(body.city), 'Pick a city.');
      need(!room.players.some(x => x.moves.some(m => m.city === body.city)), `${body.city} already has a station.`);
    }
    p.moves.push(full(room) ? { station: true, city: body.city } : { station: true });
    room.news = { who: p.id, ...p.moves.at(-1) };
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
    if (full(room)) {
      const ids = body.list.map(t => t?.id);
      need(ids.every(id => Number.isInteger(id) && TICKETS[room.opts.map][id]) && new Set(ids).size === ids.length, 'Pick tickets from the list.');
      // Each ticket exists once. Only mentioned at the end, so nobody learns about tickets mid-game.
      if (room.phase === 'tickets') for (const id of ids) {
        const t = TICKETS[room.opts.map][id];
        need(!room.players.some(x => x !== p && x.done && x.tickets.some(o => o.id === id)), `Someone else handed in ${t.a} to ${t.b}. Check that ticket.`);
      }
      p.tickets = ids.map(id => ({ id }));
      if (room.phase === 'tickets') p.done = true;
      return;
    }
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
    need(!full(room), 'The app works out the longest route.');
    need(room.phase === 'tickets', 'Pick the longest route after the last turn.');
    need(room.players.some(p => p.id === body.id), "That player isn't in the game.");
    room.longest = room.longest.includes(body.id) ? room.longest.filter(id => id !== body.id) : [...room.longest, body.id];
  },
  reveal(room, me) {
    hostOnly(room, me);
    need(room.phase === 'tickets', 'The scores are already out.');
    need(room.players.every(p => p.done), "Not everyone has handed in their tickets.");
    need(full(room) || room.longest.length, 'Pick who has the longest route.');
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
    gameId: room.gameId, code: room.code, phase: room.phase, opts: room.opts, news: room.news, longest: over ? longestOf(room) : room.longest,
    me: me.id, host: room.host, progress: MAPS[room.opts.map].name,
    players: room.players.map(p => ({
      id: p.id, name: p.name, online: p.online, noPhone: !!p.noPhone, done: p.done, won: best.includes(p.id),
      trains: trainsLeft(p), stations: stationsLeft(room, p), moves: p.moves.length, built: p.moves.filter(m => m.a || m.city), noted: p.tickets.length,
      score: over ? breakdown(room, p).total : routePoints(p), parts: over ? breakdown(room, p) : null,
      tickets: p.id === me.id || over || (room.host === me.id && p.noPhone) ? ticketsOf(room, p) : null,
    })),
  };
}

function act(room, me, name, body) {
  need(Object.hasOwn(actions, name), 'Unknown action.');
  actions[name](room, me, body || {});
}

return { create, join, act, view, ticketPoints, pairKey, longestPath, ROUTES, TICKETS, CITIES, MAPS, POINTS, TRAINS, LONGEST, STATION, GameError };
})();
