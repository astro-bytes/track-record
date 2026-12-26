// Track Record's own screens. The connections and common screens are in core.js, and the rules are in game.js.
"use strict";
const APP = {
  key: 'track', name: 'Track Record', least: 2, ordered: false,
  note: "Unofficial. Not affiliated with or endorsed by Days of Wonder or Asmodee.",
  invite: 'Join our Ticket to Ride game on Track Record!',
  lastStep: 'Add each route you claim, and keep your tickets secret until the end.',
  describe: o => `${Game.MAPS[o.map].name} map. ${o.entry === 'map' ? 'Pick routes and tickets by city.' : 'Add routes by number of trains.'}`,
  enterFor: id => state.phase === 'tickets' ? openTickets(id) : openBuild(id),
};

let picked = null;                 // the route length I've tapped but not claimed yet
let helping = null, helpPick = null; // the player the host is building for
let tickets = null;                // { id, list } while the ticket form is open
let sawLast = '';

const canBuild = s => s.phase === 'play' || s.phase === 'last';
const fullMap = s => s.opts.entry === 'map';
const mapOf = s => Game.MAPS[s.opts.map];

function drawRoutes(box, s, p, chosen) {
  const lengths = mapOf(s).routes;
  if (box.dataset.map !== s.opts.map) {
    box.dataset.map = s.opts.map;
    box.replaceChildren(...lengths.map(n => {
      const b = el('button', n); b.type = 'button'; b.dataset.n = n;
      b.append(el('small', '+' + Game.POINTS[n]));
      b.setAttribute('aria-label', `${plural(n, 'train')}, ${plural(Game.POINTS[n], 'point')}`);
      return b;
    }));
  }
  for (const b of box.children) {
    const n = Number(b.dataset.n);
    b.disabled = n > p.trains;
    b.setAttribute('aria-pressed', n === chosen);
  }
}

function newsLine(s) {
  if (s.phase === 'over') {
    const names = s.players.filter(p => p.won).map(p => p.name), top = s.players.find(p => p.won);
    return `${list(names)} ${names.length > 1 ? 'tie' : 'wins'} with ${top.score.toLocaleString()}!`;
  }
  if (s.phase === 'tickets') return s.players.every(p => p.done) ? 'All tickets are in.' : 'Mark your tickets and hand them in.';
  if (s.phase === 'last') {
    const low = s.players.filter(p => p.trains <= 2).map(p => nameOf(s, p));
    return `Last turn! ${list(low)} ${low.length > 1 || low[0] === 'You' ? 'are' : 'is'} nearly out of trains.`;
  }
  const n = s.news, p = n && s.players.find(x => x.id === n.who);
  if (!p) return 'Claimed a route on the board? Add it here.';
  if (n.a) return `${nameOf(s, p)}: ${n.undo ? 'undid ' : ''}${n.a} to ${n.b}${n.undo ? '' : `, +${Game.POINTS[n.route]}`}`;
  if (n.city) return `${nameOf(s, p)}: ${n.undo ? 'undid ' : ''}station in ${n.city}`;
  // Kept short so it stays on one line and the buttons below don't move.
  const what = n.route ? plural(n.route, 'train') : 'station';
  return `${nameOf(s, p)}: ${n.undo ? 'undid ' : ''}${what}${n.route && !n.undo ? `, +${Game.POINTS[n.route]}` : ''}`;
}

function noteFor(s, p) {
  const notes = [];
  if (s.phase === 'lobby') { if (p.id === s.host) notes.push('Host'); if (p.noPhone) notes.push('No phone'); }
  else if (canBuild(s)) notes.push(canActFor(s, p) ? `${p.score} pts, ${p.trains} left` : plural(p.trains, 'train') + ' left');
  else if (s.phase === 'tickets') notes.push(p.done ? 'Tickets in' : 'Marking tickets');
  else if (p.parts.longest) notes.push('Longest route');
  if (!p.online) notes.push('Offline');
  return notes.join(', ');
}

