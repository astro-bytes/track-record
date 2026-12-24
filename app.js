// Track Record's own screens. The connections and common screens are in core.js, and the rules are in game.js.
"use strict";
const APP = {
  key: 'track', name: 'Track Record', least: 2, ordered: false,
  invite: 'Join our Ticket to Ride game on Track Record!',
  lastStep: 'Tap in each route you claim, and keep your tickets secret until the end.',
  describe: o => `${Game.MAPS[o.map].name} map: ${Game.MAPS[o.map].about[0].toLowerCase()}${Game.MAPS[o.map].about.slice(1)}.`,
  enterFor: id => state.phase === 'tickets' ? openTickets(id) : openBuild(id),
};

let picked = null;                 // the route length I've tapped but not claimed yet
let helping = null, helpPick = null; // the player the host is building for
let tickets = null;                // { id, list } while the ticket form is open
let sawLast = '';

const canBuild = s => s.phase === 'play' || s.phase === 'last';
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
    li.append(who);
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
  if ($('build').open) { if (canBuild(s) && s.players.some(p => p.id === helping)) drawBuild(); else $('build').close(); }
  // Close a ticket form that no longer applies.
  if (tickets && (!s.players.some(p => p.id === tickets.id) || s.phase === 'over' || s.phase === 'lobby')) $('ticketForm').close();
  $('endEarly').hidden = !(editing && s.phase === 'play');
  const undo = canBuild(s) ? me.moves > 0 : host && (s.phase === 'tickets' || s.phase === 'over');
  const title = { play: 'Track Record', last: 'Last turn', tickets: 'Tickets', over: 'Final scores' }[s.phase];
  $('undo').textContent = canBuild(s) ? 'Undo' : 'Back';
  if (!drawShell(s, { title, undo, sheet: s.phase === 'over' })) return;

  const europe = mapOf(s).stations > 0, build = canBuild(s);
  if (picked && (picked > me.trains || !build)) picked = null;
  $('trains').textContent = me.trains;
  $('mine').textContent = me.score.toLocaleString();
  $('thirdLabel').textContent = europe ? 'Stations left' : 'Tickets';
  $('third').textContent = europe ? me.stations : me.tickets.length;
  $('news').textContent = newsLine(s);
  $('news').className = s.phase === 'last' ? 'alert' : '';
  $('routeAsk').hidden = $('routes').hidden = $('claimRow').hidden = !build;
  if (build) drawRoutes($('routes'), s, me, picked);
  $('station').hidden = !europe;
  $('station').disabled = cut || me.stations < 1;
  $('claim').disabled = cut || !picked;
  $('claim').textContent = picked ? `Add route, +${Game.POINTS[picked]}` : 'Add a route';
  $('myTickets').hidden = s.phase === 'over';
  $('myTickets').disabled = cut;
  $('myTickets').className = s.phase === 'tickets' && !me.done ? 'gold' : '';
  $('myTickets').textContent = s.phase === 'tickets' ? me.done ? 'Change my tickets' : 'Hand in my tickets' : me.tickets.length ? `My tickets (${me.tickets.length})` : 'My tickets';
  $('longBox').hidden = !(host && s.phase === 'tickets');
  if (!$('longBox').hidden) $('longList').replaceChildren(...s.players.map(p => {
    const b = el('button', nameOf(s, p)); b.dataset.id = p.id;
    b.setAttribute('aria-pressed', s.longest.includes(p.id));
    return b;
  }));
  const allIn = s.players.every(p => p.done);
  $('advance').hidden = !(host && (s.phase === 'last' || s.phase === 'tickets'));
  $('advance').disabled = s.phase === 'tickets' && !(allIn && s.longest.length);
  $('advance').textContent = s.phase === 'last' ? 'Count tickets' : !allIn ? 'Waiting for tickets' : s.longest.length ? 'Reveal scores' : 'Pick the longest route';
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
  drawRoutes($('buildRoutes'), s, p, helpPick);
  $('buildClaim').disabled = !helpPick;
  $('buildClaim').textContent = helpPick ? `Add route, +${Game.POINTS[helpPick]}` : 'Add a route';
  $('buildStation').hidden = !mapOf(s).stations;
  $('buildStation').disabled = p.stations < 1;
  $('buildUndo').disabled = !p.moves;
}

$('buildRoutes').onclick = e => { const b = e.target.closest('button'); if (b) { helpPick = Number(b.dataset.n); drawBuild(); } };
$('buildClaim').onclick = () => { if (act('route', { id: helping, length: helpPick })) $('build').close(); };
$('buildStation').onclick = () => { if (act('station', { id: helping })) $('build').close(); };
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

$('ticketAdd').onsubmit = e => {
  e.preventDefault();
  const value = Number($('ticketValue').value);
  if (!Number.isInteger(value) || value < 1 || value > 50) return showError('Enter the points on the ticket, from 1 to 50.');
  tickets.list.push({ value, made: false });
  $('ticketValue').value = ''; $('ticketValue').focus();
  drawTickets();
};
$('ticketSave').onclick = () => {
  if ($('ticketValue').value.trim()) return showError('Tap Add to include the last ticket.');
  const { id, list } = tickets;
  $('ticketForm').close();
  act('tickets', { id, list });
};
$('ticketForm').onclose = () => { tickets = null; };

// ---- Score sheet and rules ----
$('openSheet').onclick = () => {
  const s = state, europe = mapOf(s).stations > 0, ps = [...s.players].sort((a, b) => b.won - a.won || b.score - a.score);
  $('sheetTable').className = ps.some(p => nameOf(s, p).length > 7) || ps.length > 4 ? 'narrow wide' : '';
  const row = (label, get) => { const tr = el('tr'); tr.append(el('th', label), ...ps.map(p => el('td', get(p)))); return tr; };
  const head = el('tr'); head.append(el('th', ''), ...ps.map(p => { const th = el('th'); th.append(el('span', nameOf(s, p))); return th; }));
  $('sheetTable').replaceChildren(head, row('Routes', p => p.parts.routes), row('Tickets', p => signed(p.parts.tickets)),
    ...(europe ? [row('Stations', p => p.parts.stations)] : []), row('Longest', p => p.parts.longest), row('Made', p => `${p.parts.made}/${p.tickets.length}`), row('Total', p => p.score));
  openPanel('sheet');
};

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
$('claim').onclick = () => { const length = picked; picked = null; act('route', { length }); render(); };
$('station').onclick = () => act('station');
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
const aboutMap = () => { $('mapAbout').textContent = Game.MAPS[$('map').value].about + '.'; };
$('map').onchange = aboutMap;
$('openSetup').onclick = () => { $('map').value = state.opts.map; aboutMap(); openPanel('setup'); };
$('setupForm').onsubmit = e => { e.preventDefault(); if (act('setup', { map: $('map').value })) $('setup').close(); };

boot();
