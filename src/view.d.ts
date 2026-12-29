declare module '*/adc-view.mjs' {
  type Node = import('react').ReactElement
  type Guide = { intro: string; steps: { action: string; detail: string }[]; example: string; tip: string }
  type Chapter = { id: string; label: string; guide: Guide }
  export function manualBody(guide: Guide, chapters: Chapter[], view: string): Node

  export function projectKeys(template: boolean): string[]
  export function prepareTool<T>(key: string, init: () => T, change: (v: T) => T): void
  export function loadTools(snapshot: Record<string, unknown>): void
  export function savedTools(template?: boolean): Record<string, unknown>
  export function toolState<T>(
    key: string,
    initial: () => T,
  ): { value: T; set: import('react').Dispatch<import('react').SetStateAction<T>> }
}
