import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { gradeWritten, normalize } from './study.mjs';

const bank = JSON.parse(gunzipSync(await readFile(new URL('./BIOL2302_Questions.json.gz', import.meta.url))).toString('utf8'));
const byId = id => bank.questions.find(item => item.id === id);
const synthetic = (acceptedAnswers, prompt = 'Name the structure.') => ({
  freeResponse: { prompt, acceptedAnswers },
  multipleChoice: { correctText: acceptedAnswers[0], correctChoiceId: 'A',
    choices: [{ id: 'A', text: acceptedAnswers[0] }, { id: 'B', text: 'Something else' }] },
});

test('every wrong choice of every bank question is refused as a written answer (zero false positives)', () => {
  let checked = 0;
  const falsePositives = [];
  for (const question of bank.questions) {
    for (const choice of question.multipleChoice.choices) {
      if (choice.id === question.multipleChoice.correctChoiceId) continue;
      checked++;
      if (gradeWritten(question, choice.text) === 'correct') falsePositives.push(`${question.id}: ${choice.text}`);
    }
  }
  assert.equal(checked, 1089);
  assert.deepEqual(falsePositives, []);
});

test('a trailing period after a closing parenthesis does not send a correct answer to review', () => {
  assert.equal(normalize('Glossopharyngeal (IX).'), normalize('Glossopharyngeal (IX)'));
  assert.equal(gradeWritten(byId('DG05-Q1'), 'Glossopharyngeal (IX).'), 'correct');
  assert.equal(gradeWritten(synthetic(['Right ventricle (RV).']), 'Right ventricle (RV)'), 'correct');
});

test('"and", "+" and "&" join list items interchangeably', () => {
  const glucose = byId('DG30-Q1');
  assert.equal(gradeWritten(glucose, 'glucose and galactose'), 'correct');
  assert.equal(gradeWritten(glucose, 'glucose & galactose'), 'correct');
  assert.equal(gradeWritten(glucose, 'Galactose + glucose'), 'correct');
  assert.equal(gradeWritten(glucose, 'glucose + fructose'), 'incorrect');
});

test('vitamin letter lists match with commas, spaces or no separators', () => {
  const vitamins = byId('DG35-Q1');
  assert.equal(gradeWritten(vitamins, 'A D E K'), 'correct');
  assert.equal(gradeWritten(vitamins, 'ADEK'), 'correct');
  assert.equal(gradeWritten(vitamins, 'K, E, D, A'), 'correct');
  assert.equal(gradeWritten(vitamins, 'D, E, K'), 'review');
});

test('singular and plural forms match: mast cells, uterine tubes, mitochondrion and mitochondria', () => {
  assert.equal(gradeWritten(byId('IM01-Q1'), 'mast cells'), 'correct');
  assert.equal(gradeWritten(byId('RP05-Q1'), 'uterine tubes'), 'correct');
  assert.equal(gradeWritten(byId('RP16-Q2'), 'mitochondrion'), 'correct');
  assert.equal(gradeWritten(byId('RP16-Q2'), 'Mitochondria.'), 'correct');
  assert.equal(normalize('sinuses'), normalize('sinus'));
  assert.notEqual(normalize('virus'), normalize('viru'));
});

test('a leading "In the" is dropped, so "In the thymus" matches "thymus"', () => {
  assert.equal(gradeWritten(synthetic(['Thymus']), 'In the thymus'), 'correct');
  assert.equal(gradeWritten(byId('DG15-Q2'), 'In the lumen of the gastric gland'), 'correct');
  assert.equal(gradeWritten(byId('DG15-Q2'), 'In the blood'), 'incorrect');
});

test('units and abbreviations: mmHg, percent, subscripts, RV and CA', () => {
  assert.equal(gradeWritten(byId('RS27-Q1'), '759 mmHg'), 'correct');
  assert.equal(gradeWritten(byId('RS27-Q1'), '759mm Hg.'), 'correct');
  assert.equal(gradeWritten(byId('RS22-Q1'), '85 percent'), 'correct');
  assert.equal(gradeWritten(byId('RS22-Q1'), '85 %'), 'correct');
  assert.equal(gradeWritten(byId('RS36-Q2'), 'HCO3- leaving RBC as Cl- enters to balance charge'), 'correct');
  assert.equal(gradeWritten(byId('DG15-Q3'), 'HCO₃⁻'), 'correct');
  assert.equal(gradeWritten(byId('DG15-Q3'), 'HCO3-'), 'correct');
  assert.equal(gradeWritten(synthetic(['Right ventricle (RV).']), 'RV'), 'correct');
  assert.equal(gradeWritten(synthetic(['Carbonic anhydrase (CA).']), 'CA'), 'correct');
  assert.equal(gradeWritten(synthetic(['Carbonic anhydrase (CA).']), 'Carbonic anhydrase'), 'correct');
});

test('"the" is always dropped, including before a single letter; "a" keeps a lone capital letter', () => {
  assert.equal(gradeWritten(synthetic(['The A wave of contraction']), 'The A wave of contraction'), 'correct');
  assert.equal(gradeWritten(synthetic(['The A wave of contraction']), 'A wave of contraction'), 'correct');
  assert.equal(gradeWritten(synthetic(['The K']), 'K'), 'correct');
  assert.equal(gradeWritten(synthetic(['The A prion']), 'a prion'), 'correct');
  assert.equal(gradeWritten(synthetic(['In the lumen of the gastric gland']), 'the In the lumen of the gastric gland'), 'correct');
  assert.equal(normalize('A, D, E, K'), normalize('A D E K'));
  assert.notEqual(normalize('A, D, E, K'), normalize('D, E, K'));
});

test('plural and singular forms match for testes, gases, sizes, axes, vertices and analyses', () => {
  assert.equal(normalize('testes'), normalize('testis'));
  assert.equal(normalize('gases'), normalize('gas'));
  assert.equal(normalize('sizes'), normalize('size'));
  assert.equal(normalize('axes'), normalize('axis'));
  assert.equal(normalize('vertices'), normalize('vertex'));
  assert.equal(normalize('analyses'), normalize('analysis'));
  assert.equal(gradeWritten(synthetic(['Testis']), 'testes'), 'correct');
  assert.equal(gradeWritten(synthetic(['Analysis']), 'analyses'), 'correct');
});

test('series and species are the same singular and plural and are left alone', () => {
  assert.equal(normalize('series'), 'series');
  assert.equal(normalize('species'), 'species');
  assert.equal(normalize('Species'), normalize('species'));
});

test('wrong sequences and wrong pairs grade incorrect, not review', () => {
  assert.equal(gradeWritten(byId('DG39-Q2'), 'high LDL and low HDL'), 'correct');
  assert.equal(gradeWritten(byId('DG39-Q2'), 'high HDL and low LDL'), 'incorrect');
  assert.equal(gradeWritten(byId('DG03-Q2'), 'Submucosa, mucosa, muscularis, serosa'), 'incorrect');
  assert.equal(gradeWritten(byId('UR04-Q1'), 'ureter, renal pelvis, major calyx, minor calyx'), 'incorrect');
  assert.equal(gradeWritten(byId('RS17-Q1'), 'capillary endothelial cell, fused basement membranes, type I alveolar cell'), 'incorrect');
  // A partial sequence is not clearly contradictory, so the student still compares.
  assert.equal(gradeWritten(byId('UR04-Q1'), 'ureter, renal pelvis'), 'review');
});
