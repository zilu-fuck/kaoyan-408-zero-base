import { isArcadeGame, validArcadeLevel } from './progress.ts';
import type { ArcadeGameId } from './types.ts';

type ArcadeRoute = { page: 'lobby' | 'boss' | 'data' | 'missing' } | { page: 'game'; game: ArcadeGameId; level?: number };

export function parseArcadeRoute(segments: string[]): ArcadeRoute {
  const [section, part] = segments;
  if (!section) return { page: 'lobby' };
  if ((section === 'boss' || section === 'data') && segments.length === 1) return { page: section };
  if (segments.length > 2 || !isArcadeGame(section)) return { page: 'missing' };
  if (part === undefined) return { page: 'game', game: section };
  const level = /^[1-9]\d*$/u.test(part) ? Number(part) : 0;
  return validArcadeLevel(section, level) ? { page: 'game', game: section, level } : { page: 'missing' };
}
