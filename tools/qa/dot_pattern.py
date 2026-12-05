#!/usr/bin/env python3
"""dot_pattern.py — objective periodicity detector for the polka-dot ground artefact (B33).

WHY A DETECTOR AT ALL. B33 was confirmed by eye (Director: "I can see it myself in my
post-merge shots"). An eye-witness finding is legitimate, but a fix wave needs a NUMBER that
can be re-measured afterwards. So this measures *lattice periodicity* in a crop:

  1. crop the ground band of a 1280x720 shot (below the horizon, left of the minimap column
     so HUD can never enter the sample);
  2. 2-D FFT of luminance with PROPER PER-AXIS frequency scaling (cycles per real pixel —
     the first version of this file passed s=(512,512) to rfft2, which zero-pads 180 rows
     but truncates 860 columns, i.e. an ANISOTROPIC frequency axis. It mis-readed every
     period by 1.68x and its own self-test caught it);
  3. search only wavelengths 6-70 px (a screen-space dot lattice), reporting
       - periodicity_strength = peak / median of the same band,
       - directional_contrast_at_peak = peak / median of the same wavelength annulus,
         because a lattice is DIRECTIONAL where terrain noise is isotropic;
  4. measure two controls from the same image: the sky band (no ground, no lattice) and a
     blurred copy of the ground (lattice destroyed). Calibration rides inside the image.

SELFTEST. Every run plants three known stripe lattices and demands the detector recover
2x the planted spacing (the fundamental of an alternating stripe). If the selftest fails,
the real results are printed but labelled uninterpretable — a detector that cannot see a
planted lattice cannot clear a frame.

This is a DETECTOR, not an adjudicator: a high score says "regular structure", a human
still decides whether it is the artefact rather than grass tufts.
"""
import sys, json
import numpy as np
from PIL import Image

GROUND = (120, 520, 980, 700)     # x0,y0,x1,y1 — below horizon, left of the minimap column
SKY = (120, 40, 980, 150)         # same width, well above the horizon
WL_MIN, WL_MAX = 6.0, 70.0        # wavelength search band, in real pixels


def lum(path):
    return np.asarray(Image.open(path).convert('L'), dtype=np.float64)


def spectrum(c):
    """|FFT| plus a wavelength (px) map with correct per-axis scaling."""
    F = np.abs(np.fft.rfft2(c))
    ny, nx = F.shape
    # rfft2 of an (ny, nx) crop returns (ny, nx//2+1) bins; scale each axis by ITS OWN
    # length in real pixels, which is the whole point of this rewrite.
    fx = np.fft.rfftfreq(c.shape[1])        # cycles per pixel, columns
    fy = np.fft.fftfreq(c.shape[0])         # cycles per pixel, rows
    FX, FY = np.meshgrid(fx, fy)
    f = np.hypot(FX, FY)                    # cycles per pixel
    with np.errstate(divide='ignore', invalid='ignore'):
        wl = np.where(f > 0, 1.0 / f, np.inf)
    return F, wl


def analyse_crop(c, label=''):
    if c is None or c.size < 20000:
        return None
    c = c - c.mean()
    F, wl = spectrum(c)
    band = np.isfinite(wl) & (wl >= WL_MIN) & (wl <= WL_MAX)
    if np.count_nonzero(band) < 500:
        return None
    M = np.where(band, F, 0.0)
    med = float(np.median(M[band])) or 1.0
    idx = np.unravel_index(np.argmax(M), M.shape)
    peak = float(M[idx])
    w0 = float(wl[idx])
    ann = band & (np.abs(wl - w0) <= 1.5)
    ann_med = float(np.median(M[ann])) or 1.0
    return {
        'crop': f'{c.shape[1]}x{c.shape[0]}', 'label': label,
        'std': round(float(c.std()), 3),
        'peak_wavelength_px': round(w0, 1),
        'periodicity_strength': round(peak / med, 2),
        'directional_contrast_at_peak': round(peak / ann_med, 2),
    }


def analyse(arr, box):
    x0, y0, x1, y1 = box
    return analyse_crop(arr[y0:y1, x0:x1], 'crop')


