"""Cross-check the SAR Studio UI exports using NumPy and the physical netlist."""
import csv
import json
import re
from pathlib import Path
import numpy as np
from openpyxl import load_workbook

root = Path(__file__).resolve().parents[1] / 'test-results'


def out(s):
    return root / ('v5-' + s)


def table(name):
    with out(name + '.csv').open(encoding='utf-8-sig') as stream:
        return list(csv.DictReader(stream))


def column(rows, name):
    return np.array([float(r[name]) for r in rows])


config = json.loads(out('design.json').read_text(encoding='utf-8'))['design']
m = 2 ** config['bits']
ref = config['vref']
n = len(config['weights'])
net = out('net.scs').read_text(encoding='utf-8')
# Stamp the exported three-section subcircuit on a full nodal matrix.
edges = [(a, b, float(c)) for a, b, c in re.findall(
    r'\((\w+) (\w+)\) capacitor c=([0-9.eE+-]+)f', net)]
assert len(edges) >= 4 * n + 10
effective = np.zeros(n)
for side in ['p', 'n']:
    top = ['t' + side, side + 'x1', side + 'x2']
    driven = [side + str(i + 1) for i in range(n)]
    names = top + driven
    mat = np.zeros((len(names), len(names)))
    for a, b, value in edges:
        incidence = np.array([float(name == a) - float(name == b) for name in names])
        mat += value * np.outer(incidence, incidence)
    actual = np.linalg.solve(mat[:3, :3], -mat[:3, 3:])[0]
    effective += m * actual / 2
weights = column(table('weights'), 'real_LSB')
weight_error = np.max(np.abs(weights - effective))
assert weight_error < 1e-8

decisions = table('decisions')
keep = column(decisions, 'decision')
v_dac = np.cumsum(keep * weights) * ref / m
np.testing.assert_allclose(v_dac, column(decisions, 'dac_V'), atol=1e-12)
np.testing.assert_allclose(config['input'] * ref - v_dac, column(decisions, 'residual_V'), atol=1e-12)
settled = 0
for i, row in enumerate(decisions):
    trial = (v_dac[i - 1] if i else 0) + weights[i] * ref / m
    settled += (trial - settled) * (1 - np.exp(-config['time'] / config['tau']))
    np.testing.assert_allclose(float(row['settled_V']), settled, atol=1e-12)

train = table('train')
test = table('test')


def matrix(rows):
    return np.column_stack([np.ones(len(rows))] + [column(rows, 'D' + str(i + 1)) for i in range(n)])


fit = json.loads(out('fit.json').read_text(encoding='utf-8'))
beta = np.linalg.lstsq(matrix(train), column(train, 'VIN') * m / ref - 0.5, rcond=None)[0]
fit_error = np.max(np.abs(beta - np.array([fit['bias']] + fit['weights'])))
assert fit_error < 1e-8
codes = table('codes')
metrics = table('metrics')
for name, coeff in [('before', [0] + config['weights']), ('after', beta)]:
    digital = np.clip(np.floor(matrix(test) @ coeff + 0.5), 0, m - 1)
    np.testing.assert_array_equal(digital, column(codes, name))
    spectrum = np.abs(np.fft.rfft(digital - digital.mean())) ** 2
    spectrum[-1] *= .5
    signal = spectrum[823]
    spectrum[823] = 0
    sndr = 10 * np.log10(signal / spectrum.sum())
    np.testing.assert_allclose(sndr, float(metrics[0][name]), atol=1e-9, rtol=0)

states = table('state')
q = np.column_stack([column(states, key) for key in ['Q0_fC', 'Qmid_fC', 'Qref_fC']])
np.testing.assert_allclose(q.sum(axis=1), 0, atol=1e-8)
np.testing.assert_allclose(q @ [0, ref / 2, ref], column(states, 'net_fJ'), atol=1e-9)
aligned = table('aligned')
np.testing.assert_allclose(column(aligned, 'time_s'), (np.arange(n)*10+2)*1e-9, atol=1e-16)
np.testing.assert_allclose(column(aligned, 'delta_diff_V'), 0, atol=1e-11)
energy = table('energy')
assert len(energy) == m
mc = table('yield')
book = load_workbook(out('yield.xlsx'), read_only=True, data_only=True)
rows = list(book.active.values)[1:]
assert len(mc) == len(rows) == config['runs']
for i, row in enumerate(mc):
    good = (not int(row['missing']) and not int(row['reversals']) and
            float(row['DNL_LSB']) < config['dLimit'] and float(row['INL_LSB']) < config['iLimit'])
    assert int(row['pass']) == rows[i][5] == int(good)
book.close()
print(f'NumPy: netlist error {weight_error:.3g} LSB, QR error {fit_error:.3g} LSB. '
      f'{len(codes)} codes, SNDR, settling, port charges, {m} inputs and {len(mc)} yield records OK.')
