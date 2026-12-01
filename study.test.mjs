import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { DAY, binOf, gradeWritten, newProgress, nextCheckIn, nextLearn,
  overrideAnswer, readProgress, recordAnswer, saveCheckIn } from './study.mjs';
import { embedUrl, watchUrl } from './youtube.mjs';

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
    if (q.video) {
      const link = new URL(q.video.url);
      assert.equal(link.hostname,'www.youtube.com');
      assert.equal(link.searchParams.get('v'),q.video.id);
      assert.equal(link.searchParams.get('t'),q.video.startSeconds ? q.video.startSeconds+'s' : null);
    }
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

test('the embedded player preserves the verified video and timestamp', () => {
  const item=bank.questions.find(q=>q.video?.startSeconds>0).video;
  const result=embedUrl(item,'http://127.0.0.1:4173');
  assert.equal(result.origin,'https://www.youtube-nocookie.com');
  assert.equal(result.pathname,'/embed/'+item.id);
  assert.equal(result.searchParams.get('start'),String(item.startSeconds));
  assert.equal(result.searchParams.get('origin'),'http://127.0.0.1:4173');
  assert.equal(watchUrl(item),item.url);
});
