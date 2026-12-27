import { useMemo, useState, useRef } from 'react'
import { Activity, Download, SlidersHorizontal, FileCheck2, Upload, ArrowRight, FileDown } from 'lucide-react'
import { metric, short, num } from './dsp'
import { type Coeff, type FitMethod, validCoeff, transferSar } from './sarCore'
import { calibrate, errorRms, recordsFromFile, sarRecords, evaluateFit, trainingRows } from './sarFit'
import { Field, Panel, Select, Seg, Stats, save, saveCSV, NumberBox, prepareTool } from './ui'
import { defaultLoop, type LoopConfig } from './nsLoop'
import { Plot } from './charts'
import { type Props, box, useInputFile, messageOf } from './sarWidgets'
export function CalibrationPage(p: Props) {
  const { a, patch, notify, add } = p,
    { c } = a
  const training = useInputFile('sar-training'),
    validation = useInputFile('sar-validation')
  const [view, show] = useState('spectrum')
  const file = useRef<HTMLInputElement>(null),
    [message, warn] = useState('')
  const usingFiles = !!(training.file || validation.file)
  const output = useMemo(() => {
    try {
      if ((training.file && !training.data) || (validation.file && !validation.data))
        return { problem: '请检查文件读取状态。' }
      const records = training.data ? recordsFromFile(training.data, a) : sarRecords(a)
      const coef = calibrate(a, records)
      if (!validCoeff(coef, a.n)) throw Error('拟合结果超出有效范围。')
      const raw = { weights: c.weights, bias: 0 }
      const rawRms = errorRms(records, raw),
        rms = errorRms(records, coef)
      const test = validation.data ? recordsFromFile(validation.data, a, false) : sarRecords(a, 8192, true)
      const check = evaluateFit(a, test, coef, !!validation.data)
      const before = transferSar(a),
        after = transferSar(a, coef)
      return { records, coef, check, rawRms, rms, before, after, test }
    } catch (e) {
      return { problem: messageOf(e) }
    }
  }, [a, c, training.data, training.file, validation.data, validation.file])
  const { problem, coef, check, before, after } = output
  const saveCoef = (v: Coeff) =>
    save(
      'SAR_calibration.json',
      JSON.stringify(
        { schema: 'adc-sar-fit-1', bits: c.bits, order: 'D1-first', nominal: c.weights, ...v },
        null,
        2,
      ),
      'application/json',
    )
  const manual = (v: Coeff) => patch({ fit: 'manual', correction: v })
  const report =
    check && before && after
      ? ([
          ['SNDR (dB)', check.before.sndr, check.after.sndr],
          ['ENOB (bit)', check.before.enob, check.after.enob],
          ['SFDR (dBc)', check.before.sfdr, check.after.sfdr],
          ['模型 DNL (LSB)', before.dPeak, after.dPeak],
          ['模型 INL (LSB)', before.iPeak, after.iPeak],
          ['模型失码', before.missing, after.missing],
          ['模型回退', before.reversals, after.reversals],
        ] as [string, number, number][])
      : []
  return (
    <div className="tool-layout">
      <div className="tool-main">
        {problem && (
          <div className="hint warning" role="alert">
            {problem}
          </div>
        )}
        {check && coef && before && after && (
          <>
            <Stats
              items={[
                ['校准前 SNDR', metric(check.before.sndr), 'dB'],
                ['校准后 SNDR', metric(check.after.sndr), 'dB'],
                ['ENOB 变化', metric(check.after.enob - check.before.enob, 3), 'bit'],
                ['拟合 RMS', metric(output.rms, 4), 'LSB'],
              ]}
            />
            <Panel
              title="校准前后对比"
              icon={<Activity />}
              action={
                <button
                  className="plain"
                  onClick={() =>
                    saveCSV('SAR_metrics.csv', [
                      ['metric', 'before', 'after'],
                      ...report.map(([s, x, y]) => [
                        s,
                        Number.isFinite(x) ? x : '',
                        Number.isFinite(y) ? y : '',
                      ]),
                    ])
                  }
                >
                  <Download />
                  指标 CSV
                </button>
              }
            >
              <div className="inline-actions">
                <Seg
                  items={[
                    ['spectrum', 'FFT'],
                    ['dnl', 'DNL'],
                    ['inl', 'INL'],
                    ['weights', '位权修正'],
                  ]}
                  active={view}
                  set={show}
                />
                <span className="lab-tag">
                  {view === 'spectrum' ? (validation.data ? '外部判决' : '模拟验证') : '行为模型'}
                </span>
              </div>
              {view === 'spectrum' ? (
                <Plot
                  lines={[
                    { label: '校准前', y: check.before.spectrum.slice(1) },
                    { label: '校准后', y: check.after.spectrum.slice(1) },
                  ]}
                  xLabel="频率 (MHz)"
                  x0={check.before.df / 1e6}
                  x1={((check.before.spectrum.length - 1) * check.before.df) / 1e6}
                  yLabel="dBFS"
                  min={-145}
                  max={0}
                />
              ) : view === 'weights' ? (
                <Plot
                  lines={[{ label: '校准 − 标称', y: coef.weights.map((w, i) => w - c.weights[i]) }]}
                  integerTicks
                  x0={1}
                  x1={a.n}
                  bars
                  xLabel="判决序号"
                  yLabel="LSB"
                />
              ) : view === 'inl' && (before.reversals || after.reversals) ? (
                <div className="hint warning">存在码序回退，无法对比单值转换点 INL。</div>
              ) : (
                <Plot
                  lines={[
                    { label: '校准前', y: view === 'inl' ? before.inl : before.dnl },
                    { label: '校准后', y: view === 'inl' ? after.inl : after.dnl },
                  ]}
                  xLabel="输出码"
                  yLabel="LSB"
                />
              )}
              <p className="lab-note">
                验证 · {output.test.name} · {num(output.test.x.length)} 点 · {check.before.p.win} · {c.fs}{' '}
                MS/s。输出按目标位宽四舍五入并限幅。训练误差按舍入前的重构值计算。
              </p>
              {(after.missing > before.missing || after.reversals > before.reversals) && (
                <div className="hint warning">
                  重构后模型失码 {before.missing} → {after.missing}，回退 {before.reversals} →{' '}
                  {after.reversals}。当前拟合以均方误差为目标，请同时检查静态指标。
                </div>
              )}
              {usingFiles && (
                <div className="hint warning">
                  {!validation.data
                    ? '尚未提供验证判决。FFT 是将当前系数应用于模拟阵列的结果。'
                    : !training.data && c.fit !== 'manual'
                      ? '训练数据来自模拟阵列，请核对验证数据的位序与实际位权。'
                      : '请确认验证码流来自独立的单音输入。'}{' '}
                  DNL / INL 和失码始终由当前行为模型计算。
                </div>
              )}
              {(check.after.reason || check.before.reason) && (
                <div className="hint warning">{check.after.reason || check.before.reason}</div>
              )}
              <div className="scroll-table numeric">
                <table>
                  <thead>
                    <tr>
                      <th>指标</th>
                      <th>校准前</th>
                      <th>校准后</th>
                      <th>后 − 前</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.map(([label, b, v], j) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td>{short(b, 4)}</td>
                        <td>{short(v, 4)}</td>
                        <td
                          className={
                            !Number.isFinite(v - b) || v === b ? '' : v > b === j < 3 ? 'sar-good' : 'sar-bad'
                          }
                        >
                          {v > b && Number.isFinite(v - b) ? '+' : ''}
                          {short(v - b, 4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="lab-actions">
                <button className="button sm" onClick={() => add(check.before.source)}>
                  查看原始频谱
                </button>
                <button className="button primary sm" onClick={() => add(check.after.source)}>
                  查看校准频谱
                  <ArrowRight />
                </button>
                <button
                  className="plain"
                  onClick={() =>
                    saveCSV('SAR_corrected.csv', [
                      ['index', 'before', 'after'],
                      ...Array.from(check.after.x, (v, i) => [
                        i,
                        Math.round(((check.before.x[i] + 1) * a.M) / 2),
                        Math.round(((v + 1) * a.M) / 2),
                      ]),
                    ])
                  }
                >
                  重构码流 CSV
                </button>
              </div>
            </Panel>
            <Panel
              title="校准系数"
              icon={<SlidersHorizontal />}
              action={
                <button className="plain" onClick={() => saveCoef(coef)}>
                  <FileDown />
                  导出系数
                </button>
              }
            >
              <div className="code-read">
                <b>截距 {short(coef.bias, 5)} LSB</b>训练 RMS {short(output.rawRms, 4)} →{' '}
                {short(output.rms, 4)} LSB <span>{num(output.records.x.length)} 条判决</span>
              </div>
              <div className="scroll-table readings pairs">
                <table>
                  <thead>
                    <tr>
                      <th>拍</th>
                      <th>标称</th>
                      <th>模型实际</th>
                      <th>重构权重</th>
                      <th>权重修正</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coef.weights.map((w, i) => (
                      <tr key={i}>
                        <td>D{i + 1}</td>
                        <td data-label="标称">{short(c.weights[i], 5)}</td>
                        <td data-label="模型实际">{short(a.actual[i], 5)}</td>
                        <td data-label="重构权重">{short(w, 6)}</td>
                        <td data-label="权重修正">{short(w - c.weights[i], 6)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="lab-actions">
                <button className="button sm" onClick={() => manual(coef)}>
                  转入手动微调
                </button>
                <button
                  className="button sm"
                  onClick={() => {
                    manual(coef)
                    prepareTool<LoopConfig>('ns-design', defaultLoop, (p) => ({
                      ...p,
                      shared: true,
                      output: 'calibrated',
                      omit: [],
                      quantized: false,
                    }))
                    location.hash = 'ns'
                  }}
                >
                  转为手动并验证闭环 <ArrowRight />
                </button>
                <button
                  className="plain"
                  onClick={() =>
                    saveCSV('SAR_fit.csv', [
                      ['cycle', 'target', 'model', 'weight', 'intercept'],
                      ...coef.weights.map((w, i) => [i + 1, c.weights[i], a.actual[i], w, coef.bias]),
                    ])
                  }
                >
                  导出位权 CSV
                </button>
              </div>
            </Panel>
          </>
        )}
        <Panel title="前台标定与独立验证" icon={<FileCheck2 />} cls="lab-controls">
          <p className="lab-note">
            一次转换占一行，训练表包含 VIN（0 至 Vref，单位 V）和 D1 至 D{a.n}（按判决顺序的 0 /
            1）。验证表使用独立的等间隔正弦记录，只需判决列。请将采样率设为实际值。
          </p>
          <div className="inline-actions">
            {training.picker('导入训练判决')}
            <button
              className="plain"
              onClick={() => saveCSV('SAR_train.csv', trainingRows(a, sarRecords(a)))}
            >
              下载训练示例
            </button>
          </div>
          <div className="inline-actions">
            {validation.picker('导入验证判决')}
            <button
              className="plain"
              onClick={() => saveCSV('SAR_test.csv', trainingRows(a, sarRecords(a, 8192, true)))}
            >
              下载验证示例
            </button>
          </div>
          <p className="lab-note">
            每个文件支持 64–65,536 行。不能从最终 DOUT 唯一还原内部判决。训练使用中心码目标 VIN / Vref × 2^N −
            0.5，验证数据不参与拟合。
          </p>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel title="数字重构" icon={<SlidersHorizontal />} cls="lab-controls">
          <Field label="校准方法">
            <Select<FitMethod>
              label="校准方法"
              value={c.fit}
              change={(fit) => patch({ fit })}
              items={[
                ['ls', '最小二乘 · 全位权'],
                ['lms', '归一化 LMS'],
                ['gain', '仅偏移与增益'],
                ['manual', '手动位权'],
              ]}
            />
          </Field>
          {c.fit === 'lms' && (
            <>
              {box('LMS 步长', c.rate, (rate) => patch({ rate }), 0.0001, 1.9)}
              {box('训练轮数', c.epochs, (epochs) => patch({ epochs }), 1, 100, '', true)}
            </>
          )}
          <p className="lab-note">
            {c.fit === 'ls'
              ? '对完整判决矩阵做 QR 分解，同时拟合截距和各位权重。'
              : c.fit === 'lms'
                ? '二值判决转为 ±1 特征，逐样本更新截距和位权。'
                : c.fit === 'gain'
                  ? '用标称数字码拟合统一增益和偏移。'
                  : '按判决位加权求和，最后加截距。'}{' '}
            请同时观察静态失码和动态性能。
          </p>
          <input
            type="file"
            accept=".json"
            hidden
            aria-label="选择系数文件"
            ref={file}
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                if (f.size > 65536) throw Error('系数文件过大。')
                const d = JSON.parse(await f.text())
                if (
                  d.schema !== 'adc-sar-fit-1' ||
                  d.bits !== c.bits ||
                  d.order !== 'D1-first' ||
                  JSON.stringify(d.nominal) !== JSON.stringify(c.weights) ||
                  !validCoeff(d, a.n)
                )
                  throw Error('请核对目标位宽、判决顺序和标称位权。')
                manual({ weights: d.weights, bias: d.bias })
                warn('')
                notify('已载入校准系数')
              } catch (e) {
                warn(messageOf(e))
              }
            }}
          />
          <button className="button sm" onClick={() => file.current?.click()}>
            <Upload />
            载入校准系数
          </button>
          {message && (
            <div className="error-text" role="alert">
              {message}
            </div>
          )}
          {c.fit === 'manual' && (
            <>
              {box('截距', c.correction.bias, (bias) => manual({ ...c.correction, bias }), -1e6, 1e6, 'LSB')}
              {c.correction.weights.map((x, i) => (
                <Field label={'D' + (i + 1)} key={i}>
                  <NumberBox
                    value={x}
                    label={'D' + (i + 1) + ' 重构权重'}
                    min={-1e6}
                    max={1e6}
                    change={(v) =>
                      manual({
                        ...c.correction,
                        weights: c.correction.weights.map((t, j) => (j === i ? v : t)),
                      })
                    }
                  />
                </Field>
              ))}
              <button className="plain" onClick={() => manual({ weights: c.weights.slice(), bias: 0 })}>
                恢复标称位权
              </button>
            </>
          )}
        </Panel>
      </div>
    </div>
  )
}
