#!/usr/bin/env python3
"""Blur answer-giving labels in question figures (owner rule: blur only giveaway text).

usage: python3 tools/redact.py BANK.json.gz OCR.json OUT.json.gz REVIEW_DIR
           [--reviews FILE ...] [--manual FILE]

BANK is only read. OUT gets the bank with redaction fields updated. REVIEW_DIR receives:
  img/<qid>.jpg     the figure as a learner sees it before answering
  imgid/<qid>.jpg   the same figure with the question id burned into a corner (review only)
  review.json       one entry per figure question

Per question with a figure, a text line is blurred when it gives the answer away:
  1. Answer and choice matching (all questions):
       * the correct answer and acceptedAnswers are always targets; distractor choices are
         targets unless their words already appear in the prompt or title.
       * word targets: distinctive words (len >= 4, not stop/generic). An OCR token matches
         on equality, plural/singular, edit distance <= 1 (target >= 5 letters), or a shared
         prefix of >= 4 letters. A short line (<= 4 words) with a hit is blurred whole;
         otherwise only the hit words (plus adjacent generic words of the same choice).
       * exact keys: abbreviations/acronyms (IgA, RER, BCR, MHC, LH, Cl, HCO3-), tokens with
         digits (104, 43C, Po2). A line with one is blurred whole.
       * a line equal to a choice (a heading or label) is blurred whole.
  2. Reviewer phrases (--reviews files, entries {id, visible_text}): each phrase is split on
     ';' and '|' and parenthetical notes are removed. A line (or a run of up to 3 adjacent
     lines) whose normalized text contains the phrase, or is contained in it, is blurred.
  3. Manual boxes (--manual file, {id: [[x1,y1,x2,y2], ...]}, original pixels) for text OCR
     cannot find.
A figure with no giveaway gets no redactedAssetId (the app shows the original).
Identical blur results share one asset named <asset>__r<hash>; stale __r assets are removed.
"""
import argparse
import base64
import difflib
import gzip
import hashlib
import io
import json
import os
import re

from PIL import Image, ImageDraw, ImageFilter, ImageFont

STOP = set('the a an of and or in on to for with by from is are be as at into its their this that '
           'which only both each other more less than not no all one two'.split())
GENERIC = set('cell cells type types system systems body tissue tissues layer layers region regions '
              'part parts form forms structure structures process processes function functions '
              'organ organs gland glands'.split())
REDACTED_ID = re.compile(r'__r[0-9a-f]{10}$')
JPEG_QUALITY = 85


def norm(t):
    return re.sub(r'[^a-z0-9]', '', t.lower())


def lev(a, b):
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def plural_pair(a, b):
    short, long_ = sorted((a, b), key=len)
    return len(short) >= 4 and (long_ in (short + 's', short + 'es'))


def fuzzy(t, k):
    """Fuzzy OCR match of token t against a fuzzy word key k (both normalized)."""
    if len(t) < 3 or not k:
        return False
    if t == k or plural_pair(t, k):
        return True
    if len(k) >= 5 and len(t) >= 4 and lev(t, k) <= 1:
        return True
    common = 0
    for a, b in zip(t, k):
        if a != b:
            break
        common += 1
    return common >= 4 and min(len(t), len(k)) >= 4


def keys_of(text):
    """(fuzzy word keys, exact keys) for a piece of answer/choice text."""
    fuzzy_k, exact_k = set(), set()
    for raw in re.findall(r'[^\W_]+', text):
        n = norm(raw)
        if len(n) < 2 or n in STOP or n in GENERIC:
            continue
        if any(c.isdigit() for c in raw) or raw.isupper() or \
                any(c.isupper() for c in raw[1:]) or (len(raw) <= 3 and raw[0].isupper()):
            exact_k.add(n)
        elif len(n) >= 4:
            fuzzy_k.add(n)
    return fuzzy_k, exact_k


def generic_in(text):
    return {w for w in (norm(x) for x in re.findall(r'[^\W_]+', text)) if w in GENERIC}


def line_tokens(line):
    for i, w in enumerate(line['w']):
        yield i, norm(w['t'])
        for alt in w.get('alt', []):
            yield i, norm(alt)


def line_box(ws):
    return (min(w['x'] for w in ws), min(w['y'] for w in ws),
            max(w['x'] + w['w'] for w in ws), max(w['y'] + w['h'] for w in ws))


