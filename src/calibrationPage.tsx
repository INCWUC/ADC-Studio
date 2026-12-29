import { useMemo } from 'react'
import { calibrationPage } from '../_build/adc-view.mjs'
import { validCoeff } from './sarCore'
import { recordsFromFile, sarRecords, evaluateCalibration, trainingRows } from './sarFit'
import { defaults } from './dsp'
import { save, saveCSV, prepareTool } from './ui'
import { defaultLoop, type LoopConfig } from './nsLoop'
import { type Props, useInputFile, messageOf } from './sarWidgets'

export function CalibrationPage({ a, patch, notify, add }: Props) {
  const { c } = a
  const training = useInputFile('sar-training'),
    validation = useInputFile('sar-validation')
  const { output, problem } = useMemo(() => {
    try {
      if ((training.file && !training.data) || (validation.file && !validation.data))
        return { problem: '请检查文件读取状态。' }
      const train = training.data ? recordsFromFile(training.data, a) : sarRecords(a)
      const test = validation.data ? recordsFromFile(validation.data, a, false) : sarRecords(a, 8192, true)
      return { output: evaluateCalibration(a, train, test, !!validation.data) }
    } catch (error) {
      return { problem: messageOf(error) }
    }
  }, [a, training.file, training.data, validation.file, validation.data])
  return calibrationPage({
    a,
    patch,
    output,
    problem: problem ?? '',
    using_files: !!(training.file || validation.file),
    training: !!training.data,
    validation: !!validation.data,
    training_input: training.picker('导入训练判决'),
    validation_input: validation.picker('导入验证判决'),
    example(test) {
      saveCSV(
        test ? 'SAR_test.csv' : 'SAR_train.csv',
        trainingRows(a, test ? sarRecords(a, 8192, true) : sarRecords(a)),
      )
    },
    publish(corrected) {
      if (!output) return
      const samples = corrected ? output.corrected : output.raw
      add({
        name: corrected ? 'SAR_calibrated.csv' : 'SAR_raw.csv',
        samples,
        bits: c.bits,
        params: { ...defaults, n: samples.length, fs: c.fs * 1e6, win: output.window },
        note: output.validation_name + ' · 数字位权重构',
      })
    },
    verify() {
      prepareTool<LoopConfig>('ns-design', defaultLoop, (p) => ({
        ...p,
        shared: true,
        output: 'calibrated',
        omit: [],
        quantized: false,
      }))
      location.hash = 'ns'
    },
    save(v) {
      save(
        'SAR_calibration.json',
        JSON.stringify(
          { schema: 'adc-sar-fit-1', bits: c.bits, order: 'D1-first', nominal: c.weights, ...v },
          null,
          2,
        ),
        'application/json',
      )
    },
    async load(file, apply, warn) {
      try {
        const d = JSON.parse(await file.text())
        if (
          d.schema !== 'adc-sar-fit-1' ||
          d.bits !== c.bits ||
          d.order !== 'D1-first' ||
          JSON.stringify(d.nominal) !== JSON.stringify(c.weights) ||
          !validCoeff(d, a.n)
        )
          throw Error('请核对目标位宽、判决顺序和标称位权。')
        apply({ weights: d.weights, bias: d.bias })
        notify('已载入校准系数')
      } catch (error) {
        warn(messageOf(error))
      }
    },
  })
}
