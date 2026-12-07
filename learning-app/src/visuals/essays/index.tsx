import type { ChartData } from '../../types'
import annotations from '../../../content/annotations/visuals.json'
import { GroupedBarChartSvg } from './GroupedBarChartSvg'
import { PaperBridgeCartoonSvg } from './PaperBridgeCartoonSvg'
import { WritingLectureVisuals } from './WritingLectureVisuals'

export type LectureFigureData = { id: string; line: number; chart?: ChartData }

export function EssayFigure({ id, chart, inline = false }: { id: string; chart?: ChartData; inline?: boolean }) {
  if (id === 'paper-bridge') return <PaperBridgeCartoonSvg />
  if (id === 'advice-channels' || id === 'seat-preference') {
    if (!chart) return null
    const drawing = <GroupedBarChartSvg chart={chart} withTable={inline} />
    return inline ? drawing : <details className="figure-toggle"><summary>查看图表</summary>{drawing}</details>
  }
  return <WritingLectureVisuals id={id} chart={chart} />
}

export function LectureFigures({ lessonId, documentId, line, figures = [] }: {
  lessonId?: string
  documentId?: string
  line?: number
  figures?: LectureFigureData[]
}) {
  const entries = annotations.essays.filter(item => item.lessonId
    && (lessonId ? item.lessonId === lessonId : item.source.documentId === documentId)
    && (line === undefined || line === item.source.line))
  return <>{entries.map(item => <EssayFigure key={item.id} id={item.id}
    inline chart={figures.find(figure => figure.id === item.id)?.chart} />)}</>
}
