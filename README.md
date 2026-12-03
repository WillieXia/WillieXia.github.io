# williexia.github.io

My personal website.

The Games tab has four multiplayer games (Avalon, Codenames, Chess, Unstable Unicorns):
host a room, share the 5-letter code, and friends join from their own browsers.

- `games/`: rules engines (`games/<game>/engine.js`, no DOM) and the browser screens
- `img/games/` and the game folders: original SVG icons and illustrations; decorative motion respects the browser's reduced-motion setting
- `server/`: the authoritative WebSocket game server; see [server/README.md](server/README.md)
- `docs/games-rules.md`: rule sources and exactly what is enforced
- `npm test`: engine unit tests plus server integration tests (Node 22+, no dependencies); GitHub Actions runs it on every pull request
