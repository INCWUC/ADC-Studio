import {
  Code2,
  Download,
  FileSpreadsheet,
  FileText,
  FileImage,
  FileChartColumn,
  FileJson,
  Braces,
} from 'lucide-react'
import {
  type Analysis,
  hz,
  metric,
  metricInfo,
  num,
  sampleTime,
  winCoeff,
  windowNames,
  searchNames,
  dbp,
} from './dsp'
import { baseName, saveCSV, save, type Notify } from './ui'
import { toneRows, issues, captureFields } from './analyzer'
import { diagnose } from './diagnostics'
import { Spectrum, exportPlot } from './spectrum'
import { formatTitle } from './cadence'

export type Kind = 'data' | 'fft' | 'stats' | 'tones' | 'report' | 'python' | 'matlab' | 'verilog' | 'params'
const esc = (v: string) =>
  v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export function report(a: Analysis) {
  const { p } = a,
    name = esc(a.source.name)
  const ds = issues(a)
  const w = 1040,
    h = 365
  // Peak hold for each display column. The CSV retains every bin.
  const count = Math.min(3000, a.half)
  const line = Array.from({ length: count }, (_, j) => {
    let v = -160
    for (let k = Math.floor((j * a.half) / count) + 1; k <= Math.floor(((j + 1) * a.half) / count); k++)
      v = Math.max(v, a.spectrum[k])
    return (
      (j === 0 ? 'M' : 'L') +
      (55 + (j / (count - 1)) * (w - 75)).toFixed(2) +
      ' ' +
      (20 + (Math.min(160, Math.max(-v, 0)) * (h - 60)) / 160).toFixed(2)
    )
  }).join('')
  return `<!DOCTYPE html><html lang="zh-CN"><meta charset=utf-8><title>ADC Studio · ${name}</title>
  <style>body{font:14px/1.65 Arial,Microsoft YaHei,sans-serif;color:#172b46;margin:3% auto;padding:0 24px;max-width:1060px}h1{font-size:26px;margin-bottom:0}h2{font-size:17px}header{color:#1e5df6;font-weight:bold}button{float:right;padding:6px 14px}p{overflow-wrap:anywhere}section{display:flex;gap:12px;flex-wrap:wrap;margin:25px 0}article{border:1px solid #ddd;padding:10px 14px;flex:1;font-size:12px}b{display:block;font-size:20px}table{border-collapse:collapse;width:100%;overflow-wrap:anywhere}table.src td:first-child{white-space:nowrap;text-align:left;color:#506885}table.src td+td{text-align:left}td,th{text-align:right;padding:6px;border-bottom:1px solid #dde4f3}small{color:#526786}svg{width:100%;height:auto}figure{margin:0;break-inside:avoid}@media print{button{display:none}body{margin:0;font-size:11px}section{margin:10px 0}article{padding:7px}b{font-size:15px}}</style>
  <header>ADC Studio　/　频谱分析<button onclick="print()">打印 / 存为 PDF</button></header>
  <h1>ADC 单音动态性能报告</h1><p>${name} ${a.source.demo || a.source.example ? ' · 合成示例' : ''}　 ${new Date().toLocaleString('zh-CN')}</p>
  <p>采样率 ${hz(p.fs, 6)}　·　分析带宽 ${hz(p.fs / p.osr / 2, 6)}　·　OSR ${p.osr}　·　${windowNames[p.win]} 窗　·　${num(p.n)} 点 × ${a.frames} 段　·　起点 ${p.start}</p>
  ${a.source.capture ? `<p>来源　${formatTitle(a.source.capture.format)}　·　${esc(a.source.capture.signal)}</p>` : ''}
  <section>${metricInfo.map(([id, t, u]) => '<article>' + t + '<b>' + metric(a[id]) + ' ' + u + '</b></article>').join('')}</section>
  <figure><svg viewBox="0 0 ${w} ${h}" font-size="12" fill="#426283">
  ${[0, 20, 40, 60, 80, 100, 120, 140, 160].map((v) => `<text x="2" y="${24 + (v * (h - 60)) / 160}">${-v}</text><path d="M55 ${20 + (v * (h - 60)) / 160}H${w - 20}" stroke="#d9e4ed"/>`).join('')}
  ${Array.from({ length: 6 }, (_, i) => `<text text-anchor="${i === 5 ? 'end' : i ? 'middle' : 'start'}" x="${55 + (i * (w - 75)) / 5}" y="${h - 14}">${hz((i * a.half * a.df) / 5, 4)}</text>`).join('')}
  <path d="${line}" stroke="#2060eb" stroke-width="0.9" fill="none"/></svg>
  <small>纵轴 dBFS · 图示全奈奎斯特带宽，按显示列保留峰值。指标按所选分析带宽计算。</small></figure>
  <p>带内积分噪声 ${metric(a.noiseDb)} dBFS　·　平均噪声谱密度 ${metric(a.density)} dBFS/Hz　·　等效噪声带宽 ${metric(a.enbw, 4)} bins</p>
  <h2>基波与谐波</h2><table><thead><tr><th>阶次</th><th>频率</th><th>幅度 / dBFS</th><th>相对基波 / dBc</th><th>状态</th></tr></thead><tbody>
  ${a.tones.map((t) => `<tr><td>${t.order}</td><td>${hz(t.freq, 6)}</td><td>${t.overlap || a.min === a.max ? '—' : metric(t.db)}</td><td>${t.overlap || a.min === a.max ? '—' : metric(t.dbc)}</td><td>${t.overlap ? '重合' : t.inside ? '带内' : '带外'}</td></tr>`).join('')}</tbody></table>
  ${
    a.spurs.length
      ? `<h2>带内杂散</h2><table><thead><tr><th>排名</th><th>频率</th><th>Bin</th><th>dBFS</th><th>dBc</th></tr></thead><tbody>${a.spurs
          .slice(0, 5)
          .map(
            (t, i) =>
              `<tr><td>#${i + 1} ${t.order ? 'H' + t.order : ''}</td><td>${hz(t.freq, 5)}</td><td>${t.bin}</td><td>${metric(t.db)}</td><td>${metric(t.dbc)}</td></tr>`,
          )
          .join('')}</tbody></table>`
      : ''
  }
  ${
    a.source.capture
      ? `<h2>导入与取样</h2><table class="src"><tbody>${captureFields(a)
          .map(([label, value]) => `<tr><td>${esc(label)}</td><td>${esc(value)}</td></tr>`)
          .join('')}</tbody></table>`
      : ''
  }
  <h2>FFT 智能诊断</h2><p>${[
    ...ds,
    ...diagnose(a)
      .filter((d) => d.level === 'info')
      .map((d) => d.title + ' · ' + d.evidence + ' ' + d.action),
  ]
    .map(esc)
    .join(
      '<br>',
    )}</p>${!a.reason && Number.isFinite(a.slope) ? '<p>噪声谱斜率约 ' + metric(a.slope, 1) + ' dB/dec，拟合范围 ' + hz(a.slopeLo) + ' 至 ' + hz(a.slopeHi) + '。</p>' : ''}<small>满量程归一化峰值 1，分段去加权均值，基波按${searchNames[a.search]}确定。除 DC 外再排除 ${a.dcBins} 个低频点，谱线积分半宽 ±${a.radius} 个频点。带内噪声与失真按窗能量校正。THD 采用相对基波的 H2 至 H${p.nh} 可分离带内分量。ENOB 未作输入幅度补偿。此报告用于快速分析，需结合真实测试条件复核。</small></html>`
}
function py(a: Analysis) {
  const { n, win, fs, osr } = a.p
  return `# ADC Studio | python plot_adc.py your_samples.csv
# Reproduce periodic window, weighted demeaning and linear power averaging.
import sys
import numpy as np
import matplotlib.pyplot as plt
N, fs, osr, frames = ${n}, ${fs}, ${osr}, ${a.frames}
coeff = ${JSON.stringify(winCoeff[win])}
samples = np.loadtxt(sys.argv[1], delimiter=',', skiprows=1, usecols=1)
assert len(samples) == frames * N
x = samples.reshape((frames, N))
t = 2 * np.pi * np.arange(N) / N
w = sum(c*np.cos(k*t) for k,c in enumerate(coeff))
mu = (x @ w)[:,None] / w.sum()
f = np.fft.rfftfreq(N, d=1/fs)
power = np.mean(np.abs(np.fft.rfft(w*(x-mu), axis=1) / w.sum())**2, axis=0) * 4
power[0] *= .5
if N % 2 == 0:
    power[-1] *= .5
dbfs = 10*np.log10(np.maximum(power,1e-30))
plt.plot(f, dbfs, lw=.6)
plt.axvline(fs/2/osr, c='orange', ls='--', label='Bandwidth')
plt.xlabel('Frequency (Hz)')
plt.ylabel('Magnitude (dBFS)')
plt.ylim(-160, 5)
plt.grid(alpha=.25)
plt.legend()
plt.tight_layout()
plt.show()
`
}
function matlab(a: Analysis) {
  const { n, win, fs, osr } = a.p
  return `% ADC Studio | choose the exported *_samples.csv
[file,folder] = uigetfile('*.csv');
if isequal(file,0), return; end
data = readmatrix(fullfile(folder,file),'NumHeaderLines',1);
N = ${n}; fs = ${fs}; osr = ${osr}; frames = ${a.frames};
coeff = ${JSON.stringify(winCoeff[win])};
assert(size(data,1)==N*frames)
x = reshape(data(:,2),N,frames);
t = 2*pi*(0:N-1)'/N;
w = cos(t*(0:numel(coeff)-1))*coeff(:);
mu = (w'*x)/sum(w);
X = fft(w.*(x-mu),[],1)/sum(w);
p = 4*mean(abs(X(1:floor(N/2)+1,:)).^2,2);
p(1) = p(1)/2;
if mod(N,2)==0, p(end) = p(end)/2; end
plot((0:floor(N/2))*fs/N,10*log10(max(p,1e-30)));
xline(fs/(2*osr),'--');
grid on; ylim([-160 5]);
xlabel('Frequency (Hz)'); ylabel('Magnitude (dBFS)');
`
}
export function exportResult(a: Analysis, kind: Kind) {
  const base = baseName(a.source.name)
  switch (kind) {
    case 'data': {
      const { bits, capture } = a.source
      const setup = capture?.settings
      const header =
        'time_s,normalized' +
        (bits ? ',offset_binary_code' : '') +
        (setup ? (bits ? ',input_code' : ',input_value') : '')
      const rows = [header]
      for (let i = 0; i < a.x.length; i++) {
        const v = a.x[i],
          t = sampleTime(a.source, i + a.p.start, a.p.fs)
        let line = t + ',' + v
        if (bits) {
          const half = 2 ** (bits - 1)
          const offset = Math.min(2 * half - 1, Math.max(0, Math.floor((v + 1) * half)))
          line += ',' + offset
          if (setup) {
            const signed = offset - half
            const original =
              setup.mode === 'signed' ? signed : setup.twos ? (signed + 2 * half) % (2 * half) : offset
            line += ',' + original
          }
        } else if (setup) line += ',' + (v * setup.normalizedBy + setup.offset)
        rows.push(line)
      }
      return save(base + '_samples.csv', rows.join('\r\n'), 'text/csv')
    }
    case 'fft': {
      const rows = ['frequency_Hz,amplitude_dBFS,power_relative_FS,PSD_dBFS_per_Hz']
      for (let i = 0; i < a.spectrum.length; i++)
        rows.push(i * a.df + ',' + a.spectrum[i] + ',' + a.power[i] + ',' + dbp(a.power[i] / a.df))
      return save(base + '_spectrum.csv', rows.join('\r\n'), 'text/csv')
    }
    case 'tones':
      return saveCSV(base + '_harmonics.csv', toneRows(a))
    case 'stats':
      return saveCSV(base + '_metrics.csv', [
        ['metric', 'value', 'unit'],
        ...metricInfo.map(([k, name, u]) => [name, Number.isFinite(a[k]) ? a[k] : 'NA', u]),
        ['Sample rate', a.p.fs, 'Hz'],
        ['Frequency', a.tones[0].freq, 'Hz'],
        ['N', a.p.n, ''],
        ['OSR', a.p.osr, ''],
        ['Frames', a.frames, ''],
        ['Bandwidth', a.p.fs / (2 * a.p.osr), 'Hz'],
        ['Search', a.search, ''],
        ['DC guard', a.dcBins, 'bins'],
        ['Integration radius', a.radius, 'bins'],
        ['Noise', Number.isFinite(a.noiseDb) ? a.noiseDb : 'NA', 'dBFS'],
        ['Density', Number.isFinite(a.density) ? a.density : 'NA', 'dBFS/Hz'],
        ['First timestamp', sampleTime(a.source, a.p.start, a.p.fs), 's'],
        ['Last timestamp', sampleTime(a.source, a.p.start + a.x.length - 1, a.p.fs), 's'],
        ['Signal', a.source.capture?.signal ?? '', ''],
        ['Method', a.source.capture?.method ?? '', ''],
        ['Window', a.p.win, ''],
        ['Noise slope', Number.isFinite(a.slope) ? a.slope : 'NA', 'dB/dec'],
        ['Max harmonic', a.p.nh, ''],
        ['Start', a.p.start, 'samples'],
        ['Source', a.source.name, ''],
      ])
    case 'params':
      return save(
        base + '_settings.json',
        JSON.stringify(
          {
            source: a.source.name,
            capture: a.source.capture,
            params: a.p,
            frames: a.frames,
            signalHz: a.tones[0].freq,
            windowCoefficients: winCoeff[a.p.win],
            notes: issues(a),
            diagnostics: diagnose(a),
          },
          null,
          2,
        ),
        'application/json',
      )
    case 'report':
      return save(base + '_report.html', report(a), 'text/html;charset=utf-8')
    case 'python':
      return save('plot_adc.py', py(a))
    case 'matlab':
      return save('plot_adc.m', matlab(a))
    case 'verilog':
      return save(
        'adc_stimulus.va',
        `// ADC Studio: fundamental stimulus only, not a reconstruction of the ADC.
\`include "disciplines.vams"
\`include "constants.vams"
module adc_stimulus(out);
  output out;
  electrical out;
  parameter real f_in = ${a.tones[0].freq.toExponential(12)};
  parameter real vpeak = ${Math.pow(10, a.tones[0].db / 20).toExponential(12)};
  parameter real vcm = 0.0;
  analog begin
    V(out) <+ vcm + vpeak*sin(2.0*\`M_PI*f_in*$abstime);
    $bound_step(1.0/(64.0*f_in));
  end
endmodule
`,
      )
  }
}

