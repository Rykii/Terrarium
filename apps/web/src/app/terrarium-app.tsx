import { useEffect, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactElement } from 'react';

import { Button, Panel } from '@terrarium/ui-system';

import type { AudioRuntimePort } from '../audio';
import { TerrariumCanvas } from '../bridge';
import { InviteWaiting, StudyLanding, StudyShell } from '../pages/study';
import type { TerrariumApplication } from './application-owner';

import './terrarium-app.css';

function AudioStatus({ runtime }: { readonly runtime: AudioRuntimePort }): ReactElement {
  const status = useSyncExternalStore(
    (listener) => runtime.subscribe(listener),
    () => runtime.getSnapshot(),
    () => runtime.getSnapshot(),
  );
  const [busy, setBusy] = useState(false);

  const unlock = async (): Promise<void> => {
    setBusy(true);
    try {
      await runtime.unlock();
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      aria-live={status.state === 'DEGRADED' || status.state === 'SILENT' ? 'assertive' : 'polite'}
      className="tr-audio-status"
      data-audio-state={status.state}
    >
      <span>{status.message}</span>
      {status.canUnlock ? (
        <Button
          busy={busy}
          busyLabel="正在检查声音资源"
          onClick={() => void unlock()}
          variant="text"
        >
          {status.state === 'LOCKED' ? '开启声音' : '重试声音'}
        </Button>
      ) : null}
    </aside>
  );
}

function InviteUrlJoin({
  initialValue,
  onJoin,
}: {
  readonly initialValue: string;
  readonly onJoin: (input: string) => Promise<void>;
}): ReactElement {
  const [input, setInput] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    void onJoin(input)
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : '邀请内容无法识别，请检查后重试。');
      })
      .finally(() => setBusy(false));
  };

  return (
    <section className="tr-invite-url-entry" aria-labelledby="invite-url-title">
      <h2 id="invite-url-title">使用完整邀请链接</h2>
      <form onSubmit={submit}>
        <label htmlFor="invite-url">邀请链接或六位邀请码</label>
        <input
          autoComplete="off"
          id="invite-url"
          onChange={(event) => setInput(event.currentTarget.value)}
          placeholder="https://…/invite/ABCDEF"
          spellCheck={false}
          value={input}
        />
        <Button
          busy={busy}
          busyLabel="正在加入实验"
          disabled={input.trim().length === 0}
          type="submit"
        >
          检查并加入
        </Button>
      </form>
      {error === undefined ? null : (
        <p aria-live="assertive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function ConnectingState({
  message,
  onCancel,
}: {
  readonly message: string;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <main className="tr-application-state" aria-busy="true">
      <Panel heading="正在连接 Study">
        <p role="status">{message}</p>
        <p>浏览器不会建立第二个平行房间；当前步骤完成后会显示同一个实时会话。</p>
        <Button onClick={onCancel} variant="secondary">
          取消并返回首页
        </Button>
      </Panel>
    </main>
  );
}

function ActiveStudy({
  application,
}: {
  readonly application: TerrariumApplication;
}): ReactElement {
  const route = application.getSnapshot();
  if (route.screen !== 'STUDY') {
    throw new Error('ActiveStudy requires a Study route');
  }
  return (
    <>
      <AudioStatus runtime={application.audio} />
      {route.invite === undefined ? null : (
        <CreatorInvite application={application} invite={route.invite} />
      )}
      <StudyShell
        canvasSlot={
          <TerrariumCanvas
            onReturnHome={() => void application.returnHome()}
            session={application.session}
          />
        }
        onLeave={() => void application.returnHome()}
        onRestart={() => void application.restart()}
        onReturnHome={() => void application.returnHome()}
        session={application.session}
      />
    </>
  );
}

function CreatorInvite({
  application,
  invite,
}: {
  readonly application: TerrariumApplication;
  readonly invite: Readonly<{ inviteCode: string; inviteUrl: string }>;
}): ReactElement | null {
  const projection = useSyncExternalStore(
    (listener) => application.session.subscribe(listener),
    () => application.session.getSnapshot(),
    () => application.session.getSnapshot(),
  );
  if (projection.phase !== 'WAITING') {
    return null;
  }
  return (
    <div className="tr-created-invite">
      <InviteWaiting
        inviteCode={invite.inviteCode}
        inviteUrl={invite.inviteUrl}
        onLeave={() => void application.returnHome()}
      />
    </div>
  );
}

export function TerrariumApp({
  application,
}: {
  readonly application: TerrariumApplication;
}): ReactElement {
  const currentRoute = useSyncExternalStore(
    (listener) => application.subscribe(listener),
    () => application.getSnapshot(),
    () => application.getSnapshot(),
  );

  useEffect(() => {
    // There is intentionally no disconnect cleanup here. React StrictMode may probe this Effect;
    // only the boot handle or explicit leave/home action owns consented room departure.
    void application.start();
  }, [application]);

  if (currentRoute.screen === 'LANDING') {
    return (
      <>
        <StudyLanding
          onCreate={() => application.create()}
          onJoin={(code) => application.join(code)}
        />
        <InviteUrlJoin
          initialValue={currentRoute.inviteInput}
          onJoin={(input) => application.join(input)}
        />
      </>
    );
  }

  if (currentRoute.screen === 'CONNECTING') {
    return (
      <ConnectingState
        message={currentRoute.message}
        onCancel={() => void application.returnHome()}
      />
    );
  }

  if (currentRoute.screen === 'ERROR') {
    return (
      <main className="tr-application-state" role="alert">
        <Panel heading="没有进入 Study">
          <p>{currentRoute.message}</p>
          <div className="tr-application-state__actions">
            {currentRoute.retryable ? (
              <Button onClick={() => void application.retry()}>重试</Button>
            ) : null}
            <Button onClick={() => void application.returnHome()} variant="secondary">
              返回首页
            </Button>
          </div>
        </Panel>
      </main>
    );
  }

  return <ActiveStudy application={application} />;
}
