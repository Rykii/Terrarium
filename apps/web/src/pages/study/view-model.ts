import type {
  ClientProjection,
  InterventionProjection,
  InterventionToolProjection,
  ObserverRole,
  PlayerSessionProjection,
  StudyEntityProjection,
} from '@terrarium/game-protocol/client';

export const roleCopy = {
  ENVIRONMENTAL: {
    label: '环境观察员',
    sees: '水、土壤、光照、温度与天气趋势',
    changes: '局部补水、排水与遮阴',
  },
  BIOLOGICAL: {
    label: '生物观察员',
    sees: '群体趋势、活动、移动与互动痕迹',
    changes: '迁移群体、放置庇护与临时隔离',
  },
} as const satisfies Readonly<Record<ObserverRole, Readonly<Record<string, string>>>>;

export interface ParticipantView {
  readonly session: PlayerSessionProjection;
  readonly isSelf: boolean;
  readonly roleLabel: string;
  readonly connectionLabel: string;
  readonly readyLabel: string;
}

export interface InterventionToolView {
  readonly tool: InterventionToolProjection;
  readonly enabled: boolean;
  readonly disabledReason?: string;
  readonly isNoIntervention: boolean;
}

export interface StudyViewModel {
  readonly canMutateSharedState: boolean;
  readonly participants: readonly ParticipantView[];
  readonly peerSession?: PlayerSessionProjection;
  readonly myInterventions: readonly InterventionProjection[];
  readonly peerInterventions: readonly InterventionProjection[];
  readonly roleTools: readonly InterventionToolView[];
  readonly hasCommittedPlan: boolean;
  readonly canSelectRole: boolean;
  readonly canSetLobbyReady: boolean;
  readonly canCreateHypothesis: boolean;
  readonly canShareObservation: boolean;
  readonly canSetAdvanceReady: boolean;
  readonly canCompleteWatch: boolean;
  readonly canContinue: boolean;
  readonly advanceLabel: string;
  readonly phaseLabel: string;
}

const connectionLabels = {
  CONNECTED: '在线',
  RECONNECTING: '重连中',
  LEFT: '已离线',
} as const;

const phaseLabels = {
  WAITING: '等待与选择角色',
  OBSERVING: '观察与计划',
  RESOLVING: '正在推进观察日',
  WATCHING: '观看生态变化',
  REFLECTING: '整理观察与证据',
  COMPLETED: '研究结果',
} as const;

function roleLabel(role: PlayerSessionProjection['role']): string {
  return role === 'UNASSIGNED' ? '尚未选择角色' : roleCopy[role].label;
}

function interventionSort(left: InterventionProjection, right: InterventionProjection): number {
  return left.interventionId.localeCompare(right.interventionId);
}

function toolSort(left: InterventionToolProjection, right: InterventionToolProjection): number {
  return left.typeId.localeCompare(right.typeId);
}

function isNoIntervention(tool: InterventionToolProjection): boolean {
  return tool.typeId.endsWith('.no-intervention');
}

function toolDisabledReason(
  projection: ClientProjection,
  tool: InterventionToolProjection,
  canMutateSharedState: boolean,
): string | undefined {
  if (projection.phase !== 'OBSERVING') {
    return '只能在观察阶段调整今日计划。';
  }
  if (!canMutateSharedState) {
    return '搭档不在线或当前连接不可用。';
  }
  if (projection.mySession.role !== tool.role) {
    return '该工具不属于你的观察角色。';
  }
  if (tool.capacityCost > projection.mySession.capacityRemaining) {
    return '本日剩余干预余量不足。';
  }
  if (!isNoIntervention(tool) && tool.eligibleTargetIds.length === 0) {
    return '当前没有符合条件的公开目标。';
  }
  return undefined;
}

export function deriveStudyView(projection: ClientProjection): StudyViewModel {
  const canMutateSharedState =
    projection.peerPresence === 'ACTIVE' && projection.mySession.connection === 'CONNECTED';
  const participants = [...projection.participants.values()]
    .sort((left, right) => left.seatId.localeCompare(right.seatId))
    .map((session) => ({
      session,
      isSelf: session.seatId === projection.mySession.seatId,
      roleLabel: roleLabel(session.role),
      connectionLabel: connectionLabels[session.connection],
      readyLabel:
        projection.phase === 'WAITING'
          ? session.lobbyReady
            ? '已准备'
            : '未准备'
          : session.advanceReady
            ? '已准备推进'
            : '正在观察',
    }));
  const peerSession = participants.find(({ isSelf }) => !isSelf)?.session;

  const interventions = [...projection.pendingInterventions.values()].sort(interventionSort);
  const myInterventions = interventions.filter(
    ({ authorSeatId }) => authorSeatId === projection.mySession.seatId,
  );
  const peerInterventions = interventions.filter(
    ({ authorSeatId }) => authorSeatId !== projection.mySession.seatId,
  );
  const hasCommittedPlan = myInterventions.length > 0;

  const roleTools =
    projection.mySession.role === 'UNASSIGNED'
      ? []
      : [...projection.study.interventionCatalog.values()]
          .filter(({ role }) => role === projection.mySession.role)
          .sort(toolSort)
          .map((tool) => {
            const disabledReason = toolDisabledReason(projection, tool, canMutateSharedState);
            return {
              tool,
              enabled: disabledReason === undefined,
              ...(disabledReason === undefined ? {} : { disabledReason }),
              isNoIntervention: isNoIntervention(tool),
            };
          });

  const canSetAdvanceReady =
    projection.phase === 'OBSERVING' && canMutateSharedState && hasCommittedPlan;
  const advanceLabel = !hasCommittedPlan
    ? '先提交今日计划'
    : projection.mySession.advanceReady
      ? peerSession?.advanceReady === true
        ? '取消推进倒计时'
        : '等待搭档'
      : '我已准备推进';

  return {
    canMutateSharedState,
    participants,
    ...(peerSession === undefined ? {} : { peerSession }),
    myInterventions,
    peerInterventions,
    roleTools,
    hasCommittedPlan,
    canSelectRole:
      projection.phase === 'WAITING' &&
      canMutateSharedState &&
      projection.mySession.role === 'UNASSIGNED',
    canSetLobbyReady:
      projection.phase === 'WAITING' &&
      canMutateSharedState &&
      projection.mySession.role !== 'UNASSIGNED',
    canCreateHypothesis:
      (projection.phase === 'OBSERVING' || projection.phase === 'REFLECTING') &&
      canMutateSharedState,
    canShareObservation:
      (projection.phase === 'OBSERVING' || projection.phase === 'REFLECTING') &&
      canMutateSharedState,
    canSetAdvanceReady,
    canCompleteWatch:
      projection.phase === 'WATCHING' &&
      canMutateSharedState &&
      !projection.mySession.watchComplete &&
      projection.playback.playbackId.length > 0,
    canContinue:
      projection.phase === 'REFLECTING' &&
      canMutateSharedState &&
      !projection.mySession.continueReady,
    advanceLabel,
    phaseLabel: phaseLabels[projection.phase],
  };
}

export function entityPublicLabel(entity: StudyEntityProjection): string {
  return entity.commonName;
}

export function mayRenderScientificName(entity: StudyEntityProjection): boolean {
  return entity.entityKind === 'species' && entity.scientificName !== undefined;
}
