'use strict';
/* Room state and the referee. The host's browser owns the state `S`; everyone else mirrors it. */

/* ---------- constants ---------- */
const MAX_TRIES = 6, EQ_LEN = 8, WORD_MIN = 4, WORD_MAX = 8, NAME_MAX = 20, CHAT_MAX = 300, CHAT_KEEP = 100, HISTORY_KEEP = 60, MAX_SEATS = 4;
const PEER_PREFIX = 'xo-room-';
const VERSION = 52;      // the same number as ?v= in index.html: players on different versions cannot share a room
const MARKS = ['✕', '○', '△', '□'];
const SEA_N = 10, SHIPS = [5, 4, 3, 3, 2], FLEET_CELLS = 17;
const PAIRS_SHOW_MS = 1400, GROW_START = 21, GROW_PAD = 5, GROW_MAX = 61;
const PAIR_FACES = ['🍎', '🚀', '🌙', '⭐', '🎈', '🐟', '🌵', '🎲', '🔑', '🍄', '🎧', '⚓', '🍋', '🦋', '🎁'];
const BOT_ID = 9000, SOLO_GAMES = ['ttt', 'five', 'four', 'rev', 'dots', 'pairs', 'dice', 'gridlock', 'holdem', 'liars', 'sets', 'circuit', 'skyway', 'maths', 'race'];

/* Hold'em: cards are 0 to 51, rank = card % 13 (2 up to ace), suit = card / 13. Chips only exist for the length of one game. */
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'], SUITS = ['♠', '♥', '♦', '♣'];
const RANK_NAMES = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const HAND_KINDS = ['high card', 'pair', 'two pair', 'three of a kind', 'straight', 'flush', 'full house', 'four of a kind', 'straight flush'];
const BLINDS = [[10, 20], [15, 30], [25, 50], [40, 80], [60, 120], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000]];
const plural = k => RANK_NAMES[k] + (k === 4 ? 'es' : 's');
// The best five-card hand in five to seven cards: v compares hands, name describes it.
function evalHand(cs) {
  const cnt = Array(13).fill(0), suits = [[], [], [], []];
  for (const c of cs) { cnt[c % 13]++; suits[Math.floor(c / 13)].push(c % 13); }
  const top = (has, skip = []) => { const o = []; for (let k = 12; k >= 0; k--) if (has(k) && !skip.includes(k)) o.push(k); return o; };
  const runTop = has => {                        // the top rank of a straight, the wheel (A 2 3 4 5) included
    for (let hi = 12; hi >= 4; hi--) { let ok = true; for (let d = 0; d < 5; d++) if (!has(hi - d)) { ok = false; break; } if (ok) return hi; }
    return has(12) && has(0) && has(1) && has(2) && has(3) ? 3 : -1;
  };
  const fl = suits.find(x => x.length >= 5), held = k => cnt[k] > 0, by = n => top(k => cnt[k] === n);
  const sf = fl ? runTop(k => fl.includes(k)) : -1, st = runTop(held), four = by(4), three = by(3), two = by(2);
  let v, name;
  if (sf >= 0) { v = [8, sf]; name = sf === 12 ? 'a royal flush' : `a straight flush, ${RANK_NAMES[sf]} high`; }
  else if (four.length) { v = [7, four[0], top(held, [four[0]])[0]]; name = `four ${plural(four[0])}`; }
  else if (three.length && (three.length > 1 || two.length)) { const pr = Math.max(three[1] ?? -1, two[0] ?? -1); v = [6, three[0], pr]; name = `a full house, ${plural(three[0])} over ${plural(pr)}`; }
  else if (fl) { const f = fl.slice().sort((a, b) => b - a).slice(0, 5); v = [5, ...f]; name = `a flush, ${RANK_NAMES[f[0]]} high`; }
  else if (st >= 0) { v = [4, st]; name = `a straight, ${RANK_NAMES[st]} high`; }
  else if (three.length) { v = [3, three[0], ...top(held, [three[0]]).slice(0, 2)]; name = `three ${plural(three[0])}`; }
  else if (two.length > 1) { v = [2, two[0], two[1], top(held, [two[0], two[1]])[0]]; name = `two pair, ${plural(two[0])} and ${plural(two[1])}`; }
  else if (two.length) { v = [1, two[0], ...top(held, [two[0]]).slice(0, 3)]; name = `a pair of ${plural(two[0])}`; }
  else { const h = top(held).slice(0, 5); v = [0, ...h]; name = `${RANK_NAMES[h[0]]} high`; }
  while (v.length < 6) v.push(-1);
  return { v: v.reduce((n, x) => n * 15 + x + 1, 0), name, kind: HAND_KINDS[v[0]] };
}