function drawPlayers(s) {
  const over = s.phase === 'over', lobby = s.phase === 'lobby';
  const shown = over ? [...s.players].sort((a, b) => b.won - a.won || b.score - a.score) : s.players;
  $('listTitle').textContent = editing || lobby ? `Players (${s.players.length})` : over ? 'Final scores' : s.phase === 'tickets' ? 'Route scores' : 'Scores';
  $('tally').textContent = s.phase === 'tickets' && !editing ? `${s.players.filter(p => p.done).length} of ${s.players.length} in` : '';
  $('players').className = editing ? 'edit' : '';
  $('players').replaceChildren(...shown.map((p, i) => {
    const gold = over ? p.won : s.phase === 'tickets' && p.done;
    const li = el('li', null, 'p' + (p.id === s.me ? ' me' : '') + (gold ? ' done' : '')), who = el('div', null, 'who'), note = noteFor(s, p);
    who.append(el('span', nameOf(s, p), 'n'));
    if (note) who.append(el('small', note));
    li.append(who); li.dataset.face = p.id;
    if (editing) editButtons(li, s, p, i, shown.length);
    else if (canActFor(s, p) && (canBuild(s) || s.phase === 'tickets')) {
      const b = el('button', canBuild(s) ? 'Add' : 'Tickets', 'proxy');
      b.dataset.enter = p.id;
      b.setAttribute('aria-label', `${canBuild(s) ? 'Add a route' : 'Enter tickets'} for ${p.name}`);
      li.append(b);
    } else if (!lobby) li.append(el('b', p.score.toLocaleString()));
    return li;
  }));
}

function render() {
  const s = state;
  if (!s) return;
  const me = s.players.find(p => p.id === s.me), host = s.host === s.me, cut = !room && !link;
  if (!host || s.phase === 'over') editing = false;
  drawPlayers(s);
  if ($('rules').open) drawRules();
  if ($('picker').open) { if (picker.mode === 'ticket' ? tickets : canBuild(s)) drawPicker(); else $('picker').close(); }
  if ($('sheet').open) drawSheet();
  if ($('build').open) { if (canBuild(s) && s.players.some(p => p.id === helping)) drawBuild(); else $('build').close(); }
  // Close a ticket form that no longer applies.
  if (tickets && (!s.players.some(p => p.id === tickets.id) || s.phase === 'over' || s.phase === 'lobby')) $('ticketForm').close();
  $('endEarly').hidden = !(editing && s.phase === 'play');
  const undo = canBuild(s) ? me.moves > 0 : host && (s.phase === 'tickets' || s.phase === 'over');
  const title = { play: 'Track Record', last: 'Last turn', tickets: 'Tickets', over: 'Final scores' }[s.phase];
  $('undo').textContent = canBuild(s) ? 'Undo' : 'Back';
  if (!drawShell(s, { title, undo, sheet: s.phase === 'over' || fullMap(s) })) return;
  $('openSheet').textContent = s.phase === 'over' ? 'Score sheet' : 'Routes';

  const europe = mapOf(s).stations > 0, build = canBuild(s), full = fullMap(s);
  if (picked && (picked > me.trains || !build)) picked = null;
  $('trains').textContent = me.trains;
  $('mine').textContent = me.score.toLocaleString();
  $('thirdLabel').textContent = europe ? 'Stations left' : 'Tickets';
  $('third').textContent = europe ? me.stations : me.tickets.length;
  $('news').textContent = newsLine(s);
  $('news').className = s.phase === 'last' ? 'alert' : full ? 'tall' : '';
  $('routeAsk').hidden = $('routes').hidden = !build || full;
  $('claimRow').hidden = !build;
  if (build && !full) drawRoutes($('routes'), s, me, picked);
  $('station').hidden = !europe;
  $('station').disabled = cut || me.stations < 1;
  $('claim').disabled = cut || !(picked || full);
  $('claim').textContent = picked ? `Add route, +${Game.POINTS[picked]}` : 'Add a route';
  $('myTickets').hidden = s.phase === 'over';
  $('myTickets').disabled = cut;
  $('myTickets').className = s.phase === 'tickets' && !me.done ? 'gold' : '';
  $('myTickets').textContent = s.phase === 'tickets' ? me.done ? 'Change my tickets' : 'Hand in my tickets' : me.tickets.length ? `My tickets (${me.tickets.length})` : 'My tickets';
  $('longBox').hidden = full || !(host && s.phase === 'tickets');
  if (!$('longBox').hidden) $('longList').replaceChildren(...s.players.map(p => {
    const b = el('button', nameOf(s, p)); b.dataset.id = p.id;
    b.setAttribute('aria-pressed', s.longest.includes(p.id));
    return b;
  }));
  const allIn = s.players.every(p => p.done);
  $('advance').hidden = !(host && (s.phase === 'last' || s.phase === 'tickets'));
  $('advance').disabled = s.phase === 'tickets' && !(allIn && (full || s.longest.length));
  $('advance').textContent = s.phase === 'last' ? 'Count tickets' : !allIn ? 'Waiting for tickets' : full || s.longest.length ? 'Reveal scores' : 'Pick the longest route';
  // Buzz once when the last turn starts. iPhones ignore this.
  const key = s.phase === 'last' ? s.gameId : '';
  if (key && key !== sawLast) navigator.vibrate?.([200, 100, 200]);
  sawLast = key;
}

