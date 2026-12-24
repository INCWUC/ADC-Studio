"""Independent checks of the offline v0.3 exports after npm run verify."""
import csv
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
from openpyxl import load_workbook
from PIL import Image

root = Path(__file__).resolve().parents[1]
out = root / "test-results"
fixtures = root / "examples"


def sndr(words):
    x = words / 2048 - 1
    w = np.hanning(len(x) + 1)[:-1]
    power = np.abs(np.fft.rfft((x - np.average(x, weights=w)) * w)) ** 2
    power[0] = 0
    power[-1] *= 0.5
    peak = np.argmax(power)
    signal = power[peak - 2 : peak + 3].sum()
    power[peak - 2 : peak + 3] = 0
    return 10 * np.log10(signal / power.sum())


t, clk, word = np.loadtxt(fixtures / "SAR_EOC_settling.csv", delimiter=",", skiprows=1).T
edges = np.where(np.diff(clk) > 0)[0]
trigger = (t[edges] + t[edges + 1]) / 2
assert len(trigger) == 1024
with (out / "sweep.csv").open(encoding="utf-8-sig") as fh:
    points = list(csv.DictReader(fh))
assert len(points) == 37 and not points[-1]["SNDR_dB"]
errors = []
for p in points[:-1]:
    times = trigger + float(p["Delay_ns"])
    assert times[-1] <= t[-1]
    words = word[np.searchsorted(t, times, side="right") - 1]
    errors.append(abs(sndr(words) - float(p["SNDR_dB"])))
assert [r["Delay_ns"] for r in points if r["Status"] == "推荐"] == ["50"]

book = load_workbook(out / "PVT.xlsx")
sheet = book.active
assert sheet.freeze_panes == "B2" and sheet.auto_filter.ref == "A1:Z6"
assert sheet["A1"].value == "文件" and sheet["Z1"].value == "最低指标"
records = list(sheet.values)[1:]
assert len(records) == 5 and sum(row[5] == "达标" for row in records) == 3
for row in records:
    filename = Path(row[0]).name
    data = np.loadtxt(fixtures / "PVT" / filename, delimiter=",", skiprows=1)
    expected = sndr(data[:, 1])
    errors.append(abs(expected - row[6]))
    assert abs(row[8] - (expected - 1.76) / 6.02) < 1e-8
    if row[1] == "SS":
        assert "SNDR" in row[25]
assert max(errors) < 1e-8
print(f"NumPy: 36 delay points and 5 PVT corners, max SNDR error {max(errors):.3g} dB")

with Image.open(out / "paper.png") as image:
    assert image.size == (4276, 2008)
    assert abs(image.info["dpi"][0] - 600) < 0.1
    image.verify()
svg = ElementTree.parse(out / "paper.svg").getroot()
assert svg.attrib["width"] == "181mm" and svg.attrib["height"] == "85mm"
assert len(svg.findall("{*}path")) >= 20 and not svg.findall("{*}image")
pdf = (out / "paper.pdf").read_bytes()
assert b"/Image" not in pdf and b"/Times-Roman" in pdf and b"(HD2" in pdf
assert pdf.endswith(b"%%EOF\n")
print("XLSX values, dimensions, vector PDF/SVG and 600 dpi PNG OK")
