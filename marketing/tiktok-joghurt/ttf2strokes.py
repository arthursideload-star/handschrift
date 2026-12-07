"""Macht aus einer gleichmäßig breiten Handschrift-TTF (z. B. Patrick Hand, OFL) eine Einstrich-Schrift
im Format der App ({version:1, glyphs:{ch:[{s:[[x,y,p,…],…]}]}}; Grundlinie 0, Großbuchstabenhöhe −1).
Weg: Glyphe groß rendern → Skelett (scikit-image) → Pfade verfolgen → kurze Sporne weg → glätten.
Nur für die Video-Demo („Jonas' Schrift“); echte Nutzer zeichnen ihre Buchstaben selbst.

  python3 ttf2strokes.py fonts/PatrickHand-Regular.ttf schrift.json
"""
import json
import math
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from skimage.measure import label
from skimage.morphology import skeletonize

SRC, OUT = sys.argv[1], sys.argv[2]
SIZE = 360
CHARS = ("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÄÖÜäöüß0123456789"
         ".,:;!?-+=()/\"'<>*%&_#§€@[]")
font = ImageFont.truetype(SRC, SIZE)
PAD = 120
NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def render(ch):
    w = int(font.getlength(ch)) + 2 * PAD
    h = SIZE * 2 + PAD
    im = Image.new('L', (w, h), 0)
    ImageDraw.Draw(im).text((PAD, SIZE * 1.3), ch, font=font, fill=255, anchor='ls')
    return np.array(im) > 128, SIZE * 1.3


def cap_height():
    m, base = render('H')
    ys = np.where(m.any(axis=1))[0]
    return base - ys.min()


CAP = cap_height()


def neighbors(sk, y, x):
    out = []
    for dy, dx in NB:
        yy, xx = y + dy, x + dx
        if 0 <= yy < sk.shape[0] and 0 <= xx < sk.shape[1] and sk[yy, xx]:
            out.append((yy, xx))
    return out


def trace(sk):
    pts = set(zip(*np.where(sk)))
    deg = {p: len(neighbors(sk, *p)) for p in pts}
    nodes = {p for p in pts if deg[p] != 2}
    used = set()  # edges as frozenset pairs
    paths = []

    def walk(start, nxt):
        path = [start, nxt]
        used.add(frozenset((start, nxt)))
        prev, cur = start, nxt
        while cur not in nodes:
            cand = [n for n in neighbors(sk, *cur) if n != prev and frozenset((cur, n)) not in used]
            if not cand:
                break
            # bevorzugt orthogonale Nachbarn (vermeidet Abkürzungen an Ecken)
            cand.sort(key=lambda n: abs(n[0] - cur[0]) + abs(n[1] - cur[1]))
            n = cand[0]
            used.add(frozenset((cur, n)))
            path.append(n)
            prev, cur = cur, n
            if cur == start:
                break
        return path

    for n0 in nodes:
        for nb in neighbors(sk, *n0):
            if frozenset((n0, nb)) not in used:
                paths.append(walk(n0, nb))
    # Ringe ohne Knoten (o, 0 …)
    rest = [p for p in pts if p not in nodes and all(frozenset((p, n)) not in used for n in neighbors(sk, *p))]
    seen = set()
    for p in rest:
        if p in seen:
            continue
        nb = neighbors(sk, *p)
        if not nb:
            continue
        nodes.add(p)
        path = walk(p, nb[0])
        nodes.discard(p)
        seen.update(path)
        paths.append(path)
    return paths, deg


def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = np.array(pts[0], float), np.array(pts[-1], float)
    ab = b - a
    L = np.hypot(*ab)
    if L < 1:  # geschlossener Ring: Abstand zum Startpunkt
        d = [math.dist(p, pts[0]) for p in pts[1:-1]]
    else:
        d = [abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / L for p in pts[1:-1]]
    i = int(np.argmax(d)) + 1
    if d[i - 1] > eps:
        return rdp(pts[: i + 1], eps)[:-1] + rdp(pts[i:], eps)
    return [pts[0], pts[-1]]


