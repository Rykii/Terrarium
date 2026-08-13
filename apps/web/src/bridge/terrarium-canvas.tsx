import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { Button } from '@terrarium/ui-system';

import { mountTerrariumGame, type SceneModelAdapter } from '../game';
import { StudyCommandDispatcher } from '../pages/study';
import type { GameSessionClient } from '../session';
import { TerrariumCanvasMount, type TerrariumGameMounter } from './canvas-mount';

export interface TerrariumCanvasProps {
  readonly session: GameSessionClient;
  readonly reducedMotion?: boolean;
  readonly mount?: TerrariumGameMounter;
  readonly onInspectCell?: (cellId: string) => void;
  readonly onSceneModelReady?: (sceneModel: SceneModelAdapter) => void;
  readonly onReturnHome: () => void;
}

/**
 * React owns exactly one DOM host; the imperative mount owns exactly one Phaser.Game/canvas.
 * Playback completion uses StudyCommandDispatcher, the same validated command path as StudyShell.
 *
 * StudyShell currently keeps React selection and its SemanticHexGrid inside WP-12, outside the
 * canvasSlot contract. This adapter exposes sceneModel/onInspectCell for the eventual narrow
 * contract follow-up but does not create a second selection owner or duplicate semantic grid.
 */
export function TerrariumCanvas({
  mount = mountTerrariumGame,
  onInspectCell,
  onReturnHome,
  onSceneModelReady,
  reducedMotion = false,
  session,
}: TerrariumCanvasProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasMount = useMemo(() => new TerrariumCanvasMount(mount), [mount]);
  const dispatcher = useMemo(() => new StudyCommandDispatcher(session), [session]);
  const completedPlaybackIds = useRef(new Set<string>());
  const [mountAttempt, setMountAttempt] = useState(0);
  const [error, setError] = useState<string>();

  const completePlayback = useCallback(
    (playbackId: string): void => {
      if (completedPlaybackIds.current.has(playbackId)) {
        return;
      }
      completedPlaybackIds.current.add(playbackId);
      void dispatcher.completeWatch(playbackId).catch(() => {
        completedPlaybackIds.current.delete(playbackId);
        setError(
          '生态变化已经播放完成，但完成状态没有提交。当前世界状态仍然保留；连接恢复后可重试画布。',
        );
      });
    },
    [dispatcher],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    setError(undefined);
    try {
      const sceneModel = canvasMount.attach(host, session, {
        reducedMotion,
        onPlaybackComplete: completePlayback,
        ...(onInspectCell === undefined ? {} : { onInspectCell }),
      });
      onSceneModelReady?.(sceneModel);
    } catch {
      setError(
        '生态箱视觉资源没有成功建立。会话和已提交状态仍然保留；可以重试画布或安全返回首页。',
      );
    }
    return () => canvasMount.detach();
  }, [
    canvasMount,
    completePlayback,
    mountAttempt,
    onInspectCell,
    onSceneModelReady,
    reducedMotion,
    session,
  ]);

  return (
    <div className="tr-canvas-bridge">
      <div aria-label="Terrarium 生态箱视觉画布" className="tr-canvas-bridge__host" ref={hostRef} />
      {error === undefined ? null : (
        <div aria-live="assertive" className="tr-canvas-bridge__error" role="alert">
          <p>{error}</p>
          <div>
            <Button onClick={() => setMountAttempt((attempt) => attempt + 1)} variant="secondary">
              重试画布
            </Button>
            <Button onClick={onReturnHome} variant="danger">
              结束并返回首页
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
