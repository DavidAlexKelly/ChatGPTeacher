// Decks, hands and piles, and the rules of a few games to start from.
import { clamp, configure, extend, num } from 'kits/core'
import { random } from 'kits/random'
const SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const SPEC = {
  settings: { /** 'standard', 'colors' (0 to 9 in four colours, with specials), 'pairs', or your own list of cards. */ deck: 'standard', copies: 1, players: ['You', 'Computer'], deal: 7, seed: null, faceUp: false, faces: ['🐶', '🐱', '🦊', '🐸', '🐼', '🦁', '🐵', '🐙'] },
  presets: { empty: { hand: 0 }, matching: { deck: 'colors', deal: 7 }, pairs: { deck: 'pairs', deal: 0 }, twentyOne: { hand: 2 }, higherLower: { hand: 0 }, war: { hand: 26 }, trading: { deck: [], deal: 5 } },
  hooks: ['onDraw', 'onPlay', 'onEmpty', 'onWin', 'onShuffle'],
  parts: {
    /** May this card go on that one? */
    fits: (card, top) => !top || card.wild || card.color === top.color || card.rank === top.rank,
    /** What a card is worth. */
    worth: (card) => num(card.value),
  },
}
export function cards(options) {
  const me = configure('cards', SPEC, options)
  const r = random(me.seed ?? undefined); let id = 0
  const make = () => { const d = me.deck; if (Array.isArray(d)) return d.flatMap((c) => Array.from({ length: num(c.copies, 1, 1, 60) }, () => ({ ...c }))); if (d === 'pairs') return me.faces.flatMap((f) => [{ face: f, rank: f }, { face: f, rank: f }]); if (d === 'colors') return ['red', 'yellow', 'green', 'blue'].flatMap((color) => [...Array(10).keys(), 'skip', 'reverse', '+2'].flatMap((n) => (n === 0 ? [n] : [n, n])).map((n) => ({ color, rank: String(n), value: typeof n === 'number' ? n : 20, special: typeof n === 'string' ? n : null, face: `${n}` }))).concat(Array.from({ length: 4 }, () => ({ wild: true, rank: 'wild', value: 50, color: null, face: '★' }))); return SUITS.flatMap((s) => RANKS.map((k, i) => ({ suit: s, rank: k, value: i + 1, color: s === '♥' || s === '♦' ? 'red' : 'black', face: k + s }))) }
  extend(me, {
    piles: { draw: [], discard: [] }, hands: me.players.map(() => []), turn: 0, way: 1, over: false,
    get top() { return me.piles.discard.at(-1) ?? null }, get hand() { return me.hands[0] },
    reset() { const n = clamp(Math.round(num(me.copies, 1)), 1, 10), all = Array.from({ length: n }, make).flat(); me.piles = { draw: r.shuffle(all).map((c) => ({ id: id++, up: !!me.faceUp, ...c })), discard: [] }; me.hands = me.players.map(() => []); me.turn = 0; me.way = 1; me.over = false; for (let i = 0; i < num(me.deal, 7, 0, 60); i++) me.hands.forEach((_, p) => me.draw(p)) },
    shuffle(pile = 'draw') { me.piles[pile] = r.shuffle(me.piles[pile]); me.onShuffle?.() },
    pile: (name) => (me.piles[name] ??= []),
    /** Takes from the draw pile into a hand. The discards are shuffled in when it runs out. */
    draw(player = me.turn, count = 1) { const got = []; for (let i = 0; i < num(count, 1, 0, 100); i++) { if (!me.piles.draw.length) { const top = me.piles.discard.pop(); me.piles.draw = r.shuffle(me.piles.discard); me.piles.discard = top ? [top] : []; if (!me.piles.draw.length) { me.onEmpty?.(); break } } const c = me.piles.draw.pop(); if (me.hands[player]) me.hands[player].push(c); got.push(c); me.onDraw?.(c, player) } return got },
    /** Turns over the next card on to the discards. */
    flip() { if (!me.piles.draw.length) return null; const c = me.piles.draw.pop(); c.up = true; me.piles.discard.push(c); return c },
    canPlay: (card) => !!me.parts.fits(card, me.top, me), playable: (player = me.turn) => me.hands[player].filter((c) => me.canPlay(c)),
    /** From a hand to a pile. False if the rules say no. */
    play(card, player = me.turn, to = 'discard') { const h = me.hands[player], i = h.indexOf(card); if (i < 0 || (to === 'discard' && !me.canPlay(card))) return false; h.splice(i, 1); card.up = true; me.pile(to).push(card); me.onPlay?.(card, player); if (!h.length && num(me.deal) > 0) { me.over = true; me.onWin?.(player) } return true },
    /** Gives a card to somebody else, or puts it on a pile. */
    move(card, to) { for (const l of [...me.hands, ...Object.values(me.piles)]) { const i = l.indexOf(card); if (i >= 0) l.splice(i, 1) } (typeof to === 'number' ? me.hands[to] : me.pile(to)).push(card) },
    /** The next player. skip 1 misses one out. */
    pass(skip = 0) { const n = me.players.length; me.turn = (((me.turn + me.way * (1 + num(skip))) % n) + n) % n; return me.turn }, reverse() { me.way *= -1 },
    total: (list = me.hands[me.turn]) => list.reduce((s, c) => s + num(me.parts.worth(c, list)), 0),
    /** Counted as in twenty-one: pictures are 10, and an ace is 11 or 1. */
    twentyOne(list) { let s = 0, aces = 0; for (const c of list) { s += c.rank === 'A' ? 11 : Math.min(10, num(c.value)); if (c.rank === 'A') aces++ } while (s > 21 && aces--) s -= 10; return s },
    sort(player = 0, by = (c) => `${c.suit ?? c.color}${String(num(c.value)).padStart(3, '0')}`) { me.hands[player].sort((a, b) => (by(a) < by(b) ? -1 : 1)) },
    /** Lays out pairs face down. turnOver(card) gives 'first', 'match', 'miss', or null while two are showing. */
    layOut() { me.table = r.shuffle(me.piles.draw.splice(0)); me.table.forEach((c) => { c.up = false; c.found = false }); me.showing = []; return me.table }, turnOver(c) { if (c.up || c.found || me.showing.length > 1) return null; c.up = true; me.showing.push(c); if (me.showing.length < 2) return 'first'; const [a, b] = me.showing; if (a.rank === b.rank) { a.found = b.found = true; me.showing = []; if (me.table.every((o) => o.found)) { me.over = true; me.onWin?.(me.turn) } return 'match' } return 'miss' }, turnBack() { for (const c of me.showing) c.up = false; me.showing = [] },
    /** Draws a card on a stage from kits/stage-2d. at is its middle. */
    paint(stage, c, at, { tall = 2, up = c.up, glow = false } = {}) { const w = tall * 0.7, box = { x: at.x, y: at.y, z: at.z, w, h: tall, d: tall }; if (glow) stage.box({ ...box, w: w + 0.15, h: tall + 0.15, d: tall + 0.15 }, '#ffd166', { round: 0.2 }); stage.box(box, up ? (c.suit || c.deck || !c.color ? (c.wild ? '#22223b' : '#ffffff') : { red: '#ef476f', yellow: '#ffd166', green: '#06d6a0', blue: '#118ab2' }[c.color] ?? c.color) : '#3a5a99', { round: 0.15 }); stage.text(up ? c.face ?? c.name ?? '' : '✦', at, tall * 0.3, { middle: true, color: up ? (c.suit ? (c.color === 'red' ? '#d62839' : '#222') : c.wild ? '#fff' : '#1b2a2f') : '#ffffffaa' }); return box },
  })
  me.reset()
  return me
}
cards.spec = SPEC
