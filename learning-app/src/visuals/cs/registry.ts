import { createElement, Fragment } from 'react'
import type { ComponentType } from 'react'
import annotations from '../../../content/annotations/cs-visuals.json'
import { CsPointers } from './CsPointers'
import { CsTwosComplement } from './CsTwosComplement'
import { CsCircularQueue } from './CsCircularQueue'
import { CsTreeMstTraversal } from './CsTreeMstTraversal'
import { CsHashProbing } from './CsHashProbing'
import { CsIeee754Float } from './CsIeee754Float'
import { CsPipelineHazards } from './CsPipelineHazards'
import { CsVmCacheTranslation } from './CsVmCacheTranslation'
import { CsCpuSchedulingPv } from './CsCpuSchedulingPv'
import { CsPageReplacement } from './CsPageReplacement'
import { CsCidrRouting } from './CsCidrRouting'
import { CsTcpCongestion } from './CsTcpCongestion'
import { CsSortingBars } from './CsSortingBars'
import './cs.css'

export type CsVisualId =
  | 'cs-pointers' | 'cs-twos-complement' | 'cs-circular-queue' | 'cs-tree-mst-traversal'
  | 'cs-hash-probing' | 'cs-ieee754-float' | 'cs-pipeline-hazards' | 'cs-vm-cache-translation'
  | 'cs-cpu-scheduling-pv' | 'cs-page-replacement' | 'cs-cidr-routing' | 'cs-tcp-congestion' | 'cs-sorting-bars'

export interface CsSourceAnchor { documentId: string; line: number }
export type PointerScene = 'list' | 'variable'
export interface CsVisualEntry {
  id: CsVisualId
  title: string
  summary: string
  lectures: (CsSourceAnchor & { lessonId: string })[]
  questions: { questionId: string; source: CsSourceAnchor; review?: CsSourceAnchor }[]
}
export interface CsLabContext {
  entry: CsVisualEntry
  phase: 'lesson' | 'review'
  lessonId?: string
  questionId?: string
  source?: CsSourceAnchor
  pointerScene?: PointerScene
  onPointerSceneChange?: (scene: PointerScene) => void
}

export const csVisuals: readonly CsVisualEntry[] = annotations.cs as CsVisualEntry[]

export const csLabComponents: Readonly<Record<CsVisualId, ComponentType<CsLabContext>>> = {
  'cs-pointers': CsPointers,
  'cs-twos-complement': CsTwosComplement,
  'cs-circular-queue': CsCircularQueue,
  'cs-tree-mst-traversal': CsTreeMstTraversal,
  'cs-hash-probing': CsHashProbing,
  'cs-ieee754-float': CsIeee754Float,
  'cs-pipeline-hazards': CsPipelineHazards,
  'cs-vm-cache-translation': CsVmCacheTranslation,
  'cs-cpu-scheduling-pv': CsCpuSchedulingPv,
  'cs-page-replacement': CsPageReplacement,
  'cs-cidr-routing': CsCidrRouting,
  'cs-tcp-congestion': CsTcpCongestion,
  'cs-sorting-bars': CsSortingBars,
}

export function CsVisualSlots({ lessonId, questionId, documentId, line, visualId, phase, pointerScene, onPointerSceneChange }: {
  lessonId?: string; questionId?: string; documentId?: string; line?: number; visualId?: string; phase?: CsLabContext['phase']
  pointerScene?: PointerScene; onPointerSceneChange?: CsLabContext['onPointerSceneChange']
}) {
  const mode = phase ?? (questionId ? 'review' : 'lesson')
  const matches = csVisuals.flatMap(entry => {
    if (visualId && visualId !== entry.id) return []
    if (mode === 'review') {
      const ref = entry.questions.find(item => item.questionId === questionId)
      return ref ? [{ entry, source: ref.review ?? ref.source }] : []
    }
    const source = entry.lectures.find(anchor =>
      (lessonId ? anchor.lessonId === lessonId : anchor.documentId === documentId)
      && (line === undefined || anchor.line === line))
    return source ? [{ entry, source }] : []
  })
  return createElement(Fragment, null, matches.map(({ entry, source }) => {
    const Lab = csLabComponents[entry.id]
    return createElement('div', { key: `${entry.id}:${lessonId ?? questionId ?? ''}`,
      id: 'lab-' + entry.id, className: 'cs-lab-slot', tabIndex: -1, 'data-cs-lab': entry.id },
      createElement(Lab, { entry, phase: mode, lessonId, questionId, source, pointerScene, onPointerSceneChange }))
  }))
}
