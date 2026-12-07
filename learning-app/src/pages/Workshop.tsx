import type { PageProps } from '../types'
import { usePack } from '../data'
import { DistractorRadar } from '../visuals/english/DistractorRadar'
import { FivePatternsBuilder } from '../visuals/english/FivePatternsBuilder'
import { NineTenseGrid } from '../visuals/english/NineTenseGrid'
import { NonFiniteTree } from '../visuals/english/NonFiniteTree'
import { SentenceTofuWorkbench } from '../visuals/english/SentenceTofuWorkbench'
import { VocabFlashcards } from '../visuals/english/VocabFlashcards'
import type { WorkshopData } from '../visuals/english/types'
import '../visuals/english/workshop.css'

const topics = [
  { id: 'vocab', name: '词汇复习' },
  { id: 'sentences', name: '拆长句' },
  { id: 'patterns', name: '五大句型' },
  { id: 'tenses', name: '时态九格' },
  { id: 'nonfinite', name: '非谓语' },
  { id: 'distractors', name: '辨干扰项' },
]

export default function Workshop({ segments, progress, update }: PageProps) {
  const active = topics.find(topic => topic.id === segments[0])?.id ?? 'vocab'
  const { data, error, retry } = usePack<WorkshopData>(active === 'vocab' || active === 'sentences' ? 'workshop' : undefined)
  const chapter = segments[1] === 'practice' ? 'practice' : 'lecture'
  const sentence = Math.max(1, Math.min(20, Number(segments[2]) || 1))

  return <section className="english-workshop">
    <header className="workshop-heading"><h1>词汇与长难句工坊</h1></header>
    <nav className="workshop-nav" aria-label="工坊工具">
      {topics.map(topic => <a key={topic.id} href={`#/workshop/${topic.id}`} aria-current={active === topic.id ? 'page' : undefined}>{topic.name}</a>)}
    </nav>
    {error && <div role="alert" className="workshop-card"><p>{error}</p><button type="button" onClick={retry}>重新读取教材</button></div>}
    {!error && !data && (active === 'vocab' || active === 'sentences') && <p role="status">正在打开教材…</p>}
    {active === 'vocab' && data && <VocabFlashcards data={data} progress={progress} update={update} />}
    {active === 'sentences' && data && <SentenceTofuWorkbench key={chapter + sentence} sentences={data.sentences} progress={progress.sentences} update={update}
      initialGroup={chapter} initialNumber={sentence} />}
    {active === 'patterns' && <FivePatternsBuilder />}
    {active === 'tenses' && <NineTenseGrid />}
    {active === 'nonfinite' && <NonFiniteTree />}
    {active === 'distractors' && <DistractorRadar mistakes={progress.mistakes} />}
  </section>
}
