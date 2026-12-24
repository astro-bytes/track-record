# Track Record

Tap in your routes as you build, watch the live scoreboard, then reveal your secret tickets together. An unofficial scorekeeper for Ticket to Ride.

Players add each route they claim, by city or by number of trains, and see everyone's score live. Tickets stay secret until the end. The host picks the USA or Europe map.

The host's phone runs the game and saves it. Other phones connect straight to it using WebRTC. PeerJS's free public server introduces them, so everyone needs internet to load the page and join.

- `index.html`: the page
- `game.js`: the rules and scoring
- `maps.js`: the connections and tickets for each map
- `app.js`: this game's screens
- `core.js` and `style.css`: the connections, saved games, common screens and styles shared by Astrobytes games
- `peerjs.min.js` and `qrcode.js`: MIT-licensed libraries, listed in `THIRD-PARTY.txt`

There is no build step. Host these files on any static HTTPS site, such as GitHub Pages.

© 2026 Astrobytes. All rights reserved. Unofficial. Not affiliated with or endorsed by Days of Wonder or Asmodee.
