"""Compare v0.4 offline exports with independent NumPy calculations."""
import csv
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
from openpyxl import load_workbook
from PIL import Image

out = Path(__file__).resolve().parents[1] / "test-results"


def read(name):
    with (out / name).open(encoding="utf-8-sig") as stream:
        return list(csv.DictReader(stream))


sine = read("sine.csv")
hist = np.array([int(row["count"]) for row in sine])
assert hist.size == 1024
# Invert the arcsine CDF, fit the transition line directly in volts.
k = np.arange(1, hist.size)
y = 1.04 * np.sin(np.pi * (hist.cumsum()[:-1] / hist.sum() - 0.5))
slope, intercept = np.linalg.lstsq(np.column_stack((k, np.ones_like(k))), y, rcond=None)[0]
inl = (y - (slope * k + intercept)) / slope
dnl = np.diff(y) / slope - 1
observed_inl = np.array([float(row["INL_lower_LSB"]) for row in sine[1:]])
observed_dnl = np.array([float(row["DNL_LSB"]) for row in sine[1:-1]])
err = max(abs(inl - observed_inl).max(), abs(dnl - observed_dnl).max())
assert err < 1e-9
np.testing.assert_allclose(float(sine[0]["offset_LSB"]), (y[0] + 1) * 512 - 1)
np.testing.assert_allclose(float(sine[0]["gain_error_LSB"]), np.ptp(y) * 512 - 1022)
book = load_workbook(out / "static.xlsx", read_only=True, data_only=True)
sheet = list(book.active.values)
np.testing.assert_allclose([r[4] for r in sheet[2:-1]], dnl, atol=1e-9)
np.testing.assert_allclose([r[5] for r in sheet[2:]], inl, atol=1e-9)
book.close()
dc = read("dc.csv")
words = np.repeat(np.arange(len(dc)), [int(r["count"]) for r in dc])
np.testing.assert_allclose(float(dc[0]["sigma_LSB"]), words.std())
np.testing.assert_allclose(float(dc[0]["noise_V"]), words.std() * 2 / len(dc))
assert all(not x["DNL_LSB"] for x in dc)
samples = np.loadtxt(out / "cursor.csv", delimiter=",", encoding="utf-8-sig", quotechar='"', skiprows=1, ndmin=2)
np.testing.assert_allclose(samples[:, 1], samples[:, 0] * 1e-7 + 6e-8, atol=1e-15)
np.testing.assert_array_equal(samples[:, 2], samples[:, 4])
svg = ElementTree.parse(out / "static.svg")
assert any("INL" in (x.text or "") for x in svg.iter())
pdf = (out / "static.pdf").read_bytes()
assert b"/Times-Roman" in pdf and b"/Image" not in pdf
with Image.open(out / "static.png") as image:
    assert abs(image.info["dpi"][0] - 600) < 0.05
print(f"NumPy sine DNL/INL error {err:.3g} LSB, DC sigma {words.std():.6g} LSB. Cursors and XLSX, PDF, SVG, PNG OK")