// ---- Building for someone without a phone ----
function openBuild(id) { helping = id; helpPick = null; drawBuild(); openPanel('build'); }

function drawBuild() {
  const s = state, p = s.players.find(x => x.id === helping);
  if (helpPick > p.trains) helpPick = null;
  $('buildTitle').textContent = p.name;
  $('buildLeft').textContent = `${plural(p.trains, 'train')} left${mapOf(s).stations ? `, ${plural(p.stations, 'station')} left` : ''}`;
  const full = fullMap(s);
  $('buildAsk').hidden = $('buildRoutes').hidden = full;
  if (!full) drawRoutes($('buildRoutes'), s, p, helpPick);
  $('buildClaim').disabled = !helpPick && !full;
  $('buildClaim').textContent = helpPick ? `Add route, +${Game.POINTS[helpPick]}` : 'Add a route';
  $('buildStation').hidden = !mapOf(s).stations;
  $('buildStation').disabled = p.stations < 1;
  $('buildUndo').disabled = !p.moves;
}

$('buildRoutes').onclick = e => { const b = e.target.closest('button'); if (b) { helpPick = Number(b.dataset.n); drawBuild(); } };
$('buildClaim').onclick = () => { if (fullMap(state)) return openPicker('route', helping); if (act('route', { id: helping, length: helpPick })) $('build').close(); };
$('buildStation').onclick = () => { if (fullMap(state)) return openPicker('station', helping); if (act('station', { id: helping })) $('build').close(); };
$('buildUndo').onclick = () => act('undo', { id: helping });
$('buildTickets').onclick = () => { const id = helping; $('build').close(); openTickets(id); };

// ---- Tickets ----
function openTickets(id) {
  const p = state.players.find(x => x.id === id);
  tickets = { id, list: (p.tickets || []).map(t => ({ ...t })) };
  $('ticketValue').value = '';
  drawTickets(); openPanel('ticketForm');
}

function drawTickets() {
  const s = state, mine = tickets.id === s.me, p = s.players.find(x => x.id === tickets.id), counting = s.phase === 'tickets';
  if (fullMap(s)) return drawMapTickets(s, p, mine, counting);
  $('ticketAdd').hidden = false; $('ticketPick').hidden = true;
  $('ticketTitle').textContent = mine ? 'My tickets' : `${p.name}'s tickets`;
  $('ticketNote').textContent = counting ? 'Add each ticket\'s points, then mark the ones you made. No tickets? Just hand in.' : 'Add the points on each ticket. You can mark the ones you\'ve made now or at the end.';
  if (!mine && !p.tickets && p.noted) $('ticketNote').textContent = `${p.name} already noted ${plural(p.noted, 'ticket')} on their phone. Handing in here replaces them.`;
  $('ticketList').replaceChildren(...tickets.list.map((t, i) => {
    const row = el('div', null, 'ticket');
    const made = el('button', 'Made'), missed = el('button', 'Missed'), drop = el('button', '✕', 'x');
    for (const [b, value] of [[made, true], [missed, false]]) { b.setAttribute('aria-pressed', t.made === value); b.onclick = () => { t.made = value; drawTickets(); }; }
    drop.setAttribute('aria-label', `Remove the ${t.value}-point ticket`);
    drop.onclick = () => { tickets.list.splice(i, 1); drawTickets(); };
    for (const b of [made, missed, drop]) b.type = 'button';
    row.append(el('b', t.value), made, missed, drop);
    return row;
  }));
  $('ticketSave').textContent = counting ? `Hand in: ${signed(Game.ticketPoints(tickets.list))} points` : 'Save tickets';
}

