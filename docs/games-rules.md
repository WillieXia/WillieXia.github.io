# Games: rules sources and how they are enforced

All four games are played through one authoritative game server (`server/`). Browsers
send intents; the server checks each one against the game's rules engine
(`games/<game>/engine.js`, plain JavaScript with no DOM) and sends each player only their
own view. The same engines run in the Node tests (`npm test`).

## Sources

| Game | Source used |
| --- | --- |
| The Resistance: Avalon | Indie Boards & Cards rulebook, as summarized at <https://avalon-game.com/wiki/rules/> (player table, team sizes, two-fail 4th quest, five rejections, assassination) and <https://boardgamearchive.com/how-to-play/avalon-mission-assassination-rules/> |
| Codenames | Czech Games Edition rulebook, as checked at <https://findtherules.com/games/codenames> (setup 9/8/7/1, clue rules, plus-one, zero/unlimited, at least one guess, assassin) |
| Chess | FIDE Laws of Chess (from 1 January 2023), <https://handbook.fide.com/chapter/E012023>. Move generation is the vendored [chess.js](https://github.com/jhlywa/chess.js) v1.4.0 (BSD-2-Clause, `games/chess/vendor/LICENSE`), checked with perft counts in `test/chess.test.js` |
| Unstable Unicorns | TeeTurtle / Unstable Games 2nd Edition base-game rulebook (PDF mirror: <https://sutherlandshire.nsw.gov.au/__data/assets/pdf_file/0024/78810/Unstable-Unicorns-rulebook.pdf>); 2nd Edition card text from the Unstable Games wiki page "Unstable Unicorns - Second Print and 2nd Edition Comparisons"; Neigh pile resolution from the wiki's "UU - Instant Card" page |

## Avalon

Enforced: 5-10 players with the rulebook good/evil split; Merlin and Assassin always in play,
optional Percival, Morgana, Mordred, Oberon and Lady of the Lake (evil specials cannot
exceed the evil seats); night-phase knowledge (Merlin sees evil except Mordred, evil see each
other except Oberon, Percival sees Merlin and Morgana unlabeled); only the Leader proposes,
with the exact team size for that quest and player count; everyone votes once, a strict
majority approves (a tie rejects); five rejected proposals in a row is an evil win; quest
cards are secret and only the fail count is shown; loyal servants can only play Success; quest
4 needs two Fails with 7+ players; three fails is an evil win; three successes go to the
assassination, where only the Assassin names a player; Lady of the Lake starts to the right of
the first Leader, is used after quests 2-4, cannot target a past holder, and shows the loyalty
only to the holder.

## Codenames

Enforced: 4+ players in two teams of 2+, exactly one spymaster each; 25 words, starting team
has 9 agents, the other 8, 7 bystanders, 1 assassin; only the current spymaster gives a clue:
one word plus 0-9 or unlimited, not a visible word or a form of one (equal to or sharing its
start with a visible word); only that team's operatives guess; up to number + 1 guesses (0 and
unlimited allow any number); a bystander or opposing agent ends the turn; the assassin loses at
once; at least one guess before ending the turn; revealing a team's last agent wins it for that
team, whoever touched it. The key card is sent only to spymasters until the round ends.

Judgment-based clue rules (meaning not letters, soundalikes, foreign words, the end of a
compound such as SHOE for HORSESHOE) cannot be checked by a program; as in the rulebook, the
opposing spymaster rules on those. Because obviously invalid clues are refused outright, the
rulebook's invalid-clue penalty never comes up.

## Chess

Enforced: all legal moves (castling only with rights and never out of, through or into check;
en passant only immediately; promotion requires choosing Q/R/B/N; no move may leave the king in
check); checkmate and stalemate end the game; insufficient material (K v K, K+minor v K,
same-colored bishops) is an automatic draw; threefold repetition and the fifty-move rule can be
claimed only by the player having the move (FIDE 9.2/9.3), either on the current position or by
declaring a legal move that would complete the repetition or the 50 moves; a correct declared
claim draws without the move being played, an incorrect one plays the declared move (FIDE 9.4)
and, with a clock, adds two minutes to the opponent's time (FIDE 9.5.3);
fivefold repetition and the 75-move rule end the game automatically (FIDE 9.6); draw offers (a
move by the opponent declines), resignation; optional clock with increment; flag fall loses
unless the opponent has only a king (FIDE 6.9).

Deviations: the clock starts after White's first move (common online practice); the dead
position rule is applied through chess.js's insufficient-material check, which covers the
standard cases but not every theoretical dead position; a draw may be offered at any time
rather than only right after one's own move.

## Unstable Unicorns (2nd Edition base deck)

Enforced: 2-8 players; each starts with a Baby Unicorn in their Stable and a 5-card hand (2
players: listed cards removed and each player also gets a Neigh); turn phases Beginning of
Turn (optional effects offered as a menu; Sadistic Ritual is mandatory), Draw 1, Action (play
one card or draw one; Double Dutch allows two plays), End of Turn (discard to 7); win at 7
Unicorns (6 with 6-8 players), Ginormous Unicorn counting 2 and Pandas counting 0; when a card
must be drawn from an empty deck the game ends: most Unicorns, then most letters in Unicorn
names, else everyone loses; Neigh / Super Neigh chains (anyone but the player of the top card
may respond; Super Neigh cannot be Neigh'd; Yay, Slowdown and Ginormous Unicorn restrictions);
Baby Unicorns always go back to the Nursery; Destroy only targets other Stables, Sacrifice only
your own; "then" clauses need the first part to happen; impossible actions are skipped; a card
whose mandatory effect is impossible cannot be played; every base-game card effect (30 Magical
Unicorns, 15 Magic, 8 Upgrades, 8 Downgrades, Neigh, Super Neigh, Basics, Babies) is
implemented in `games/unicorns/engine.js`.

Choices the rulebook leaves to the table: Neigh timing uses the rulebook's "Option 2" (players
decide whether to Neigh before targets are chosen); the first player is random (instead of "most
colors"); starting Baby Unicorns are dealt at random. Players who hold no Neigh they could
legally play are skipped in a Neigh window automatically, so a window stays open only while
someone could respond (the table-top equivalent of a pause).

Card quantities: the wiki's 2nd Edition inventory page was not reachable, so the copy counts in
`games/unicorns/cards.js` were reconstructed (7 colors x 3 Basic Unicorns + 1 Narwhal, one of
each Magical Unicorn, 14 Neigh + 1 Super Neigh, and per-card counts for Magic/Upgrades taken
from the open-source <https://github.com/geniegeist/unstable-unicorns> card list). They add up to the rulebook's 114 black-backed cards; the
card list and every card's text match the 2nd Edition text.

## Hidden information

The server keeps the whole game state; each socket receives `viewFor(state, player)` only:
Avalon roles (and Lady of the Lake results) only to whoever may know them, the Codenames key
card only to spymasters, Unstable Unicorns hands only to their owner (or everyone under Nanny
Cam), the deck order to nobody, and private prompts (searching the deck, Blatant Thievery,
Unicorn Oracle) only to the choosing player. `test/server.test.js` checks every message each
client received during a full game of each title.