// max: how many can play one round. With more people in the room, the others watch and the seats rotate.
const GAMES = {
  ttt:   { label: 'Noughts & crosses', kind: 'board', max: 2, hue: 'var(--p0)', blurb: 'Three in a line on a 3 by 3 board.',
           help: 'Take turns placing your mark. The first to get three in a line (across, down or diagonal) wins the round. The starter alternates each round.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: '3 by 3, three in a line.' },
             { id: 'nested', label: 'Nested', blurb: 'Nine boards in one. Your move picks their next board.', kind: 'nest',
               help: 'The big board is made of nine small boards. Your mark\'s position inside a small board decides which small board the other player must play in next: play in the top-right square and they go to the top-right board. If that board is already decided, they may play anywhere. Win a small board with three in a line; win the round with three small boards in a line. If nobody manages that, whoever won more small boards wins.' },
             { id: 'fade', label: 'Vanishing', blurb: 'Three marks each. Place a fourth and your oldest disappears.',
               help: 'Classic rules on a 3 by 3 board, but each player can only have three marks down. When you place a fourth, your oldest mark disappears (it is shown faded when it is next to go). There are no draws: play until someone gets three in a line.' },
             { id: 'big', label: 'Big', blurb: '5 by 5, four in a line.',
               help: 'Take turns placing your mark on a 5 by 5 board. The first to get four in a line (across, down or diagonal) wins the round.' },
           ] },
  five:  { label: 'Five in a row', kind: 'board', max: 4, hue: 'var(--p1)', blurb: 'Line up five on a big 15 by 15 board.',
           help: 'Take turns placing your mark on the 15 by 15 board. The first to get five in a line (across, down or diagonal) wins the round. With three or four players, everyone blocks everyone.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: '15 by 15 board.' },
             { id: 'large', label: 'Large', blurb: '23 by 23: more room for long plans.',
               help: 'Take turns placing your mark on a 23 by 23 board. The first to get five in a line (across, down or diagonal) wins the round. If the board does not fit your screen, drag to move around it and pinch to zoom.' },
             { id: 'points', label: 'Keep going', blurb: 'Open board. A five scores a point and play carries on to the number of lines you choose.', open: true,
               goal: { label: 'Play to', unit: 'lines', values: [1, 3, 5, 10], def: 3, min: 1, max: 50 },
               help: 'Nobody wins on the first five. Every line of five (across, down or diagonal) scores a point and play carries on until someone reaches the number of lines you chose. Making a scored line longer does not score again, but its marks can be part of a new line in another direction. The board is open: it grows whenever play gets near an edge. Drag to move around; pinch, or use the buttons in the corner, to zoom or jump to the last move.' },
             { id: 'endless', label: 'Endless', blurb: 'Open board that grows whenever play gets near an edge. First five wins.', open: true,
               help: 'The board is open: whenever a mark is placed near an edge it grows on every side, so you can never be cornered. The first to get five in a line wins. Drag to move around; pinch, or use the buttons in the corner, to zoom or jump to the last move.' },
           ] },
  four:  { label: 'Four in a row', kind: 'board', max: 4, hue: 'var(--accent)', blurb: 'Drop discs, connect four.',
           help: 'Take turns dropping a disc into a column; it falls to the lowest free space. The first to get four in a line (across, down or diagonal) wins the round. With three or four players the board is 9 by 7.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: 'Four in a line.' },
             { id: 'wide', label: 'Long line', blurb: '10 by 8 board, five in a line.',
               help: 'Take turns dropping a disc into a column of the 10 by 8 board; it falls to the lowest free space. The first to get five in a line (across, down or diagonal) wins the round.' },
           ] },
  rev:   { label: 'Reversi', kind: 'rev', max: 2, unit: 'discs', hue: 'var(--hit)', blurb: 'Trap discs to flip them.',
           help: 'Take turns placing a disc on the 8 by 8 board. A move must trap one or more straight lines of the other player\'s discs between the new disc and another of yours; the trapped discs become yours. Legal squares are marked. If you have no legal move, your turn is skipped. When neither player can move, whoever has more discs wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: '8 by 8 board.' }, { id: 'small', label: 'Quick', blurb: '6 by 6 board, a faster game.' }] },
  dots:  { label: 'Dots & boxes', kind: 'dots', max: 4, unit: 'boxes', hue: 'var(--p2)', blurb: 'Close boxes one line at a time.',
           help: 'Take turns drawing one line between two neighbouring dots. If your line closes the fourth side of a box, the box is yours and you draw again. When every box is taken, whoever has most wins. With three or four players the grid is larger.',
           modes: [{ id: 'classic', label: 'Classic', blurb: '25 boxes, or 36 with three or four players.' }, { id: 'small', label: 'Small', blurb: '16 boxes, over in a few minutes.' }, { id: 'large', label: 'Large', blurb: '64 boxes, long chains and big swings.' }] },
  pairs: { label: 'Memory pairs', kind: 'pairs', max: 4, unit: 'pairs', hue: 'var(--p3)', blurb: 'Find matching cards.',
           help: 'Cards lie face down, hiding pairs of pictures. On your turn, turn over two cards. If they match you keep the pair and go again; if not, they are turned back and the turn passes. When every pair is found, whoever has most pairs wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: '10 pairs, or 12 with three or four players.' }, { id: 'small', label: 'Small', blurb: '6 pairs.' }, { id: 'large', label: 'Large', blurb: '15 pairs.' }] },
  dice:  { label: 'Dice race', kind: 'dice', max: 4, hue: 'var(--p0)', blurb: 'Roll on or bank? Push your luck.',
           help: 'On your turn, roll the die as often as you like. Each roll adds to this turn\'s points, but a 1 wipes them out and ends your turn. Bank to keep the points and pass the die. The first to reach the target with banked points wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: 'First to 50.' }, { id: 'sprint', label: 'Sprint', blurb: 'First to 30.' }, { id: 'long', label: 'Marathon', blurb: 'First to 100.' }] },
  gridlock: { label: 'Gridlock', kind: 'gridlock', max: 4, hue: 'var(--p3)', blurb: 'Move, burn your trail and trap the others.',
           help: 'Move one square in any direction, including diagonally. The square you leave burns out and nobody can use it again. Players with no legal move are knocked out; the last player with room to move wins. Plan an escape route while you close the board around everyone else.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: '7 by 7. Enough room for plans and traps.' },
             { id: 'blitz', label: 'Blitz', blurb: '5 by 5. Fast, ruthless rounds.' },
             { id: 'wide', label: 'Wide open', blurb: '9 by 9. Longer chases and deeper strategy.' },
           ] },
  holdem: { label: 'Texas Hold\'em', kind: 'holdem', max: 4, hue: 'var(--p0)', blurb: 'No-limit poker: blinds, position, raises and all-ins.',
           help: 'Everyone gets two private cards. Five shared cards then arrive in stages: three (the flop), one (the turn) and one (the river), with a round of betting before the flop and after each stage. Your hand is the best five cards out of your two and the shared five. On your turn you can check if nobody has bet, call the current bet, raise it, or fold and give up the pot. A raise must be at least as big as the last one, and you can always go all in. The player after the dealer button posts the small blind and the next one the big blind; with two players the dealer posts the small blind and acts first before the flop. The button moves on each hand. If everyone else folds you take the pot without showing your cards; otherwise the remaining players show and the best hand wins. A player who is all in for less can only win the part of the pot they matched. Hands, from best: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, pair, high card.',
           modes: [
             { id: 'tourney', label: 'Tournament', blurb: '1,500 chips each. Blinds rise every six hands. Last player with chips wins.' },
             { id: 'turbo', label: 'Turbo', blurb: '600 chips each, blinds rise every three hands. Short and sharp.' },
             { id: 'fixed', label: 'Set of hands', blurb: '1,000 chips each, blinds stay at 10 and 20. Most chips at the end wins.', goal: { label: 'Play', unit: 'hands', values: [8, 12, 20], def: 12, min: 2, max: 60 } },
           ] },
  liars: { label: 'Liar\'s Count', kind: 'liars', max: 4, hue: 'var(--p3)', blurb: 'Bid on all the hands at once. Raise, call the bluff or pass.',
           help: 'Everyone gets five cards only they can see and starts with 12 chips. Players take turns bidding on all the hands together: "at least four jacks among us". On your turn you must do one of three things. Raise: bid a higher count, or the same count of a higher rank. Call: every hand is shown and the cards are counted; if the bid was true the caller pays the bidder, otherwise the bidder pays the caller. The price is the count that was bid, so bold bids are expensive to get wrong. Pass: pay one chip into the pot and stay out of it. The winner of a call also takes the pot; if everyone passes, the bidder takes it without showing anything. Then new cards are dealt and whoever lost starts. A player with no chips is out, and the last one with chips wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: 'Only the rank you name counts.' },
                   { id: 'wild', label: 'Twos wild', blurb: 'Every two counts as any rank, so bids run higher.',
                     help: 'Classic rules, with one change: every two counts as whatever rank was bid, so there are up to eight of each rank in the deck. Twos themselves cannot be bid. Everyone gets five cards and 12 chips. On your turn raise the bid, call it, or pay one chip to pass. When a bid is called all hands are shown: the loser pays the winner the count that was bid, and the winner takes the pot. The last player with chips wins.' }] },
  sets:  { label: 'Four of a Kind', kind: 'sets', max: 4, hue: 'var(--p1)', blurb: 'Question the others out of their cards: rank, count, suits.',
           help: 'Everyone gets five cards. On your turn pick a player and a rank you hold yourself, and question them in three steps. First: do you have any? If so: how many? If you are right: which suits? Get all three right and you take those cards and question again, the same player or another. Any wrong answer ends your turn and you draw a card from the stock. Everyone hears every question and every answer, so listen: a player who asks for kings holds a king. Collect all four cards of a rank to score a set; those cards are shuffled back into the stock. The first to the number of sets you chose wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: '36 cards, six up to ace.', goal: { label: 'Play to', unit: 'sets', values: [2, 3, 5], def: 3, min: 1, max: 9 } },
                   { id: 'full', label: 'Full deck', blurb: 'All 52 cards: more ranks to keep track of.', goal: { label: 'Play to', unit: 'sets', values: [2, 3, 5], def: 3, min: 1, max: 9 } }] },
  word:  { label: 'Word guess', kind: 'guess', max: 4, hue: 'var(--hit)', blurb: 'Crack a secret word in 6 tries.',
           help: 'Everyone picks a secret English word of the same length at the same time. After a countdown each player tries to guess the secret of the next player in 6 tries, and every guess must be a real word. After each guess the letters are coloured: green is the right place, amber is in the word but elsewhere, grey is not in the word. Fewest tries wins; with the same number of tries, whoever finished first wins.' },
  eq:    { label: 'Equation guess', kind: 'guess', max: 4, hue: 'var(--p1)', blurb: 'Same idea, with sums.',
           help: 'Everyone picks a secret equation of exactly 8 characters at the same time, such as 12+35=47. It must be true. After a countdown each player tries to guess the next player\'s equation in 6 tries, and every guess must also be a true equation. Colours work as in word guess. Fewest tries wins; with the same number of tries, whoever finished first wins.' },
  code:  { label: 'Bulls & cows', kind: 'guess', max: 4, tries: 10, hue: 'var(--p2)', blurb: 'Break a secret number. Two ways to play.',
           modes: [{ id: 'classic', label: 'Classic', blurb: 'Four different digits. Each guess tells you how many are right, and how many are in the right place.' },
                   { id: 'digits', label: 'Digit by digit', blurb: 'Choose the length; digits may repeat. Uncover a new digit in its place and you guess again.', as: 'duel', goal: { label: 'Number length', unit: 'digits', values: [3, 4, 5, 6], def: 4, min: 2, max: 8 } }],
           help: 'Everyone picks a secret code of 4 different digits at the same time. After a countdown each player tries to crack the next player\'s code in 10 tries. After each guess you see two numbers: green is how many digits are right and in the right place (bulls), amber is how many are right but in the wrong place (cows). Fewest tries wins; with the same number of tries, whoever finished first wins. In the Digit by digit mode you choose the length of the number and digits may repeat; players take turns, every right digit in the right place is uncovered, a guess that uncovers a new digit earns another guess, and the first to uncover the whole number wins.' },
  duel:  { label: 'Bulls & cows', hidden: true, kind: 'guess', max: 4, hue: 'var(--p2)', blurb: 'Uncover a secret number digit by digit. A hit keeps your turn.',
           modes: [{ id: 'digits', label: 'Digit by digit', blurb: 'Digits may repeat. Find a new digit in its place and you guess again.', goal: { label: 'Number length', unit: 'digits', values: [3, 4, 5, 6], def: 4, min: 2, max: 8 } }],
           help: 'Everyone picks a secret number at the same time. Its length is chosen before the game and digits may repeat, like 4414. Players then take turns guessing the next player\'s number. Every digit of your guess that is right and in the right place is uncovered and stays uncovered. If your guess uncovers at least one new digit you guess again; if it uncovers nothing new, the turn passes. Under each place you can see the digits you have already tried there. The first player to uncover the whole number wins.' },
  sea:   { label: 'Sea battle', kind: 'sea', max: 2, hue: 'var(--accent)', blurb: 'Hide a fleet, sink theirs.',
           help: 'You each place 5 ships (5, 4, 3, 3 and 2 squares) on your own 10 by 10 grid; ships cannot overlap. Then you take turns firing at the other grid. A hit gives you another shot, a miss passes the turn. The first to sink all 5 ships wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: 'A hit gives you another shot.' },
                   { id: 'single', label: 'One shot each', blurb: 'Turns alternate, hit or miss.',
                     help: 'You each place 5 ships (5, 4, 3, 3 and 2 squares) on your own 10 by 10 grid; ships cannot overlap. Then you take turns firing one shot at the other grid, hit or miss. The first to sink all 5 ships wins.' }] },
  trail: { label: 'Light trails', kind: 'trail', max: 4, hue: 'var(--p1)', blurb: 'Steer, leave a wall of light behind you, outlast the rest.',
           help: 'Everyone moves at once and never stops. You leave a trail behind you, and touching any trail (yours included) or a wall puts you out of the heat. The last one still moving scores a point; if everyone crashes, whoever lasted longest scores. Heats follow one another until someone reaches the number of points you chose. Steer with the arrow keys or WASD. On a phone, swipe in the direction you want to go, or tap the left or right side of the arena to turn that way.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: 'A walled arena.', goal: { label: 'Play to', unit: 'points', values: [3, 5, 10], def: 5, min: 1, max: 50 } },
             { id: 'wrap', label: 'No walls', blurb: 'Leave by one edge and come back on the opposite one.', goal: { label: 'Play to', unit: 'points', values: [3, 5, 10], def: 5, min: 1, max: 50 },
               help: 'Everyone moves at once and never stops. You leave a trail behind you, and touching any trail (yours included) puts you out of the heat. There are no walls: leave by one edge and you come back on the opposite one. The last one still moving scores a point; heats follow one another until someone reaches the number of points you chose. Steer with the arrow keys or WASD. On a phone, swipe in the direction you want to go, or tap the left or right side of the arena to turn that way.' },
           ] },
  circuit: { label: 'Circuit', kind: 'circuit', max: 4, hue: 'var(--p1)', blurb: 'A real lap race: brake, turn in, or slide wide.',
           help: 'A top-down lap race on a closed track, everyone at once. Your car has real grip: go into a bend too fast and it slides wide onto the run-off, where you crawl, or into the barrier. Brake before the bend, turn in, and get back on the power on the way out. Pick a car on the grid: Agile turns best, Fast has the top speed but needs earlier braking. The boost bar fills while you drift on the road and while you sit close behind another car, which also gives you a tow. Laps only count if you go all the way round. Fastest total time wins; once the first car finishes the rest have 30 seconds. Keys: arrows or WASD to steer, drive and brake, Space or Shift for boost. On a phone use the buttons under the track.',
           modes: [{ id: 'harbour', label: 'Harbour', blurb: 'Flowing bends and one tight chicane.', goal: { label: 'Race', unit: 'laps', values: [2, 3, 5], def: 3, min: 1, max: 9 } },
                   { id: 'hairpins', label: 'Hairpins', blurb: 'Technical: braking decides it.', goal: { label: 'Race', unit: 'laps', values: [2, 3, 5], def: 3, min: 1, max: 9 } },
                   { id: 'speedway', label: 'Speedway', blurb: 'Fast and wide open: slipstream to pass.', goal: { label: 'Race', unit: 'laps', values: [3, 5, 8], def: 5, min: 1, max: 9 } }] },
  skyway: { label: 'Skyway', kind: 'obby', max: 4, hue: 'var(--p3)', blurb: 'A 3D obstacle course in the sky. Run, jump, stay on.',
           help: 'A 3D obstacle course raced by everyone at once: you see the other runners on the same course. Run and jump from platform to platform to the gold one at the end. Each stretch is a different problem: gaps, narrow beams, moving platforms and lifts, yellow tiles that drop away after you step on them, toadstools that bounce you, glowing pads that launch you across a wide gap, a carousel of turning platforms, hammers swinging over a bridge, sweeping red bars to jump, and red blocks that send you back. A dash (Shift, or the Dash button) gives a short burst along the ground or in mid-air, and is ready again after a moment and a half. Falling or touching red puts you back on the last firm platform you stood on. Where the course forks, the small stones straight ahead are quicker but drop away, and the islands round the side are safe. A brisk run earns up to three stars. Watch your shadow to judge a landing. In Adventure there is more to find: each gem takes half a second off your time, a feather lets you jump again in mid-air for ten seconds, and here and there a faint sparkle beside a checkpoint marks a bridge you can only see up close, leading to a portal that carries you past the next stretch. Fastest time wins; once the first runner finishes the rest have 30 seconds. Keys: WASD or arrows to run, Space to jump (a tap is a short hop, holding it a full jump), drag the mouse or use Q and E to turn the camera. On a phone drag on the left side to run, drag on the right to look, and tap Jump.',
           modes: [{ id: 'adventure', label: 'Adventure', blurb: 'Gems, a feather for mid-air jumps, hidden bridges and portals.' }, { id: 'classic', label: 'Classic', blurb: 'Eight stretches, a new course every time.' }, { id: 'sprint', label: 'Sprint', blurb: 'Five stretches.' }, { id: 'long', label: 'Marathon', blurb: 'Fourteen stretches.' }] },
  maths: { label: 'Maths sprint', kind: 'quiz', max: 4, hue: 'var(--p1)', blurb: 'One question for everyone. The first right answer scores.',
           help: 'Everybody gets the same question at the same moment. Work it out and enter the answer: it is always a whole number, sometimes a negative one. The first right answer takes the point. A wrong answer locks you out for a couple of seconds, so guessing does not pay. If nobody gets it in time the answer is shown and nobody scores. First to the target wins. Pick the level before you start, from primary-school arithmetic up to first-year university maths. On a computer you can type the digits and press Enter.',
           modes: [{ id: 'g45', label: 'Grades 4–5', blurb: 'Adding, taking away, times tables and sharing.', goal: { label: 'Play to', unit: 'points', values: [5, 10, 15], def: 5, min: 1, max: 50 } },
                   { id: 'g67', label: 'Grades 6–7', blurb: 'Negative numbers, percentages, fractions and first equations.', goal: { label: 'Play to', unit: 'points', values: [5, 10, 15], def: 5, min: 1, max: 50 } },
                   { id: 'g89', label: 'Grades 8–9', blurb: 'Equations, powers, roots and straight lines.', goal: { label: 'Play to', unit: 'points', values: [5, 10, 15], def: 5, min: 1, max: 50 } },
                   { id: 'high', label: 'High school', blurb: 'Logarithms, derivatives, sequences and counting.', goal: { label: 'Play to', unit: 'points', values: [5, 10, 15], def: 5, min: 1, max: 50 } },
                   { id: 'uni', label: 'University', blurb: 'Determinants, integrals, limits and modular arithmetic.', goal: { label: 'Play to', unit: 'points', values: [5, 10, 15], def: 5, min: 1, max: 50 } }] },
  race:  { label: 'Obstacle race', kind: 'race', max: 4, hue: 'var(--p2)', blurb: 'Jump, duck and throw traps on the way to the line.',
           help: 'Everyone runs the same course at the same time, and you see the others as faded runners on your own screen. Jump over hurdles and spikes, and duck under hanging barriers: hitting one slows you right down for a moment. Holding duck in the air brings you down faster. Hold Sprint to run faster while your energy lasts: a full bar is about two seconds, and it takes a while to come back. Collect ⚡ on the way (you can hold three) and throw one to drop a surprise obstacle in front of the runner just ahead of you, or the one right behind if you lead. In Wild run there is more on the course: a red spring throws you up onto a high road that runs over the obstacles and carries gems (each takes 0.3 seconds off your time), a golden ring in the air gives a burst of speed if you jump through it, and a blue bubble shields you from the next thing you hit. Fastest time wins; once the first runner finishes, the rest have 15 seconds. Keys: ↑, W or Space to jump, ↓ or S to duck, → or D to sprint, E to throw. On a phone use the buttons, or tap the right side of the course to jump and hold the left side to duck.',
           modes: [{ id: 'wild', label: 'Wild run', blurb: 'Springs up to a high road, speed rings, shields and gems.' }, { id: 'classic', label: 'Classic', blurb: 'About 40 seconds.' }, { id: 'sprint', label: 'Sprint', blurb: 'About 20 seconds.' }, { id: 'long', label: 'Marathon', blurb: 'About a minute, and it keeps getting faster.' }] },
};
const tries = game => GAMES[game].tries || MAX_TRIES;
const modeOf = (game, id) => (GAMES[game].modes || []).find(m => m.id === id) || (GAMES[game].modes || [])[0] || null;
const goalOk = (G, v) => Number.isInteger(v) && v >= G.min && v <= G.max;
const kindOf = (game, id) => (modeOf(game, id) || {}).kind || GAMES[game].kind;
const helpOf = (game, id) => (modeOf(game, id) || {}).help || GAMES[game].help;