// Full map: tickets are picked from the real list, and the app knows which ones are connected.
function drawMapTickets(s, p, mine, counting) {
  $('ticketTitle').textContent = mine ? 'My tickets' : `${p.name}'s tickets`;
  $('ticketAdd').hidden = true; $('ticketPick').hidden = false;
  $('ticketNote').textContent = !mine && !p.tickets && p.noted ? `${p.name} already added ${plural(p.noted, 'ticket')} on their phone. Saving here replaces them.`
    : counting ? 'Check that every ticket you kept is here, then hand in.' : 'Add the tickets you kept. Nobody else can see them.';
  $('ticketList').replaceChildren(...tickets.list.map((t, i) => {
    const row = el('div', null, 'ticket'), text = el('div', null, 'where'), drop = el('button', '✕', 'x'), info = Game.TICKETS[s.opts.map][t.id];
    const known = (p.tickets || []).find(x => x.id === t.id);
    text.append(el('span', `${info.a} to ${info.b}`), el('small', !known ? 'Not saved yet' : known.made ? 'Connected ✓' : 'Not connected yet'));
    drop.type = 'button'; drop.setAttribute('aria-label', `Remove ${info.a} to ${info.b}`);
    drop.onclick = () => { tickets.list.splice(i, 1); drawTickets(); };
    row.append(text, el('b', info.value), drop);
    return row;
  }));
  $('ticketSave').textContent = counting ? 'Hand in tickets' : 'Save tickets';
}
$('ticketPick').onclick = () => openPicker('ticket', tickets.id);

// ---- City picker, for routes, stations and tickets ----
let picker = null;   // { mode, id, city }
function openPicker(mode, id) { picker = { mode, id, city: null }; $('cityFind').value = ''; drawPicker(); openPanel('picker'); }

function drawPicker() {
  const s = state, p = s.players.find(x => x.id === picker.id), map = s.opts.map, { mode, city } = picker;
  const mine = new Set(p.built.flatMap(m => m.a ? [m.a, m.b] : [])), stations = new Set(s.players.flatMap(x => x.built.map(m => m.city)));
  $('pickTitle').textContent = city || { route: 'Add a route', station: 'Build station', ticket: 'Add a ticket' }[mode];
  $('pickAsk').textContent = city ? 'Where does it go?' : mode === 'station' ? 'Which city?' : 'Tap either city.';
  $('findBox').hidden = !!city; $('pickBack').hidden = !city;
  if (city) {
    const other = r => r.a === city ? r.b : r.a, by = (x, y) => other(x).localeCompare(other(y));
    const rows = mode === 'route'
      ? [...Game.ROUTES[map].values()].filter(r => r.a === city || r.b === city).sort(by).map(r => ({ to: other(r), note: whyNot(s, p, r) || plural(r.trains, 'train'), off: !!whyNot(s, p, r), value: '+' + Game.POINTS[r.trains], done: () => act('route', { id: p.id, a: r.a, b: r.b }) }))
      : Game.TICKETS[map].map((t, id) => ({ ...t, id })).filter(t => t.a === city || t.b === city).sort(by).map(t => { const have = tickets?.list.some(x => x.id === t.id); return { to: other(t), note: have ? 'Already added' : '', off: have, value: t.value, done: () => { tickets.list.push({ id: t.id }); drawTickets(); return true; } }; });
    $('cities').className = 'ways';
    $('cities').replaceChildren(...rows.map(r => {
      const b = el('button'), text = el('span', r.to); b.type = 'button'; b.disabled = r.off;
      if (r.note) text.append(el('small', r.note));
      b.append(text, el('b', r.value));
      b.onclick = () => { if (r.done() === true || !room) { $('picker').close(); if ($('build').open) $('build').close(); } };
      return b;
    }));
    return;
  }
  const find = $('cityFind').value.trim().toLowerCase(), plain = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const usable = Game.CITIES[map].filter(c => plain(c).includes(plain(find)) && (mode !== 'ticket' || Game.TICKETS[map].some(t => t.a === c || t.b === c)));
  const button = c => { const b = el('button', c); b.type = 'button'; b.dataset.city = c; b.disabled = mode === 'station' && stations.has(c); return b; };
  // Routes usually grow from cities you already reach, so those come first.
  const near = mode === 'route' && !find ? usable.filter(c => mine.has(c)) : [], out = [];
  const group = (title, names) => { if (!names.length) return; if (title) out.push(el('h2', title)); const box = el('div', null, 'grid'); box.append(...names.map(button)); out.push(box); };
  group(near.length ? 'Cities on your routes' : '', near);
  group(near.length ? 'Other cities' : '', usable.filter(c => !near.includes(c)));
  if (!usable.length) out.push(el('p', 'No city matches that.'));
  $('cities').className = '';
  $('cities').replaceChildren(...out);
}

