"""Check saved segment measurements with an independent FFT and FIR convolution."""

from pathlib import Path
import csv
import json

import numpy as np


root = Path(__file__).resolve().parent.parent / "test-results"


def table(name):
    with (root / f"v61-{name}.csv").open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


settings = json.loads((root / "v61-settings.json").read_text(encoding="utf8"))
rows = table("frames")
samples = table("samples")
spec = table("spectrum")
p = settings["params"]
n, first, size = p["n"], p["start"], p["frames"]
assert n == 1001 and first == 11 and size == len(rows) == 4
fs = p["fs"]
x = np.array([r["normalized"] for r in samples], float).reshape(size, n)
times = np.array([r["time_s"] for r in samples], float).reshape(size, n)
np.testing.assert_allclose(times.ravel(), 0.00032 + (np.arange(n * size) + first) / fs, atol=1e-16, rtol=0)
window = np.hanning(n + 1)[:-1]
centered = x - (x @ window / window.sum())[:, None]
# The odd record length has no self-conjugate Nyquist bin.
spectra = abs(np.fft.rfft(centered * window)) ** 2 * 4 / (n * (window @ window))
spectra[:, 0] /= 2
tone = np.argmax(spectra[:, 1:], axis=1) + 1
np.testing.assert_equal(tone, np.full(size, 53))
signal = spectra[:, 51:56].sum(axis=1)
noise = spectra[:, 1:51].sum(axis=1) + spectra[:, 56:].sum(axis=1)
sn = 10 * np.log10(signal / noise)
level = 10 * np.log10(signal)
for j, row in enumerate(rows):
    assert int(row["Frame"]) == j + 1
    assert int(row["Start sample"]) == first + j * n
    assert int(row["Last sample"]) == first + (j + 1) * n - 1
    assert float(row["First time (s)"]) == times[j, 0]
    assert float(row["Last time (s)"]) == times[j, -1]
    assert abs(float(row["Level (dBFS)"]) - level[j]) < 1e-9
    assert abs(float(row["Fundamental (Hz)"]) - fs * tone[j] / n) < 1e-5
    assert abs(float(row["DC (FS)"]) - x[j].mean()) < 1e-12
    assert row["Status"] == "OK"
diff = np.max(np.abs(sn - np.array([r["SNDR (dB)"] for r in rows], float)))
assert diff < 1e-7
assert int(settings["stability"]["worst"]) == np.argmin(sn) == 2
np.testing.assert_allclose([r["sndr"] for r in settings["segments"]], sn, rtol=0, atol=1e-7)
np.testing.assert_allclose(
    np.array([r["power_relative_FS"] for r in spec], float), spectra.mean(axis=0), atol=2e-14, rtol=1e-12
)
# Use a separate, full convolution on the segment selected in the UI.
k = np.arange(-63, 64)
b = 0.5 * np.sinc(k / 2) * np.kaiser(127, 12.0)
b[k % 2 == 0] = 0
b *= 0.5 / b.sum()
b[63] = 0.5
filtered = table("filtered")
values = np.array([r["normalized"] for r in filtered], float)
expected = np.convolve(x[2], b, mode="valid")[::2]
np.testing.assert_allclose(values, expected, atol=2e-14, rtol=0)
np.testing.assert_allclose(
    np.array([r["time_s"] for r in filtered], float), times[2, 63:-63:2], atol=1e-16, rtol=0
)
print(f"NumPy: {size} x {n} samples, maximum SNDR error {diff:.3g} dB, average power and selected FIR OK")
