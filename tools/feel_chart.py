"""Draws what `node tools/test_feel.mjs --record FILE before=DIR live=DIR new=DIR` writes: bank, turn, height, speed and load against
time for each version, one column for each lean of the phone.
    python tools/feel_chart.py FILE OUT.png"""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

INK, PALE, GRID = '#22272b', '#5f6b74', '#e3e6e8'
LOOK = {'before': ('#8b949b', 1.6, (0, (4, 2))), 'live': ('#b4572a', 1.8, '-'), 'new': ('#1f5fa8', 2.4, '-')}
ROWS = [('Bank, degrees', 1), ('Turned, degrees', 2), ('Height gained or lost, m', 3), ('Speed, m/s', 4), ('Load, g', 5)]

flights = json.loads(Path(sys.argv[1]).read_text())
out = Path(sys.argv[2])
out.parent.mkdir(parents=True, exist_ok=True)
leans = list(next(iter(flights.values())))

plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10, 'text.color': INK, 'axes.labelcolor': INK, 'xtick.color': PALE, 'ytick.color': PALE})
fig, axes = plt.subplots(len(ROWS), len(leans), figsize=(13, 15), sharex=True, sharey='row')
for r, (name, k) in enumerate(ROWS):
    for c, lean in enumerate(leans):
        ax = axes[r][c]
        for version, by_lean in flights.items():
            colour, width, dash = LOOK[version]
            rows = by_lean[lean]
            ax.plot([p[0] for p in rows], [p[k] for p in rows], color=colour, lw=width, ls=dash, label=version)
        ax.grid(color=GRID, lw=.7)
        ax.set_axisbelow(True)
        for side in ('top', 'right', 'left', 'bottom'):
            ax.spines[side].set_visible(False)
        ax.tick_params(length=0)
        ax.set_xlim(0, 10)
        if r == 0:
            ax.set_title(f'{lean} degrees of phone', loc='left', fontsize=12, fontweight='bold')
        if c == 0:
            ax.set_ylabel(name)
        if r == len(ROWS) - 1:
            ax.set_xlabel('Seconds since the lean')
fig.suptitle('A lean alone, from 200 m/s with full dry power', x=.065, y=.985, ha='left', fontsize=15, fontweight='bold')
lines, names = axes[0][0].get_legend_handles_labels()
fig.legend(lines, names, loc='upper right', ncols=3, frameon=False, fontsize=11, bbox_to_anchor=(.985, .99))
fig.align_ylabels()
fig.tight_layout(rect=(0, 0, 1, .965))
fig.savefig(out, dpi=110)
print(out)