export function ExportPage({ a, notify }: { a: Analysis; notify: Notify }) {
  const items = [
    ['report', '分析报告', 'HTML · 可打印为 PDF', FileChartColumn],
    ['data', '当前采样段', 'CSV · 时间与归一化幅值', FileSpreadsheet],
    ['stats', '动态指标', 'CSV · 指标与配置', FileSpreadsheet],
    ['tones', '谐波详情', 'CSV · 谐波、幅值与频率', FileSpreadsheet],
    ['fft', '频谱数据', 'CSV · 全部 FFT 频点', FileSpreadsheet],
    ['params', '分析设置', 'JSON · 参数与诊断', FileJson],
    ['png', '深色频谱图', 'PNG · 当前视图 3×', FileImage],
    ['paper', '白底频谱图', 'SVG · 论文用矢量图', FileImage],
    ['svg', '深色频谱图', 'SVG · 可编辑矢量图', FileImage],
    ['python', 'Python', '读取采样段 CSV 绘图', Code2],
    ['matlab', 'MATLAB', '读取采样段 CSV 绘图', Code2],
    ['verilog', 'Verilog-A', '归一化基波正弦激励模板', Braces],
  ] as const
  return (
    <div className="stack">
      <div className="card export-source">
        <FileText />
        <b>{a.source.name}</b>
        <span>
          {hz(a.p.fs)}　·　{num(a.p.n)} 点 × {a.frames} 段　·　{windowNames[a.p.win]}
        </span>
        <a href="#fft">调整设置</a>
      </div>
      <div className="exports">
        {items.map(([kind, title, sub, Icon]) => (
          <button
            key={kind}
            className="card export-item"
            onClick={() => {
              if (kind === 'png' || kind === 'svg' || kind === 'paper') {
                exportPlot('export', a, kind, notify)
                return
              }
              exportResult(a, kind)
              notify('已生成 ' + title)
            }}
          >
            <Icon />
            <div>
              <h4>{title}</h4>
              <p>{sub}</p>
            </div>
            <Download />
          </button>
        ))}
      </div>
      <p className="small-note">
        在下方图中缩放后可导出局部频谱。Python 和 MATLAB
        绘图脚本需配合同一分析设置下的「当前采样段」文件。Verilog-A 仅生成单音测试激励，不含 ADC 电路模型。
      </p>
      <Spectrum a={a} markers={true} floor={false} band={false} notify={notify} id="export" />
    </div>
  )
}
