import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { DAY, binOf, gradeWritten, newProgress, nextCheckIn, nextLearn,
  archiveQuestion, availableUnit, isArchived, overrideAnswer, readProgress, recordAnswer,
  restoreQuestion, saveCheckIn } from './study.mjs';

const bank = JSON.parse(gunzipSync(await readFile(new URL('./BIOL2302_Questions.json.gz',import.meta.url))).toString('utf8'));
const q = (id, unitId, conceptId, number) => ({ id, unitId, conceptId, number });
const cards = [q('A1','A','Ax',1),q('A2','A','Ay',2),q('B1','B','Bx',3),q('B2','B','By',4)];
const sample = { units:[{id:'A'},{id:'B'}], questions:cards };
const now = 5 * DAY;

test('every bank entry has both formats, a resolved figure reference or caption, and an exact answer key', () => {
  assert.equal(bank.questions.length,363);
  assert.equal(new Set(bank.questions.map(q=>q.id)).size,363);
  for (const q of bank.questions) {
    assert.ok(q.multipleChoice.prompt && q.freeResponse.prompt && q.freeResponse.modelAnswer && q.explanation);
    const pick = q.multipleChoice.choices.find(a=>a.id===q.multipleChoice.correctChoiceId);
    assert.equal(pick.text,q.multipleChoice.correctText);
    assert.ok(q.image.assetId ? bank.assets[q.image.assetId] : q.image.caption);
  }
});

test('a result changes bins and a manual override replaces that attempt', () => {
  const p = newProgress();
  const item = cards[0];
  assert.equal(binOf(p,item.id),'default');
  recordAnswer(p,item,false,'mc',false,now);
  assert.equal(binOf(p,item.id),'incorrect');
  overrideAnswer(p,item,true);
  assert.equal(binOf(p,item.id),'correct');
  assert.equal(p.records[item.id].attempts,1);
  assert.equal(p.records[item.id].misses,0);
  overrideAnswer(p,item,false);
  assert.equal(p.records[item.id].misses,1);
  assert.equal(p.turn,1);
  assert.deepEqual(readProgress(JSON.stringify(p)),p);
});

test('reopening the saved study record restores all three bins and Learn priorities', () => {
  const original = newProgress();
  recordAnswer(original,cards[0],true,'fr',true,now);
  recordAnswer(original,cards[1],false,'mc',true,now);
  saveCheckIn(original,'A',['Ay'],now+1);
  const reopened = readProgress(JSON.stringify(original));
  assert.deepEqual(cards.map(card => binOf(reopened,card.id)),['correct','incorrect','default','default']);
  assert.equal(reopened.learned.A1,true);
  assert.equal(reopened.completedCheckIns.A,true);
  assert.equal(reopened.focus.Ay,now+1);
});

test('a missed item returns after its turn gap and a later success becomes spaced', () => {
  const p=newProgress();
  recordAnswer(p,cards[0],false,'mc',true,now);
  assert.equal(nextLearn(sample,p,{now}).id,'A2');
  p.turn=4;
  assert.equal(nextLearn(sample,p,{now}).id,'A1');
  recordAnswer(p,cards[0],true,'mc',true,now);
  recordAnswer(p,cards[0],true,'fr',true,now);
  assert.equal(p.records.A1.dueAt, now+DAY);
  assert.equal(p.records.A1.mastered,false);
  recordAnswer(p,cards[0],true,'fr',true,now+DAY);
  assert.equal(p.records.A1.mastered,true);
  recordAnswer(p,cards[0],false,'fr',true,now+DAY);
  assert.equal(p.records.A1.mastered,false);
});

test('the check-in appears after the first Learn pass and moves selected topics ahead', () => {
  const p=newProgress();
  recordAnswer(p,cards[0],true,'mc',true,now);
  assert.equal(nextCheckIn(sample,p),null);
  recordAnswer(p,cards[1],true,'mc',true,now);
  assert.equal(nextCheckIn(sample,p).id,'A');
  assert.equal(nextLearn(sample,p,{now}).id,'B1');
  recordAnswer(p,cards[0],true,'fr',true,now+1);
  p.turn+=6;
  saveCheckIn(p,'A',['Ax'],now+2);
  assert.equal(nextCheckIn(sample,p),null);
  assert.equal(nextLearn(sample,p,{now:now+2}).id,'A1');
  recordAnswer(p,cards[0],true,'fr',true,now+3);
  assert.equal(nextLearn(sample,p,{now:now+3}).id,'A2');
});

