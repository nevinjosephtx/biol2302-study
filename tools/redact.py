"""Blur answer-revealing words in question figures (per question), store as extra assets.

For every question with a figure:
  * targets = distinctive words of the correct answer (not already in the question),
    plus distinctive words of the other choices (so a single blurred label can't be
    used to guess by elimination) - only applied when the answer itself is visible.
  * OCR word boxes that match a target are blurred; short label lines are blurred whole.
Writes q.image.redactedAssetId (shown before answering) and updates imageGivesAway.
"""
import base64, gzip, hashlib, io, json, re, sys
from PIL import Image, ImageFilter, ImageDraw

BANK = sys.argv[1]
W = 'C:/Users/nevin/projects/biol2302-work/'
d = json.load(gzip.open(BANK))
ocr = json.load(open(W + 'ocrboxes.json', encoding='utf-8-sig'))
STOP = set('the a an of and or in on to for with by from is are be as at into its their this that which '
           'cell cells type types system body only both each other more less than not no all one two'.split())


def words(s):
    return [w for w in re.findall(r'[a-z0-9]+', s.lower()) if len(w) >= 4 and w not in STOP]


def matches(token, key):
    t = re.sub(r'[^a-z0-9]', '', token.lower())
    if len(t) < 3:
        return False
    k = key[:max(5, len(key) - 2)]
    return t.startswith(k) or (len(t) >= 5 and key.startswith(t[:max(5, len(t) - 2)]))


def lines_of(asset):
    data = ocr.get(asset) or []
    if isinstance(data, dict):
        data = [data]
    out = []
    for ln in data:
        ws = ln.get('w') or []
        if isinstance(ws, dict):
            ws = [ws]
        out.append(ws)
    return out


stats = {'questions': 0, 'redacted': 0, 'still': 0}
new_assets = {}
for q in d['questions']:
    a = q['image'].get('assetId')
    q['image'].pop('redactedAssetId', None)
    if not a or a not in d['assets']:
        continue
    stats['questions'] += 1
    prompt = set(words(q['multipleChoice']['prompt'] + ' ' + q['freeResponse']['prompt'] + ' ' + q['title']))
    answer = [w for w in words(q['multipleChoice']['correctText'] + ' ' + ' '.join(q['freeResponse'].get('acceptedAnswers', []))) if w not in prompt]
    others = [w for c in q['multipleChoice']['choices'] if c['id'] != q['multipleChoice']['correctChoiceId']
              for w in words(c['text']) if w not in prompt]
    lines = lines_of(a)
    boxes = []
    answer_seen = False
    for ws in lines:
        hit_answer = [w for w in ws if any(matches(w['t'], k) for k in answer)]
        hit_other = [w for w in ws if any(matches(w['t'], k) for k in others)]
        if hit_answer:
            answer_seen = True
        hits = hit_answer + [w for w in hit_other if w not in hit_answer]
        if not hits:
            continue
        if len(ws) <= 4:          # a short label: hide the whole label
            xs = [w['x'] for w in ws]; ys = [w['y'] for w in ws]
            x2 = [w['x'] + w['w'] for w in ws]; y2 = [w['y'] + w['h'] for w in ws]
            boxes.append((min(xs), min(ys), max(x2), max(y2), 'answer' if hit_answer else 'other'))
        else:
            for w in hits:
                boxes.append((w['x'], w['y'], w['x'] + w['w'], w['y'] + w['h'], 'answer' if w in hit_answer else 'other'))
    if not answer_seen:
        q['imageGivesAway'] = False if not q.get('imageGivesAway') else q['imageGivesAway']
        continue
    key = hashlib.md5((a + repr(sorted(boxes))).encode()).hexdigest()[:10]
    rid = a + '__r' + key
    if rid not in new_assets:
        src = d['assets'][a]
        im = Image.open(io.BytesIO(base64.b64decode(src['data']))).convert('RGB')
        for (x1, y1, x2, y2, _) in boxes:
            h = max(8, y2 - y1)
            pad = max(3, h // 4)
            box = (max(0, x1 - pad), max(0, y1 - pad), min(im.width, x2 + pad), min(im.height, y2 + pad))
            region = im.crop(box)
            region = region.filter(ImageFilter.GaussianBlur(radius=max(4, h * 0.45)))
            im.paste(region, box)
        buf = io.BytesIO()
        im.save(buf, 'JPEG', quality=82)
        new_assets[rid] = {'mimeType': 'image/jpeg', 'width': im.width, 'height': im.height,
                           'data': base64.b64encode(buf.getvalue()).decode()}
    q['image']['redactedAssetId'] = rid
    q['imageGivesAway'] = False
    stats['redacted'] += 1

# remove stale redacted assets from earlier runs, add new ones
for k in [k for k in d['assets'] if '__r' in k]:
    del d['assets'][k]
d['assets'].update(new_assets)
stats['still'] = sum(1 for q in d['questions'] if q.get('imageGivesAway'))
stats['new_assets'] = len(new_assets)
with gzip.open(BANK, 'wb', compresslevel=9) as f:
    f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
print(stats)