// The same check the host's phone makes, so taken routes show before anyone taps them.
function whyNot(s, p, r) {
  const takers = s.players.filter(x => x.built.some(m => m.a && Game.pairKey(m.a, m.b) === Game.pairKey(r.a, r.b)));
  if (takers.includes(p)) return p.id === s.me ? 'You have this' : `${p.name} has this`;
  if (takers.length >= (s.players.length > 3 ? r.lanes : 1)) return `Taken by ${list(takers.map(x => nameOf(s, x)))}`;
  return p.trains < r.trains ? `Needs ${plural(r.trains, 'train')}` : '';
}
$('cities').onclick = e => {
  const city = e.target.dataset.city;
  if (!city) return;
  if (picker.mode === 'station') { if (act('station', { id: picker.id, city }) || !room) { $('picker').close(); if ($('build').open) $('build').close(); } return; }
  picker.city = city; drawPicker(); $('picker').scrollTop = 0;
};
$('cityFind').oninput = drawPicker;
$('pickBack').onclick = () => { picker.city = null; drawPicker(); };

$('ticketAdd').onsubmit = e => {
  e.preventDefault();
  const value = Number($('ticketValue').value);
  if (!Number.isInteger(value) || value < 1 || value > 50) return showError('Enter the points on the ticket, from 1 to 50.');
  tickets.list.push({ value, made: false });
  $('ticketValue').value = ''; $('ticketValue').focus();
  drawTickets();
};
$('ticketSave').onclick = () => {
  if (!fullMap(state) && $('ticketValue').value.trim()) return showError('Tap Add to include the last ticket.');
  const { id, list } = tickets;
  $('ticketForm').close();
  act('tickets', { id, list });
};
$('ticketForm').onclose = () => { tickets = null; };

// ---- Score sheet and rules ----
$('openSheet').onclick = () => { openPanel('sheet'); drawSheet(); };   // open first, so names can be measured
function drawSheet() {
  const s = state, over = s.phase === 'over', extra = [];
  $('sheetTitle').textContent = over ? 'Score sheet' : 'Routes';
  $('sheetTable').hidden = !over;
  if (over) drawTotals(s); else $('sheetTable').replaceChildren();
  if (fullMap(s)) for (const p of s.players) {
    const routes = p.built.filter(m => m.a), stations = p.built.filter(m => m.city), made = p.tickets.filter(t => t.made).length, missed = p.tickets.length - made;
    const box = el('li', null, p.id === s.me ? 'me' : ''), top = el('div', null, 'top'), stops = el('div', null, 'stops');
    const line = (text, value) => { const d = el('div'); d.append(el('span', text), el('b', value)); stops.append(d); };
    top.append(el('b', nameOf(s, p)), el('span', over && p.tickets.length ? `${plural(made, 'ticket')} made${missed ? `, ${missed} missed` : ''}` : plural(routes.length, 'route'), 'sub'));
    if (over) for (const t of p.tickets) line(`${t.made ? '✓' : '✕'} ${t.a} to ${t.b}`, signed(t.made ? t.value : -t.value));
    for (const m of [...routes].sort((a, b) => b.route - a.route)) line(`${m.a} to ${m.b}`, plural(m.route, 'train'));
    for (const m of stations) line(`Station in ${m.city}`, '');
    if (!routes.length && !stations.length) line('Nothing built yet', '');
    box.append(top, stops);
    extra.push(box);
  }
  const all = el('ul', null, 'ladder'); all.append(...extra);
  $('sheetMore').replaceChildren(...(extra.length ? [...(over ? [el('h2', 'Tickets and routes')] : []), all] : []));
}
function drawTotals(s) {
  const europe = mapOf(s).stations > 0, ps = [...s.players].sort((a, b) => b.won - a.won || b.score - a.score);
  $('sheetTable').style.setProperty('--label', '68px');
  sheetGrid('', ps.map(p => ({ name: nameOf(s, p), me: p.id === s.me, total: p.score, lead: p.won })), [
    { label: 'Routes', cells: ps.map(p => ({ text: p.parts.routes })) },
    { label: 'Tickets', cells: ps.map(p => ({ text: signed(p.parts.tickets), sub: `${p.parts.made} of ${p.tickets.length} made`, mark: p.parts.tickets < 0 ? 'bad' : '' })) },
    ...(europe ? [{ label: 'Stations left', cells: ps.map(p => ({ text: signed(p.parts.stations) })) }] : []),
    { label: europe ? 'Longest path' : 'Longest route', cells: ps.map(p => p.parts.longest ? { text: signed(p.parts.longest), mark: 'best' } : { text: '·', mark: 'dim' }) },
  ]);
}

