"""Write chapter-matched YouTube videos into the question bank.

videos.json = {"q": {qid: [videoId, startSeconds, score, how, chapterTitle]}, "v": {videoId: [title, channel, lengthSeconds]}}
Every question gets q.video = {id, title, channel, startSeconds, chapter, url} with an explicit &t=<N>s.
Questions without a match keep no video (reported).
"""
import gzip, json, sys

bank_path, picks_path = sys.argv[1], sys.argv[2]
d = json.load(gzip.open(bank_path))
p = json.load(open(picks_path, encoding='utf-8'))
missing = []
for q in d['questions']:
    pick = p['q'].get(q['id'])
    if not pick:
        missing.append(q['id'])
        q['video'] = None
        q['videoStatus'] = 'searching for an English video with a timestamp'
        continue
    vid, t, score, how, chapter = pick
    title, channel, length = p['v'][vid]
    q['video'] = {
        'id': vid, 'title': title, 'channel': channel, 'startSeconds': int(t),
        'chapter': chapter, 'lengthSeconds': int(length),
        'url': f'https://www.youtube.com/watch?v={vid}&t={int(t)}s',
    }
    q['videoStatus'] = 'verified'
    q['video']['match'] = 'chapter' if how.startswith('chapter') else 'short clip'
d.setdefault('qa', {})['verifiedVideoCount'] = sum(1 for q in d['questions'] if q['video'])
with gzip.open(bank_path, 'wb', compresslevel=9) as f:
    f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
print('with video:', len(d['questions']) - len(missing), 'missing:', len(missing), missing[:20])
