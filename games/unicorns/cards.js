// Unstable Unicorns, 2nd Edition base deck: card catalogue.
// Card names and effect text follow the 2nd Edition text recorded in the
// Unstable Games wiki's "Second Print and 2nd Edition Comparisons" table and
// the 2nd Edition rulebook (see docs/games-rules.md). Art is original emoji.
// Quantities are reconstructed (see docs/games-rules.md): they add up to the
// rulebook's 114 black-backed cards plus 13 Baby Unicorns.

const baby = (color, emoji = '🦄') => ({ name: `Baby Unicorn (${color})`, title: 'Baby Unicorn', type: 'baby', emoji, text: 'If this card would be sacrificed, destroyed, or returned to your hand, return it to the Nursery instead.' });
const basic = (color, emoji = '🦄') => ({ name: `Basic Unicorn (${color})`, title: 'Basic Unicorn', type: 'basic', emoji, text: 'Just a unicorn. No effect.' });
const FLYER = ' If this card is sacrificed or destroyed, return it to your hand.';

export const CARDS = {
  baby_red: baby('Red'), baby_pink: baby('Pink'), baby_orange: baby('Orange'), baby_yellow: baby('Yellow'),
  baby_green: baby('Green'), baby_blue: baby('Blue'), baby_purple: baby('Purple'), baby_black: baby('Black'),
  baby_white: baby('White'), baby_brown: baby('Brown'), baby_rainbow: baby('Rainbow', '🌈'), baby_death: baby('Death', '💀'),
  baby_narwhal: { ...baby('Narwhal', '🐋'), name: 'Baby Narwhal', title: 'Baby Narwhal' },

  basic_red: basic('Red'), basic_orange: basic('Orange'), basic_yellow: basic('Yellow'), basic_green: basic('Green'),
  basic_blue: basic('Blue'), basic_indigo: basic('Indigo'), basic_purple: basic('Purple'),
  narwhal: { name: 'Narwhal', title: 'Narwhal', type: 'basic', emoji: '🐋', text: 'Just a narwhal. No effect.' },

  alluring_narwhal: { name: 'Alluring Narwhal', type: 'magical', emoji: '🐋', text: 'When this card enters your Stable, you may STEAL an Upgrade card.' },
  americorn: { name: 'Americorn', type: 'magical', emoji: '🗽', text: "When this card enters your Stable, you may pull a card at random from another player's hand." },
  annoying_flying_unicorn: { name: 'Annoying Flying Unicorn', type: 'magical', emoji: '🪽', flyer: true, text: 'When this card enters your Stable, you may force another player to DISCARD a card.' + FLYER },
  black_knight_unicorn: { name: 'Black Knight Unicorn', type: 'magical', emoji: '🛡️', text: 'If a Unicorn card in your Stable would be destroyed, you may SACRIFICE this card instead.' },
  chainsaw_unicorn: { name: 'Chainsaw Unicorn', type: 'magical', emoji: '🪚', text: 'When this card enters your Stable, you may DESTROY an Upgrade card or SACRIFICE a Downgrade card.' },
  classy_narwhal: { name: 'Classy Narwhal', type: 'magical', emoji: '🎩', text: 'When this card enters your Stable, you may search the deck for an Upgrade card and add it to your hand, then shuffle the deck.' },
  dark_angel_unicorn: { name: 'Dark Angel Unicorn', type: 'magical', emoji: '😈', text: 'When this card enters your Stable, you may SACRIFICE a Unicorn card, then bring a Unicorn card from the discard pile into your Stable.' },
  extremely_destructive_unicorn: { name: 'Extremely Destructive Unicorn', type: 'magical', emoji: '💥', text: 'When this card enters your Stable, each player (including you) must SACRIFICE a Unicorn card.' },
  ginormous_unicorn: { name: 'Ginormous Unicorn', type: 'magical', emoji: '🗻', text: 'This card counts for 2 Unicorns. You cannot play any Neigh cards.' },
  greedy_flying_unicorn: { name: 'Greedy Flying Unicorn', type: 'magical', emoji: '🤑', flyer: true, text: 'When this card enters your Stable, DRAW a card.' + FLYER },
  llamacorn: { name: 'Llamacorn', type: 'magical', emoji: '🦙', text: 'When this card enters your Stable, each player (including you) must DISCARD a card.' },
  magical_flying_unicorn: { name: 'Magical Flying Unicorn', type: 'magical', emoji: '✨', flyer: true, text: 'When this card enters your Stable, you may add a Magic card from the discard pile to your hand.' + FLYER },
  magical_kittencorn: { name: 'Magical Kittencorn', type: 'magical', emoji: '🐱', text: 'This card cannot be destroyed by Magic cards.' },
  majestic_flying_unicorn: { name: 'Majestic Flying Unicorn', type: 'magical', emoji: '👑', flyer: true, text: 'When this card enters your Stable, you may add a Unicorn card from the discard pile to your hand.' + FLYER },
  mermaid_unicorn: { name: 'Mermaid Unicorn', type: 'magical', emoji: '🧜', text: "When this card enters your Stable, return a card in another player's Stable to their hand." },
  mother_goose_unicorn: { name: 'Mother Goose Unicorn', type: 'magical', emoji: '🪿', text: 'When this card enters your Stable, you may bring a Baby Unicorn card from the Nursery into your Stable.' },
  narwhal_torpedo: { name: 'Narwhal Torpedo', type: 'magical', emoji: '🚀', text: 'When this card enters your Stable, SACRIFICE all Downgrade cards in your Stable.' },
  necromancer_unicorn: { name: 'Necromancer Unicorn', type: 'magical', emoji: '🧟', text: 'When this card enters your Stable, you may DISCARD 2 Unicorn cards, then bring a Unicorn card from the discard pile into your Stable.' },
  queen_bee_unicorn: { name: 'Queen Bee Unicorn', type: 'magical', emoji: '🐝', text: "Basic Unicorn cards cannot enter any player's Stable except yours." },
  rainbow_unicorn: { name: 'Rainbow Unicorn', type: 'magical', emoji: '🌈', text: 'When this card enters your Stable, you may bring a Basic Unicorn card from your hand into your Stable.' },
  rhinocorn: { name: 'Rhinocorn', type: 'magical', emoji: '🦏', text: 'If this card is in your Stable at the beginning of your turn, you may DESTROY a Unicorn card. If you do, immediately end your turn.' },
  seductive_unicorn: { name: 'Seductive Unicorn', type: 'magical', emoji: '💋', text: 'When this card enters your Stable, you may DISCARD a card, then STEAL a Unicorn card.' },
  shabby_the_narwhal: { name: 'Shabby the Narwhal', type: 'magical', emoji: '🧥', text: 'When this card enters your Stable, you may search the deck for a Downgrade card and add it to your hand, then shuffle the deck.' },
  shark_with_a_horn: { name: 'Shark With a Horn', type: 'magical', emoji: '🦈', text: 'When this card enters your Stable, you may SACRIFICE this card, then DESTROY a Unicorn card.' },
  stabby_the_unicorn: { name: 'Stabby the Unicorn', type: 'magical', emoji: '🔪', text: 'If this card is sacrificed or destroyed, you may DESTROY a Unicorn card.' },
  swift_flying_unicorn: { name: 'Swift Flying Unicorn', type: 'magical', emoji: '💨', flyer: true, text: 'When this card enters your Stable, you may add a Neigh card from the discard pile to your hand.' + FLYER },
  the_great_narwhal: { name: 'The Great Narwhal', type: 'magical', emoji: '🔱', text: 'When this card enters your Stable, you may search the deck for a card with "Narwhal" in its name and add it to your hand, then shuffle the deck.' },
  unicorn_on_the_cob: { name: 'Unicorn on the Cob', type: 'magical', emoji: '🌽', text: 'When this card enters your Stable, DRAW 2 cards and DISCARD a card.' },
  unicorn_oracle: { name: 'Unicorn Oracle', type: 'magical', emoji: '🔮', text: 'When this card enters your Stable, look at the top 3 cards of the deck and add one of them to your hand, then return the other two to the top of the deck in any order.' },
  unicorn_phoenix: { name: 'Unicorn Phoenix', type: 'magical', emoji: '🔥', text: 'If this card would be sacrificed or destroyed, you may DISCARD a card instead.' },

  back_kick: { name: 'Back Kick', type: 'magic', emoji: '🦵', text: "Return a card in another player's Stable to their hand. That player must DISCARD a card." },
  blatant_thievery: { name: 'Blatant Thievery', type: 'magic', emoji: '🕵️', text: "Look at another player's hand. Choose a card and add it to your hand." },
  change_of_luck: { name: 'Change of Luck', type: 'magic', emoji: '🍀', text: 'DRAW 2 cards and DISCARD 3 cards, then take another turn.' },
  glitter_tornado: { name: 'Glitter Tornado', type: 'magic', emoji: '🌪️', text: "Return a card in each player's Stable (including yours) to their hand." },
  good_deal: { name: 'Good Deal', type: 'magic', emoji: '🤝', text: 'DRAW 3 cards and DISCARD a card.' },
  kiss_of_life: { name: 'Kiss of Life', type: 'magic', emoji: '💗', text: 'Bring a Unicorn card from the discard pile into your Stable.' },
  mystical_vortex: { name: 'Mystical Vortex', type: 'magic', emoji: '🌀', text: 'Each player (including you) must DISCARD a card. Shuffle the discard pile into the deck.' },
  re_target: { name: 'Re-Target', type: 'magic', emoji: '🎯', text: "Move an Upgrade or Downgrade card from any player's Stable to any other player's Stable." },
  reset_button: { name: 'Reset Button', type: 'magic', emoji: '🔄', text: 'Each player (including you) must SACRIFICE all Upgrade and Downgrade cards in their Stable. Shuffle the discard pile into the deck.' },
  shake_up: { name: 'Shake Up', type: 'magic', emoji: '🫨', text: 'Shuffle this card, your hand, and the discard pile into the deck. DRAW 5 cards.' },
  targeted_destruction: { name: 'Targeted Destruction', type: 'magic', emoji: '🧨', text: 'DESTROY an Upgrade card or SACRIFICE a Downgrade card.' },
  two_for_one: { name: 'Two-For-One', type: 'magic', emoji: '✌️', text: 'SACRIFICE a card, then DESTROY 2 cards.' },
  unfair_bargain: { name: 'Unfair Bargain', type: 'magic', emoji: '🔁', text: 'Trade hands with any other player.' },
  unicorn_poison: { name: 'Unicorn Poison', type: 'magic', emoji: '☠️', text: 'DESTROY a Unicorn card.' },
  unicorn_swap: { name: 'Unicorn Swap', type: 'magic', emoji: '🔀', text: "Move a Unicorn card in your Stable to any other player's Stable, then STEAL a Unicorn card from that player's Stable." },

  caffeine_overload: { name: 'Caffeine Overload', type: 'upgrade', emoji: '☕', bot: true, text: 'If this card is in your Stable at the beginning of your turn, you may SACRIFICE a card, then DRAW 2 cards.' },
  claw_machine: { name: 'Claw Machine', type: 'upgrade', emoji: '🕹️', bot: true, text: 'If this card is in your Stable at the beginning of your turn, you may DISCARD a card, then DRAW a card.' },
  double_dutch: { name: 'Double Dutch', type: 'upgrade', emoji: '🪢', text: 'If this card is in your Stable at the beginning of your turn, you may play 2 cards during your Action phase.' },
  glitter_bomb: { name: 'Glitter Bomb', type: 'upgrade', emoji: '💣', bot: true, text: 'If this card is in your Stable at the beginning of your turn, you may SACRIFICE a card, then DESTROY a card.' },
  rainbow_aura: { name: 'Rainbow Aura', type: 'upgrade', emoji: '🌈', text: 'Your Unicorn cards cannot be destroyed.' },
  rainbow_lasso: { name: 'Rainbow Lasso', type: 'upgrade', emoji: '🪢', bot: true, text: 'If this card is in your Stable at the beginning of your turn, you may DISCARD 3 cards, then STEAL a Unicorn card.' },
  stable_artillery: { name: 'Stable Artillery', type: 'upgrade', emoji: '💥', bot: true, text: 'If this card is in your Stable at the beginning of your turn, you may DISCARD 2 cards, then DESTROY a Unicorn card.' },
  yay: { name: 'Yay', type: 'upgrade', emoji: '🎉', text: "Cards you play cannot be Neigh'd." },

  barbed_wire: { name: 'Barbed Wire', type: 'downgrade', emoji: '🧷', text: 'Each time a Unicorn card enters or leaves your Stable, DISCARD a card.' },
  blinding_light: { name: 'Blinding Light', type: 'downgrade', emoji: '🔦', text: 'All of your Unicorn cards are considered Basic Unicorns with no effects.' },
  broken_stable: { name: 'Broken Stable', type: 'downgrade', emoji: '🏚️', text: 'You cannot play Upgrade cards.' },
  nanny_cam: { name: 'Nanny Cam', type: 'downgrade', emoji: '📹', text: 'Your hand must be visible to all players.' },
  pandamonium: { name: 'Pandamonium', type: 'downgrade', emoji: '🐼', text: 'All of your Unicorns are considered Pandas. Cards that affect Unicorn cards do not affect your Pandas.' },
  sadistic_ritual: { name: 'Sadistic Ritual', type: 'downgrade', emoji: '🕯️', text: 'If this card is in your Stable at the beginning of your turn, SACRIFICE a Unicorn card, then DRAW a card.' },
  slowdown: { name: 'Slowdown', type: 'downgrade', emoji: '🐌', text: 'You cannot play Neigh cards.' },
  tiny_stable: { name: 'Tiny Stable', type: 'downgrade', emoji: '🏠', text: 'If at any time you have more than 5 Unicorns in your Stable, SACRIFICE a Unicorn card.' },

  neigh: { name: 'Neigh', type: 'instant', emoji: '✋', text: 'Play this card when another player tries to play a card. Stop their card from being played and send it to the discard pile.' },
  super_neigh: { name: 'Super Neigh', type: 'instant', emoji: '🛑', text: "Play this card when another player tries to play a card. Stop their card from being played and send it to the discard pile. This card cannot be Neigh'd." },
};

