#!/usr/bin/env python3
"""OCR every figure asset in the question bank, merging RapidOCR and Tesseract.

usage: python3 tools/ocr.py BANK.json.gz OUT.json

Each asset is upscaled 3x (LANCZOS) before OCR and its boxes are mapped back to the
original pixels. Output format (same shape as the old ocrboxes.json):

  {asset_id: [{"t": line text, "w": [{"t": word, "x": .., "y": .., "w": .., "h": ..}, ...]}, ...]}

Engines: RapidOCR (line boxes, split into words by character share) and Tesseract
(true word boxes via image_to_data, sparse-text psm 11). Both are kept as a union.
Overlapping boxes are deduplicated: identical text collapses into one word; when two
boxes overlap but read differently, the higher-confidence reading is kept as "t" and
the other reading is stored in "alt" so redact.py can still match it.
"""
import base64
import gzip
import io
import json
import re
import sys

import numpy as np
import pytesseract
from PIL import Image, ImageOps
from pytesseract import Output
from rapidocr_onnxruntime import RapidOCR

SCALE = 3
TESS_PSMS = (11, 12, 6)  # sparse text, sparse text with OSD, single block
RAPID_KWARGS = {'box_thresh': 0.3, 'unclip_ratio': 2.0, 'text_score': 0.3}  # low-confidence labels too


def load_image(asset):
    return Image.open(io.BytesIO(base64.b64decode(asset['data']))).convert('RGB')


def rapid_words(engine, big):
    """Word boxes (in upscaled pixels) from RapidOCR line results."""
    arr = np.array(big)[:, :, ::-1]  # RapidOCR expects BGR
    result, _ = engine(arr)
    out = []
    for quad, text, score in (result or []):
        text = str(text).strip()
        if text:
            xs = [p[0] for p in quad]
            ys = [p[1] for p in quad]
            x1, y1, x2, y2 = min(xs), min(ys), max(xs), max(ys)
            total = len(text)
            for m in re.finditer(r'\S+', text):
                fx1 = x1 + (x2 - x1) * m.start() / total
                fx2 = x1 + (x2 - x1) * m.end() / total
                out.append({'t': m.group(), 'x1': fx1, 'y1': y1, 'x2': fx2, 'y2': y2,
                            'conf': float(score), 'src': 'rapid'})
    return out


def tess_words(big):
    """Word boxes (in upscaled pixels) from Tesseract: several page modes, plus a grayscale
    autocontrast pass for labels on coloured backgrounds."""
    out = []
    gray = ImageOps.autocontrast(ImageOps.grayscale(big))
    for img in (big, gray):
        for psm in TESS_PSMS:
            out.extend(_tess_pass(img, psm))
    return out


def _tess_pass(big, psm):
    d = pytesseract.image_to_data(big, output_type=Output.DICT, config=f'--psm {psm}')
    out = []
    for i, raw in enumerate(d['text']):
        t = raw.strip()
        try:
            conf = float(d['conf'][i])
        except (TypeError, ValueError):
            conf = -1
        if not t or conf < 0:
            continue
        x, y = d['left'][i], d['top'][i]
        out.append({'t': t, 'x1': x, 'y1': y, 'x2': x + d['width'][i], 'y2': y + d['height'][i],
                    'conf': conf / 100.0, 'src': 'tess'})
    return out


def iou(a, b):
    ix = max(0.0, min(a['x2'], b['x2']) - max(a['x1'], b['x1']))
    iy = max(0.0, min(a['y2'], b['y2']) - max(a['y1'], b['y1']))
    inter = ix * iy
    if inter <= 0:
        return 0.0
    area_a = (a['x2'] - a['x1']) * (a['y2'] - a['y1'])
    area_b = (b['x2'] - b['x1']) * (b['y2'] - b['y1'])
    return inter / max(1e-6, min(area_a, area_b))


def norm(t):
    return re.sub(r'[^a-z0-9]', '', t.lower())


def dedupe(words):
    """Union of both engines; collapse overlapping boxes (keep best reading, keep alt)."""
    words = sorted(words, key=lambda w: -w['conf'])
    kept = []
    for w in words:
        hit = None
        for k in kept:
            if iou(w, k) > 0.5:
                hit = k
                break
        if hit is None:
            kept.append(w)
        elif norm(w['t']) != norm(hit['t']) and w['t'] not in hit.setdefault('alt', []):
            hit['alt'].append(w['t'])
    return kept


def group_lines(words):
    """Cluster word boxes into lines (same baseline, close horizontally), reading order."""
    words = sorted(words, key=lambda w: ((w['y1'] + w['y2']) / 2, w['x1']))
    lines = []
    for w in words:
        cy = (w['y1'] + w['y2']) / 2
        h = w['y2'] - w['y1']
        best = None
        for ln in lines:
            lcy = (ln['y1'] + ln['y2']) / 2
            lh = ln['y2'] - ln['y1']
            if abs(cy - lcy) > 0.5 * min(h, lh):
                continue
            gap = max(w['x1'] - ln['x2'], ln['x1'] - w['x2'], 0)
            if gap > 3.0 * max(h, lh):
                continue
            best = ln
            break
        if best is None:
            lines.append({'y1': w['y1'], 'y2': w['y2'], 'x1': w['x1'], 'x2': w['x2'], 'words': [w]})
        else:
            best['words'].append(w)
            best['x1'] = min(best['x1'], w['x1'])
            best['x2'] = max(best['x2'], w['x2'])
            best['y1'] = min(best['y1'], w['y1'])
            best['y2'] = max(best['y2'], w['y2'])
    lines.sort(key=lambda ln: (ln['y1'], ln['x1']))
    out = []
    for ln in lines:
        ws = sorted(ln['words'], key=lambda w: w['x1'])
        entry_words = []
        for w in ws:
            e = {'t': w['t'], 'x': round(w['x1']), 'y': round(w['y1']),
                 'w': round(w['x2'] - w['x1']), 'h': round(w['y2'] - w['y1']),
                 'c': round(float(w['conf']), 3)}
            if w.get('alt'):
                e['alt'] = w['alt']
            entry_words.append(e)
        out.append({'t': ' '.join(w['t'] for w in ws), 'w': entry_words})
    return out


def to_original(words):
    for w in words:
        for k in ('x1', 'y1', 'x2', 'y2'):
            w[k] = w[k] / SCALE
    return words


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    bank_path, out_path = sys.argv[1], sys.argv[2]
    bank = json.load(gzip.open(bank_path))
    engine = RapidOCR(**RAPID_KWARGS)
    result = {}
    stats = {'assets': 0, 'rapid_words': 0, 'tess_words': 0, 'merged_words': 0, 'lines': 0}
    for asset_id, asset in bank['assets'].items():
        big = load_image(asset).resize(
            (asset['width'] * SCALE, asset['height'] * SCALE), Image.LANCZOS)
        rw = rapid_words(engine, big)
        tw = tess_words(big)
        stats['rapid_words'] += len(rw)
        stats['tess_words'] += len(tw)
        words = dedupe(to_original(rw + tw))
        stats['merged_words'] += len(words)
        lines = group_lines(words)
        stats['lines'] += len(lines)
        result[asset_id] = lines
        stats['assets'] += 1
        print(f"{asset_id}: rapid={len(rw)} tess={len(tw)} words={len(words)} lines={len(lines)}",
              flush=True)
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False)
    print(json.dumps(stats))


if __name__ == '__main__':
    main()