test('written grading accepts a model match and leaves paraphrases for review', () => {
  const item = bank.questions.find(q=>q.id==='IM01-Q1');
  assert.equal(gradeWritten(item,' mast cell. '),'correct');
  assert.equal(gradeWritten(item,'neutrophil'),'incorrect');
  assert.equal(gradeWritten(item,'the connective-tissue histamine releaser'),'review');
  const alternate=bank.questions.find(q=>q.id==='UR05-Q1');
  assert.equal(gradeWritten(alternate,'Glomerulus'),'review');
});

test('written grading accepts list answers in any order, but not for sequences', () => {
  const q = id => bank.questions.find(item=>item.id===id);
  assert.equal(gradeWritten(q('RS07-Q1'),'maxillary, frontal, sphenoidal and ethmoidal sinuses'),'correct');
  assert.equal(gradeWritten(q('RS07-Q1'),'Maxillary sinuses, frontal sinuses, sphenoidal sinuses, ethmoidal sinuses'),'correct');
  assert.equal(gradeWritten(q('RS07-Q1'),'maxillary, frontal, sphenoidal'),'review');
  assert.equal(gradeWritten(q('RS29-Q1'),'aortic and carotid bodies'),'correct');
  assert.equal(gradeWritten(q('DG35-Q1'),'K, E, D, A'),'correct');
  assert.equal(gradeWritten(q('DG39-Q2'),'high LDL and low HDL'),'correct');
  assert.equal(gradeWritten(q('DG39-Q2'),'high HDL and low LDL'),'incorrect');
  // "Order ..." and "from ... to ..." prompts keep the exact sequence; a reordered list contradicts the key.
  assert.equal(gradeWritten(q('DG03-Q2'),'Submucosa, mucosa, muscularis, serosa'),'incorrect');
  assert.equal(gradeWritten(q('DG03-Q2'),'Mucosa, submucosa, muscularis, serosa'),'correct');
  assert.equal(gradeWritten(q('UR04-Q1'),'ureter, renal pelvis, major calyx, minor calyx'),'incorrect');
  assert.equal(gradeWritten(q('RS17-Q1'),'capillary endothelial cell, fused basement membranes, type I alveolar cell'),'incorrect');
});

test('starring moves a question into Starred + Incorrect, ranked by misses then star/incorrect tier', async () => {
  const { binFor, toggleStar, compareFlagged, toggleSaved, isSaved, chapterStats } = await import('./study.mjs');
  const p = newProgress();
  assert.equal(binFor(p,'A1'),'default');
  toggleStar(p,'A1');
  assert.equal(binFor(p,'A1'),'flagged');
  recordAnswer(p,cards[1],false,'mc',false,now);            // A2 incorrect once
  recordAnswer(p,cards[2],false,'mc',false,now);            // B1 incorrect twice and starred
  recordAnswer(p,cards[2],false,'mc',false,now);
  toggleStar(p,'B1');
  recordAnswer(p,cards[3],true,'mc',false,now);             // B2 correct
  assert.equal(binFor(p,'B2'),'correct');
  const flagged = cards.filter(c => binFor(p,c.id) === 'flagged').sort((a,b) => compareFlagged(p,a,b)).map(c => c.id);
  assert.deepEqual(flagged,['B1','A2','A1']);                // most misses first; then incorrect over star-only at equal misses? A2 has 1 miss, A1 has 0
  recordAnswer(p,cards[0],false,'mc',false,now);            // A1: starred + incorrect, 1 miss -> beats A2 (incorrect only, 1 miss)
  const again = cards.filter(c => binFor(p,c.id) === 'flagged').sort((a,b) => compareFlagged(p,a,b)).map(c => c.id);
  assert.deepEqual(again,['B1','A1','A2']);
  toggleStar(p,'B1');
  assert.equal(binFor(p,'B1'),'flagged');                   // still incorrect
  const q = { id:'A1', slides:{ deck:'IM', pages:[1,2,3,4,5,6] } };
  assert.equal(toggleSaved(p,q),true);
  assert.equal(isSaved(p,'A1'),true);
  assert.deepEqual(p.saved[0].pages,[1,2,3,4,5]);
  assert.deepEqual(readProgress(JSON.stringify(p)).saved,p.saved);
  assert.equal(toggleSaved(p,q),false);
  const stats = chapterStats({ questions:[{ id:'A1', chapterId:'X' },{ id:'A2', chapterId:'X' }] }, p, 'X');
  assert.equal(stats.answered,2);
  assert.equal(stats.correct,0);
});

