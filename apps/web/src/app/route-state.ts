export type EntryAction = 'CREATE' | 'JOIN' | 'RECONNECT';

export type ApplicationRoute =
  | Readonly<{
      screen: 'LANDING';
      inviteInput: string;
    }>
  | Readonly<{
      screen: 'CONNECTING';
      action: EntryAction;
      message: string;
    }>
  | Readonly<{
      screen: 'STUDY';
      experimentId: string;
      invite?: Readonly<{ inviteCode: string; inviteUrl: string }>;
    }>
  | Readonly<{
      screen: 'ERROR';
      action: EntryAction;
      message: string;
      retryable: boolean;
    }>;

export type StartupIntent =
  | Readonly<{ kind: 'LANDING'; inviteInput: string }>
  | Readonly<{ kind: 'RECONNECT'; experimentId: string }>;

function decodePathSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
}

export function parseStartupIntent(url: string): StartupIntent {
  const parsed = new URL(url, 'https://terrarium.invalid');
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments[0] === 'study' && segments.length === 2) {
    const experimentId = decodePathSegment(segments[1] ?? '');
    if (experimentId.length > 0) {
      return Object.freeze({ kind: 'RECONNECT', experimentId });
    }
  }

  const inviteFromPath =
    segments[0] === 'invite' && segments.length === 2 ? decodePathSegment(segments[1] ?? '') : '';
  const inviteFromQuery = parsed.searchParams.get('invite') ?? '';
  return Object.freeze({
    kind: 'LANDING',
    inviteInput: inviteFromPath || inviteFromQuery,
  });
}

/** Accepts a six-character code or an invite URL whose path/query contains that exact code. */
export function inviteCodeFromInput(input: string): string | undefined {
  const compact = input.trim().replaceAll(' ', '').toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(compact)) {
    return compact;
  }

  let parsed: URL;
  try {
    parsed = new URL(input.trim());
  } catch {
    return undefined;
  }
  const segments = parsed.pathname.split('/').filter(Boolean);
  const candidate =
    parsed.searchParams.get('invite') ??
    (segments.length > 0 ? decodePathSegment(segments[segments.length - 1] ?? '') : '');
  const normalized = candidate.replaceAll(' ', '').toUpperCase();
  return /^[A-Z0-9]{6}$/.test(normalized) ? normalized : undefined;
}
