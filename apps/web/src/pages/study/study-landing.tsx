import { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';

import { Button, Panel } from '@terrarium/ui-system';

import './study.css';

export interface StudyLandingProps {
  readonly onCreate: () => Promise<void>;
  readonly onJoin: (inviteCode: string) => Promise<void>;
}

type PendingAction = 'create' | 'join';

function normalizeInviteCode(value: string): string {
  return value.replaceAll(' ', '');
}

function displayInviteCode(value: string): string {
  const normalized = normalizeInviteCode(value);
  return normalized.length <= 3
    ? normalized
    : `${normalized.slice(0, 3)} ${normalized.slice(3, 6)}`;
}

function entryErrorMessage(error: unknown, action: PendingAction): string {
  const fallback =
    action === 'create'
      ? '实验房间没有建立。你尚未进入会话，可以重试或返回首页。'
      : '邀请码没有成功加入实验。请核对字符、向搭档索取新链接，或返回首页。';
  if (!(error instanceof Error) || error.message.trim().length === 0) {
    return fallback;
  }
  return `${fallback} 服务返回：${error.message}`;
}

export function StudyLanding({ onCreate, onJoin }: StudyLandingProps): ReactElement {
  const [inviteCode, setInviteCode] = useState('');
  const [pending, setPending] = useState<PendingAction>();
  const [error, setError] = useState<string>();
  const normalizedCode = normalizeInviteCode(inviteCode);
  const validCode = /^[A-Z0-9]{6}$/.test(normalizedCode);

  const run = async (action: PendingAction, work: () => Promise<void>): Promise<void> => {
    setPending(action);
    setError(undefined);
    try {
      await work();
    } catch (caught) {
      setError(entryErrorMessage(caught, action));
    } finally {
      setPending(undefined);
    }
  };

  const submitJoin = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (validCode) {
      void run('join', () => onJoin(normalizedCode));
    }
  };

  return (
    <main className="tr-study-landing">
      <section className="tr-study-landing__intro" aria-labelledby="landing-title">
        <p className="tr-study-eyebrow">Private Experimental Build</p>
        <h1 id="landing-title">Terrarium</h1>
        <p className="tr-study-landing__lead">
          两位观察员面对同一块活着的微型水田，从互补的专业 Lens 提出假设，再共同推进观察日。
        </p>
        <ul>
          <li>恰好两人，各自使用一台桌面或笔记本电脑</li>
          <li>约 10–15 分钟，并保持现实中的语音或文字沟通</li>
          <li>研究结果描述证据与不确定性，不提供分数或胜负</li>
        </ul>
      </section>
      <div className="tr-study-landing__actions">
        <Panel heading="创建实验">
          <p>建立 Study 01 房间后，将邀请链接发给一位搭档。</p>
          <Button
            busy={pending === 'create'}
            busyLabel="正在建立实验房间"
            disabled={pending !== undefined}
            onClick={() => void run('create', onCreate)}
          >
            创建实验
          </Button>
        </Panel>
        <Panel heading="加入实验">
          <form onSubmit={submitJoin}>
            <label htmlFor="invite-code">六位邀请码</label>
            <input
              aria-describedby="invite-code-hint"
              autoComplete="off"
              id="invite-code"
              inputMode="text"
              maxLength={7}
              onChange={(event) => setInviteCode(displayInviteCode(event.currentTarget.value))}
              placeholder="ABC DEF"
              spellCheck={false}
              value={inviteCode}
            />
            <p className="tr-study-muted" id="invite-code-hint">
              可粘贴邀请码；空格会被忽略，其他字符不会被静默替换。
            </p>
            <Button
              busy={pending === 'join'}
              busyLabel="正在加入实验"
              disabled={pending !== undefined || !validCode}
              type="submit"
            >
              加入实验
            </Button>
          </form>
        </Panel>
      </div>
      {error === undefined ? null : (
        <div aria-live="assertive" className="tr-study-entry-error" role="alert">
          <p>{error}</p>
          <Button onClick={() => setError(undefined)} variant="secondary">
            返回并修改
          </Button>
        </div>
      )}
    </main>
  );
}

export interface InviteWaitingProps {
  readonly inviteCode: string;
  readonly inviteUrl: string;
  readonly onLeave: () => void;
}

export function InviteWaiting({
  inviteCode,
  inviteUrl,
  onLeave,
}: InviteWaitingProps): ReactElement {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const copyInvite = async (): Promise<void> => {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      globalThis.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopyError(true);
    }
  };
  return (
    <Panel className="tr-invite-waiting" heading="邀请第二位观察员">
      <p>将链接或邀请码发给搭档。创建者没有额外权限。</p>
      <output aria-label="实验邀请码" className="tr-invite-code">
        {displayInviteCode(inviteCode)}
      </output>
      <div className="tr-invite-waiting__actions">
        <Button onClick={() => void copyInvite()}>{copied ? '已复制' : '复制邀请链接'}</Button>
        <Button onClick={onLeave} variant="text">
          离开实验
        </Button>
      </div>
      <p aria-live="polite" className="tr-visually-hidden">
        {copied ? '邀请链接已复制' : ''}
      </p>
      {copyError ? (
        <p aria-live="assertive" role="alert">
          邀请链接没有复制。房间和邀请码仍然有效；请手动选择链接，或重试复制。
        </p>
      ) : null}
    </Panel>
  );
}