function drawRules() {
  const s = state, r = ruleWriter(), europe = mapOf(s).stations > 0;
  r.title('Your turn');
  r.para('Do one of these:');
  r.points([
    ['Draw train cards', 'take 2. A face-up locomotive counts as both.'],
    ['Claim a route', 'play matching cards and place your trains.'],
    ['Draw tickets', 'take 3 and keep at least 1.'],
    europe && ['Build a station', 'the first costs 1 card, the second 2 matching cards, the third 3. It lets you use one route of another player\'s for your tickets.'],
  ]);
  r.title('Routes');
  for (const n of mapOf(s).routes) r.worth(plural(n, 'train'), plural(Game.POINTS[n], 'point'));
  if (europe) {
    r.title('Special routes');
    r.points([
      ['Ferry', 'play a locomotive for each locomotive symbol.'],
      ['Tunnel', 'after you play your cards, turn over 3 more. Play an extra card for each one that matches your color, or take your cards back and end your turn.'],
    ]);
  }
  if (s.players.length < 4) r.para('With 2 or 3 players, only one side of a double route can be used.');
  r.title('Ending the game');
  r.para('When someone has 2 trains or fewer, everyone gets one more turn, including them.');
  r.title('Final points');
  r.worth('Ticket you made', 'add its points'); r.worth('Ticket you missed', 'subtract its points');
  r.worth('Longest route', '+' + Game.LONGEST);
  if (europe) r.worth('Each unused station', '+' + Game.STATION);
  r.points([['Tied on points', 'whoever made more tickets wins, then whoever has the longest route.']]);
  $('rulesBody').replaceChildren(...r.out);
}
$('openRules').onclick = () => { drawRules(); openPanel('rules'); };

// ---- Buttons ----
$('routes').onclick = e => { const b = e.target.closest('button'); if (b) { picked = Number(b.dataset.n); render(); } };
$('claim').onclick = () => {
  if (fullMap(state)) return openPicker('route', state.me);
  const length = picked; picked = null; act('route', { length }); render();
};
$('station').onclick = () => fullMap(state) ? openPicker('station', state.me) : act('station');
$('myTickets').onclick = () => openTickets(state.me);
$('longList').onclick = e => { if (e.target.dataset.id) act('longest', { id: e.target.dataset.id }); };
$('undo').onclick = () => act(canBuild(state) ? 'undo' : 'back');
$('advance').onclick = () => act(state.phase === 'tickets' ? 'reveal' : 'count');
let endTap = 0;
$('endEarly').onclick = () => {
  if (Date.now() - endTap > 3500) { endTap = Date.now(); return showError('Tap again to stop building and count tickets.'); }
  endTap = 0; editing = false; $('err').hidden = true; act('count');
};

$('map').append(...Object.entries(Game.MAPS).map(([key, m]) => { const o = el('option', m.name); o.value = key; return o; }));
const aboutMap = () => { $('entryAbout').textContent = $('entry').value === 'map' ? 'Tap the two cities. The app stops duplicates, checks your tickets and finds the longest route.' : 'Tap how many trains you used. You mark your own tickets, and the host picks the longest route.'; $('mapAbout').textContent = Game.MAPS[$('map').value].about + '.'; };
$('map').onchange = $('entry').onchange = aboutMap;
$('openSetup').onclick = () => { $('map').value = state.opts.map; $('entry').value = state.opts.entry; aboutMap(); openPanel('setup'); };
$('setupForm').onsubmit = e => { e.preventDefault(); if (act('setup', { map: $('map').value, entry: $('entry').value })) $('setup').close(); };

boot();
