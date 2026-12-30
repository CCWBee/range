"""Draws the record that `node tools/test_rumble.mjs --out DIR` leaves: both motors against time over a whole sortie, events named, and
each feeling close up on one scale. The strong motor stands above the line and the weak one hangs below it.
    python tools/rumble_chart.py DIR      writes DIR/sortie.png and DIR/feelings.png"""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

STRONG, WEAK, INK, PALE = '#1f5fa8', '#b4572a', '#22272b', '#8b949b'
out = Path(sys.argv[1])
record = json.loads((out / 'sortie.json').read_text())
calls, events = record['calls'], record['events']


def steps(start, end):
    """What each motor was asked for between two moments, as corners. An effect holds until the next call or its own end."""
    t, s, w = [start], [0], [0]
    for i, c in enumerate(calls):
        after = calls[i + 1]['t'] if i + 1 < len(calls) else record['end']
        if c.get('stop') or c['t'] > end or after < start:
            continue
        stop = min(after, c['t'] + c['length'])
        t += [c['t'], c['t'], stop, stop]
        s += [0, c['strong'], c['strong'], 0]
        w += [0, c['weak'], c['weak'], 0]
    return t + [end], s + [0], w + [0]


def draw(ax, start, end, scale=1000):
    t, s, w = steps(start, end)
    x = [(v - start) / scale if scale == 1 else v / 1000 for v in t]
    ax.fill_between(x, s, color=STRONG, linewidth=0)
    ax.fill_between(x, [-v for v in w], color=WEAK, linewidth=0)
    ax.axhline(0, color=INK, linewidth=.6)
    ax.set_ylim(-1.05, 1.05)
    ax.set_yticks([-1, -.34, 0, .34, 1], ['1', '0.34', '0', '0.34', '1'])
    ax.grid(axis='y', color='#e3e6e8', linewidth=.6)
    ax.set_axisbelow(True)
    ax.tick_params(labelsize=8, colors=INK, length=2)
    for side in ('top', 'right', 'left', 'bottom'):
        ax.spines[side].set_visible(False)


SPAN = 46000
rows = int(record['end'] // SPAN) + 1
fig, axes = plt.subplots(rows, 1, figsize=(17, 1.75 * rows + 1), gridspec_kw={'hspace': .75, 'left': .035, 'right': .99, 'top': .945, 'bottom': .03})
for i, ax in enumerate(axes):
    a, b = i * SPAN, (i + 1) * SPAN
    draw(ax, a, b)
    ax.set_xlim(a / 1000, b / 1000)
    level, last = 0, -9e9
    for e in sorted((e for e in events if a <= e['t'] < b), key=lambda e: e['t']):
        level = level + 1 if e['t'] - last < 1500 else 0
        last = e['t']
        ax.annotate(e['name'], (e['t'] / 1000, 1.05), xytext=(0, 2 + 9 * level), textcoords='offset points', fontsize=8.5, color=INK, annotation_clip=False)
        ax.plot([e['t'] / 1000] * 2, [.95, 1.05], color=INK, linewidth=.8, clip_on=False)
    for p in record['parts']:
        if a <= p['t'] < b:
            ax.text(p['t'] / 1000, -1.0, p['name'], fontsize=8.5, color=PALE, va='bottom')
fig.text(.035, .985, 'A whole sortie, seconds.', fontsize=12, color=INK, va='top')
fig.text(.165, .985, 'Strong motor, above the line', fontsize=12, color=STRONG, va='top')
fig.text(.34, .985, 'Weak motor, below it', fontsize=12, color=WEAK, va='top')
fig.savefig(out / 'sortie.png', dpi=110, facecolor='white')

names = list(dict.fromkeys(e['name'] for e in events))
fig, axes = plt.subplots(3, 3, figsize=(15, 8.4), gridspec_kw={'hspace': .45, 'wspace': .12, 'left': .04, 'right': .99, 'top': .9, 'bottom': .05})
for ax in axes.flat:
    ax.set_visible(False)
for ax, name in zip(axes.flat, names):
    ax.set_visible(True)
    # The one that stands furthest from any other.
    e = max((e for e in events if e['name'] == name), key=lambda e: min(abs(e['t'] - o['t']) for o in events if o is not e))
    draw(ax, e['t'] - 200, e['t'] + 1000, 1)
    ax.set_xlim(0, 1200)
    ax.set_xticks([200, 400, 600, 800, 1000, 1200], ['0', '0.2', '0.4', '0.6', '0.8', '1 s'])
    ax.set_title(f"{name}, force {e['force']:.2f}", fontsize=10.5, color=INK, loc='left')
fig.text(.04, .975, 'Each feeling as it came in the sortie, with whatever level lay under it.', fontsize=12, color=INK, va='top')
fig.text(.46, .975, 'Strong motor, above the line', fontsize=12, color=STRONG, va='top')
fig.text(.65, .975, 'Weak motor, below it', fontsize=12, color=WEAK, va='top')
fig.savefig(out / 'feelings.png', dpi=110, facecolor='white')
print('wrote', out / 'sortie.png', out / 'feelings.png')