def chaikin(pts, it=2):
    for _ in range(it):
        if len(pts) < 3:
            return pts
        out = [pts[0]]
        for p, q in zip(pts, pts[1:]):
            out.append((0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]))
            out.append((0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]))
        out.append(pts[-1])
        pts = out
    return pts


def merge(paths):
    """Fügt Pfade an gemeinsamen Enden zusammen, wenn die Richtung weiterläuft (weniger Einzelstriche)."""
    paths = [list(p) for p in paths]
    changed = True
    while changed:
        changed = False
        for i in range(len(paths)):
            for j in range(len(paths)):
                if i == j or not paths[i] or not paths[j]:
                    continue
                a, b = paths[i], paths[j]
                for ra in (False, True):
                    for rb in (False, True):
                        A = a[::-1] if ra else a
                        B = b[::-1] if rb else b
                        if math.dist(A[-1], B[0]) <= 2.5 and A[0] != A[-1] and B[0] != B[-1]:
                            v1 = np.subtract(A[-1], A[max(0, len(A) - 12)])
                            v2 = np.subtract(B[min(len(B) - 1, 11)], B[0])
                            n1, n2 = np.hypot(*v1), np.hypot(*v2)
                            if n1 and n2 and np.dot(v1, v2) / (n1 * n2) > 0.55:
                                paths[i] = A + B[1:]
                                paths[j] = []
                                changed = True
                                break
                    if changed:
                        break
                if changed:
                    break
            if changed:
                break
        paths = [p for p in paths if p]
    return paths


def glyph(ch):
    m, base = render(ch)
    if not m.any():
        return None
    sk = skeletonize(m)
    paths, deg = trace(sk)
    spur = SIZE * 0.045
    good = []
    for p in paths:
        L = sum(math.dist(p[k], p[k + 1]) for k in range(len(p) - 1))
        ends_free = deg.get(p[0], 2) == 1 or deg.get(p[-1], 2) == 1
        if L < spur and ends_free and len(paths) > 1:
            continue  # Sporn
        if L < 3:
            continue
        good.append([(x, y) for y, x in p])
    good = merge(good)
    strokes = []
    for p in good:
        s = chaikin(rdp(p, 1.2), 2)
        flat = []
        for x, y in s:
            flat += [round((x - PAD) / CAP, 4), round((y - base) / CAP, 4), 0.5]
        if len(flat) >= 6:
            strokes.append(flat)
    # Punkte (i, j, ä, :, ., !): kleine Bildteile, deren Skelett als Sporn wegfiele → kurzer Punkt-Strich
    lab, n = label(m, return_num=True)
    for k in range(1, n + 1):
        ys, xs = np.where(lab == k)
        if max(np.ptp(ys), np.ptp(xs)) < SIZE * 0.16:
            cx, cy = xs.mean(), ys.mean()
            r = max(np.ptp(ys), np.ptp(xs)) * 0.18
            dot = []
            for a in range(0, 360, 60):
                dot += [round((cx - PAD + r * math.cos(math.radians(a))) / CAP, 4), round((cy - base + r * math.sin(math.radians(a))) / CAP, 4), 0.5]
            strokes.append(dot)
    return strokes


def variant(strokes, k, rnd):
    sx = 1 + 0.035 * k
    sy = 1 - 0.02 * k
    sh = 0.03 * k
    out = []
    for st in strokes:
        o = []
        for i in range(0, len(st), 3):
            x, y = st[i], st[i + 1]
            o += [round(x * sx - y * sh + rnd.uniform(-0.006, 0.006), 4), round(y * sy + rnd.uniform(-0.006, 0.006), 4), 0.5]
        out.append(o)
    return {'s': out}


rnd = random.Random(7)
glyphs = {}
for ch in CHARS:
    st = glyph(ch)
    if st:
        glyphs[ch] = [variant(st, 0, rnd), variant(st, 1, rnd), variant(st, -1, rnd)]
json.dump({'version': 1, 'glyphs': glyphs}, open(OUT, 'w'))
print(len(glyphs), 'Zeichen, Großbuchstabenhöhe', CAP, 'px')
