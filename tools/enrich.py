"""Add slide references, chapters and image-giveaway flags to the question bank (in place)."""
import gzip, json, re, sys

BANK = sys.argv[1]
W = 'C:/Users/nevin/projects/biol2302-work/'
DECKS = ['IM', 'RS', 'DG', 'UR', 'RP']
CHAPTERS = [  # lecture order 1-5 (user choice)
    {'id': 'IM', 'number': 1, 'name': 'Immune System', 'slideCount': 0},
    {'id': 'RS', 'number': 2, 'name': 'Respiratory System', 'slideCount': 0},
    {'id': 'DG', 'number': 3, 'name': 'Digestive System', 'slideCount': 0},
    {'id': 'UR', 'number': 4, 'name': 'Urinary System', 'slideCount': 0},
    {'id': 'RP', 'number': 5, 'name': 'Reproductive System', 'slideCount': 0},
]
d = json.load(gzip.open(BANK))
txt = {k: {s['n']: (s['text'] + ' ' + (s['notes'] or '')).lower()
           for s in json.load(open(W + 'png/' + k + '.json', encoding='utf-8-sig'))} for k in DECKS}
for c in CHAPTERS:
    c['slideCount'] = len(txt[c['id']])
ocr = json.load(open(W + 'ocr.json', encoding='utf-8-sig'))
STOP = set('the a an of and or in on to for with by from is are be as at into its their this that which cell cells vs not'.split())


def words(s, n=3):
    return [w for w in re.findall(r'[a-z0-9]+', s.lower()) if len(w) >= n and w not in STOP]


def slides_of(loc):
    m = re.match(r'\s*Slides?\s+([^/]+?)(?:,\s*Table[^/]*)?\s*/', loc)
    if not m:
        return []
    out = []
    for part in re.split(r',\s*', m.group(1)):
        r = re.match(r'(\d+)\s*[-–]\s*(\d+)', part)
        if r:
            out += list(range(int(r.group(1)), int(r.group(2)) + 1))
        elif part.strip().isdigit():
            out.append(int(part))
    return out


giveaways = 0
for q in d['questions']:
    a = q['image'].get('assetId') or ''
    m = re.match(r'([A-Z]{2})_s(\d+)', a)
    deck = q['unitId'] if q['unitId'] in DECKS else (m.group(1) if m else None)
    if deck is None:  # integration item without a deck image: use first related concept's unit
        rel = [c for c in q['source'].get('relatedConceptIds', [])] + re.findall(r'\b([A-Z]{2})\d\d\b', q['source']['locator'])
        deck = next((r[:2] for r in rel if r[:2] in DECKS), 'IM')
    pages = slides_of(q['source']['locator'])
    img = int(m.group(2)) if m and m.group(1) == deck else None
    if img and img not in pages:
        pages = [img] + pages
    pages = [p for p in pages if 1 <= p <= len(txt[deck])]
    if not pages:  # no slide cited: best keyword match in the deck
        kw = words(q['title'] + ' ' + q['concept'], 4)
        best = max(txt[deck], key=lambda s: sum(w[:6] in txt[deck][s] for w in kw))
        pages = [best]
    # keep only the cited slides, at most 5, centred on the first cited slide
    pages = sorted(dict.fromkeys(pages))[:5]
    q['slides'] = {'deck': deck, 'pages': pages}
    q['chapterId'] = deck

    flag = False
    if a and a in ocr:
        text = ' '.join(words(ocr[a] or ''))
        prompt = set(words(q['multipleChoice']['prompt'] + ' ' + q['freeResponse']['prompt'] + ' ' + q['title']))
        key = [w for w in words(q['multipleChoice']['correctText']) if w not in prompt]
        hit = [w for w in key if re.search(r'\b' + re.escape(w[:max(5, len(w) - 2)]), text)]
        flag = bool(key) and len(hit) / len(key) >= 0.8 and any(len(w) >= 6 for w in hit)
    q['imageGivesAway'] = flag
    giveaways += flag

d['chapters'] = CHAPTERS
with gzip.open(BANK, 'wb', compresslevel=9) as f:
    f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
print('questions', len(d['questions']), 'giveaways', giveaways)