test('every question has a slide reference on a real deck page and a chapter', () => {
  const counts = Object.fromEntries(bank.chapters.map(c => [c.id,c.slideCount]));
  for (const q of bank.questions) {
    assert.ok(counts[q.chapterId], q.id);
    assert.ok(q.slides.pages.length >= 1 && q.slides.pages.length <= 5, q.id);
    for (const page of q.slides.pages) assert.ok(page >= 1 && page <= counts[q.slides.deck], q.id);
  }
});

test('progress saved by earlier versions of the app still loads (logins survive updates)', () => {
  // Shape written by the first release, before stars and saved slides existed.
  const old = JSON.stringify({ version:1, turn:3, records:{ A1:{ status:'incorrect', misses:2, attempts:2 } },
    learned:{ A1:true }, focus:{}, completedCheckIns:{} });
  const p = readProgress(old);
  assert.equal(p.turn,3);
  assert.equal(p.records.A1.misses,2);
  assert.deepEqual(p.starred,{});
  assert.deepEqual(p.saved,[]);
  assert.deepEqual(p.archived,{});
});

test('archiving persists per progress record and restoring keeps answer and star data', () => {
  const p = newProgress();
  recordAnswer(p,cards[0],true,'fr',true,now);
  p.starred.A1 = now + 1;
  const savedRecord = structuredClone(p.records.A1);
  const savedStar = p.starred.A1;

  assert.equal(archiveQuestion(p,'A1',now + 2),true);
  assert.equal(isArchived(p,'A1'),true);
  const reopened = readProgress(JSON.stringify(p));
  assert.equal(isArchived(reopened,'A1'),true);
  assert.deepEqual(reopened.records.A1,savedRecord);
  assert.equal(reopened.starred.A1,savedStar);
  assert.equal(restoreQuestion(reopened,'A1'),true);
  assert.equal(isArchived(reopened,'A1'),false);
  assert.deepEqual(reopened.records.A1,savedRecord);
  assert.equal(reopened.starred.A1,savedStar);
  assert.equal(restoreQuestion(reopened,'A1'),false);
});

test('archived questions are isolated per progress and omitted from Learn and check-ins', () => {
  const first = newProgress();
  const second = newProgress();
  archiveQuestion(first,'A1',now);
  assert.equal(isArchived(first,'A1'),true);
  assert.equal(isArchived(second,'A1'),false);
  assert.equal(availableUnit(sample,first),'A');
  assert.equal(nextLearn(sample,first,{unitId:'A',now,ahead:true})?.id,'A2');
  assert.equal(nextCheckIn(sample,first),null);

  recordAnswer(first,cards[1],true,'mc',true,now);
  assert.equal(availableUnit(sample,first),'B');
  assert.equal(nextCheckIn(sample,first)?.id,'A');

  const fullyArchived = newProgress();
  archiveQuestion(fullyArchived,'A1',now);
  assert.equal(nextCheckIn({ units:[{id:'A'}], questions:[cards[0]] },fullyArchived),null);
});

test('storage key names stay fixed so existing users and progress are found after updates', async () => {
  const src = await readFile(new URL('./app.mjs',import.meta.url),'utf8');
  assert.match(src,/legacyKey = 'biol2302-study-progress-v1'/);
  assert.match(src,/usersKey = 'biol2302-study-users-v1'/);
  assert.match(src,/legacyKey \+ ':user:' \+ id/);
});
