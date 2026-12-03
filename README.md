# UNCLAIMED

A tiny 3D survival game: the last pastry nobody dared to take is chasing you. Built with three.js, hosted on Cloudflare Pages, global highscores in Cloudflare KV.

```
public/index.html      the game page (UI, styles)
public/main.js         the game (three.js)
functions/api/scores.js  highscore API (Pages Function, GET + POST /api/scores)
wrangler.toml          Pages config + KV binding
```

## Run locally

Game only (leaderboard shows "offline"):

```powershell
python -m http.server 8080 -d public
```

Game + highscore API (local KV, needs Node):

```powershell
npx wrangler pages dev public --kv SCORES --port 8788
```

## Deploy to Cloudflare Pages

1. Log in once: `npx wrangler login`
2. Create the highscore store: `npx wrangler kv namespace create SCORES`, then paste the printed `id` into `wrangler.toml`.
3. Create the project and deploy: `npx wrangler pages deploy public --project-name unclaimed`
   (first run asks to create the project; choose `main` as production branch)
4. The URL is `https://unclaimed.pages.dev`. Redeploy with the same command after changes.

If the leaderboard says "offline" on the live site, check that the `SCORES` KV binding exists under
Pages project -> Settings -> Bindings (it is read from `wrangler.toml` on deploy).

## Multiplayer Arena (co-op, no player cap)

Menu button **MULTIPLAYER ARENA** joins a shared room over WebSocket. Everyone fights the same pastries
(they chase the nearest player and spawn faster the more players are alive). A CLAIM token freezes the pastries
for *everyone*. When you get claimed you become a ghost and can press SPACE to drop a decoy that lures
pastries away. A round ends when everybody is claimed, then the next one starts after 8 seconds. Drop in any time.
Use `?room=name` in the URL for a private room.

```
worker/src/index.js    Cloudflare Worker + Durable Object "Arena" (server simulation, rounds, protocol)
worker/wrangler.toml   Worker config + Durable Object binding
public/config.js       ARENA_URL: where the game connects (set after deploying the worker)
```

Run it locally (game + arena server):

```powershell
npx wrangler dev --config worker/wrangler.toml --port 8787
python -m http.server 8080 -d public
```

Open http://localhost:8080 in two tabs and press MULTIPLAYER ARENA (localhost uses ws://localhost:8787 automatically).

Deploy the arena server:

1. `cd worker` then `npx wrangler deploy` (prints `https://unclaimed-arena.<your-subdomain>.workers.dev`)
2. Put the address in `public/config.js`: `window.ARENA_URL = 'wss://unclaimed-arena.<your-subdomain>.workers.dev/ws';`
3. Redeploy the game: `npx wrangler pages deploy public --project-name unclaimed --branch production`

Scale: one room runs in one Durable Object. That comfortably handles dozens of players (about 15 snapshots per
second to each). For hundreds, shard into several rooms (`?room=`) rather than one huge one.

## Notes

- Scores are submitted by the browser, so a determined player can cheat. The API rejects implausible
  combinations of score, time and claims, and keeps the best score per name, which is enough for a dev day.
- To reset the list: `npx wrangler kv key delete top --binding SCORES --remote`
## Maps and characters

- Three maps: **Office Kitchen**, **Christmas Party** (a snowy market yard with a frozen pond in the middle) and **Rooftop Terrace**. Pick one for solo on the menu; the multiplayer arena rotates through them, one per round. Map data (obstacles, cart lane, steam vent) lives in `MAPS` in `public/main.js` and in `worker/src/index.js`. Keep both lists in sync.
- Character customisation (shirt colour + hat) is stored in `localStorage` and sent to the arena on join, so other players see it.

### Pastry pathfinding and layout checks
Pastries steer with a flow field on a 0.4 grid (`navSteer` in `public/main.js` and `worker/src/index.js`): they walk straight at you when nothing is in the way and around the furniture when something is, so standing behind a table does not work. Two scripts guard the maps:

```powershell
node tools/check-maps.mjs   # layouts: overlaps, sealed pockets, spots a pastry can never reach, cart lane
node tools/test-nav.mjs     # simulates every pastry type chasing a standing player on every map
```
Run both after changing a map's obstacles. The nav block is kept in `tools/nav-block.js`; copy it into both files if you edit it.

### Heights (rooftop)
The rooftop has a raised sun deck with a ramp. Gameplay is still 2D: `heightAt()` in `public/main.js` only sets the y of players, pastries, pickups and steam. The deck edges are low `ledge` obstacles (`low: true`): a dash from the deck flies over them (a way down and out); the only way up is the ramp, and pastries always use the ramp. Keep the ramp at least ~3.4 wide so the giant cake fits (`check-maps` and `test-nav` verify it).
