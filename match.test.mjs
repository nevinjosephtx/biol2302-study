import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { ROUND_SIZE, buildRound, matchPairs, matchScore, pickTile, startMatch, tryMatch } from './match.mjs';
import { newProgress, recordAnswer, toggleStar } from './study.mjs';

const bank = JSON.parse(gunzipSync(await readFile(new URL('./BIOL2302_Questions.json.gz', import.meta.url))).toString('utf8'));
const seeded = (seed = 1) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mc = (prompt, correctText) => ({ prompt, correctText });
const tiny = { questions: [
  { id: 'Q1', conceptId: 'C1', chapterId: 'A', multipleChoice: mc('Mad cow disease is caused by:', 'A prion') },
  { id: 'Q2', conceptId: 'C1', chapterId: 'A', multipleChoice: mc('Which cell is labeled X in the figure?', 'Mast cell') },
  { id: 'Q3', conceptId: 'C2', chapterId: 'A', multipleChoice: mc('Which is correct?', 'Neither') },
  { id: 'Q4', conceptId: 'C2', chapterId: 'A', multipleChoice: mc('Scrapie is caused by:', 'a prion') },
  { id: 'Q5', conceptId: 'C3', chapterId: 'B', multipleChoice: mc('Antibodies are made by:', 'Plasma cells') },
  { id: 'Q6', conceptId: 'C3', chapterId: 'A', multipleChoice: mc('Why?', 'Because it is a very long answer sentence here') },
] };

test('pairs skip figure-dependent prompts, choice-referencing answers and long answers', () => {
  assert.deepEqual(matchPairs(tiny, 'A').map(p => p.id), ['Q1', 'Q4']);
  assert.deepEqual(matchPairs(tiny).map(p => p.id), ['Q1', 'Q4', 'Q5']);
});

test('a round never repeats an answer, ignoring case', () => {
  for (let seed = 1; seed < 20; seed++) {
    const round = buildRound(tiny, newProgress(), { chapterId: 'A', random: seeded(seed) });
    assert.equal(round.pairs.length, 1);
  }
});

test('every real chapter yields full rounds with unique answers and shuffled tiles of the same ids', () => {
  for (const { id } of bank.chapters) {
    assert.ok(matchPairs(bank, id).length >= 30, id);
    const round = buildRound(bank, newProgress(), { chapterId: id, random: seeded(7) });
    assert.equal(round.pairs.length, ROUND_SIZE);
    assert.equal(new Set(round.pairs.map(p => p.answer.toLowerCase())).size, ROUND_SIZE);
    assert.ok(round.pairs.every(p => bank.questions.find(q => q.id === p.id).chapterId === id));
    const ids = round.pairs.map(p => p.id).sort();
    assert.deepEqual([...round.prompts].sort(), ids);
    assert.deepEqual([...round.answers].sort(), ids);
  }
});

test('missed and starred questions show up more often, and building a round does not touch progress', () => {
  const pairs = matchPairs(bank, 'IM');
  const [missed, starred] = pairs;
  const progress = newProgress();
  for (let i = 0; i < 4; i++) recordAnswer(progress, bank.questions.find(q => q.id === missed.id), false, 'mc', false, 0);
  toggleStar(progress, starred.id);
  const before = JSON.stringify(progress);
  const random = seeded(3);
  let hitsMissed = 0, hitsStarred = 0, rounds = 300;
  for (let i = 0; i < rounds; i++) {
    const ids = buildRound(bank, progress, { chapterId: 'IM', random }).pairs.map(p => p.id);
    hitsMissed += ids.includes(missed.id);
    hitsStarred += ids.includes(starred.id);
  }
  const baseline = rounds * ROUND_SIZE / pairs.length;
  assert.ok(hitsMissed > 2.5 * baseline, `missed ${hitsMissed} vs ${baseline}`);
  assert.ok(hitsStarred > 1.8 * baseline, `starred ${hitsStarred} vs ${baseline}`);
  assert.equal(JSON.stringify(progress), before);
});

test('matching counts mistakes once per prompt, finishes on the last pair and adds a 1 s penalty per mistake', () => {
  const round = buildRound(bank, newProgress(), { chapterId: 'RS', size: 3, random: seeded(5) });
  const [a, b, c] = round.pairs.map(p => p.id);
  let state = startMatch(round, 1000);
  ({ state } = tryMatch(state, a, b, 1500));
  ({ state } = tryMatch(state, a, c, 1600));
  let result = tryMatch(state, a, a, 2000);
  assert.equal(result.correct, true);
  state = result.state;
  assert.equal(tryMatch(state, a, a, 2100).correct, false, 'already matched');
  ({ state } = tryMatch(state, b, b, 3000));
  assert.equal(state.finishedAt, null);
  ({ state } = tryMatch(state, c, c, 6000));
  assert.equal(state.finishedAt, 6000);
  assert.deepEqual(matchScore(state), { seconds: 7, mistakes: 2, missedIds: [a] });
  assert.equal(tryMatch(state, a, b, 7000).state, state, 'finished rounds ignore input');
});

test('board clicks: same tile toggles, same side moves, other side tries the pair in either order', () => {
  const round = buildRound(bank, newProgress(), { chapterId: 'UR', size: 3, random: seeded(9) });
  const [a, b] = round.pairs.map(p => p.id);
  let board = { game: startMatch(round, 0), selected: null, wrong: null };
  board = pickTile(board, 'prompt', a);
  assert.deepEqual(board.selected, { side: 'prompt', id: a });
  assert.equal(pickTile(board, 'prompt', a).selected, null, 'clicking the selected tile clears it');
  board = pickTile(board, 'prompt', b);
  assert.deepEqual(board.selected, { side: 'prompt', id: b }, 'same side moves the selection');
  board = pickTile(board, 'answer', a, 10);
  assert.deepEqual([board.selected, board.wrong, board.game.mistakes], [null, [b, a], 1]);
  board = pickTile(board, 'answer', a);
  assert.equal(board.wrong, null, 'the next click clears the wrong flag');
  board = pickTile(board, 'prompt', a, 20);
  assert.deepEqual([board.game.matched, board.wrong, board.game.mistakes], [[a], null, 1]);
});