for (const [key, c] of Object.entries(CARDS)) { c.key = key; c.title ??= c.name; }

export const BABIES = Object.keys(CARDS).filter((k) => CARDS[k].type === 'baby');

/** Black-backed deck: [card key, copies]. Sums to 114. */
export const BASE_DECK = [
  ['basic_red', 3], ['basic_orange', 3], ['basic_yellow', 3], ['basic_green', 3], ['basic_blue', 3], ['basic_indigo', 3], ['basic_purple', 3], ['narwhal', 1],
  ...Object.keys(CARDS).filter((k) => CARDS[k].type === 'magical').map((k) => [k, 1]),
  ['back_kick', 3], ['blatant_thievery', 1], ['change_of_luck', 2], ['glitter_tornado', 2], ['good_deal', 1], ['kiss_of_life', 1],
  ['mystical_vortex', 1], ['re_target', 2], ['reset_button', 1], ['shake_up', 1], ['targeted_destruction', 1], ['two_for_one', 2],
  ['unfair_bargain', 2], ['unicorn_poison', 3], ['unicorn_swap', 2],
  ['caffeine_overload', 1], ['claw_machine', 3], ['double_dutch', 1], ['glitter_bomb', 2], ['rainbow_aura', 1], ['rainbow_lasso', 1], ['stable_artillery', 3], ['yay', 2],
  ...['barbed_wire', 'blinding_light', 'broken_stable', 'nanny_cam', 'pandamonium', 'sadistic_ritual', 'slowdown', 'tiny_stable'].map((k) => [k, 1]),
  ['neigh', 14], ['super_neigh', 1],
];

/** Rulebook 2-player rules: remove these from the deck. */
export const TWO_PLAYER_REMOVED = new Set([
  'basic_red', 'basic_orange', 'basic_yellow', 'basic_green', 'basic_blue', 'basic_indigo', 'basic_purple', 'narwhal',
  'queen_bee_unicorn', 'seductive_unicorn', 'rainbow_unicorn', 'nanny_cam', 'sadistic_ritual', 'slowdown', 'yay',
  'mother_goose_unicorn', 'necromancer_unicorn',
]);

export const isUnicornType = (key) => ['baby', 'basic', 'magical'].includes(CARDS[key]?.type);
export const isNeighCard = (key) => key === 'neigh' || key === 'super_neigh';

/** Letters in a Unicorn card's name, for the end-of-deck tiebreak. */
export function nameLetters(key) {
  return (CARDS[key].title.match(/[A-Za-z]/g) ?? []).length;
}
