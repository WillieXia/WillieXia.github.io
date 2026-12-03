# williexia.github.io

My personal website.

The Games tab has four multiplayer games (Avalon, Codenames, Chess, Unstable Unicorns).
Host a room and share its five-letter code to play with friends, or choose **Play against bots**
to practice in the browser without a game server. Each game has an optional **How to play** walkthrough.

- `games/`: rules engines (`games/<game>/engine.js`, no DOM) and the browser screens
- `img/games/` and the game folders: original SVG icons and illustrations; decorative motion respects the browser's reduced-motion setting
- `server/`: the authoritative WebSocket game server; see [server/README.md](server/README.md)
- `docs/games-rules.md`: rule sources and exactly what is enforced
- `npm test`: engine unit tests plus server integration tests (Node 22+, no dependencies); GitHub Actions runs it on every pull request