const $ = id => document.getElementById(id);
const chars = s => [...s];
const disp = c => (c === '*' ? '×' : c === '/' ? '÷' : c);
const dispText = s => chars(s).map(disp).join('');
const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const countOf = (a, v) => a.filter(x => x === v).length;
const fill = (players, make) => Object.fromEntries(players.map(p => [p, make(p)]));

/* ---------- rules that need no state ---------- */
// Discs that a move on square i would turn over; empty if the move is not legal.
function revFlips(cells, i, p) {
  if (cells[i] !== -1) return [];
  const REV_N = Math.round(Math.sqrt(cells.length)), r0 = Math.floor(i / REV_N), c0 = i % REV_N, out = [];
  const on = (r, c) => r >= 0 && r < REV_N && c >= 0 && c < REV_N;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1], [0, -1], [-1, 0], [-1, -1], [-1, 1]]) {
    const run = [];
    let r = r0 + dr, c = c0 + dc;
    while (on(r, c) && cells[r * REV_N + c] !== -1 && cells[r * REV_N + c] !== p) { run.push(r * REV_N + c); r += dr; c += dc; }
    if (run.length && on(r, c) && cells[r * REV_N + c] === p) out.push(...run);
  }
  return out;
}
const revMoves = (cells, p) => cells.map((_, i) => i).filter(i => revFlips(cells, i, p).length);

