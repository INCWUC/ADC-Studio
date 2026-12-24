"""Optional NumPy reference check. Run after tests/cadence-ui.mjs."""
import json
from pathlib import Path
import runpy
import sys
from unittest.mock import patch

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt

root = Path(__file__).resolve().parents[1] / "test-results"
config = json.loads((root / "check.json").read_text(encoding="utf-8"))
p = config["params"]
n, frames, fs = p["n"], p["frames"], p["fs"]
assert n == 10001 and frames == 4 and p["win"] == "BH7"
samples = np.loadtxt(root / "check_samples.csv", skiprows=1, delimiter=",")
spectrum = np.loadtxt(root / "check_spectrum.csv", skiprows=1, delimiter=",")
frequency, amplitude, power, psd = spectrum.T
np.testing.assert_allclose(frequency, np.fft.rfftfreq(n, 1 / fs), atol=1e-8)

# Separate reference based on window energy and a complex FFT.
coeff = np.asarray(config["windowCoefficients"])
i = np.arange(n)
w = np.cos(2 * np.pi / n * np.outer(i, np.arange(len(coeff)))) @ coeff
v = samples[:, 1].reshape(frames, n)
v = v - np.average(v, axis=1, weights=w)[:, None]
bins = np.fft.fft(v * w, axis=1)[:, : n // 2 + 1]
ref = 4 * np.mean(np.abs(bins)**2, axis=0) / (n * np.dot(w, w))
ref[0] /= 2
if n % 2 == 0:
    ref[-1] /= 2
np.testing.assert_allclose(power, ref, rtol=2e-6, atol=1e-22)
enbw = n * np.dot(w, w) / w.sum()**2
ref_dbfs = 10 * np.log10(np.maximum(ref * enbw, 1e-30))
ref_psd = 10 * np.log10(np.maximum(ref / (fs / n), 1e-30))
valid = ref_dbfs > -200
assert valid.sum() == n // 2
np.testing.assert_allclose(amplitude[valid], ref_dbfs[valid], rtol=0, atol=1e-4)
np.testing.assert_allclose(psd[valid], ref_psd[valid], rtol=0, atol=1e-4)

# Run the actual Python plot generated in the browser, using a headless backend.
sys.argv = [str(root / "check.py"), str(root / "check_samples.csv")]
with patch.object(plt, "show") as display:
    result = runpy.run_path(sys.argv[0])
    display.assert_called_once()
plt.close("all")
np.testing.assert_allclose(result["f"], frequency, atol=1e-8)
np.testing.assert_allclose(result["dbfs"][valid], amplitude[valid], rtol=0, atol=1e-4)
print(f"NumPy OK. {valid.sum()} bins, ENBW {enbw:.8f} bins, "
      f"maximum spectral discrepancy {abs(ref_dbfs[valid] - amplitude[valid]).max():.3g} dB")
