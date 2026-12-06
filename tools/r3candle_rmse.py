#!/usr/bin/env python3
"""Pixel difference for the candle perceptibility pairs (tools/r3candle_percept.cjs).

For every distance row that has both an ON and an OFF crop, run ImageMagick's `compare -metric RMSE`
and record the number on a 0-255 scale (compare reports a 0..1 fraction of the maximum channel
range). Nothing else: the driver already proved the served bytes were the artifact; this only measures
how different two identical framings of the same world look when one candle light is compiled or not.

  python3 tools/r3candle_rmse.py playtests/.../candle_percept/manifest_gated.json
"""
import json, subprocess, sys, os

def main():
    man_path = sys.argv[1]
    d = os.path.dirname(os.path.abspath(man_path))
    man = json.load(open(man_path))
    rows = []
    for r in man.get('dists', []):
        p = r.get('pairs') or {}
        if not (p.get('on') and p.get('off')):
            rows.append({'intendedM': r.get('intendedM'), 'err': r.get('err', 'no pair')})
            continue
        a, b = os.path.join(d, p['on']), os.path.join(d, p['off'])
        proc = subprocess.run(['compare', '-metric', 'RMSE', a, b, 'null:'],
                              capture_output=True, text=True)
        txt = (proc.stderr or proc.stdout).strip()
        # e.g. "1234.5 (0.0188426)" on an 8-bit quantum of 65535 or 255 depending on build
        frac = None
        if '(' in txt and ')' in txt:
            try:
                frac = float(txt.split('(')[1].split(')')[0])
            except ValueError:
                frac = None
        rows.append({'intendedM': r.get('intendedM'), 'actualM': r.get('actualM'),
                     'rmse_0_255': None if frac is None else round(frac * 255, 3),
                     'rmse_raw': txt[:60], 'on': p['on'], 'off': p['off']})
        print(f"  {r.get('intendedM'):>3} m  RMSE {rows[-1]['rmse_0_255']} / 255  ({txt[:40]})")
    out = {'manifest': os.path.basename(man_path), 'label': man.get('label'),
           'servedBundle': man.get('servedBundle'), 'pageBuild': man.get('pageBuild'),
           'metric': 'ImageMagick compare -metric RMSE on identical 260px crops, scaled to 0-255',
           'rows': rows, 'hostLoad': man.get('hostLoadAtEnd')}
    op = man_path.replace('manifest_', 'rmse_')
    json.dump(out, open(op, 'w'), indent=1)
    print('wrote', op)

if __name__ == '__main__':
    main()
