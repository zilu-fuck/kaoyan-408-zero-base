import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Progress, StudyIndex, UpdateProgress } from '../types/index.ts'
import { BACKUP_KEY, decodeProgress, emptyProgress, STORAGE_KEY, validateProgress } from './model.ts'

export { compatibleAttemptPack, MAX_IMPORT_BYTES, mistakeReasons, recordMistake } from './model.ts'
type Change = Parameters<UpdateProgress>[0]
type Snapshot = { progress: Progress; storageError: string | null }
const storageUnavailable = '浏览器未能保存这次更改。请先导出当前草稿，再检查浏览器存储空间。'

export function readBackup() {
  try { return localStorage.getItem(BACKUP_KEY) } catch { return null }
}

async function originWriteLock<T>(apply: () => T): Promise<T> {
  if (navigator.locks) return navigator.locks.request(STORAGE_KEY, apply)
  // The read-write transaction serializes the synchronous write across tabs
  // on browsers that do not expose Web Locks.
  if (!globalThis.indexedDB) return apply()
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open(STORAGE_KEY + '-locks', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('writes')
    open.onerror = () => {
      try { resolve(apply()) } catch (error) { reject(error) }
    }
    open.onsuccess = () => {
      const db = open.result
      const transaction = db.transaction('writes', 'readwrite')
      const request = transaction.objectStore('writes').get('lock')
      let result: T
      request.onsuccess = () => {
        try {
          result = apply()
        } catch (error) {
          reject(error)
          transaction.abort()
        }
      }
      transaction.oncomplete = () => { db.close(); resolve(result) }
      transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error(storageUnavailable)) }
    }
  })
}

export function createProgressStore(index: StudyIndex) {
  const initial = emptyProgress(index.packId)
  let snapshot: Snapshot = { progress: initial, storageError: null }
  const listeners = new Set<() => void>()
  let pending: Change[] = []
  let queue: Promise<unknown> = Promise.resolve()

  function publish(progress: Progress, storageError: string | null) {
    snapshot = { progress, storageError }
    listeners.forEach((listener) => listener())
  }
  function read(): Progress {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? decodeProgress(raw, index) : initial
  }
  let readError = false
  let lastSaved = initial
  function current() {
    try {
      lastSaved = read()
      readError = false
    } catch {
      readError = true
    }
    return lastSaved
  }
  const projectCurrent = () => {
    const base = structuredClone(current())
    for (const change of pending) change(base)
    return base
  }
  publish(current(), readError ? '现有存档无法读取，请使用备份恢复。' : null)

  const serialize = (apply: () => boolean) => {
    const task = queue.then(() => originWriteLock(apply))
    queue = task.catch(() => undefined)
    return task.catch(() => {
      publish(projectCurrent(), storageUnavailable)
      return false
    })
  }
  const update: UpdateProgress = (change) => {
    return serialize(() => {
      const base = current()
      const next = structuredClone(base)
      for (const queuedChange of pending) queuedChange(next)
      change(next)
      if (!pending.length && JSON.stringify(base) === JSON.stringify(next)) return !readError
      next.revision = base.revision + 1
      // Keep the provenance of a restored older pack. Individual new attempts
      // already carry the active pack ID and are validated against this index.
      try {
        if (readError) throw new Error(storageUnavailable)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        lastSaved = next
        pending = []
        publish(next, null)
        return true
      } catch {
        pending.push(change)
        publish(next, storageUnavailable)
        return false
      }
    })
  }
  const restore = (candidate: Progress) => serialize(() => {
    const next = structuredClone(validateProgress(candidate, index))
    const previous = projectCurrent()
    next.revision = previous.revision + 1
    try {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(previous))
      // Each setItem is atomic. If this write runs out of space the previous
      // primary value is still present and the backup remains downloadable.
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      pending = []
      lastSaved = next
      readError = false
      publish(next, null)
      return true
    } catch {
      publish(previous, '恢复未写入。当前进度仍可导出。')
      return false
    }
  })
  return {
    update, restore,
    prepareImport: (text: string) => decodeProgress(text, index),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => snapshot,
    sync(event: StorageEvent) {
      if (event.key !== null && event.key !== STORAGE_KEY) return
      publish(projectCurrent(), readError || pending.length ? storageUnavailable : null)
    },
  }
}

export function useProgress(index: StudyIndex) {
  const store = useMemo(() => createProgressStore(index), [index])
  useEffect(() => {
    window.addEventListener('storage', store.sync)
    return () => window.removeEventListener('storage', store.sync)
  }, [store])
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...state, update: store.update, prepareImport: store.prepareImport, restore: store.restore }
}
