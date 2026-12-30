import { type Analysis, searchNames } from './dsp'
import { diagnosticReport } from '../_build/adc-kernel.mjs'
export type Finding = {
  level: 'error' | 'warn' | 'info'
  title: string
  evidence: string
  action: string
  bin?: number
}
// Retain one result per live analysis without keeping removed records alive.
const cache = new WeakMap<Analysis, ReturnType<typeof diagnosticReport>>()
function result(a: Analysis) {
  const prior = cache.get(a)
  if (prior) return prior
  const next = diagnosticReport(a, searchNames[a.search])
  cache.set(a, next)
  return next
}
export const diagnose = (a: Analysis) => result(a).findings
export const issues = (a: Analysis) => result(a).issues
export const basicIssues = (a: Analysis) => result(a).basic
