import {
  BrowserAudioRuntime,
  ProjectionAudioBridge,
  type AudioRuntimePort,
  type ProjectionAudioBridge as ProjectionAudioBridgeType,
} from '../audio';
import {
  GameSessionClient,
  ReservationApiError,
  ReservationHttpClient,
  SessionSnapshotUnavailableError,
} from '../session';
import {
  createBrowserNavigation,
  type AppDependencies,
  type AppNavigationPort,
} from './dependencies';
import {
  type ApplicationRoute,
  type EntryAction,
  inviteCodeFromInput,
  parseStartupIntent,
} from './route-state';

interface ReservationPort {
  createExperiment: ReservationHttpClient['createExperiment'];
  joinExperiment: ReservationHttpClient['joinExperiment'];
}

interface SessionPort {
  connect: GameSessionClient['connect'];
  reconnect: GameSessionClient['reconnect'];
  disconnect: GameSessionClient['disconnect'];
  getSnapshot: GameSessionClient['getSnapshot'];
  subscribe: GameSessionClient['subscribe'];
}

export interface ApplicationAudioOwner {
  readonly runtime: AudioRuntimePort;
  start(): void;
  reset(): void;
  dispose(): void;
}

export interface TerrariumApplicationPorts {
  readonly session: SessionPort;
  readonly reservations: ReservationPort;
  readonly audio: ApplicationAudioOwner;
  readonly navigation: AppNavigationPort;
}

type RetryIntent =
  | Readonly<{ action: 'CREATE' }>
  | Readonly<{ action: 'JOIN'; inviteCode: string }>
  | Readonly<{ action: 'RECONNECT'; experimentId: string }>;

class OperationCancelledError extends Error {}

function route(route: ApplicationRoute): ApplicationRoute {
  return Object.freeze(route);
}

function errorMessage(error: unknown, action: EntryAction): string {
  if (error instanceof ReservationApiError) {
    switch (error.protocolError.code) {
      case 'RESERVATION_EXPIRED':
      case 'CAPABILITY_INVALID':
      case 'ROOM_NOT_FOUND':
        return '邀请已失效或实验不存在。你尚未进入会话；请向搭档索取新邀请，或返回首页。';
      case 'ROOM_FULL':
        return '这个实验的两个席位都已占用。你尚未进入会话；请返回首页并使用另一个邀请。';
      case 'RATE_LIMITED':
        return '短时间内尝试次数过多。你尚未进入会话；稍后可以重试。';
      case 'PROTOCOL_MISMATCH':
        return '网页与实验服务的内容版本不一致。没有连接到房间；请刷新同一部署后再试。';
      default:
        break;
    }
  }
  if (action === 'RECONNECT') {
    return '没有恢复到最近的实验。旧的会话凭据不会反复使用；可以重试一次或安全返回首页。';
  }
  return action === 'CREATE'
    ? '实验房间没有完成建立或连接。你尚未进入可操作状态；可以重试或返回首页。'
    : '邀请预留成功前后发生了连接问题。未完成的操作不会提交；可以重试或返回首页。';
}

/** Non-React owner for the one GameSessionClient, route state, and explicit leave lifecycle. */
export class TerrariumApplication {
  readonly #sessionPort: SessionPort;
  readonly #reservations: ReservationPort;
  readonly #audioOwner: ApplicationAudioOwner;
  readonly #navigation: AppNavigationPort;
  readonly #listeners = new Set<() => void>();

  #route: ApplicationRoute;
  #retryIntent: RetryIntent | undefined;
  #startPromise: Promise<void> | undefined;
  #operation = 0;
  #disposed = false;