// Dots and boxes with n boxes a side: h[r * n + c] is the line above box (r, c), v[r * (n + 1) + c] the line to its left.
function dotsBoxes(n, k, i) {                    // the one or two boxes a line borders
  const out = [];
  if (k === 'h') { const r = Math.floor(i / n), c = i % n; if (r > 0) out.push((r - 1) * n + c); if (r < n) out.push(r * n + c); }
  else { const r = Math.floor(i / (n + 1)), c = i % (n + 1); if (c > 0) out.push(r * n + c - 1); if (c < n) out.push(r * n + c); }
  return out;
}
function boxFull(t, b) {
  const n = t.n, r = Math.floor(b / n), c = b % n;
  return t.h[r * n + c] !== -1 && t.h[(r + 1) * n + c] !== -1 && t.v[r * (n + 1) + c] !== -1 && t.v[r * (n + 1) + c + 1] !== -1;
}
function shuffledPairs(count) {
  const a = Array.from({ length: count }, (_, i) => i >> 1);
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// A ship with on === false is still in the tray, not on the grid.
const shipCells = s => (s.on === false ? [] : Array.from({ length: s.len }, (_, k) => (s.h ? s.r * SEA_N + s.c + k : (s.r + k) * SEA_N + s.c)));
const fleetCells = ships => ships.flatMap(shipCells);
function shipFits(ships, skip, s) {
  if (s.r < 0 || s.c < 0 || (s.h ? s.c + s.len : s.c + 1) > SEA_N || (s.h ? s.r + 1 : s.r + s.len) > SEA_N) return false;
  const taken = new Set(ships.flatMap((o, k) => (k === skip ? [] : shipCells(o))));
  return shipCells({ ...s, on: true }).every(c => !taken.has(c));
}
function randomFleet() {
  const ships = [];
  for (const len of SHIPS) for (;;) {
    const h = rnd(2) === 0, s = { len, h, r: rnd(h ? SEA_N : SEA_N - len + 1), c: rnd(h ? SEA_N - len + 1 : SEA_N) };
    if (shipFits(ships, -1, s)) { ships.push(s); break; }
  }
  return ships;
}
function resolveShot(ships, shotSet, i) {
  const ship = ships.find(s => shipCells(s).includes(i));
  if (!ship) return { hit: false, sunk: null };
  const cells = shipCells(ship);
  return { hit: true, sunk: cells.every(c => shotSet.has(c)) ? cells : null };
}
const validCells = (a, min, max) => Array.isArray(a) && a.length >= min && a.length <= max
  && a.every(c => Number.isInteger(c) && c >= 0 && c < SEA_N * SEA_N) && new Set(a).size === a.length;

/* ---------- session state ---------- */
let code = null;        // room code from the URL hash
let myName = 'Player';
let me = null;          // my seat id
let isHost = false;
let S = null;           // { seats, game, r (the round), scores, rounds, history }
let mySecret = null;    // { turnId, text }: stays in this browser until the round ends
let fleet = null;       // { turnId, ships, sel }: stays in this browser during a battle
let undo = null;        // host only: { turnId, by: { seat: { snap, n } } }, the round as it was before each player's latest move
const UNDO_KINDS = ['board', 'nest', 'rev', 'dots', 'gridlock'];   // games with nothing hidden and no luck
let pairMem = { turnId: null, seen: new Map() };   // host only: the memory cards Milo has seen this round
let deck = null;        // host only: where the memory cards are; only turned-over cards are sent
let entry = [];         // characters typed for the current secret or guess
let chatLog = [];
let turnSeq = 0, nextSeat = 0, wordLen = 5;   // host only
let pending = {};       // host only: seat -> guess waiting to be marked by the secret's owner
let pendingShot = null; // host only: { p, i } waiting for the fleet's owner
let versionTold = false;
let waiting = false, waitTimer = 0;           // guest only: a request is on its way to the host
let soloMode = false, botTimer = 0;
let hands = null;       // host only: { turnId, hand, h: seat -> two cards, deck } for hold'em
let botMem = {};        // host only: ranks Milo has heard the other player ask for in Four of a Kind
let priv = null;        // { k, cards }: my own cards, the only ones this browser is sent

const seatOf = id => (S && S.seats.find(s => s.id === id)) || null;
const isOn = id => { const s = seatOf(id); return !!s && s.on; };
const inRound = id => !!(S && S.r && S.r.players.includes(id));
const nextP = (r, id) => r.players[(r.players.indexOf(id) + 1) % r.players.length];
const prevP = (r, id) => r.players[(r.players.indexOf(id) + r.players.length - 1) % r.players.length];
const awayIn = r => r.players.filter(p => !isOn(p));
const myFleet = () => (fleet && S && S.r && S.r.kind === 'sea' && fleet.turnId === S.r.turnId ? fleet : null);
const mySecretFor = r => (mySecret && mySecret.turnId === r.turnId ? mySecret.text : '');
// What each player has so far in reversi (discs), dots and boxes (boxes) or memory pairs (pairs).
const tally = (r, p) => (r.kind === 'rev' ? countOf(r.cells, p) : r.kind === 'dots' ? countOf(r.boxes, p) : countOf(r.owner, p) / 2);

function initState() {
  const scores = {}, rounds = {};
  for (const g in GAMES) { scores[g] = { w: {}, d: 0 }; rounds[g] = 0; }
  nextSeat = 0;
  S = { seats: [{ id: nextSeat++, name: myName, ch: myChar, on: true, c: 0 }], game: null, r: null, scores, rounds, history: [] };
  me = 0;
}

function freshRound(game, players, mode, goal) {
  const n = players.length, kind = kindOf(game, mode);
  const base = { game, mode, kind, players, turnId: ++turnSeq, turn: players[0], over: false, winners: [] };
  switch (kind) {
    case 'board': {
      const [cols, rows, need] = game === 'ttt' ? (mode === 'big' ? [5, 5, 4] : [3, 3, 3])
        : game === 'five' ? (mode === 'large' ? [23, 23, 5] : (modeOf(game, mode) || {}).open ? [GROW_START, GROW_START, 5] : [15, 15, 5])
        : mode === 'wide' ? [10, 8, 5] : n > 2 ? [9, 7, 4] : [7, 6, 4];
      const r = { ...base, cols, rows, need, gravity: game === 'four', cells: Array(cols * rows).fill(-1), line: [], last: -1 };
      if (mode === 'fade') r.queue = fill(players, () => []);     // each player's marks, oldest first
      if ((modeOf(game, mode) || {}).open) r.grow = true;
      if (mode === 'points') { r.pts = fill(players, () => 0); r.used = Array(cols * rows).fill(0); r.goal = goal; }
      return r;
    }
    case 'nest':
      return { ...base, cells: Array(81).fill(-1), won: Array(9).fill(-1), zone: -1, line: [], last: -1 };
    case 'rev': {
      const N = mode === 'small' ? 6 : 8, a = N / 2 - 1, b = N / 2, cells = Array(N * N).fill(-1);
      cells[a * N + a] = cells[b * N + b] = players[1]; cells[a * N + b] = cells[b * N + a] = players[0];
      return { ...base, n: N, cells, last: -1, flipped: [], passed: false };
    }
    case 'dots': {
      const N = mode === 'small' ? 4 : mode === 'large' ? 8 : n > 2 ? 6 : 5;
      return { ...base, n: N, h: Array(N * (N + 1)).fill(-1), v: Array(N * (N + 1)).fill(-1), boxes: Array(N * N).fill(-1), last: null };
    }
    case 'pairs': {
      const count = mode === 'small' ? 12 : mode === 'large' ? 30 : n > 2 ? 24 : 20;
      deck = { turnId: base.turnId, cards: shuffledPairs(count) };
      return { ...base, cols: count === 12 ? 4 : count === 20 ? 5 : 6, faces: Array(count).fill(-1), owner: Array(count).fill(-1), open: [], hold: false };
    }
    case 'dice':
      return { ...base, target: mode === 'sprint' ? 30 : mode === 'long' ? 100 : 50, score: fill(players, () => 0), pot: 0, die: 0, rolls: 0, note: null };
    case 'gridlock': {
      const N = mode === 'blitz' ? 5 : mode === 'wide' ? 9 : 7;
      const starts = [0, N * N - 1, N - 1, N * (N - 1)], cells = Array(N * N).fill(-1), pos = {};
      players.forEach((p, k) => { pos[p] = starts[k]; cells[starts[k]] = p; });
      return { ...base, n: N, cells, pos, out: fill(players, () => false), last: -1, moved: -1 };
    }
    case 'holdem': {
      const start = mode === 'turbo' ? 600 : mode === 'fixed' ? 1000 : 1500;
      const r = { ...base, stack: fill(players, () => start), every: mode === 'turbo' ? 3 : mode === 'fixed' ? 0 : 6, limit: mode === 'fixed' ? goal : 0, handNo: 0, lvl: 0, btn: players[n - 1] };
      dealPoker(r);
      return r;
    }
    case 'liars': {
      const r = { ...base, wild: mode === 'wild', chips: fill(players, () => 12), handNo: 0 };
      dealLiars(r, players[0]);
      return r;
    }
    case 'sets': {
      const d = shuffled(Array.from({ length: 52 }, (_, i) => i).filter(c => mode === 'full' || c % 13 >= 4));
      const r = { ...base, goal, pts: fill(players, () => 0), handNo: 1, hv: 0, ask: null, log: [], count: {}, stock: 0 };
      hands = { turnId: r.turnId, hand: 1, h: fill(players, () => d.splice(0, 5)), deck: d };
      botMem = {};
      for (const p of players) setsScore(r, p);
      setsSync(r);
      return r;
    }
    case 'trail':
      return { ...base, n: TR_N, wrap: mode === 'wrap', goal, pts: fill(players, () => 0), heat: 1, phase: 'count', alive: fill(players, p => isOn(p)), dead: {}, hw: null };
    case 'obby':
      return { ...base, seed: rnd(2 ** 31), n: mode === 'sprint' ? 5 : mode === 'long' ? 14 : mode === 'adventure' ? 10 : 8, adv: mode === 'adventure', phase: 'count', fin: {}, dl: false };
    case 'circuit':
      return { ...base, track: CT_TRACKS[mode] ? mode : 'harbour', laps: goal, phase: 'count', fin: {}, dl: false };
    case 'race':
      return { ...base, seed: rnd(2 ** 31), len: mode === 'sprint' ? 6000 : mode === 'long' ? 18000 : mode === 'wild' ? 12500 : 11000, wild: mode === 'wild', phase: 'count', fin: {}, dl: false };
    case 'lab': {
      labClear(); labHost = { turnId: base.turnId, secret: {}, timers: [] };
      return { ...base, moved: false, ...LAB[game].fresh({ players, mode, goal, n, rnd, shuffled, fill, secret: labHost.secret, solo: soloMode, bot: BOT_ID }) };
    }
    case 'quiz':
      return { ...base, turn: -1, level: mode, goal, pts: fill(players, () => 0), n: 0, q: null, last: null, miss: null };
    case 'guess':
      return { ...base, phase: 'setting', len: game === 'eq' ? EQ_LEN : game === 'code' ? 4 : game === 'duel' ? goal : wordLen, ready: fill(players, () => false), count: 0, said: null,
               boards: fill(players, () => (game === 'duel' ? { guesses: [], done: false, solved: false, secret: '', n: 0, found: Array(goal).fill(''), tried: Array(goal).fill('') } : { guesses: [], done: false, solved: false, secret: '' })), finished: [] };
    default:
      return { ...base, again: mode !== 'single', phase: 'placing', ready: fill(players, () => false), shots: fill(players, () => []), sunk: fill(players, () => []),
               last: null, fleets: fill(players, () => null) };
  }
}

// Starts a round. Without `keep`, the seats that play and the one that starts rotate from round to round.
function startRound(game, keep, mode, goal) {
  let players = keep;
  mode = (modeOf(game, mode) || {}).id || null;
  const G = (modeOf(game, mode) || {}).goal;
  goal = G ? (goalOk(G, goal) ? goal : G.def) : null;
  if (!players) {
    const on = S.seats.filter(s => s.on).map(s => s.id);
    if (on.length < 2) return false;
    const n = Math.min(GAMES[game].max, on.length), k = S.rounds[game]++;
    players = Array.from({ length: n }, (_, i) => on[(k + i) % on.length]);
  }
  S.game = game; pending = {}; pendingShot = null;
  S.r = freshRound(game, players.slice(), mode, goal);
  if (isLive(S.r)) hostLiveStart(S.r);
  if (S.r.kind === 'quiz') quizNext(S.r);
  if (S.r.kind === 'lab' && LAB[game].begin) LAB[game].begin(S.r, labApi(S.r));
  return true;
}

// Ends the round. Everyone tied, or nobody winning, is a draw; otherwise each winner scores.
function finish(winners) {
  const r = S.r, draw = !winners.length || (winners.length === r.players.length && r.players.length > 1);
  r.over = true;
  r.winners = draw ? [] : winners.slice();
  const sc = S.scores[r.game];
  if (draw) sc.d++; else for (const w of r.winners) sc.w[w] = (sc.w[w] || 0) + 1;
  S.history.push({ game: r.game, w: r.winners.map(id => ({ id, name: seatOf(id) ? seatOf(id).name : 'Player' })) });
  if (S.history.length > HISTORY_KEEP) S.history.shift();
}
const finishByTally = r => { const top = Math.max(...r.players.map(p => tally(r, p))); finish(r.players.filter(p => tally(r, p) === top)); };

/* ---------- games in test: each lives in a file of its own (lab-*.js) and plugs in here ---------- */
const LAB = {};
let labHost = null, labMine = null;      // host: what only the host may know about the round. Every browser: its own private part of it.
function labClear() { if (labHost) for (const t of labHost.timers) clearTimeout(t); labHost = null; }
function labApi(r) {
  if (!labHost || labHost.turnId !== r.turnId) { labClear(); labHost = { turnId: r.turnId, secret: {}, timers: [] }; }
  const H = labHost;
  return { secret: H.secret, rnd, shuffled, fill, bot: BOT_ID, solo: soloMode, next: p => nextP(r, p === undefined ? r.turn : p),
           finish: w => { finish(w); },
           after(ms, fn) { H.timers.push(setTimeout(() => { if (S && S.r === r && labHost === H && !r.over) { try { fn(labApi(r)); } catch (e) { console.error(e); } push(); } }, ms)); } };
}
const labActive = (r, p) => { const d = LAB[r.game]; return !!d && !r.over && r.players.includes(p) && (d.active ? !!d.active(r, p) : r.turn === p); };
function hostLab(sid, d) {
  const r = S.r, def = r && LAB[r.game];
  if (!def || r.kind !== 'lab' || r.over || !d || typeof d !== 'object' || !labActive(r, sid)) return;
  const snap = def.back ? JSON.stringify(r) : null;
  try { if (def.move(r, sid, d, labApi(r)) === false) return; } catch (e) { console.error(e); return; }
  r.moved = true;
  if (def.back) {                                 // as in the board games: a move can be taken back, with whatever was played after it
    if (snap && !r.noBack) { if (!undo || undo.turnId !== r.turnId) undo = { turnId: r.turnId, by: {}, n: 0 }; if (r.over) undo.by = {}; undo.by[sid] = { snap, n: ++undo.n }; r.undo = Object.keys(undo.by).map(Number); }
    else { undo = null; r.undo = []; }
  }
  push();
}
function labPrivFor(sid) {
  const r = S && S.r, def = r && LAB[r.game];
  if (!def || !def.priv || !labHost || labHost.turnId !== r.turnId || !r.players.includes(sid)) return null;
  try { return def.priv(r, sid, labHost.secret) || null; } catch (e) { return null; }
}

/* ---------- host: Maths sprint. The answer never leaves the host until the question is over. ---------- */
const QUIZ_SECS = { g45: 20, g67: 25, g89: 30, high: 40, uni: 45 }, QUIZ_BOT = { g45: [3500, 7000], g67: [5000, 9500], g89: [7000, 12500], high: [9000, 16000], uni: [10000, 18000] };
let quiz = null, quizT = 0, quizBotT = 0;
function quizNext(r) {
  clearTimeout(quizT); clearTimeout(quizBotT);
  const q = mathsQ(r.level, Math.random);
  r.n++; r.q = { text: q.q, n: r.n, secs: QUIZ_SECS[r.level] || 30 }; r.miss = null;
  quiz = { turnId: r.turnId, n: r.n, a: q.a, lock: {} };
  quizT = setTimeout(() => quizEnd(r, null), r.q.secs * 1000);
  if (soloMode && r.players.includes(BOT_ID)) {
    const [lo, hi] = QUIZ_BOT[r.level] || QUIZ_BOT.g67, n = r.n;
    const go = wait => { quizBotT = setTimeout(() => {
      if (!S || S.r !== r || r.over || !r.q || r.n !== n) return;
      if (Math.random() < 0.82) quizEnd(r, BOT_ID);
      else { r.miss = { by: BOT_ID, n, k: (r.miss ? r.miss.k : 0) + 1 }; push(); go(3000 + Math.random() * 3000); }
    }, wait); };
    go(lo + Math.random() * (hi - lo));
  }
}
function quizEnd(r, sid) {                         // answered by `sid`, or nobody in time
  if (!S || S.r !== r || r.over || !r.q || !quiz || quiz.n !== r.n) return;
  clearTimeout(quizT); clearTimeout(quizBotT);
  r.last = { by: sid, a: quiz.a, text: r.q.text, n: r.n };
  r.q = null; r.miss = null;
  if (sid !== null) { r.pts[sid]++; if (r.pts[sid] >= r.goal) { finish([sid]); push(); return; } }
  push();
  quizT = setTimeout(() => { if (S && S.r === r && !r.over) { quizNext(r); push(); } }, 2400);
}
function hostQuiz(sid, d) {
  const r = S.r;
  if (!r || r.kind !== 'quiz' || r.over || !r.players.includes(sid)) return;
  if (!r.q || d.n !== r.n || !quiz || quiz.n !== r.n || (quiz.lock[sid] || 0) > Date.now()) return push();
  if (Number(d.v) === quiz.a) return quizEnd(r, sid);
  quiz.lock[sid] = Date.now() + 2500;
  r.miss = { by: sid, n: r.n, k: (r.miss ? r.miss.k : 0) + 1 };
  push();
}

/* ---------- host: the referee ---------- */
function push() {
  if (S.r && S.r.kind === 'lab' && !S.r.over && (!labHost || labHost.turnId !== S.r.turnId)) startRound(S.r.game, S.r.players, S.r.mode, S.r.goal);   // the host came back without the round's hidden part: deal it again
  if (!S.r || S.r.kind !== 'lab') labClear();
  labMine = labPrivFor(me);
  if (S.r && S.r.kind === 'quiz' && !S.r.over && (!quiz || quiz.turnId !== S.r.turnId)) { S.r.n = Math.max(0, S.r.n - (S.r.q ? 1 : 0)); quizNext(S.r); }   // the host came back without the answer: ask a new one
  priv = privFor(me);
  render();
  for (const [sid] of conns) sendTo(sid, { t: 'state', v: VERSION, s: S, you: sid, mine: privFor(sid), lab: labPrivFor(sid) });
  maybeBot();
}

/* Hold'em. The host deals and referees; each browser is only ever sent its own two cards. */
const handKey = r => `${r.turnId}:${r.handNo}:${r.hv || 0}`;
const CARD_KINDS = ['holdem', 'liars', 'sets'];
const shuffled = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const myCards = r => (priv && priv.k === handKey(r) && Array.isArray(priv.cards) ? priv.cards : null);
function privFor(sid) {
  const r = S && S.r;
  return r && CARD_KINDS.includes(r.kind) && hands && hands.turnId === r.turnId && hands.hand === r.handNo && hands.h[sid] ? { k: handKey(r), cards: hands.h[sid] } : null;
}
const ringAfter = (r, p) => { const a = r.players, i = a.indexOf(p); return a.slice(i + 1).concat(a.slice(0, i + 1)); };
const pokerLive = r => r.in.filter(p => !r.folded[p]);
// A raise only makes sense if you have chips beyond the call and someone is left who can answer it.
const pokerCanRaise = (r, p) => r.stack[p] > r.cur - r.bet[p] && pokerLive(r).some(q => q !== p && !r.allin[q]);
function pokerPay(r, p, n) {
  n = Math.min(n, r.stack[p]);
  r.stack[p] -= n; r.bet[p] += n; r.put[p] += n; r.pot += n;
  if (r.stack[p] === 0) r.allin[p] = true;
  return n;
}
function dealPoker(r) {
  const d = Array.from({ length: 52 }, (_, i) => i), alive = r.players.filter(p => r.stack[p] > 0), no = () => fill(r.players, () => false), zero = () => fill(r.players, () => 0);
  for (let i = d.length - 1; i > 0; i--) { const j = rnd(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  r.handNo++;
  if (r.every) r.lvl = Math.min(BLINDS.length - 1, Math.floor((r.handNo - 1) / r.every));
  [r.sb, r.bb] = BLINDS[r.lvl];
  const after = p => ringAfter(r, p).find(q => alive.includes(q));
  r.btn = after(r.btn);
  r.in = alive; r.board = []; r.street = 0; r.pot = 0; r.res = null; r.phase = 'bet'; r.log = [];
  r.bet = zero(); r.put = zero(); r.allin = no(); r.acted = no(); r.folded = fill(r.players, p => !alive.includes(p));
  hands = { turnId: r.turnId, hand: r.handNo, h: fill(alive, () => d.splice(0, 2)), deck: d };
  const sbP = alive.length === 2 ? r.btn : after(r.btn), bbP = after(sbP);
  r.log.push({ p: sbP, a: 'sb', n: pokerPay(r, sbP, r.sb), st: 0 }, { p: bbP, a: 'bb', n: pokerPay(r, bbP, r.bb), st: 0 });
  r.sbP = sbP; r.bbP = bbP; r.cur = r.bb; r.minRaise = r.bb;
  pokerAdvance(r, bbP);
}
// After seat p has acted: who is next, or the next street, or the showdown.
function pokerAdvance(r, p) {
  const live = pokerLive(r);
  if (live.length === 1) {                       // everyone else folded: no cards are shown
    const w = live[0], wins = fill(r.players, () => 0);
    wins[w] = r.pot; r.stack[w] += r.pot;
    r.res = { shown: null, names: {}, kinds: {}, net: fill(r.players, q => wins[q] - r.put[q]) };
    return pokerHandOver(r);
  }
  for (;;) {
    const can = live.filter(q => !r.allin[q]), due = q => !(r.bet[q] === r.cur && (r.acted[q] || can.length === 1));
    const next = ringAfter(r, p).find(q => can.includes(q) && due(q));
    if (next !== undefined) { r.turn = next; return; }
    if (can.length <= 1 || r.street === 3) return pokerShowdown(r);   // nobody left to bet against: run the board out
    r.street++;
    for (let k = r.street === 1 ? 3 : 1; k > 0; k--) r.board.push(hands.deck.pop());
    for (const q of r.players) { r.bet[q] = 0; r.acted[q] = false; }
    r.cur = 0; r.minRaise = r.bb; p = r.btn;
  }
}
function pokerShowdown(r) {
  while (r.board.length < 5) r.board.push(hands.deck.pop());
  const live = pokerLive(r), ev = fill(live, p => evalHand(hands.h[p].concat(r.board))), wins = fill(r.players, () => 0), order = ringAfter(r, r.btn);
  let prev = 0;                                  // one pot for every level of chips put in; only those who matched a level can win it
  for (const lv of [...new Set(r.in.map(p => r.put[p]).filter(x => x > 0))].sort((a, b) => a - b)) {
    const amt = r.in.reduce((sum, p) => sum + Math.max(0, Math.min(r.put[p], lv) - prev), 0);
    let elig = live.filter(p => r.put[p] >= lv);
    if (!elig.length) elig = live;
    const best = Math.max(...elig.map(p => ev[p].v)), w = order.filter(p => elig.includes(p) && ev[p].v === best);
    w.forEach((p, k) => { wins[p] += Math.floor(amt / w.length) + (k < amt % w.length ? 1 : 0); });
    prev = lv;
  }
  for (const p of r.players) r.stack[p] += wins[p];
  r.res = { shown: fill(live, p => hands.h[p].slice()), names: fill(live, p => ev[p].name), kinds: fill(live, p => ev[p].kind), net: fill(r.players, p => wins[p] - r.put[p]) };
  pokerHandOver(r);
}
function pokerHandOver(r) {
  r.phase = 'show'; r.turn = -1;
  const alive = r.players.filter(p => r.stack[p] > 0);
  if (alive.length === 1) finish(alive);
  else if (r.limit && r.handNo >= r.limit) { const top = Math.max(...r.players.map(p => r.stack[p])); finish(r.players.filter(p => r.stack[p] === top)); }
}
function hostPoker(sid, d) {
  const r = S.r;
  if (r.over || awayIn(r).length || !r.players.includes(sid) || !hands || hands.turnId !== r.turnId) return;
  if (r.phase === 'show') { if (d.a !== 'deal') return; dealPoker(r); return push(); }
  if (sid !== r.turn) return;
  const toCall = r.cur - r.bet[sid], e = { p: sid, a: d.a, st: r.street };
  if (d.a === 'fold') r.folded[sid] = true;
  else if (d.a === 'check') { if (toCall > 0) return; }
  else if (d.a === 'call') { if (toCall <= 0) return; e.n = pokerPay(r, sid, toCall); }
  else if (d.a === 'raise') {
    const n = d.n, max = r.bet[sid] + r.stack[sid];
    if (!Number.isInteger(n) || n > max || n <= r.cur || !pokerCanRaise(r, sid) || (n - r.cur < r.minRaise && n !== max)) return;
    if (!r.cur) e.a = 'bet';
    pokerPay(r, sid, n - r.bet[sid]);
    r.minRaise = Math.max(r.minRaise, n - r.cur); r.cur = n; e.n = n;
    for (const q of r.players) r.acted[q] = false;
  } else return;
  if (r.allin[sid]) e.all = true;
  r.acted[sid] = true; r.log.push(e);
  pokerAdvance(r, sid);
  push();
}
// Milo's read of a hand: deal the unseen cards many times and count how often these two win.
function pokerEquity(mine, board, opps, n = 300) {
  const rest = [], need = 5 - board.length + 2 * opps;
  for (let c = 0; c < 52; c++) if (!mine.includes(c) && !board.includes(c)) rest.push(c);
  let score = 0;
  for (let t = 0; t < n; t++) {
    for (let i = 0; i < need; i++) { const j = i + Math.floor(Math.random() * (rest.length - i)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    let off = 5 - board.length, best = 0;
    const full = board.concat(rest.slice(0, off)), my = evalHand(mine.concat(full)).v;
    for (let o = 0; o < opps; o++, off += 2) best = Math.max(best, evalHand(rest.slice(off, off + 2).concat(full)).v);
    score += my > best ? 1 : my === best ? .5 : 0;
  }
  return score / n;
}

/* Liar's Count: bids on how many cards of a rank all the hands hold together. */
const liarsHit = (r, c, k) => c % 13 === k || (r.wild && c % 13 === 0);
const liarsOk = (r, n, k) => Number.isInteger(n) && Number.isInteger(k) && n >= 1 && n <= r.cards && k >= (r.wild ? 1 : 0) && k <= 12 && (!r.bid || n > r.bid.n || (n === r.bid.n && k > r.bid.k));
function dealLiars(r, first) {
  const alive = r.players.filter(p => r.chips[p] > 0), d = shuffled(Array.from({ length: 52 }, (_, i) => i));
  r.handNo++; r.in = alive; r.cards = alive.length * 5; r.bid = null; r.pot = 0; r.res = null; r.phase = 'bid'; r.log = [];
  r.passed = fill(r.players, () => false);
  hands = { turnId: r.turnId, hand: r.handNo, h: fill(alive, () => d.splice(0, 5)), deck: d };
  r.turn = alive.includes(first) ? first : ringAfter(r, first).find(p => alive.includes(p));
}
function liarsEnd(r, res, next) {
  r.res = res; r.phase = 'show'; r.next = next; r.turn = -1;
  const alive = r.players.filter(p => r.chips[p] > 0);
  if (alive.length === 1) finish(alive);
}
function hostLiars(sid, d) {
  const r = S.r;
  if (r.over || awayIn(r).length || !r.players.includes(sid) || !hands || hands.turnId !== r.turnId) return;
  if (r.phase === 'show') { if (d.a !== 'deal') return; dealLiars(r, r.next); return push(); }
  if (sid !== r.turn) return;
  const b = r.bid, after = () => ringAfter(r, sid).find(p => r.in.includes(p));
  if (d.a === 'bid') {
    if (!liarsOk(r, d.n, d.k)) return;
    r.bid = { p: sid, n: d.n, k: d.k }; r.passed = fill(r.players, () => false);
    r.log.push({ p: sid, a: 'bid', n: d.n, k: d.k }); r.turn = after();
  } else if (d.a === 'call' && b) {
    const count = r.in.reduce((sum, p) => sum + hands.h[p].filter(c => liarsHit(r, c, b.k)).length, 0), ok = count >= b.n;
    const winner = ok ? b.p : sid, loser = ok ? sid : b.p, pay = Math.min(b.n, r.chips[loser]), pot = r.pot;
    r.chips[loser] -= pay; r.chips[winner] += pay + pot; r.pot = 0;
    r.log.push({ p: sid, a: 'call' });
    liarsEnd(r, { shown: fill(r.in, p => hands.h[p].slice()), count, ok, caller: sid, winner, loser, pay, pot }, loser);
  } else if (d.a === 'pass' && b && r.chips[sid] > 1) {
    r.chips[sid]--; r.pot++; r.passed[sid] = true; r.log.push({ p: sid, a: 'pass' });
    if (r.in.every(p => p === b.p || r.passed[p])) { const pot = r.pot; r.chips[b.p] += pot; r.pot = 0; liarsEnd(r, { shown: null, winner: b.p, pot }, after()); }
    else r.turn = after();
  } else return;
  push();
}
// How likely a bid is, seen from one hand: the other cards in play are a random draw from the rest of the deck.
const choose = (n, k) => { if (k < 0 || k > n) return 0; let x = 1; for (let i = 1; i <= k; i++) x = x * (n - k + i) / i; return x; };
function liarsP(r, mine, n, k) {
  const have = mine.filter(c => liarsHit(r, c, k)).length, need = n - have;
  if (need <= 0) return 1;
  const K = (r.wild ? 8 : 4) - have, N = 52 - mine.length, U = r.cards - mine.length;
  let p = 0;
  for (let x = need; x <= Math.min(K, U); x++) p += choose(K, x) * choose(N - K, U - x);
  return p / choose(N, U);
}

/* Four of a Kind: question a player about a rank in three steps; everyone hears the answers. */
function setsDraw(r, p) {
  if (!hands.deck.length) return;
  hands.h[p].push(hands.deck.pop()); r.log.push({ p, q: 'draw' });
  setsScore(r, p);
}
function setsScore(r, p) {                       // four of a rank: a point, and the cards go back into the stock
  for (let k = 0; k < 13; k++) {
    const four = hands.h[p].filter(c => c % 13 === k);
    if (four.length < 4) continue;
    hands.h[p] = hands.h[p].filter(c => c % 13 !== k);
    hands.deck.push(...four); shuffled(hands.deck);
    r.pts[p]++; r.log.push({ p, q: 'set', k }); delete botMem[k];
  }
}
function setsSync(r) {
  r.count = fill(r.players, p => hands.h[p].length); r.stock = hands.deck.length; r.hv++;
  if (r.log.length > 40) r.log.splice(0, r.log.length - 40);
  const w = r.players.filter(p => r.pts[p] >= r.goal);
  if (w.length && !r.over) finish(w);
}
const setsFoes = (r, p) => r.players.filter(q => q !== p && hands.h[q].length > 0);
function setsNext(r, from) {                     // the turn goes to the next player who has cards and someone to ask
  let p = from;
  r.ask = null;
  for (let i = 0; i < r.players.length; i++) {
    p = nextP(r, p);
    if (!hands.h[p].length) setsDraw(r, p);
    if (hands.h[p].length && setsFoes(r, p).length) { r.turn = p; return; }
  }
  const top = Math.max(...r.players.map(q => r.pts[q]));
  finish(r.players.filter(q => r.pts[q] === top));
}
function hostSets(sid, d) {
  const r = S.r;
  if (r.over || awayIn(r).length || sid !== r.turn || !hands || hands.turnId !== r.turnId) return;
  const mine = hands.h[sid], a = r.ask, fail = () => { setsDraw(r, sid); setsNext(r, sid); };
  if (d.a === 'ask' && !a) {
    const k = d.k, to = d.to;
    if (!Number.isInteger(k) || !mine.some(c => c % 13 === k) || !setsFoes(r, sid).includes(to)) return;
    const yes = hands.h[to].some(c => c % 13 === k);
    if (sid !== BOT_ID) botMem[k] = true;
    r.log.push({ p: sid, q: 'any', to, k, yes });
    if (yes) r.ask = { to, k, stage: 2 }; else fail();
  } else if (d.a === 'num' && a && a.stage === 2) {
    const have = hands.h[a.to].filter(c => c % 13 === a.k), own = mine.filter(c => c % 13 === a.k).length;
    if (!Number.isInteger(d.n) || d.n < 1 || d.n > 4 - own) return;
    const yes = d.n === have.length;
    r.log.push({ p: sid, q: 'num', to: a.to, k: a.k, n: d.n, yes });
    if (!yes) fail(); else r.ask = { to: a.to, k: a.k, stage: 3, n: d.n };
  } else if (d.a === 'suits' && a && a.stage === 3) {
    const sv = d.s;
    if (!Array.isArray(sv) || sv.length !== a.n || new Set(sv).size !== a.n || !sv.every(x => [0, 1, 2, 3].includes(x) && !mine.includes(x * 13 + a.k))) return;
    const yes = sv.every(x => hands.h[a.to].includes(x * 13 + a.k));
    r.log.push({ p: sid, q: 'suits', to: a.to, k: a.k, s: sv.slice().sort(), yes });
    if (!yes) fail();
    else {
      hands.h[a.to] = hands.h[a.to].filter(c => c % 13 !== a.k);
      mine.push(...sv.map(x => x * 13 + a.k));
      delete botMem[a.k]; r.ask = null;
      setsScore(r, sid);
      if (!hands.h[sid].length) setsDraw(r, sid);
      if (!hands.h[sid].length || !setsFoes(r, sid).length) setsNext(r, sid);
    }
  } else return;
  setsSync(r);
  push();
}
const botDue = r => r.kind === 'lab' ? !!LAB[r.game].bot && labActive(r, BOT_ID) : !isLive(r) && r.kind !== 'quiz' && r.turn === BOT_ID && (r.kind === 'holdem' ? r.phase === 'bet' : r.kind === 'liars' ? r.phase === 'bid' : true);

// Milo on a board of lines (noughts and crosses, five in a row): every free square near the play is valued by the lines it
// would make for Milo and the lines it would spoil for the others; the best one is played. No reading ahead, but no stray marks.
function lineMove(r) {
  const n = r.cols, rows = r.rows, need = r.need, cells = r.cells, foes = r.players.filter(p => p !== BOT_ID);
  if (!r.gravity && !r.queue && cells.length <= 9 && foes.length === 1) {     // a 3 by 3 board is small enough to read to the end: Milo never loses it
    const a = cells.slice(), foe = foes[0];
    const look = (p, at, depth) => {
      if (at >= 0 && findLine(a, n, rows, need, at)) return p === BOT_ID ? depth - 20 : 20 - depth;   // the player who just moved (not p) made a line
      const free = []; a.forEach((c, i) => { if (c === -1) free.push(i); });
      if (!free.length) return 0;
      let best = p === BOT_ID ? -99 : 99;
      for (const i of free) { a[i] = p; const v = look(p === BOT_ID ? foe : BOT_ID, i, depth + 1); a[i] = -1; best = p === BOT_ID ? Math.max(best, v) : Math.min(best, v); }
      return best;
    };
    let pickAt = -1, top = -99;
    a.forEach((c, i) => { if (c !== -1) return; a[i] = BOT_ID; const v = look(foe, i, 1) + Math.random() * 0.5; a[i] = -1; if (v > top) { top = v; pickAt = i; } });
    if (pickAt >= 0) return pickAt;
  }
  const lands = x => { for (let y = rows - 1; y >= 0; y--) if (cells[y * n + x] === -1) return y; return -1; };   // where a dropped disc comes to rest
  if (cells.every(c => c === -1)) return (r.gravity ? rows - 1 : Math.floor(rows / 2)) * n + Math.floor(n / 2);
  const raw = (x, y) => x < 0 || y < 0 || x >= n || y >= rows ? -2 : cells[y * n + x], used = r.used;
  const at = (x, y, k) => x < 0 || y < 0 || x >= n || y >= rows ? -2 : used && cells[y * n + x] >= 0 && used[y * n + x] & 1 << k ? -2 : cells[y * n + x];   // keep going: a mark already counted along this direction cannot count that way again
  const worth = (x, y, p) => {
    let sum = 0, fours = 0, threes = 0;
    for (const [d, [dx, dy]] of [[1, 0], [0, 1], [1, 1], [1, -1]].entries()) {
      let len = 1, open = 0, room = 1;
      for (const s of [1, -1]) {
        let k = 1;
        while (at(x + s * k * dx, y + s * k * dy, d) === p) { len++; k++; }
        if (at(x + s * k * dx, y + s * k * dy, d) === -1) open++;
        while (room < need && (c => c === -1 || c === p)(at(x + s * k * dx, y + s * k * dy, d))) { room++; k++; }
      }
      room += len - 1;
      if (len >= need) { sum += 1e7; continue; }
      if (room < need) continue;                                  // this line can never be finished
      const gap = need - len;
      if (gap === 1) fours++; else if (gap === 2 && open === 2) threes++;
      sum += gap === 1 ? (open === 2 ? 2e5 : 2e4) : gap === 2 ? (open === 2 ? 6e3 : 500) : gap === 3 ? (open === 2 ? 200 : 20) : open;
    }
    if (need >= 4) sum += fours >= 2 || (fours && threes) ? 1.5e5 : threes >= 2 ? 3e4 : 0;   // two threats at once cannot both be answered
    return sum;
  };
  let best = -1, top = -1;
  for (let y = 0; y < rows; y++) for (let x = 0; x < n; x++) {
    if (cells[y * n + x] !== -1 || (r.gravity && lands(x) !== y)) continue;
    let near = !!r.gravity;
    for (let j = -2; j <= 2 && !near; j++) for (let i = -2; i <= 2; i++) if (raw(x + i, y + j) >= 0) { near = true; break; }
    if (!near) continue;
    let v = worth(x, y, BOT_ID) * 1.1 + Math.max(...foes.map(p => worth(x, y, p))) + Math.random() * 4;
    if (r.gravity) { v += 3 - Math.abs(x - (n - 1) / 2); if (y > 0 && v < 1e6 && foes.some(p => worth(x, y - 1, p) >= 1e7)) v -= 5e4; }   // the middle is worth more; never hand over the square above
    if (v > top) { top = v; best = y * n + x; }
  }
  if (!r.gravity && need >= 4 && foes.length === 1 && best >= 0) {     // read ahead: my move, their answer, mine, theirs, keeping only the strongest few moves at each step
    const foe = foes[0];
    const rank = (p, q) => { const a = []; for (let y = 0; y < rows; y++) for (let x = 0; x < n; x++) { if (cells[y * n + x] !== -1) continue; let near = false; for (let j = -2; j <= 2 && !near; j++) for (let i = -2; i <= 2; i++) if (raw(x + i, y + j) >= 0) { near = true; break; } if (!near) continue; const m = worth(x, y, p), o = worth(x, y, q); a.push({ i: y * n + x, m, o, v: m * 1.1 + o }); } return a.sort((a, b) => b.v - a.v); };
    const look = (p, q, depth) => {            // the value of the position for p, who is about to move
      const all = rank(p, q);
      if (!all.length) return 0;
      let mine = 0, theirs = 0, fives = 0;
      for (const c of all) { if (c.m > mine) mine = c.m; if (c.o > theirs) theirs = c.o; if (c.o >= 1e7) fives++; }
      if (mine >= 1e7) return 1e8 + depth;                         // p makes five now
      if (fives >= 2) return -9e7 - depth;                         // q has two ways to five: only one can be stopped
      if (!depth) return fives ? -4e4 + mine - theirs % 1e7 : mine >= 1.5e5 ? 5e6 : theirs >= 1.5e5 ? -1e5 + mine : mine * 1.2 - theirs;
      const moves = fives ? all.filter(c => c.o >= 1e7) : all.slice(0, depth >= 3 ? 6 : 4);
      let top = -Infinity;
      for (const c of moves) { cells[c.i] = p; const v = -look(q, p, depth - 1); cells[c.i] = -1; if (v > top) top = v; if (top >= 1e8) break; }
      return top;
    };
    const first = rank(BOT_ID, foe);
    if (first[0].m >= 1e7) return first[0].i;
    const must = first.filter(c => c.o >= 1e7), tries = must.length ? must : first.slice(0, 8);
    let pick = tries[0].i, high = -Infinity;
    for (const c of tries) { cells[c.i] = BOT_ID; const v = -look(foe, BOT_ID, 3) + c.v * 0.02 + Math.random() * 2; cells[c.i] = -1; if (v > high) { high = v; pick = c.i; } }
    return pick;
  }
  return best >= 0 ? best : cells.indexOf(-1);
}
function botAction(r) {
  const pick = a => a.length ? a[rnd(a.length)] : null;
  switch (r.kind) {
    case 'board': {
      return { i: r.gravity ? lineMove(r) % r.cols : lineMove(r) };   // a disc is dropped by naming its column
    }
    case 'nest': {
      const free = r.cells.map((c, i) => c === -1 && r.won[Math.floor(i / 9)] === -1 && (r.zone === -1 || r.zone === Math.floor(i / 9)) ? i : -1).filter(i => i >= 0);
      return { i: pick(free) };
    }
    case 'rev': {                               // most discs turned, with corners prized and the squares that give a corner away avoided
      const N = Math.round(Math.sqrt(r.cells.length)), L = N - 1, edge = v => v === 0 || v === L;
      let best = null, top = -1e9;
      for (const i of revMoves(r.cells, BOT_ID)) {
        const y = Math.floor(i / N), x = i % N, cx = x < N / 2 ? 0 : L, cy = y < N / 2 ? 0 : L, nearCorner = Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1;
        let v = revFlips(r.cells, i, BOT_ID).length + Math.random();
        if (edge(x) && edge(y)) v += 40; else if (nearCorner && r.cells[cy * N + cx] === -1) v -= x !== cx && y !== cy ? 18 : 8; else if (edge(x) || edge(y)) v += 4;
        if (v > top) { top = v; best = i; }
      }
      return { i: best };
    }
    case 'dots': {                              // close a box when one is on offer; otherwise never draw a box's third side if it can be helped
      const sides = b => { const n = r.n, y = Math.floor(b / n), x = b % n; return (r.h[y * n + x] !== -1) + (r.h[(y + 1) * n + x] !== -1) + (r.v[y * (n + 1) + x] !== -1) + (r.v[y * (n + 1) + x + 1] !== -1); };
      const take = [], safe = [], rest = [];
      for (const k of ['h', 'v']) r[k].forEach((o, i) => { if (o !== -1) return; const s = dotsBoxes(r.n, k, i).map(sides); (s.includes(3) ? take : s.includes(2) ? rest : safe).push({ i, k }); });
      return pick(take) || pick(safe) || pick(rest);
    }
    case 'pairs': {                             // Milo remembers most of the cards it has been shown, as a player would
      if (pairMem.turnId !== r.turnId) pairMem = { turnId: r.turnId, seen: new Map() };
      const down = r.faces.map((f, i) => f === -1 && r.owner[i] === -1 ? i : -1).filter(i => i >= 0), known = down.filter(i => pairMem.seen.has(i)), fresh = down.filter(i => !pairMem.seen.has(i));
      if (r.open.length === 1) { const f = r.faces[r.open[0]], twin = known.find(i => pairMem.seen.get(i) === f); return { i: twin !== undefined ? twin : pick(fresh.length ? fresh : down) }; }
      const pair = known.find(i => known.some(j => j !== i && pairMem.seen.get(j) === pairMem.seen.get(i)));
      return { i: pair !== undefined ? pair : pick(fresh.length ? fresh : down) };
    }
    case 'dice': return { a: r.pot === 0 || (r.pot < 12 && r.score[BOT_ID] + r.pot < r.target) ? 'roll' : 'bank' };
    case 'gridlock': {
      const at = r.pos[BOT_ID], y = Math.floor(at / r.n), x = at % r.n, free = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy, xx = x + dx;
        if ((dx || dy) && yy >= 0 && yy < r.n && xx >= 0 && xx < r.n && r.cells[yy * r.n + xx] === -1) free.push(yy * r.n + xx);
      }
      return { i: pick(free) };
    }
    case 'liars': {
      const mine = hands && hands.h[BOT_ID], b = r.bid;
      if (!mine) return null;
      const ranks = Array.from({ length: 13 }, (_, k) => k).filter(k => !(r.wild && k === 0)), P = (n, k) => liarsP(r, mine, n, k);
      if (!b) {                                  // open with the biggest bid that is still likely, now and then one more
        let best = null;
        for (const k of ranks) { let n = 1; while (n < r.cards && P(n + 1, k) >= .6) n++; if (!best || n > best.n || (n === best.n && rnd(2))) best = { n, k }; }
        if (rnd(100) < 15 && best.n < r.cards) best.n++;
        return { a: 'bid', n: best.n, k: best.k };
      }
      const p = P(b.n, b.k);
      let up = null;
      for (const k of ranks) { const n = k > b.k ? b.n : b.n + 1; if (n > r.cards) continue; const q = P(n, k); if (!up || q > up.q) up = { n, k, q }; }
      const raise = up && { a: 'bid', n: up.n, k: up.k };
      if (p < .3 || !up) return { a: 'call' };
      if (up.q >= .55) return raise;
      if (p < .45) return { a: 'call' };
      if (up.q >= .4 && rnd(2)) return raise;
      return r.chips[BOT_ID] > 1 ? { a: 'pass' } : { a: 'call' };
    }
    case 'sets': {
      const mine = hands && hands.h[BOT_ID], a = r.ask;
      if (!mine) return null;
      const cnt = k => mine.filter(c => c % 13 === k).length;
      if (!a) {                                  // ask for something the other player was heard asking for, else the rank Milo has most of
        const foes = setsFoes(r, BOT_ID), ks = [...new Set(mine.map(c => c % 13))], heard = ks.filter(k => botMem[k]);
        return { a: 'ask', to: pick(foes), k: heard.length ? pick(heard) : ks.sort((x, y) => cnt(y) - cnt(x))[0] };
      }
      if (a.stage === 2) { const max = 4 - cnt(a.k); return { a: 'num', n: max === 1 || rnd(100) < 55 ? 1 : 1 + rnd(max) }; }
      return { a: 'suits', s: shuffled([0, 1, 2, 3].filter(x => !mine.includes(x * 13 + a.k))).slice(0, a.n) };
    }
    case 'holdem': {
      const mine = hands && hands.h[BOT_ID];
      if (!mine) return null;
      const opps = pokerLive(r).length - 1, toCall = Math.min(r.cur - r.bet[BOT_ID], r.stack[BOT_ID]), max = r.bet[BOT_ID] + r.stack[BOT_ID], roll = rnd(100), may = pokerCanRaise(r, BOT_ID);
      let eq = pokerEquity(mine, r.board, opps);
      if (toCall > 0) eq -= .12 * Math.min(1, toCall / Math.max(1, r.pot - toCall));   // a big bet usually means a real hand
      const raise = f => ({ a: 'raise', n: Math.min(max, r.cur + Math.max(r.minRaise, Math.round((r.pot + toCall) * f / 5) * 5)) });
      if (toCall <= 0) return may && (eq > .68 ? roll < 80 : eq > .52 ? roll < 45 : roll < 14) ? raise(eq > .68 ? .7 : .5) : { a: 'check' };
      if (may && (eq > .8 ? roll < 70 : eq > .65 ? roll < 25 : eq < .3 && roll < 5)) return raise(eq > .8 ? 1 : .7);
      return eq > toCall / (r.pot + toCall) + .04 ? { a: 'call' } : { a: 'fold' };
    }
    default: return null;
  }
}

function maybeBot() {
  clearTimeout(botTimer);
  const r = S && S.r;
  if (!soloMode || !r || r.over || !botDue(r) || awayIn(r).length || !SOLO_GAMES.includes(r.game)) return;
  botTimer = setTimeout(() => {
    if (!S || S.r !== r || r.over || !botDue(r)) return;
    if (r.kind === 'lab') { let m = null; try { m = LAB[r.game].bot(r, labApi(r)); } catch (e) { console.error(e); } if (m) hostLab(BOT_ID, m); return; }
    const move = botAction(r);
    if (move && ((move.i !== null && move.i !== undefined) || move.a || move.c)) hostPlay(BOT_ID, move);
  }, r.kind === 'lab' ? LAB[r.game].botDelay || 900 : r.kind === 'dice' ? 550 : CARD_KINDS.includes(r.kind) ? 1200 : 700);
}

// Turn-based games: one move by seat `sid`.
// Open boards: when a mark lands near an edge, add room on every side so a line can always run on.
function growBoard(r, at) {
  const n = r.cols, row = Math.floor(at / n), col = at % n, pad = GROW_PAD;
  if (!r.grow || n >= GROW_MAX || (row >= pad && col >= pad && row < n - pad && col < n - pad)) return;
  const cols = n + 2 * pad, map = k => (Math.floor(k / n) + pad) * cols + k % n + pad, cells = Array(cols * cols).fill(-1);
  r.cells.forEach((c, k) => { if (c !== -1) cells[map(k)] = c; });
  if (r.used) { const used = Array(cols * cols).fill(0); r.used.forEach((u, k) => { if (u) used[map(k)] = u; }); r.used = used; }
  r.line = r.line.map(map); r.last = map(at);
  r.cells = cells; r.cols = r.rows = cols;
}

function hostPlay(sid, d) {
  const r = S.r;
  if (r && CARD_KINDS.includes(r.kind)) { if (d && typeof d === 'object') (r.kind === 'holdem' ? hostPoker : r.kind === 'liars' ? hostLiars : hostSets)(sid, d); return; }
  if (!r || r.over || r.turn !== sid || awayIn(r).length || r.kind === 'guess' || r.kind === 'sea' || isLive(r) || !d) return;
  const i = d.i, int = n => Number.isInteger(i) && i >= 0 && i < n, nxt = nextP(r, sid);
  const snap = UNDO_KINDS.includes(r.kind) ? JSON.stringify(r) : null;
  switch (r.kind) {
    case 'board': {
      if (!int(r.cells.length)) return;
      let at = i;
      if (r.gravity) {                           // the disc falls to the lowest free cell of its column
        at = -1;
        for (let row = r.rows - 1; row >= 0; row--) if (r.cells[row * r.cols + i % r.cols] === -1) { at = row * r.cols + i % r.cols; break; }
        if (at < 0) return;
      } else if (r.cells[at] !== -1) return;
      r.cells[at] = sid; r.last = at;
      if (r.queue) { const q = r.queue[sid]; q.push(at); if (q.length > 3) r.cells[q.shift()] = -1; }   // vanishing: the oldest mark goes
      if (r.pts) {                               // keep going: count every new line, end when the marks run out
        [[0, 1], [1, 0], [1, 1], [1, -1]].forEach(([dr, dc], k) => {
          const run = [at], r0 = Math.floor(at / r.cols), c0 = at % r.cols;
          for (const sg of [1, -1]) {
            let y = r0 + dr * sg, x = c0 + dc * sg;
            while (y >= 0 && y < r.rows && x >= 0 && x < r.cols && r.cells[y * r.cols + x] === sid && !(r.used[y * r.cols + x] & 1 << k)) { run.push(y * r.cols + x); y += dr * sg; x += dc * sg; }
          }
          if (run.length >= r.need) { r.pts[sid]++; for (const c of run) { r.used[c] |= 1 << k; if (!r.line.includes(c)) r.line.push(c); } }
        });
        if (r.pts[sid] >= r.goal || r.cells.every(c => c !== -1)) { const top = Math.max(...r.players.map(p => r.pts[p])); finish(top ? r.players.filter(p => r.pts[p] === top) : []); }
        else { r.turn = nxt; growBoard(r, at); }
        break;
      }
      const line = findLine(r.cells, r.cols, r.rows, r.need, at);
      if (line) { r.line = line; finish([sid]); }
      else if (r.cells.every(c => c !== -1)) finish([]);
      else {
        r.turn = nxt; growBoard(r, at);
      }
      break;
    }
    case 'nest': {                                // i = small board * 9 + square inside it
      if (!int(81) || r.cells[i] !== -1) return;
      const b = Math.floor(i / 9), c = i % 9;
      if (r.won[b] !== -1 || (r.zone !== -1 && r.zone !== b)) return;
      r.cells[i] = sid; r.last = i;
      const sub = r.cells.slice(b * 9, b * 9 + 9);
      if (findLine(sub, 3, 3, 3, c)) r.won[b] = sid; else if (sub.every(x => x !== -1)) r.won[b] = -2;   // -2: nobody's
      const line = r.won[b] === sid ? findLine(r.won, 3, 3, 3, b) : null;
      if (line) { r.line = line; r.zone = -1; finish([sid]); }
      else if (r.won.every(w => w !== -1)) { const top = Math.max(...r.players.map(p => countOf(r.won, p))); r.zone = -1; finish(r.players.filter(p => countOf(r.won, p) === top)); }
      else { r.zone = r.won[c] === -1 ? c : -1; r.turn = nxt; }
      break;
    }
    case 'rev': {
      if (!int(r.cells.length)) return;
      const flips = revFlips(r.cells, i, sid);
      if (!flips.length) return;
      r.cells[i] = sid;
      for (const f of flips) r.cells[f] = sid;
      r.last = i; r.flipped = flips; r.passed = false;
      if (revMoves(r.cells, nxt).length) r.turn = nxt;
      else if (revMoves(r.cells, sid).length) r.passed = true;   // the other player has no move: go again
      else finishByTally(r);
      break;
    }
    case 'dots': {
      const k = d.k === 'h' || d.k === 'v' ? d.k : null;
      if (!k || !int(r.h.length) || r[k][i] !== -1) return;
      r[k][i] = sid; r.last = { k, i };
      let got = 0;
      for (const b of dotsBoxes(r.n, k, i)) if (r.boxes[b] === -1 && boxFull(r, b)) { r.boxes[b] = sid; got++; }
      if (r.boxes.every(b => b !== -1)) finishByTally(r);
      else if (!got) r.turn = nxt;
      break;
    }
    case 'pairs': {
      if (!int(r.faces.length) || r.hold || r.faces[i] !== -1 || !deck || deck.turnId !== r.turnId) return;
      r.faces[i] = deck.cards[i]; r.open.push(i);
      if (pairMem.turnId !== r.turnId) pairMem = { turnId: r.turnId, seen: new Map() };
      if (Math.random() < 0.8) pairMem.seen.set(i, deck.cards[i]);      // one card in five slips Milo's mind
      if (r.open.length === 2) {
        const [a, b] = r.open;
        if (r.faces[a] === r.faces[b]) {
          r.owner[a] = r.owner[b] = sid; r.open = [];
          if (r.owner.every(o => o !== -1)) finishByTally(r);
        } else {                                 // show both for a moment, then turn them back
          r.hold = true;
          setTimeout(() => {
            if (S.r !== r || !r.hold) return;
            for (const c of r.open) r.faces[c] = -1;
            r.open = []; r.hold = false; r.turn = nxt;
            push();
          }, PAIRS_SHOW_MS);
        }
      }
      break;
    }
    case 'dice': {
      if (d.a === 'roll') {
        const die = 1 + rnd(6);
        r.die = die; r.rolls++;
        if (die === 1) { r.note = { by: sid, lost: r.pot }; r.pot = 0; r.turn = nxt; }
        else { r.pot += die; r.note = null; }
      } else if (d.a === 'bank' && r.pot > 0) {
        r.score[sid] += r.pot; r.note = { by: sid, banked: r.pot }; r.pot = 0;
        if (r.score[sid] >= r.target) finish([sid]); else r.turn = nxt;
      } else return;
      break;
    }
    case 'gridlock': {
      if (!int(r.cells.length) || r.cells[i] !== -1) return;
      const from = r.pos[sid], fr = Math.floor(from / r.n), fc = from % r.n, tr = Math.floor(i / r.n), tc = i % r.n;
      if (Math.max(Math.abs(tr - fr), Math.abs(tc - fc)) !== 1) return;
      r.cells[from] = -2; r.cells[i] = sid; r.pos[sid] = i; r.moved = from; r.last = i;
      const moves = p => {
        const at = r.pos[p], y = Math.floor(at / r.n), x = at % r.n;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const yy = y + dy, xx = x + dx;
          if (yy >= 0 && yy < r.n && xx >= 0 && xx < r.n && r.cells[yy * r.n + xx] === -1) return true;
        }
        return false;
      };
      const live = r.players.filter(p => moves(p));
      r.players.forEach(p => { r.out[p] = !live.includes(p); });
      if (live.length <= 1) finish(live.length ? live : [sid]);
      else {
        let at = r.players.indexOf(sid);
        do { at = (at + 1) % r.players.length; } while (!live.includes(r.players[at]));
        r.turn = r.players[at];
      }
      break;
    }
  }
  if (snap && !r.noBack) {                   // a move can be taken back even after the others have answered it, unless take-backs were switched off
    if (!undo || undo.turnId !== r.turnId) undo = { turnId: r.turnId, by: {}, n: 0 };
    if (r.over) undo.by = {};                // the move that ended the game: only its maker may take it back
    undo.by[sid] = { snap, n: ++undo.n }; r.undo = Object.keys(undo.by).map(Number);
  } else { undo = null; r.undo = []; }
  push();
}

/* guessing games: every player sets a secret, then guesses the secret of the next player in the ring */
function hostSetLen(len) {
  const r = S.r;
  if (!r || r.game !== 'word' || r.phase !== 'setting' || r.players.some(p => r.ready[p])) return;
  if (!Number.isInteger(len) || len < WORD_MIN || len > WORD_MAX) return;
  r.len = wordLen = len;
  push();
}
function hostSecretReady(sid, len) {
  const r = S.r;
  if (!r || r.kind !== 'guess' || r.phase !== 'setting' || !r.players.includes(sid) || r.ready[sid] || len !== r.len || awayIn(r).length) return;
  r.ready[sid] = true;
  if (r.players.every(p => r.ready[p])) {
    r.phase = 'countdown'; r.count = 3;
    const tick = () => {
      if (S.r !== r || r.phase !== 'countdown') return;
      if (--r.count <= 0) r.phase = 'guessing'; else setTimeout(tick, 1000);
      push();
    };
    setTimeout(tick, 1000);
  }
  push();
}
function hostGuess(sid, raw) {
  const r = S.r;
  if (!r || r.kind !== 'guess' || r.phase !== 'guessing' || !r.players.includes(sid) || r.boards[sid].done || pending[sid] || awayIn(r).length || (r.game === 'duel' && r.turn !== sid)) return;
  const text = normSecret(r.game, raw);
  if (!text || chars(text).length !== r.len || (r.game === 'word' && !wordKnown(text))) return;
  const owner = nextP(r, sid);
  if (owner === me) {
    const secret = mySecretFor(r);
    if (!secret) return;
    applyMarks(sid, text, marksFor(r.game, secret, text), secret);
  } else {
    pending[sid] = text;
    sendTo(owner, { t: 'mark', p: sid, text, turnId: r.turnId });
    setTimeout(() => { if (S.r === r && pending[sid] === text) { delete pending[sid]; render(); } }, 6000);
  }
}
function hostMarks(from, d) {
  const r = S.r, p = d.p;
  if (!r || r.kind !== 'guess' || r.phase !== 'guessing' || !r.players.includes(p) || nextP(r, p) !== from) return;
  if (!pending[p] || d.text !== pending[p] || !validMarks(r.game, d.marks, r.len)) return;
  const text = pending[p];
  delete pending[p];
  applyMarks(p, text, d.marks.slice(), d.secret);
}
function applyMarks(p, text, marks, secret) {
  const r = S.r, b = r.boards[p], T = tries(r.game);
  if (r.game === 'duel') {                       // turn by turn: a guess that uncovers a new digit keeps the turn
    let fresh = 0;
    chars(text).forEach((ch, i) => { if (b.found[i]) return; if (marks[i] === 2) { b.found[i] = ch; fresh++; } else if (!b.tried[i].includes(ch)) b.tried[i] += ch; });
    b.n++; r.said = { p, text, fresh, n: b.n };
    if (b.found.every(c => c)) { b.done = b.solved = true; b.secret = b.found.join(''); r.finished.push(p); r.phase = 'over'; finish([p]); }
    else if (!fresh) r.turn = nextP(r, p);
    push(); return;
  }
  b.guesses.push({ text, marks });
  const solved = isSolved(r.game, marks);
  if (solved || b.guesses.length >= T) {
    b.done = true; b.solved = solved;
    b.secret = solved ? text : normSecret(r.game, secret) || '?';
    r.finished.push(p);
  }
  if (r.players.every(q => r.boards[q].done)) {  // fewest tries wins; a tie goes to whoever finished first
    const solvers = r.finished.filter(q => r.boards[q].solved);
    const best = Math.min(...solvers.map(q => r.boards[q].guesses.length));
    r.phase = 'over';
    finish(solvers.length ? [solvers.find(q => r.boards[q].guesses.length === best)] : []);
  }
  push();
}

/* sea battle: each fleet stays in its owner's browser, which reports hit, miss or sunk */
function hostSeaReady(sid) {
  const r = S.r;
  if (!r || r.kind !== 'sea' || r.phase !== 'placing' || !r.players.includes(sid) || r.ready[sid] || awayIn(r).length) return;
  r.ready[sid] = true;
  if (r.players.every(p => r.ready[p])) r.phase = 'firing';
  push();
}
function hostShot(sid, i) {
  const r = S.r;
  if (!r || r.kind !== 'sea' || r.phase !== 'firing' || r.over || r.turn !== sid || pendingShot || awayIn(r).length) return;
  if (!Number.isInteger(i) || i < 0 || i >= SEA_N * SEA_N || r.shots[sid].some(x => x.i === i)) return;
  const owner = nextP(r, sid);
  if (owner === me) {
    const f = myFleet();
    if (!f) return;
    applyShot(sid, i, resolveShot(f.ships, new Set(r.shots[sid].map(x => x.i)).add(i), i));
  } else {
    const shot = pendingShot = { p: sid, i };
    sendTo(owner, { t: 'shot', i, turnId: r.turnId });
    setTimeout(() => { if (pendingShot === shot) { pendingShot = null; render(); } }, 6000);
  }
}
function hostShotResult(from, d) {
  const r = S.r, s = pendingShot;
  if (!r || r.kind !== 'sea' || r.phase !== 'firing' || !s || d.i !== s.i || nextP(r, s.p) !== from) return;
  pendingShot = null;
  const hit = d.hit === true;
  applyShot(s.p, s.i, { hit, sunk: hit && validCells(d.sunk, 2, 5) && d.sunk.includes(s.i) ? d.sunk.slice() : null });
}
function applyShot(p, i, res) {
  const r = S.r;
  r.shots[p].push({ i, hit: res.hit });
  if (res.sunk) r.sunk[p].push(res.sunk);
  r.last = { by: p, i, hit: res.hit, sunk: !!res.sunk };
  if (r.shots[p].filter(x => x.hit).length >= FLEET_CELLS) {
    r.phase = 'over';
    const f = myFleet();
    if (f && r.players.includes(me)) r.fleets[me] = fleetCells(f.ships);
    finish([p]);
  } else if (!res.hit || !r.again) r.turn = nextP(r, p);
  push();
}
function hostFleet(from, d) {                    // after the battle everyone shows where their ships were
  const r = S.r;
  if (!r || r.kind !== 'sea' || !r.over || !r.players.includes(from) || r.fleets[from] || !validCells(d.cells, FLEET_CELLS, FLEET_CELLS)) return;
  r.fleets[from] = d.cells.slice();
  push();
}

const chatTimes = {};
function hostChat(from, raw) {
  const s = seatOf(from);
  if (!s || typeof raw !== 'string') return;
  const text = raw.slice(0, CHAT_MAX * 2).replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
  if (!text) return;
  if (from !== me) {                             // at most 8 messages in 5 seconds from each player
    const now = Date.now(), t = (chatTimes[from] || []).filter(x => now - x < 5000);
    chatTimes[from] = t;
    if (t.length >= 8) return;
    t.push(now);
  }
  const item = { from, name: s.name, c: s.c, text };
  chatLog.push(item);
  if (chatLog.length > CHAT_KEEP) chatLog.shift();
  renderChat(item);
  broadcast({ t: 'chat', item });
}

// A new connection asks for a seat. Returns the seat id, or null if the room is full.
function hostHello(c, d) {
  const name = cleanName(d.name, 'Friend'), now = Date.now();
  // someone coming back (same name, and their old connection is gone or silent) gets their seat and scores back
  let s = S.seats.find(x => x.id !== me && x.name === name && (!x.on || now - ((conns.get(x.id) || {}).seen || 0) > 2500));
  if (!s) {
    if (S.seats.length >= MAX_SEATS) {
      const gone = S.seats.find(x => !x.on && !inRound(x.id));
      if (!gone) return null;
      S.seats.splice(S.seats.indexOf(gone), 1);
    }
    const used = new Set(S.seats.map(x => x.c));
    s = { id: nextSeat++, name, on: false, c: [0, 1, 2, 3].find(k => !used.has(k)) };
    S.seats.push(s);
  }
  s.ch = cleanChar(d.ch);
  const old = conns.get(s.id);
  conns.set(s.id, { c, seen: now });
  if (old && old.c !== c) { try { old.c.close(); } catch (e) {} }
  s.on = true;
  const r = S.r;                                 // a returning player has lost the secret or the fleet it held
  if (r && !r.over && r.players.includes(s.id) && ((r.kind === 'guess' && (r.phase !== 'setting' || r.ready[s.id])) || (r.kind === 'sea' && (r.phase !== 'placing' || r.ready[s.id])))) startRound(r.game, r.players, r.mode, r.goal);
  dealIn();
  sendTo(s.id, { t: 'chatHistory', items: chatLog });
  push();
  liveSync(s.id);
  return s.id;
}

// Everyone who could play this round: its players, then anyone else present, up to the game's limit.
const widened = r => r.players.concat(S.seats.filter(s => s.on && !r.players.includes(s.id)).map(s => s.id)).slice(0, GAMES[r.game].max);
// If someone arrives before a round has really begun and there is room, deal them in.
function dealIn() {
  const r = S.r;
  if (!r || r.over || roundInProgress() || r.players.some(p => r.ready && r.ready[p])) return;
  const all = widened(r);
  if (all.length > r.players.length) { startRound(r.game, all, r.mode, r.goal); S.r.noBack = !!r.noBack; }
}

function hostSeatLeft(sid) {
  const s = seatOf(sid);
  if (s) s.on = false;
  delete pending[sid];
  if (pendingShot && S.r && (pendingShot.p === sid || nextP(S.r, pendingShot.p) === sid)) pendingShot = null;
  push();
  liveSeatLeft();
}

// Every action, from the host's own taps as well as from the other players, comes through here.
function hostOnData(sid, d) {
  if (!d || typeof d !== 'object' || typeof d.t !== 'string' || !seatOf(sid)) return;
  const r = S.r;
  switch (d.t) {
    case 'pick': {                               // a mode may be a game of its own under the same name
      const as = Object.hasOwn(GAMES, d.game) ? ((GAMES[d.game].modes || []).find(m => m.id === d.mode) || {}).as : null, g = as || d.game;
      if (Object.hasOwn(GAMES, g) && startRound(g, null, as ? null : d.mode, d.goal)) { S.r.noBack = !!d.noBack; push(); }
      break;
    }
    case 'home': if (S.game) { S.game = null; S.r = null; pending = {}; pendingShot = null; push(); } break;
    case 'next': if (r && r.over && startRound(r.game, null, r.mode, r.goal)) { S.r.noBack = !!r.noBack; push(); } break;
    case 'restart': if (r && !r.over) { startRound(r.game, widened(r), r.mode, r.goal); S.r.noBack = !!r.noBack; push(); } break;
    case 'play': hostPlay(sid, d); break;
    case 'undo':                                 // take back your latest move, and with it whatever was played after it
      if (r && !r.noBack && undo && undo.turnId === r.turnId && undo.by[sid]) {
        if (r.over) {                            // the game had ended on that move: the result is struck from the table
          const sc = S.scores[r.game], h = S.history[S.history.length - 1];
          if (!r.winners.length) sc.d = Math.max(0, sc.d - 1); else for (const w of r.winners) { sc.w[w] = Math.max(0, (sc.w[w] || 0) - 1); if (!sc.w[w]) delete sc.w[w]; }
          if (h && h.game === r.game) S.history.pop();
        }
        const n = (r.back ? r.back.n : 0) + 1;
        const u = undo.by[sid];
        for (const k of Object.keys(undo.by)) if (undo.by[k].n >= u.n) delete undo.by[k];     // moves made after it are gone too
        S.r = JSON.parse(u.snap); S.r.undo = Object.keys(undo.by).map(Number); S.r.back = { by: sid, n };
        push();
      }
      break;
    case 'setLen': hostSetLen(d.len); break;
    case 'secretReady': hostSecretReady(sid, d.len); break;
    case 'guess': hostGuess(sid, d.text); break;
    case 'quiz': hostQuiz(sid, d); break;
    case 'lab': hostLab(sid, d.d); break;
    case 'marks': hostMarks(sid, d); break;
    case 'seaReady': hostSeaReady(sid); break;
    case 'shot': hostShot(sid, d.i); break;
    case 'shotResult': hostShotResult(sid, d); break;
    case 'fleet': hostFleet(sid, d); break;
    case 'char': seatOf(sid).ch = cleanChar(d.ch); push(); break;
    case 'chat': hostChat(sid, d.text); break;
    case 'lv': hostLive(sid, d); break;
  }
}

/* ---------- everyone else: mirror the host ---------- */
// Light shape check. Whatever is in the state only ever reaches the page as text, never as markup.
function saneState(s, you) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.seats) || !s.seats.length || s.seats.length > MAX_SEATS) return null;
  for (const x of s.seats) {
    if (!x || !Number.isInteger(x.id) || ![0, 1, 2, 3].includes(x.c)) return null;
    x.name = cleanName(x.name, 'Player'); x.on = x.on === true; x.ch = cleanChar(x.ch);
  }
  if (!s.seats.some(x => x.id === you)) return null;
  if (s.game !== null && !Object.hasOwn(GAMES, s.game)) return null;
  if (!s.scores || typeof s.scores !== 'object' || !Array.isArray(s.history)) return null;
  for (const g in GAMES) if (!s.scores[g] || typeof s.scores[g].w !== 'object' || !s.scores[g].w) return null;
  if (s.game) {
    const r = s.r;
    if (!r || r.game !== s.game || r.kind !== kindOf(s.game, r.mode) || !Array.isArray(r.players) || !Array.isArray(r.winners)) return null;
  } else s.r = null;
  return s;
}
const validChat = x => x && typeof x === 'object' && Number.isInteger(x.from) && typeof x.text === 'string' && x.text.length <= CHAT_MAX && [0, 1, 2, 3].includes(x.c);
const cleanChat = x => ({ from: x.from, name: cleanName(x.name, 'Player'), c: x.c, text: x.text });

