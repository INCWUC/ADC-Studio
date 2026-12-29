declare module '*/adc-view.mjs' {
  type Node = import('react').ReactElement
  type Guide = { intro: string; steps: { action: string; detail: string }[]; example: string; tip: string }
  type Chapter = { id: string; label: string; guide: Guide }
  export function manualBody(guide: Guide, chapters: Chapter[], view: string): Node
}
