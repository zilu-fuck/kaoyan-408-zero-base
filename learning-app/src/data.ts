/// <reference types="vite/client" />
import { useEffect, useState } from 'react';

const packs = new Map<string, Promise<unknown>>();

export function loadPack<T>(name: string): Promise<T> {
  const path = name.replace(/\.json$/, '');
  if (!/^[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/i.test(path) || path.split('/').some(part => part === '.' || part === '..')) {
    return Promise.reject(new Error('教材数据包名称无效。'));
  }
  const cached = packs.get(path);
  if (cached) return cached as Promise<T>;

  const request = fetch(`${import.meta.env.BASE_URL}data/${path}.json`).then(response => {
    if (!response.ok) throw new Error(`教材数据读取失败（${response.status}）`);
    return response.json() as Promise<T>;
  }).catch((error: unknown) => {
    packs.delete(path);
    throw error;
  });
  packs.set(path, request);
  return request;
}

type PackState<T> = { name: string; data?: T; error: string | null };

export function usePack<T>(name?: string): { data: T | undefined; error: string | null; retry: () => void } {
  const [result, setResult] = useState<PackState<T>>();
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!name) return;
    let ignore = false;
    void loadPack<T>(name).then(data => {
      if (!ignore) setResult({ name, data, error: null });
    }, (error: unknown) => {
      if (!ignore) setResult({ name, error: error instanceof Error ? error.message : '教材数据读取失败。' });
    });
    return () => { ignore = true; };
  }, [name, retryCount]);

  return {
    data: name !== undefined && result?.name === name ? result.data : undefined,
    error: name !== undefined && result?.name === name ? result.error : null,
    retry: () => {
      setResult(undefined);
      setRetryCount(count => count + 1);
    },
  };
}