function guestOnData(d) {
  if (!d || typeof d !== 'object' || typeof d.t !== 'string') return;
  const r = S && S.r;
  switch (d.t) {
    case 'state': {
      if (d.v !== VERSION) {                     // one of us has an older copy of the page: say so instead of waiting forever
        if (!versionTold) { versionTold = true; setConn('Different versions', 'warn'); $('app').hidden = true;
          notice((d.v > VERSION ? 'The game was updated and this page is an older copy.' : 'The game was updated, and the player who opened this room still has the older copy: ask them to reload their page too.') + ' Reload to get the new version.', 'Reload', () => location.replace(location.pathname + '?fresh=' + Date.now() + location.hash)); }   // a new address, so no stale copy is served
        return;
      }
      const s = saneState(d.s, d.you);
      if (!s) return;
      const first = me === null;
      const m = d.mine;                          // my own cards, if a card game is on
      priv = m && typeof m === 'object' && typeof m.k === 'string' && Array.isArray(m.cards) && m.cards.length <= 52 && m.cards.every(c => Number.isInteger(c) && c >= 0 && c < 52) ? { k: m.k, cards: m.cards.slice() } : null;
      labMine = d.lab && typeof d.lab === 'object' ? d.lab : null;
      S = s; me = d.you; hadSession = true; attempts = 0; setWaiting(false);
      if (first) { hideNotice(); showApp(); }
      render();
      const g = S.r;                             // after a battle, show the others where my ships were
      if (g && g.kind === 'sea' && g.over && g.players.includes(me) && !g.fleets[me] && myFleet()) send({ t: 'fleet', cells: fleetCells(fleet.ships) });
      break;
    }
    case 'mark': {                               // someone is guessing the secret held here
      if (!r || r.kind !== 'guess' || r.phase !== 'guessing' || d.turnId !== r.turnId || nextP(r, d.p) !== me) return;
      const secret = mySecretFor(r), text = normSecret(r.game, d.text);
      if (!secret || !text || chars(text).length !== chars(secret).length) return;
      const marks = marksFor(r.game, secret, text);
      const end = isSolved(r.game, marks) || r.boards[d.p].guesses.length + 1 >= tries(r.game);
      send({ t: 'marks', p: d.p, text, marks, secret: end ? secret : undefined });
      break;
    }
    case 'shot': {                               // someone fires at the fleet held here
      const f = myFleet();
      if (!f || r.phase !== 'firing' || d.turnId !== r.turnId || !Number.isInteger(d.i) || d.i < 0 || d.i >= SEA_N * SEA_N) return;
      const res = resolveShot(f.ships, new Set(r.shots[prevP(r, me)].map(x => x.i)).add(d.i), d.i);
      send({ t: 'shotResult', i: d.i, hit: res.hit, sunk: res.sunk });
      break;
    }
    case 'lv': case 'lvDead': case 'lvSync': liveOnData(d); break;
    case 'chat':
      if (!validChat(d.item)) return;
      chatLog.push(cleanChat(d.item));
      if (chatLog.length > CHAT_KEEP) chatLog.shift();
      renderChat(chatLog[chatLog.length - 1]);
      break;
    case 'chatHistory':
      if (!Array.isArray(d.items)) return;
      chatLog = d.items.filter(validChat).slice(-CHAT_KEEP).map(cleanChat);
      renderChat();
      break;
    case 'full':
      gotFull = true;
      notice('This room already has four players.', 'Try again', () => { gotFull = false; joinRoom(); });
      break;
  }
}

function setWaiting(on) {
  waiting = on;
  clearTimeout(waitTimer);
  if (on) waitTimer = setTimeout(() => { waiting = false; }, 4000);
}

// An action by this player: the host applies it, everyone else asks the host.
function act(msg) {
  if (!S) return;
  if (isHost) hostOnData(me, msg);
  else if (!waiting) { setWaiting(true); send(msg); }
}
