import { lazy, type ComponentType } from 'react';
import { GameRoom, type ArcadeGamePageProps } from '../GameRoom';
import type { ArcadeBoardProps, ArcadeGameDefinition, ArcadeGameId } from '../types';

export function registerArcadeGame<State, Action>(load: () => Promise<{
  definition: ArcadeGameDefinition<State, Action>;
  Board: ComponentType<ArcadeBoardProps<State, Action>>;
}>) {
  return lazy(async () => {
    const { definition, Board } = await load();
    return { default: (props: ArcadeGamePageProps) => <GameRoom {...props} definition={definition} Board={Board} /> };
  });
}

export const arcadeGamePages: Record<ArcadeGameId, ComponentType<ArcadeGamePageProps>> = {
  chain: registerArcadeGame(async () => ({ definition: (await import('./chain')).chainGame, Board: (await import('./ChainGame')).default })),
  pipe: registerArcadeGame(async () => ({ definition: (await import('./pipe')).pipeGame, Board: (await import('./PipeGame')).default })),
  os: registerArcadeGame(async () => ({ definition: (await import('./os')).osGame, Board: (await import('./OsGame')).default })),
  net: registerArcadeGame(async () => ({ definition: (await import('./net')).netGame, Board: (await import('./NetGame')).default })),
  math: lazy(() => import('./MathGame')),
  english: lazy(() => import('./EnglishGame')),
};
