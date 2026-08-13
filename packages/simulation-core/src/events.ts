import { canonicalSerialize, deepFreeze, hashCanonical } from './canonical.js';
import { canonicalStringCompare } from './ids.js';
import { assertSafeInteger } from './numbers.js';
import {
  SIMULATION_STAGES,
  type DomainEvent,
  type DomainEventKind,
  type DomainEventPayloadByKind,
  type EventVisibility,
  type Sha256Hash,
  type SimulationStage,
} from './types.js';

export type PendingDomainEvent = {
  readonly [K in DomainEventKind]: Readonly<{
    stage: SimulationStage;
    kind: K;
    visibility: EventVisibility;
    payload: Readonly<DomainEventPayloadByKind[K]>;
  }>;
}[DomainEventKind];

export function finalizeDomainEvents(
  day: number,
  pendingEvents: readonly PendingDomainEvent[],
): readonly DomainEvent[] {
  assertSafeInteger(day, 'events.day', { minimum: 1 });
  const stageCounts = new Map<SimulationStage, number>();
  const sorted = [...pendingEvents].sort(comparePendingEvents);

  return deepFreeze(
    sorted.map((pending, index) => {
      const stageSequence = (stageCounts.get(pending.stage) ?? 0) + 1;
      stageCounts.set(pending.stage, stageSequence);
      const stageNumber = SIMULATION_STAGES.indexOf(pending.stage) + 1;
      const eventWithoutHash = {
        eventId: `d${day}-s${stageNumber}-n${stageSequence}`,
        day,
        stage: pending.stage,
        ordinal: index + 1,
        kind: pending.kind,
        visibility: pending.visibility,
        payload: pending.payload,
      };
      return {
        ...eventWithoutHash,
        eventHash: hashCanonical(eventWithoutHash),
      } as DomainEvent;
    }),
  );
}

/** Canonical wire-independent serialization of a finalized domain event. */
export function canonicalSerializeDomainEvent(event: DomainEvent): string {
  return canonicalSerialize(event);
}

/** Recomputes the hash over every event field except the hash itself. */
export function hashDomainEvent(event: DomainEvent): Sha256Hash {
  return hashCanonical({
    eventId: event.eventId,
    day: event.day,
    stage: event.stage,
    ordinal: event.ordinal,
    kind: event.kind,
    visibility: event.visibility,
    payload: event.payload,
  });
}

export function hashDomainEvents(events: readonly DomainEvent[]): Sha256Hash {
  return hashCanonical(events);
}

function comparePendingEvents(left: PendingDomainEvent, right: PendingDomainEvent): number {
  const stageOrder = SIMULATION_STAGES.indexOf(left.stage) - SIMULATION_STAGES.indexOf(right.stage);
  if (stageOrder !== 0) {
    return stageOrder;
  }
  return canonicalStringCompare(canonicalSerialize(left), canonicalSerialize(right));
}