def word_boxes(ws):
    """Text-only boxes: one box per confident word, never a union over a line gap.
    Single-character tokens are skipped (they are almost always picture noise)."""
    return [(w['x'], w['y'], w['x'] + w['w'], w['y'] + w['h']) for w in ws
            if len(re.sub(r'[^0-9A-Za-z]', '', w['t'])) >= 2]


def is_confident(w, median_h):
    """Owner rule for automatic boxes: confident, text-sized, text-shaped OCR words only."""
    t = w['t']
    core = re.sub(r'[^0-9A-Za-z]', '', t)
    if w.get('c', 0) < 0.6 or not core:
        return False
    if w['w'] < 3 or w['h'] < 5:  # too small to be a readable label
        return False
    if w['h'] > 3 * median_h:
        return False
    if w['w'] / max(1, w['h']) < 1.0 and len(t) > 3:
        return False
    if sum(ch.isalnum() for ch in t) < 0.7 * len(t):
        return False
    return True


def confident_lines(lines):
    hs = sorted(w['h'] for ln in lines for w in ln['w'])
    median_h = hs[len(hs) // 2] if hs else 0
    out = []
    for ln in lines:
        ws = [w for w in ln['w'] if is_confident(w, median_h)]
        if ws:
            out.append({'t': ' '.join(w['t'] for w in ws), 'w': ws})
    return out


def phrase_hit(text, phrase):
    """True if text and phrase (both normalized) overlap contiguously by >= 80% of the shorter
    side, with a minimum of 4 characters (exact equality for shorter strings)."""
    if not text or not phrase:
        return False
    if text == phrase:
        return True
    if min(len(text), len(phrase)) < 4:
        return False
    m = difflib.SequenceMatcher(None, text, phrase, autojunk=False).find_longest_match(
        0, len(text), 0, len(phrase))
    shorter = min(len(text), len(phrase))
    return m.size >= max(4, 0.8 * shorter)


def reviewer_phrases(entry_text):
    """Split a reviewer's visible_text into phrases, dropping parenthetical notes."""
    out = []
    for part in re.split(r'[;|]', entry_text):
        stripped = re.sub(r'\([^)]*\)', ' ', part).strip()
        use = stripped if norm(stripped) else part.strip('() ')
        n = norm(use)
        if len(n) >= 3:
            out.append(n)
    return out


def question_choice_boxes(q, lines, sibling_texts=()):
    mc = q['multipleChoice']
    prompt_words = set()
    for s in (mc['prompt'], q['freeResponse']['prompt'], q['title']):
        prompt_words.update(norm(w) for w in re.findall(r'[^\W_]+', s))
    answer_texts = [mc['correctText']] + list(q['freeResponse'].get('acceptedAnswers', []))
    other_texts = [c['text'] for c in mc['choices'] if c['text'] != mc['correctText']]
    # Answers of sibling questions (same conceptId or same figure) are answer-level targets too.
    answer_texts = answer_texts + [t for t in sibling_texts if t not in answer_texts]
    all_texts = answer_texts + other_texts

    fuzzy_targets = {}
    exact_targets = set()
    skipped = []
    for texts, is_answer in ((answer_texts, True), (other_texts, False)):
        for text in texts:
            fk, ek = keys_of(text)
            if not fk and not ek:
                skipped.append(text)
            gens = generic_in(text)
            for k in fk:
                if not is_answer and k in prompt_words:
                    continue
                fuzzy_targets.setdefault(k, set()).update(gens)
            for k in ek:
                if not is_answer and k in prompt_words:
                    continue
                exact_targets.add(k)
    choice_norms = {norm(t) for t in all_texts if norm(t)}

    boxes, texts = [], []
    for line in lines:
        if not line['w']:
            continue
        whole = False
        hit = set()
        for i, t in line_tokens(line):
            if any(fuzzy(t, k) for k in fuzzy_targets):
                hit.add(i)
            if t in exact_targets:
                whole = True
        ln = norm(line['t'])
        if ln and any(ln == c or (len(c) >= 5 and lev(ln, c) <= 1) for c in choice_norms):
            whole = True
        if not hit and not whole:
            continue
        if whole or len(line['w']) <= 4:
            boxes.extend(word_boxes(line['w']))
        else:
            extra = set()
            for i in hit:
                for j in (i - 1, i + 1):
                    if 0 <= j < len(line['w']) and any(
                            norm(line['w'][j]['t']) in fuzzy_targets[k]
                            for k in fuzzy_targets if fuzzy_targets[k]):
                        extra.add(j)
            for i in sorted(hit | extra):
                w = line['w'][i]
                boxes.append((w['x'], w['y'], w['x'] + w['w'], w['y'] + w['h']))
        texts.append(line['t'])

    # Exact-match check for the answer (for the stats only).
    return boxes, texts, skipped, (fuzzy_targets, exact_targets)


def reviewer_boxes(lines, phrases):
    """Blur lines (or runs of up to 3 adjacent lines) whose text matches a reviewer phrase."""
    boxes, texts, found = [], [], set()
    order = sorted(range(len(lines)), key=lambda i: (lines[i]['w'][0]['y'] if lines[i]['w'] else 0,
                                                       lines[i]['w'][0]['x'] if lines[i]['w'] else 0))
    for start in range(len(order)):
        for size in (1, 2, 3):
            idxs = order[start:start + size]
            if len(idxs) < size:
                break
            window = [lines[i] for i in idxs if lines[i]['w']]
            if not window:
                continue
            wtext = norm(' '.join(l['t'] for l in window))
            for p in phrases:
                if phrase_hit(wtext, p):
                    found.add(p)
                    for l in window:
                        boxes.extend(word_boxes(l['w']))
                        texts.append(l['t'])
    return boxes, texts, found


def pad_of(h):
    return max(3, h // 4)


def apply_blur(im, boxes):
    im = im.copy()
    for x1, y1, x2, y2 in boxes:
        h = max(8, y2 - y1)
        pad = pad_of(h)
        box = (max(0, x1 - pad), max(0, y1 - pad), min(im.width, x2 + pad), min(im.height, y2 + pad))
        if box[2] <= box[0] or box[3] <= box[1]:
            continue  # box lies outside the image
        region = im.crop(box).filter(ImageFilter.GaussianBlur(radius=max(4.0, h * 0.45)))
        im.paste(region, box)
    return im


def covered(x, y, boxes):
    for x1, y1, x2, y2 in boxes:
        h = max(8, y2 - y1)
        pad = pad_of(h)
        if x1 - pad <= x <= x2 + pad and y1 - pad <= y <= y2 + pad:
            return True
    return False


def burn_id(im, qid):
    im = im.copy()
    draw = ImageDraw.Draw(im)
    font = ImageFont.load_default()
    left, top, right, bottom = draw.textbbox((0, 0), qid, font=font)
    w, h = right - left + 6, bottom - top + 6
    draw.rectangle((2, im.height - h - 2, 2 + w, im.height - 2), fill=(0, 0, 0))
    draw.text((5, im.height - h - 2 + 2), qid, fill=(255, 255, 255), font=font)
    return im


def build_siblings(questions):
    """qid -> answer texts of other questions that share its conceptId or its figure asset."""
    def answers(q):
        mc = q['multipleChoice']
        return [mc['correctText']] + list(q['freeResponse'].get('acceptedAnswers', []))
    out = {}
    for q in questions:
        if not (q.get('image') or {}).get('assetId'):
            continue
        sibs = []
        for o in questions:
            if o['id'] == q['id']:
                continue
            same_concept = o.get('conceptId') and o.get('conceptId') == q.get('conceptId')
            same_asset = (o.get('image') or {}).get('assetId') == q['image']['assetId']
            if same_concept or same_asset:
                sibs.extend(answers(o))
        out[q['id']] = sorted(set(t for t in sibs if t))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('bank')
    ap.add_argument('ocr')
    ap.add_argument('out')
    ap.add_argument('review_dir')
    ap.add_argument('--reviews', nargs='*', default=[])
    ap.add_argument('--manual', default=None)
    args = ap.parse_args()
    if os.path.abspath(args.out) == os.path.abspath(args.bank):
        raise SystemExit('refusing to overwrite the input bank')

    img_dir = os.path.join(args.review_dir, 'img')
    imgid_dir = os.path.join(args.review_dir, 'imgid')
    for d_ in (img_dir, imgid_dir):
        os.makedirs(d_, exist_ok=True)

    d = json.load(gzip.open(args.bank))
    with open(args.ocr, encoding='utf-8-sig') as f:
        ocr = json.load(f)
    siblings = build_siblings(d['questions'])
    reviews = {}
    for path in args.reviews:
        for e in json.load(open(path, encoding='utf-8')):
            reviews.setdefault(e['id'], []).append(e['visible_text'])
    manual = json.load(open(args.manual)) if args.manual else {}

    for k in [k for k in d['assets'] if REDACTED_ID.search(k)]:
        del d['assets'][k]

    new_assets = {}
    review = []
    box_records = {}
    stats = {'questions_with_figure': 0, 'redacted': 0, 'left_original': 0,
             'answer_still_visible': [], 'reviewer_phrases_not_found': {}}
    for q in d['questions']:
        img = q.get('image')
        if not img:
            continue
        img.pop('redactedAssetId', None)
        a = img.get('assetId')
        if not a or a not in d['assets']:
            continue
        stats['questions_with_figure'] += 1
        mc = q['multipleChoice']
        raw_lines = ocr.get(a, [])
        lines = confident_lines(raw_lines)  # automatic boxes come from confident text only

        sib_texts = siblings.get(q['id'], [])
        boxes, texts, skipped, (fuzzy_targets, exact_targets) = question_choice_boxes(
            q, lines, sib_texts)
        phrases = []
        for entry in reviews.get(q['id'], []):
            phrases.extend(reviewer_phrases(entry))
        rboxes, rtexts, found = reviewer_boxes(lines, phrases)
        missing = [p for p in phrases if p not in found]
        if missing:
            stats['reviewer_phrases_not_found'][q['id']] = missing
        boxes = sorted(set(boxes + rboxes))
        texts += rtexts
        manual_list = [tuple(mb) for mb in manual.get(q['id'], [])]
        boxes = sorted(set(boxes + manual_list))
        sources = {}
        for b_ in boxes:
            sources[b_] = 'manual' if b_ in manual_list else 'ocr'
        box_records[q['id']] = [[x1, y1, x2 - x1, y2 - y1, sources[(x1, y1, x2, y2)]]
                                for (x1, y1, x2, y2) in boxes]

        src = d['assets'][a]
        im = Image.open(io.BytesIO(base64.b64decode(src['data']))).convert('RGB')
        if boxes:
            key = hashlib.sha1((a + repr(boxes)).encode()).hexdigest()[:10]
            rid = a + '__r' + key
            blurred = apply_blur(im, boxes)
            if rid not in new_assets:
                buf = io.BytesIO()
                blurred.save(buf, 'JPEG', quality=JPEG_QUALITY)
                new_assets[rid] = {'mimeType': 'image/jpeg', 'width': blurred.width,
                                   'height': blurred.height,
                                   'data': base64.b64encode(buf.getvalue()).decode()}
            img['redactedAssetId'] = rid
            q['imageGivesAway'] = False
            stats['redacted'] += 1
        else:
            blurred = im
            stats['left_original'] += 1

        # Stat: a correct-answer word still legible in OCR and not covered by a blur box.
        answer_fuzzy, answer_exact = keys_of(mc['correctText'])
        visible = False
        for line in raw_lines:
            for i, t in line_tokens(line):
                if t in answer_exact or any(fuzzy(t, k) for k in answer_fuzzy):
                    w = line['w'][i]
                    if not covered(w['x'] + w['w'] / 2, w['y'] + w['h'] / 2, boxes):
                        visible = True
                        break
            if visible:
                break
        if visible:
            stats['answer_still_visible'].append(q['id'])

        fname = os.path.join(img_dir, q['id'] + '.jpg')
        blurred.save(fname, 'JPEG', quality=JPEG_QUALITY)
        idname = os.path.join(imgid_dir, q['id'] + '.jpg')
        burn_id(blurred, q['id']).save(idname, 'JPEG', quality=JPEG_QUALITY)
        review.append({'id': q['id'], 'redacted': bool(boxes), 'prompt': mc['prompt'],
                       'answer': mc['correctText'], 'choices': [c['text'] for c in mc['choices']],
                       'img': fname, 'imgid': idname, 'blurred_lines': texts,
                       'reviewer_phrases': phrases, 'reviewer_phrases_not_found': missing,
                       'manual_boxes': manual.get(q['id'], []), 'skipped_choices': skipped})

    d['assets'].update(new_assets)
    stats['new_assets'] = len(new_assets)
    stats['answer_still_visible_count'] = len(stats['answer_still_visible'])
    with gzip.open(args.out, 'wb', compresslevel=9) as f:
        f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
    with open(os.path.join(args.review_dir, 'review.json'), 'w', encoding='utf-8') as f:
        json.dump(review, f, ensure_ascii=False, indent=1)
    with open(os.path.join(args.review_dir, 'boxes.json'), 'w', encoding='utf-8') as f:
        json.dump(box_records, f, ensure_ascii=False)
    print(json.dumps(stats, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
