"""Independent NumPy checks on actual downloads from tests/next-ui.mjs."""

import csv
import json
import math
from pathlib import Path

import numpy as np


root = Path(__file__).resolve().parents[1] / "test-results"


def path(name):
    return root / ("v6-" + name)


def config(name):
    return json.loads(path(name + ".json").read_text(encoding="utf8"))


def rows(name):
    with path(name + ".csv").open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def table(name):
    return np.genfromtxt(path(name + ".csv"), delimiter=",", names=True, encoding="utf-8-sig")


def power(x):
    n = len(x)
    w = np.hanning(n + 1)[:-1]
    z = np.fft.rfft((x - np.average(x, weights=w)) * w)
    result = 4 * np.abs(z) ** 2 / (n * np.dot(w, w))
    result[0] *= 0.5
    if n % 2 == 0:
        result[-1] *= 0.5
    return result


def sndr(record, design):
    p = design["config"]
    m = design["model"]
    k = round(p["n"] * m["fin_Hz"] / m["fs_Hz"])
    spec = power(record["output"])
    s = spec[k - 2 : k + 3].sum()
    spec[k - 2 : k + 3] = 0
    return 10 * np.log10(s / spec[1 : p["n"] // (2 * p["osr"]) + 1].sum())


# Check the 12 decisions against the coupled EF/CIFF recurrence. Use the
# exported state at the first retained sample, immediately after warm-up.
shared = config("shared")
assert shared == config("restored")
p, c, model = shared["config"], shared["sar"], shared["model"]
assert p["loop"] == "Hybrid" and c["bits"] == 10 and p["noise"] == 0
r = table("shared")
m = 2 ** c["bits"]
n = p["n"]
bin_no = round(n * model["fin_Hz"] / model["fs_Hz"])
x = m * 0.5 * (1 + 10 ** (p["level"] / 20) * np.sin(2 * np.pi * bin_no * np.arange(n) / n))
np.testing.assert_allclose(r["input_LSB"], x, rtol=0, atol=2e-10)
a = 1 - p["leak"]
s = r["s1_LSB"][0]
ef = r["EF_LSB"][0]
decay = math.exp(-c["time"] / c["tau"]) if c["tau"] else 0
deviation = 0
for i, vin in enumerate(r["input_LSB"]):
    u = vin + ef
    ci = p["ciGain"] * s
    v = u + ci
    nominal = dac = previous = 0.0
    for j, w in enumerate(model["weights"]):
        trial = dac + w
        voltage = trial + (previous - trial) * decay
        decision = int(v + c["offset"] >= voltage + model["shift"][j] - 1e-10)
        assert decision == r["D" + str(j + 1)][i], (i, j)
        if decision:
            nominal += c["weights"][j]
            dac = trial
        previous = voltage
    centre = dac + 0.5
    assert (nominal + 0.5) * 2 / m - 1 == r["output"][i]
    deviation = max(
        deviation,
        abs(ci - r["CIFF_LSB"][i]),
        abs(ef - r["EF_LSB"][i]),
        abs(centre - r["DAC_center_LSB"][i]),
        abs(v - centre - r["residue_LSB"][i]),
    )
    e = u - centre
    s = a * s + e
    ef = (a * p["gain"]) * e
assert deviation < 1e-8
trials = rows("trials")
assert len(trials) == 12
peak = int(np.argmax(np.abs(r["residue_LSB"])))
assert all(
    int(v["sample"]) == peak and int(v["decision"]) == r["D" + str(j + 1)][peak] for j, v in enumerate(trials)
)

default = config("default")
data = table("default")
assert len(data) == 16384 and len(r) == 8192
diff = max(abs(sndr(x, d) - d["result"]["sndr"]) for x, d in [(data, default), (r, shared)])
assert diff < 1e-7
response = rows("response")
f = np.array([float(v["frequency_Hz"]) for v in response]) / default["model"]["fs_Hz"]
g = default["config"]["gain"] * (1 - default["config"]["leak"])
ntf = np.abs(1 - g * np.exp(-2j * np.pi * f)) ** 4
np.testing.assert_allclose(ntf, [float(v["NTF_power"]) for v in response], atol=2e-13)
variance = np.mean(np.abs(1 - g * np.exp(-1j * np.pi * (np.arange(65536) + 0.5) / (16 * 65536))) ** 4) / (
    12 * 16
)
sqnr = default["config"]["level"] + 10 * np.log10(0.5 / (variance * (2 / 256) ** 2))
assert abs(sqnr - default["result"]["sqnr"]) < 1e-6
print(
    f"NumPy: {len(r)*12:,} decisions, worst state error {deviation:.3g} LSB, "
    f"SNDR discrepancy {diff:.3g} dB. NTF + SQNR OK"
)

taps = np.array([float(v["coefficient"]) for v in rows("fir")])
k = np.arange(-63, 64)
expected = 0.5 * np.sinc(k * 0.5) * np.kaiser(127, 12)
expected[k != 0] *= 0.5 / expected[k != 0].sum()
np.testing.assert_allclose(taps, expected, rtol=0, atol=4e-15)
worst = 0
for cyclic, name in [(True, "cyclic"), (False, "filtered")]:
    signal = data["output"]
    for _ in range(4):
        if cyclic:
            signal = np.pad(signal, 63, mode="wrap")
        signal = np.convolve(signal, taps, "valid")[::2]
    actual = table(name)
    times = (np.arange(len(signal)) * 16 + (0 if cyclic else 63 * 15)) / 16e6
    np.testing.assert_allclose(actual["time_s"], times, atol=1e-14)
    worst = max(worst, np.max(np.abs(actual["normalized"] - signal)))
assert worst < 2e-14
print(f"NumPy: four FIR stages, trimmed and circular edges, max discrepancy {worst:.3g} FS")

st = power(table("input")["normalized"])


def energy(k):
    return st[k - 2 : k + 3].sum()


tones = rows("imd")
mtr = {row["line"]: float(row["type"]) for row in tones if row["line"] in ("IMD3", "IMD2", "SNDR")}
carrier = energy(1001) + energy(1123)
for key, actual in [
    ("IMD3", (energy(879) + energy(1245)) / carrier),
    ("IMD2", (energy(122) + energy(2124)) / carrier),
]:
    assert abs(mtr[key] - 10 * np.log10(actual)) < 1e-7
st[999:1004] = st[1121:1126] = 0
assert abs(mtr["SNDR"] - 10 * np.log10(carrier / st[1:].sum())) < 1e-7
assert len(rows("scan")) == 9
seeds = rows("repeat")
assert len(seeds) == len({v["seed"] for v in seeds}) == 32
sn = [float(v["SNDR_dB"]) for v in seeds if not v["issue"]]
assert abs(np.mean(sn) - 94.081) < 0.001 and abs(np.std(sn, ddof=1) - 0.46) < 0.001
errors = rows("errors")
assert len(errors) == 12
for v in errors:
    if v["delta_first_dB"]:
        assert abs(float(v["SNDR_dB"]) - float(errors[0]["SNDR_dB"]) - float(v["delta_first_dB"])) < 1e-10
grid = rows("grid")
assert len(grid) == 99
best = max((v for v in grid if not v["status"]), key=lambda v: float(v["sndr_dB"]))
chosen = config("selected")
assert float(best["G"]) == chosen["config"]["gain"]
assert float(best["leak"]) == chosen["config"]["leak"]
assert abs(float(best["sndr_dB"]) - chosen["result"]["sndr"]) < 1e-9
print("NumPy: IMD2, IMD3, dual-tone SNDR and grid best-point replay OK")