  constructor(ports: TerrariumApplicationPorts) {
    this.#sessionPort = ports.session;
    this.#reservations = ports.reservations;
    this.#audioOwner = ports.audio;
    this.#navigation = ports.navigation;
    const startup = parseStartupIntent(ports.navigation.initialUrl);
    this.#route =
      startup.kind === 'LANDING'
        ? route({ screen: 'LANDING', inviteInput: startup.inviteInput })
        : route({ screen: 'CONNECTING', action: 'RECONNECT', message: '正在恢复最近的实验连接。' });
    if (startup.kind === 'RECONNECT') {
      this.#retryIntent = { action: 'RECONNECT', experimentId: startup.experimentId };
    }
    this.#audioOwner.start();
  }

  get session(): GameSessionClient {
    return this.#sessionPort as GameSessionClient;
  }

  get audio(): AudioRuntimePort {
    return this.#audioOwner.runtime;
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  getSnapshot(): ApplicationRoute {
    return this.#route;
  }

  start(): Promise<void> {
    if (this.#startPromise !== undefined) {
      return this.#startPromise;
    }
    const retry = this.#retryIntent;
    this.#startPromise =
      retry?.action === 'RECONNECT'
        ? this.reconnect(retry.experimentId).finally(() => {
            this.#startPromise = undefined;
          })
        : Promise.resolve();
    return this.#startPromise;
  }

  create(): Promise<void> {
    return this.runCreate();
  }

  join(inviteInput: string): Promise<void> {
    const inviteCode = inviteCodeFromInput(inviteInput);
    if (inviteCode === undefined) {
      return Promise.reject(
        new TypeError('请输入六位邀请码，或粘贴包含六位邀请码的完整邀请链接。'),
      );
    }
    return this.runJoin(inviteCode);
  }

  retry(): Promise<void> {
    const retry = this.#retryIntent;
    if (retry === undefined) {
      return Promise.resolve();
    }
    if (retry.action === 'CREATE') {
      return this.runCreate();
    }
    if (retry.action === 'JOIN') {
      return this.runJoin(retry.inviteCode);
    }
    return this.reconnect(retry.experimentId);
  }

  async returnHome(): Promise<void> {
    ++this.#operation;
    this.#retryIntent = undefined;
    this.#audioOwner.reset();
    this.publish(route({ screen: 'LANDING', inviteInput: '' }));
    this.#navigation.showHome();
    await this.#sessionPort.disconnect();
  }

  async restart(): Promise<void> {
    ++this.#operation;
    this.#audioOwner.reset();
    await this.#sessionPort.disconnect();
    await this.runCreate();
  }

  async dispose(): Promise<void> {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    ++this.#operation;
    this.#listeners.clear();
    this.#audioOwner.dispose();
    await this.#sessionPort.disconnect();
  }

  private async runCreate(): Promise<void> {
    const operation = ++this.#operation;
    this.#retryIntent = { action: 'CREATE' };
    this.publish(
      route({ screen: 'CONNECTING', action: 'CREATE', message: '正在向实验服务预留房间。' }),
    );
    try {
      const reservation = await this.#reservations.createExperiment();
      this.assertCurrent(operation);
      this.publish(
        route({
          screen: 'CONNECTING',
          action: 'CREATE',
          message: '房间已建立，正在连接实时 Study。',
        }),
      );
      await this.#sessionPort.connect(reservation);
      this.assertCurrent(operation);
      await this.waitForSnapshot(operation);
      this.#retryIntent = undefined;
      this.#navigation.showStudy(reservation.experimentId);
      this.publish(
        route({
          screen: 'STUDY',
          experimentId: reservation.experimentId,
          invite: { inviteCode: reservation.inviteCode, inviteUrl: reservation.inviteUrl },
        }),
      );
    } catch (error) {
      this.handleOperationError(operation, 'CREATE', error);
    }
  }

  private async runJoin(inviteCode: string): Promise<void> {
    const operation = ++this.#operation;
    this.#retryIntent = { action: 'JOIN', inviteCode };
    this.publish(
      route({ screen: 'CONNECTING', action: 'JOIN', message: '正在验证邀请并预留观察席位。' }),
    );
    try {
      const reservation = await this.#reservations.joinExperiment(inviteCode);
      this.assertCurrent(operation);
      this.publish(
        route({
          screen: 'CONNECTING',
          action: 'JOIN',
          message: '席位已预留，正在连接实时 Study。',
        }),
      );
      await this.#sessionPort.connect(reservation);
      this.assertCurrent(operation);
      await this.waitForSnapshot(operation);
      this.#retryIntent = undefined;
      this.#navigation.showStudy(reservation.experimentId);
      this.publish(route({ screen: 'STUDY', experimentId: reservation.experimentId }));
    } catch (error) {
      this.handleOperationError(operation, 'JOIN', error);
    }
  }

  private async reconnect(experimentId: string): Promise<void> {
    const operation = ++this.#operation;
    this.#retryIntent = { action: 'RECONNECT', experimentId };
    this.publish(
      route({ screen: 'CONNECTING', action: 'RECONNECT', message: '正在恢复最近的实验连接。' }),
    );
    try {
      const found = await this.#sessionPort.reconnect(experimentId);
      this.assertCurrent(operation);
      if (!found) {
        throw new Error('No reconnect credential');
      }
      await this.waitForSnapshot(operation);
      this.#retryIntent = undefined;
      this.publish(route({ screen: 'STUDY', experimentId }));
    } catch (error) {
      this.handleOperationError(operation, 'RECONNECT', error);
    }
  }

  private waitForSnapshot(operation: number): Promise<void> {
    try {
      this.#sessionPort.getSnapshot();
      return Promise.resolve();
    } catch (error) {
      if (!(error instanceof SessionSnapshotUnavailableError)) {
        return Promise.reject(error);
      }
    }

    return new Promise((resolve, reject) => {
      const remove = this.#sessionPort.subscribe(() => {
        try {
          this.assertCurrent(operation);
          this.#sessionPort.getSnapshot();
          remove();
          resolve();
        } catch (error) {
          if (!(error instanceof SessionSnapshotUnavailableError)) {
            remove();
            reject(error);
          }
        }
      });
    });
  }

  private assertCurrent(operation: number): void {
    if (this.#disposed || operation !== this.#operation) {
      throw new OperationCancelledError();
    }
  }

  private handleOperationError(operation: number, action: EntryAction, error: unknown): void {
    if (error instanceof OperationCancelledError || operation !== this.#operation) {
      return;
    }
    this.publish(
      route({
        screen: 'ERROR',
        action,
        message: errorMessage(error, action),
        retryable: true,
      }),
    );
  }

  private publish(next: ApplicationRoute): void {
    this.#route = next;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

export function createTerrariumApplication(dependencies: AppDependencies): TerrariumApplication {
  const session = new GameSessionClient({
    contentHash: dependencies.contentHash,
    ...(dependencies.endpoint === undefined ? {} : { endpoint: dependencies.endpoint }),
    ...(dependencies.roomConnector === undefined
      ? {}
      : { roomConnector: dependencies.roomConnector }),
    ...(dependencies.sessionStorage === undefined
      ? {}
      : { sessionStorage: dependencies.sessionStorage }),
  });
  const reservations = new ReservationHttpClient({
    contentHash: dependencies.contentHash,
    ...(dependencies.apiBaseUrl === undefined ? {} : { apiBaseUrl: dependencies.apiBaseUrl }),
    ...(dependencies.fetch === undefined ? {} : { fetch: dependencies.fetch }),
  });
  const runtime = new BrowserAudioRuntime({
    ...dependencies.audio,
    ...(dependencies.audio?.fetch === undefined && dependencies.fetch !== undefined
      ? { fetch: dependencies.fetch }
      : {}),
  });
  const bridge: ProjectionAudioBridgeType = new ProjectionAudioBridge(session, runtime);
  return new TerrariumApplication({
    session,
    reservations,
    navigation: dependencies.navigation ?? createBrowserNavigation(),
    audio: {
      runtime,
      start: () => bridge.start(),
      reset: () => bridge.reset(),
      dispose: () => bridge.dispose(),
    },
  });
}
