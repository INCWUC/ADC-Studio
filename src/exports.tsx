import { version } from '../package.json'
import {
  Code2,
  Download,
  FileSpreadsheet,
  FileText,
  FileImage,
  FileChartColumn,
  FileJson,
  Braces,
  SlidersHorizontal,
  Layers,
} from 'lucide-react'
import {
  type Analysis,
  hz,
  metric,
  metricInfo,
  num,
  sampleTime,
  offsetCode,
  toneStatus,
  resolvedTone,
  capturedRate,
  winCoeff,
  windowNames,
  searchNames,
  dbp,
} from './dsp'
import { baseName, saveCSV, save, numericCSV, type Notify } from './ui'
import { toneRows, issues, captureFields } from './analyzer'
import { saveFrames } from './frames'
import { diagnose } from './diagnostics'
import { Spectrum, exportPlot } from './spectrum'
import { formatTitle } from './cadence'

export type Kind =
  | 'frames'
  | 'data'
  | 'fft'
  | 'stats'
  | 'tones'
  | 'report'
  | 'python'
  | 'matlab'
  | 'verilog'
  | 'params'
const esc = (v: string) =>
  v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
function reportTable(
  kind: 'segments' | 'harmonics' | 'spurs',
  labels: string[],
  rows: (string | number)[][],
) {
  const headings = labels.map((label) => '<th scope="col">' + esc(label) + '</th>').join('')
  const body = rows
    .map(
      (values) =>
        '<tr>' +
        values
          .map((value, i) => '<td data-field="' + esc(labels[i]) + '">' + esc(String(value)) + '</td>')
          .join('') +
        '</tr>',
    )
    .join('')
  return (
    '<table class="' + kind + '"><thead><tr>' + headings + '</tr></thead><tbody>' + body + '</tbody></table>'
  )
}
export function report(a: Analysis) {
  const { p } = a,
    name = esc(a.source.alias ? a.source.alias + ' · ' + a.source.name : a.source.name)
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
  return `<!DOCTYPE html><html lang="zh-CN"><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><title>ADC Studio · ${name}</title>
  <style>
  *{box-sizing:border-box}
  body{font:14px/1.7 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;color:#172b46;margin:32px auto;padding:0 24px;max-width:1088px}
  header{display:flex;justify-content:space-between;gap:10px;align-items:center;color:#2054c9;font-weight:650;border-bottom:2px solid #2054c9;padding-bottom:14px}
  button{padding:8px 14px;border-radius:8px;background:#245be3;color:white;font-weight:600;border:0;cursor:pointer;flex-shrink:0}
  h1,h2,b{color:#10203a;line-height:1.4}h1{font-size:26px;margin:24px 0 8px}
  h2{font-size:17px;margin:26px 0 12px;padding-left:10px;border-left:3px solid #2762eb;break-after:avoid}
  p{overflow-wrap:anywhere;margin:6px 0;color:#425779}
  section{display:grid;gap:10px;grid-template-columns:repeat(5,minmax(0,1fr));margin:22px 0}
  article{border:1px solid #dbe3f1;border-radius:10px;padding:12px 14px;color:#516586;font-size:12px;font-weight:600}
  b{display:block;margin-top:4px;font-size:20px;letter-spacing:-.02em;overflow-wrap:anywhere}
  article:first-child{background:#eef4ff;border-color:#ccdcff}article:first-child,article:first-child b{color:#2054c9}
  table{border-collapse:collapse;width:100%;overflow-wrap:anywhere}
  table.src td:first-child{white-space:nowrap;color:#506885}table.src td{text-align:left}
  tr{break-inside:avoid}td,th{text-align:right;padding:8px 10px;border-bottom:1px solid #dde4f3}
  th{background:#f1f5fb;font-size:.93em}small{color:#526786}
  svg{display:block;width:100%;height:auto}figure{margin:0 0 14px;break-inside:avoid;border:1px solid #dbe3f1;border-radius:12px;padding:16px}
  @media screen and (max-width:820px){
   body{margin:18px auto;padding-inline:15px;font-size:13px}h1{font-size:21px}header{font-size:12px}button{padding:7px 8px}
   section{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:16px 0}article:first-child{grid-column:1/-1}article{padding:8px 12px}b{font-size:17px}
   .src{table-layout:fixed}.src td:first-child{width:34%;white-space:normal}
   table:not(.src),table:not(.src) tbody{display:block}
   thead{position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden}
   table:not(.src){border:1px solid #dbe3f1;border-radius:10px;overflow:hidden}
   table:not(.src) tbody tr{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px 6px;border-bottom:1px solid #dde4f3;padding:12px}
   table:not(.src) tbody tr:last-child{border:0}
   table:not(.src) td{grid-column:span 2;min-width:0;border:none;text-align:left;padding:0;font-weight:600}
   table:not(.src) td::before{display:block;content:attr(data-field);font-size:11px;font-weight:450;color:#506885}
   table:not(.src) td:first-child{grid-area:1/1/2/3;color:#2054c9}
   table:not(.src) td:first-child::before{display:inline;margin-right:6px}
   table:is(.segments,.harmonics) td:last-child,table.spurs td:nth-child(2){grid-area:1/3/2/7;text-align:right;color:#2054c9}
   table:is(.segments,.harmonics) td:last-child::before,table.spurs td:nth-child(2)::before{display:inline;margin-right:6px}
   table.segments td:nth-child(n+2):nth-child(-n+7){grid-column:span 3}
   table.harmonics tbody tr{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr)}
   table.harmonics td:nth-child(n+2):nth-child(-n+4){grid-column:span 1}
   table.harmonics td:first-child{grid-column:1/2}
   table.harmonics tbody td:last-child{grid-column:2/-1}
   figure{padding:10px}figure div{padding:4px 3px 8px 9px}svg{font-size:20px;overflow:visible}small{font-size:12px}
  }
  @media screen and (max-width:540px){
   table:not(.src) tbody tr{padding:10px}
   table:not(.src) td{font-size:12px}
   svg{font-size:30px}svg text:nth-of-type(-n+9){transform:translateX(-23px)}
   svg text:nth-of-type(even):nth-of-type(-n+9),svg text:nth-of-type(11),svg text:nth-of-type(13),svg text:nth-of-type(14){display:none}
   svg text:nth-of-type(n+10){transform:translateY(12px)}
  }
  @media print{
   @page{margin:14mm}
   body{margin:0;padding:0;font-size:11px}button{display:none}header{padding-bottom:6px}
   section{margin:12px 0;gap:6px}h1{font-size:19px;margin-top:12px}h2{font-size:14px;margin:15px 0 7px}
   article{padding:8px;font-size:10px}b{font-size:14px}figure{padding:10px}small{font-size:10px}td,th{padding:4px 5px}
  }
  </style>
  <header>ADC Studio v${version}　/　频谱分析<button onclick="print()">打印 / 存为 PDF</button></header>
  <h1>ADC 单音动态性能报告</h1><p>${name} ${a.source.demo || a.source.example ? ' · 合成示例' : ''}　 ${new Date().toLocaleString('zh-CN')}</p>
  <p>采样率 ${hz(p.fs, 6)}　·　分析带宽 ${hz(p.fs / p.osr / 2, 6)}　·　OSR ${p.osr}　·　${windowNames[p.win]} 窗　·　${num(p.n)} 点 × ${a.frames} 段　·　起点 ${p.start}</p>
  ${a.source.capture ? `<p>来源　${formatTitle(a.source.capture.format)}　·　${esc(a.source.capture.signal)}</p>` : ''}
  <section>${metricInfo.map(([id, t, u]) => '<article>' + t + '<b>' + metric(a[id]) + ' ' + u + '</b></article>').join('')}</section>
  <figure><div><svg role="img" aria-label="单边输出频谱" viewBox="0 0 ${w} ${h}" font-size="12" fill="#426283">
  ${[0, 20, 40, 60, 80, 100, 120, 140, 160].map((v) => `<text x="2" y="${24 + (v * (h - 60)) / 160}">${-v}</text><path d="M55 ${20 + (v * (h - 60)) / 160}H${w - 20}" stroke="#d9e4ed"/>`).join('')}
  ${Array.from({ length: 6 }, (_, i) => `<text text-anchor="${i === 5 ? 'end' : i ? 'middle' : 'start'}" x="${55 + (i * (w - 75)) / 5}" y="${h - 14}">${hz((i * a.half * a.df) / 5, 4)}</text>`).join('')}
  <path d="${line}" stroke="#2060eb" stroke-width="1" fill="none"/></svg></div>
  <small>纵轴 dBFS · 图示全奈奎斯特带宽，按显示列保留峰值。指标按所选分析带宽计算。</small></figure>
  <p>带内积分噪声 ${metric(a.noiseDb)} dBFS　·　平均噪声谱密度 ${metric(a.density)} dBFS/Hz　·　等效噪声带宽 ${metric(a.enbw, 4)} bins</p>
  ${
    a.segments.length
      ? `<h2>分段检查</h2><p>${a.segments.length - a.stability.incomplete} / ${a.segments.length} 段有效　·　SNDR 极差 ${metric(a.stability.sndr)} dB　·　基波电平极差 ${metric(a.stability.level)} dB</p>
  ${reportTable(
    'segments',
    ['段', '起始样本', '起始时间 / s', '基波 / Hz', '电平 / dBFS', 'SNDR / dB', '超量程点', '状态'],
    a.segments.map((r) => [
      r.index + 1,
      r.start,
      r.time.toPrecision(8),
      metric(r.freq, 4),
      metric(r.level),
      metric(r.sndr),
      r.clip,
      r.reason || (r.clip ? '超出满量程' : r.index === a.stability.worst ? '最低 SNDR' : '正常'),
    ]),
  )}`
      : ''
  }
  <h2>基波与谐波</h2>${reportTable(
    'harmonics',
    ['阶次', '频率', '幅度 / dBFS', '相对基波 / dBc', '状态'],
    a.tones.map((t) => [
      t.order,
      t.empty ? '—' : hz(t.freq, 6),
      !resolvedTone(t) ? '—' : metric(t.db),
      !resolvedTone(t) || !resolvedTone(a.tones[0]) ? '—' : metric(t.dbc),
      toneStatus(t),
    ]),
  )}
  ${
    a.spurs.length
      ? `<h2>带内杂散</h2>${reportTable(
          'spurs',
          ['排名', '频率', 'Bin', 'dBFS', 'dBc'],
          a.spurs
            .slice(0, 5)
            .map((t, i) => [
              '#' + (i + 1) + (t.order ? ' H' + t.order : ''),
              hz(t.freq, 5),
              t.bin,
              metric(t.db),
              metric(t.dbc),
            ]),
        )}`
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
      return numericCSV(base + '_samples.csv', header, a.x.length, (i) => {
        const v = a.x[i],
          t = sampleTime(a.source, i + a.p.start, a.p.fs)
        let line = t + ',' + v
        if (bits) {
          const half = 2 ** (bits - 1)
          const offset = offsetCode(v, bits)
          line += ',' + offset
          if (setup) {
            const signed = offset - half
            const original =
              setup.mode === 'signed' ? signed : setup.twos ? (signed + 2 * half) % (2 * half) : offset
            line += ',' + original
          }
        } else if (setup) line += ',' + (v * setup.normalizedBy + setup.offset)
        return line
      })
    }
    case 'fft': {
      return numericCSV(
        base + '_spectrum.csv',
        'frequency_Hz,amplitude_dBFS,power_relative_FS,PSD_dBFS_per_Hz',
        a.spectrum.length,
        (i) => i * a.df + ',' + a.spectrum[i] + ',' + a.power[i] + ',' + dbp(a.power[i] / a.df),
      )
    }
    case 'tones':
      return saveCSV(base + '_harmonics.csv', toneRows(a))
    case 'stats':
      return saveCSV(base + '_metrics.csv', [
        ['metric', 'value', 'unit'],
        ...metricInfo.map(([k, name, u]) => [name, Number.isFinite(a[k]) ? a[k] : 'NA', u]),
        ['Sample rate', a.p.fs, 'Hz'],
        ['Captured rate', capturedRate(a.source), 'Hz'],
        [
          'Status',
          a.reason ||
            (!Number.isFinite(a.sndr)
              ? 'SNDR 不可用'
              : a.stability.warnings.length || a.clip
                ? '需复核'
                : 'OK'),
          '',
        ],
        ['Notes', issues(a).join(' / '), ''],
        ['Version', version, ''],
        ['Alias', a.source.alias, ''],
        ['Frequency', Number.isFinite(a.signalHz) ? a.signalHz : 'NA', 'Hz'],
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
            version,
            source: a.source.name,
            alias: a.source.alias,
            capture: a.source.capture,
            params: a.p,
            capturedRateHz: capturedRate(a.source),
            frames: a.frames,
            segments: a.segments.length ? a.segments : undefined,
            stability: a.segments.length ? a.stability : undefined,
            signalHz: a.signalHz,
            windowCoefficients: winCoeff[a.p.win],
            notes: issues(a),
            diagnostics: diagnose(a),
          },
          null,
          2,
        ),
        'application/json',
      )
    case 'frames':
      return saveFrames(a)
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

function SamplePreview({ a }: { a: Analysis }) {
  // Keep this overview independent of the FFT length and of the plot's zoom.
  const samples = a.x.subarray(0, 64)
  const peak = Math.max(1e-12, ...samples.map(Math.abs))
  const path = Array.from(
    samples,
    (sample, i) => (i ? 'L' : 'M') + i * 4 + ' ' + (23 - (19 * sample) / peak).toFixed(2),
  ).join('')
  return (
    <svg
      className="sample-preview"
      viewBox="0 0 252 46"
      role="img"
      aria-label={'前 ' + samples.length + ' 个采样点的相对幅度'}
    >
      <path d="M0 23H252" stroke="currentColor" opacity=".38" strokeDasharray="3 4" />
      <path
        d={path}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeWidth="2"
        fill="none"
      />
    </svg>
  )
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
        <div className="export-name">
          <b>{a.source.alias || a.source.name}</b>
          <span>
            {hz(a.p.fs)}　·　{num(a.p.n)} 点 × {a.frames} 段　·　{windowNames[a.p.win]}
          </span>
        </div>
        <SamplePreview a={a} />
        <div className="lab-actions">
          {a.frames > 1 && (
            <button
              className="button sm export-item"
              title="CSV · 各段时间与动态表现"
              onClick={() => {
                exportResult(a, 'frames')
                notify('已生成 分段检查')
              }}
            >
              <Layers />
              分段检查 · CSV
              <Download />
            </button>
          )}
          <a className="button sm" href="#fft">
            <SlidersHorizontal />
            调整设置
          </a>
        </div>
      </div>
      <div className="exports">
        {items.map(([kind, title, sub, Icon]) => (
          <button
            key={kind}
            className="card export-item"
            data-format={sub.includes(' · ') ? sub.split(' · ')[0] : 'code'}
            disabled={kind === 'verilog' && !!a.reason}
            title={kind === 'verilog' && a.reason ? a.reason : undefined}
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
