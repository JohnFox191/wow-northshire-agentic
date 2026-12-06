#!/usr/bin/env python3
"""Pixel difference for the candle perceptibility pairs (tools/r3candle_percept.cjs).

For every distance row this computes BOTH halves of the only comparison that means anything here:

    signal = distance(ON shot, OFF shot)      what the light is worth in the frame
    floor  = distance(ON shot, second ON shot) what the INSTRUMENT is worth

The second half is not a nicety. The candle FLICKERS — the same held state reports intensity 2.71 on one
row and 2.11 on another, straight out of the manifest's own hold records — so an on/off difference is
partly animation phase, and a curve with no floor cannot say which of its numbers are bigger than its own
noise. The committed rmse_before.json (no control rows) is kept and disbelieved for a second reason now:
its numbers are uninterpretable in absolute terms, not merely mislabelled.

Two metrics per pair, because they answer different questions:

    RMSE  (compare -metric RMSE)     the average magnitude of the difference
    AE    (compare -metric AE -fuzz 2%)  HOW MANY pixels differ at all, as a fraction of the crop

A candle 60 m away occupies a handful of pixels, so a big RMSE concentrated in 40 pixels of a 67 600-pixel
crop is a different claim from the same RMSE spread over the crop. 'Perceptible' is about area and
contrast together, so both are printed and neither is allowed to carry a conclusion alone.

The verdict rule is fixed here, in the tool, rather than in prose afterwards:

    signal/floor < 3      not resolvable above the instrument's own noise at that distance
    changed fraction < 1/1000 of the crop   too few pixels to be a candle anyone is looking at

  python3 tools/r3candle_rmse.py playtests/.../candle_percept/manifest_gated.json
"""
import json, subprocess, sys, os

CROP_AREA = 260 * 260


def compare(metric, a, b, fuzz=None):
    cmd = ['compare', '-metric', metric]
    if fuzz:
        cmd += ['-fuzz', fuzz]
    cmd += [a, b, 'null:']
    proc = subprocess.run(cmd, capture_output=True, text=True)
    return (proc.stderr or proc.stdout).strip()


def rmse_255(txt):
    """`compare -metric RMSE` prints e.g. '1234.5 (0.0188426)' — take the fraction, scale to 0-255."""
    if '(' in txt and ')' in txt:
        try:
            return round(float(txt.split('(')[1].split(')')[0]) * 255, 3)
        except ValueError:
            return None
    return None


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
        on = os.path.join(d, p['on'])
        off = os.path.join(d, p['off'])
        sig_rmse_txt = compare('RMSE', on, off)
        sig_ae_txt = compare('AE', on, off, fuzz='2%')
        row = {'intendedM': r.get('intendedM'), 'actualM': r.get('actualM'),
               'signalRmse_0_255': rmse_255(sig_rmse_txt),
               'signalChangedPx': int(sig_ae_txt.split()[0]) if sig_ae_txt.split()[:1] and sig_ae_txt.split()[0].isdigit() else None,
               'signal': {'on': p['on'], 'off': p['off']}}
        if row['signalChangedPx'] is not None:
            row['signalChangedFraction'] = round(row['signalChangedPx'] / CROP_AREA, 6)
        # the control: same state twice, same crop, ~1.5 s apart
        if p.get('on_b'):
            onb = os.path.join(d, p['on_b'])
            fl_rmse_txt = compare('RMSE', on, onb)
            fl_ae_txt = compare('AE', on, onb, fuzz='2%')
            row['floorRmse_0_255'] = rmse_255(fl_rmse_txt)
            row['floorChangedPx'] = int(fl_ae_txt.split()[0]) if fl_ae_txt.split()[:1] and fl_ae_txt.split()[0].isdigit() else None
            if row['floorChangedPx'] is not None:
                row['floorChangedFraction'] = round(row['floorChangedPx'] / CROP_AREA, 6)
            row['control'] = {'on': p['on'], 'on_b': p['on_b']}
            if row.get('floorRmse_0_255'):
                row['ratioSignalOverFloor'] = round(row['signalRmse_0_255'] / row['floorRmse_0_255'], 2)
            row['resolvableAboveNoise'] = bool(row.get('ratioSignalOverFloor', 0) >= 3
                                               and (row.get('signalChangedFraction') or 0) >= 0.001)
        else:
            row['controlMissing'] = ('no same-state pair: this row has no floor, so its RMSE cannot be '
                                     'called perceptible or imperceptible — the flicker is unmeasured here')
            row['resolvableAboveNoise'] = None
        rows.append(row)
        print(f"  {r.get('intendedM'):>3} m  signal RMSE {row['signalRmse_0_255']}/255 "
              f"({row.get('signalChangedFraction')} of the crop changed)  "
              f"floor {row.get('floorRmse_0_255', '—')}  ratio {row.get('ratioSignalOverFloor', '—')}  "
              f"-> {row['resolvableAboveNoise']}")
    out = {'manifest': os.path.basename(man_path), 'label': man.get('label'),
           'servedBundle': man.get('servedBundle'), 'pageBuild': man.get('pageBuild'),
           'metrics': 'RMSE scaled to 0-255 and AE(-fuzz 2%) pixel count over 260x260 crops; '
                      'floor = same-state pair; rule: ratio >= 3 AND changed fraction >= 0.001',
           'rows': rows, 'hostLoad': man.get('hostLoadAtEnd')}
    op = man_path.replace('manifest_', 'rmse_')
    json.dump(out, open(op, 'w'), indent=1)
    print('wrote', op)


if __name__ == '__main__':
    main()