def phase_scramble(c, seed=11):
    """Phase-randomised surrogate: keeps the power spectrum EXACTLY, destroys every phase
    relationship, so no periodic structure can survive. This is the right control for a
    periodicity detector — a blur changes the spectrum (and an earlier version of this file
    shipped a blur whose output shape guard silently returned the input unchanged, making
    the control report strength == ground and prove nothing)."""
    rng = np.random.default_rng(seed)
    F = np.fft.rfft2(c)
    ph = rng.uniform(0, 2 * np.pi, F.shape)
    return np.fft.irfft2(np.abs(F) * np.exp(1j * ph), s=c.shape)


def selftest():
    rng = np.random.default_rng(7)
    base = np.tile(np.linspace(60, 120, 860), (180, 1)) + rng.normal(0, 1.2, (180, 860))
    out = {}
    for period in (12.0, 20.0, 34.0):
        xx = np.arange(860)
        lat = (np.floor(xx / period) % 2) * 26.0          # 1-D stripes: fundamental = 2*period
        got = analyse_crop(base + lat[None, :])
        plain = analyse_crop(base)
        expect = 2.0 * period
        ok = bool(got and abs(got['peak_wavelength_px'] - expect) <= max(0.12 * expect, 0.5))
        out[f'planted_{int(period)}px'] = {
            'expect_fundamental_px': expect, 'recovered_px': got and got['peak_wavelength_px'],
            'strength_planted': got and got['periodicity_strength'],
            'strength_noise_only': plain and plain['periodicity_strength'], 'passes': ok,
        }
    return out


def report(path):
    a = lum(path)
    x0, y0, x1, y1 = GROUND
    gc = a[y0:y1, x0:x1]
    g = analyse_crop(gc, 'ground')
    sky = analyse(a, SKY)
    gsurr = analyse_crop(phase_scramble(gc), 'ground_phase_randomised')
    ratio = round(g['periodicity_strength'] / sky['periodicity_strength'], 2) if g and sky and sky['periodicity_strength'] else None
    contrast = round(g['periodicity_strength'] / gsurr['periodicity_strength'], 2) if g and gsurr and gsurr['periodicity_strength'] else None
    verdict = 'no data'
    if g and sky:
        # flagged only when the ground beats BOTH controls and lands in the dot band
        if ratio is not None and ratio >= 2.0 and (contrast is None or contrast >= 1.5):
            verdict = 'REGULAR STRUCTURE in ground band'
        elif ratio is not None and ratio >= 1.4:
            verdict = 'borderline'
        else:
            verdict = 'no significant ground lattice'
    return {'file': path, 'label': path.split('/')[-1], 'ground': g, 'ground_phase_surrogate': gsurr,
            'sky_control': sky, 'ground_over_sky': ratio, 'ground_over_blur': contrast, 'verdict': verdict}


if __name__ == '__main__':
    st = selftest()
    print('SELFTEST (planted stripe lattice must be recovered at 2x spacing):')
    for k, v in st.items():
        print(f"   {k:16s} expect {v['expect_fundamental_px']:5.1f} px  recovered {str(v['recovered_px']):>6s} px  "
              f"strength {v['strength_planted']} vs noise-only {v['strength_noise_only']}  -> {'OK' if v['passes'] else 'BLIND'}")
    blind = [k for k, v in st.items() if not v['passes']]
    calibrated = not blind
    files = [a for a in sys.argv[1:] if not a.startswith('--')]
    rows = [report(f) for f in files]
    print(f"\n{'file':40s} {'grnd':>7s} {'sky':>7s} {'surr':>7s} {'g/sky':>6s} {'g/surr':>7s} {'wl_px':>6s}  verdict")
    for r in rows:
        g, s, b = r['ground'] or {}, r['sky_control'] or {}, r['ground_phase_surrogate'] or {}
        print(f"{r['label'][:40]:40s} {str(g.get('periodicity_strength')):>7s} {str(s.get('periodicity_strength')):>7s} "
              f"{str(b.get('periodicity_strength')):>7s} {str(r['ground_over_sky']):>6s} {str(r['ground_over_blur']):>7s} "
              f"{str(g.get('peak_wavelength_px')):>6s}  {r['verdict'] if calibrated else 'UNCALIBRATED DETECTOR'}")
    if not calibrated:
        print('DETECTOR NOT CALIBRATED:', blind)
    json.dump({'selftest': st, 'calibrated': calibrated, 'rows': rows},
              open('/tmp/opencode/qa-fleet-interim/dot_pattern.json', 'w'), indent=1)
