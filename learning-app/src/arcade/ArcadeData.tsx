import { useRef, useState } from 'react';
import { localDay } from '../progress/calendar';
import type { PageProps } from '../types';
import { totalStars } from './progress';
import { useArcade, useArcadeRoute, useArcadeTutorGate } from './session';
import { decodeArcadeArchive, exportArcadeArchive, MAX_ARCADE_BYTES } from './storage';
import { ARCADE_MAX_STARS, type ArcadeArchive } from './types';

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ArcadeData({ progress: study, index }: PageProps) {
  const { progress, store } = useArcade();
  const allowed = useArcadeRoute(index);
  useArcadeTutorGate(async () => allowed());
  const [candidate, setCandidate] = useState<ArcadeArchive>();
  const [message, setMessage] = useState('');
  const [issue, setIssue] = useState(false);
  const [busy, setBusy] = useState(false);
  const reading = useRef(0);
  const day = localDay(Date.now(), study.settings.timeZone);
  const backup = store.readBackup();

  async function open(file: File) {
    const request = ++reading.current;
    setCandidate(undefined);
    setIssue(false);
    setMessage('正在检查游戏备份…');
    try {
      if (file.size > MAX_ARCADE_BYTES) throw new Error('游戏备份超过 1 MiB。');
      const text = await file.text();
      if (request !== reading.current || !allowed()) return;
      setCandidate(decodeArcadeArchive(text));
      setMessage('校验通过，请确认要恢复的进度。');
    } catch (error) {
      if (request !== reading.current || !allowed()) return;
      setIssue(true);
      setMessage(error instanceof Error ? error.message : '读取备份失败。');
    }
  }

  async function confirm() {
    if (!candidate || busy || !allowed()) return;
    setBusy(true);
    try {
      const saved = await store.restore(candidate, allowed);
      if (!allowed()) return;
      setIssue(saved === 'unsaved');
      if (saved === 'saved') {
        setCandidate(undefined);
        setMessage('游戏进度已恢复。之前的游戏进度可下载。');
      } else setMessage('恢复未保存，之前的进度仍可导出。');
    } finally { setBusy(false); }
  }

  return <div className="arcade-page stack">
    <header className="arcade-heading"><a className="arcade-back" href="#/arcade">← 副本大厅</a><h1>游戏数据</h1></header>
    <div className="arcade-data-grid">
      <section className="card stack">
        <h2>导出游戏进度</h2>
        <p>备份包含星级、每日首通、Boss 战绩和游戏设置。</p>
        <div className="cluster">
          <button type="button" className="button-primary" onClick={() => download(exportArcadeArchive(progress), `考研自习室-副本-${day}.json`)}>导出游戏进度</button>
          {backup && <button type="button" onClick={() => download(backup, `考研自习室-副本-恢复前-${day}.json`)}>下载恢复前备份</button>}
        </div>
      </section>
      <section className="card stack">
        <h2>恢复游戏进度</h2>
        <p>恢复会替换本机的游戏进度，并结束未完局。</p>
        <label className="form-field"><span>选择游戏备份文件</span><input type="file" accept=".json,application/json" disabled={busy}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            if (file) void open(file);
            event.currentTarget.value = '';
          }} /></label>
        {message && <p className={issue ? 'status-message' : 'muted'} role={issue ? 'alert' : 'status'}>{message}</p>}
        {candidate && <div className="stack arcade-import-preview">
          <dl className="arcade-metrics">
            <div><dt>总星数</dt><dd>{totalStars(candidate)} / {ARCADE_MAX_STARS}</dd></div>
            <div><dt>首通日期</dt><dd>{candidate.days.length} 天</dd></div>
            <div><dt>Boss 连胜</dt><dd>{candidate.boss.streak} 场</dd></div>
          </dl>
          <div className="cluster">
            <button type="button" className="button-primary" disabled={busy} onClick={() => void confirm()}>确认恢复</button>
            <button type="button" disabled={busy} onClick={() => { setCandidate(undefined); setMessage(''); }}>取消</button>
          </div>
        </div>}
      </section>
    </div>
  </div>;
}
