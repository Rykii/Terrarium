import { Decoder, Encoder, StateView } from '@colyseus/schema';
import { describe, expect, it } from 'vitest';

import {
  BiologicalObservationSchema,
  EnvironmentalReadingSchema,
  InterventionToolProjectionSchema,
  PlaybackEventSchema,
  PublicCellProjectionSchema,
  ROOM_SCHEMA_CLASSES,
  RoleViewAlreadyBoundError,
  STATE_VIEW_TAGS,
  TerrariumRoomState,
  VisibleEntityGroupSchema,
  assertEncodableRoomState,
  bindStateViewRole,
  createTerrariumRoomState,
  createUnassignedStateView,
  getStateViewRole,
  getSchemaFieldCount,
} from './index';

const ENVIRONMENTAL_SECRET_ID = 'environment-secret-observation';
const ENVIRONMENTAL_SECRET_TEXT = 'environment-only-water-reading';
const BIOLOGICAL_SECRET_ID = 'biology-secret-observation';
const BIOLOGICAL_SECRET_TEXT = 'biology-only-population-reading';

function populatedState(): TerrariumRoomState {
  const state = createTerrariumRoomState();
  state.contentHash = 'sha256-content';

  state.environmentalPrivate?.readings.push(
    new EnvironmentalReadingSchema().assign({
      observationId: ENVIRONMENTAL_SECRET_ID,
      day: 1,
      kind: 'WATER',
      band: 'HIGH',
      trend: 'RISING',
      text: ENVIRONMENTAL_SECRET_TEXT,
    }),
  );
  state.biologicalPrivate?.observations.push(
    new BiologicalObservationSchema().assign({
      observationId: BIOLOGICAL_SECRET_ID,
      day: 1,
      kind: 'POPULATION_TREND',
      trend: 'FALLING',
      text: BIOLOGICAL_SECRET_TEXT,
    }),
  );

  return state;
}

function encodeFullState(state: TerrariumRoomState, tag?: number): Uint8Array {
  const encoder = new Encoder(state);
  const clientView = new StateView();
  if (tag !== undefined) {
    clientView.add(state, tag);
  }

  const sharedIterator = { offset: 0 };
  encoder.encodeAll(sharedIterator);
  return encoder.encodeAllView(clientView, sharedIterator.offset, {
    offset: sharedIterator.offset,
  });
}

function decodeFullState(bytes: Uint8Array): TerrariumRoomState {
  const decoded = new TerrariumRoomState();
  new Decoder(decoded).decode(bytes);
  return decoded;
}

function bytesContain(bytes: Uint8Array, value: string): boolean {
  const needle = Array.from(value, (character) => character.charCodeAt(0));
  return bytes.some((_byte, start) =>
    needle.every((expected, offset) => bytes[start + offset] === expected),
  );
}

describe('@colyseus/schema v4 room projections', () => {
  it('keeps both private roots structurally absent for an unassigned client', () => {
    const bytes = encodeFullState(populatedState());
    const decoded = decodeFullState(bytes);

    expect(decoded.contentHash).toBe('sha256-content');
    expect(decoded.environmentalPrivate).toBeUndefined();
    expect(decoded.biologicalPrivate).toBeUndefined();
    expect(Object.hasOwn(decoded.toJSON(), 'environmentalPrivate')).toBe(false);
    expect(Object.hasOwn(decoded.toJSON(), 'biologicalPrivate')).toBe(false);
    expect(bytesContain(bytes, ENVIRONMENTAL_SECRET_TEXT)).toBe(false);
    expect(bytesContain(bytes, BIOLOGICAL_SECRET_TEXT)).toBe(false);
  });

  it.each([
    [STATE_VIEW_TAGS.ENVIRONMENTAL, ENVIRONMENTAL_SECRET_ID, BIOLOGICAL_SECRET_ID],
    [STATE_VIEW_TAGS.BIOLOGICAL, BIOLOGICAL_SECRET_ID, ENVIRONMENTAL_SECRET_ID],
  ] as const)(
    'reveals only the selected private root when tag %s is added after the initial snapshot',
    (tag, visibleSecretId, hiddenSecretId) => {
      const serverState = createTerrariumRoomState();
      serverState.contentHash = 'sha256-content';
      const encoder = new Encoder(serverState);
      const view = createUnassignedStateView();
      const clientState = new TerrariumRoomState();
      const decoder = new Decoder(clientState);

      const initialIterator = { offset: 0 };
      encoder.encodeAll(initialIterator);
      decoder.decode(
        encoder.encodeAllView(view, initialIterator.offset, { offset: initialIterator.offset }),
      );
      encoder.discardChanges();

      bindStateViewRole(
        view,
        serverState,
        tag === STATE_VIEW_TAGS.ENVIRONMENTAL ? 'ENVIRONMENTAL' : 'BIOLOGICAL',
      );
      const patchIterator = { offset: 0 };
      encoder.encode(patchIterator);
      const patch = encoder.encodeView(view, patchIterator.offset, patchIterator);
      decoder.decode(patch);
      encoder.discardChanges();

      if (tag === STATE_VIEW_TAGS.ENVIRONMENTAL) {
        serverState.environmentalPrivate?.readings.push(
          new EnvironmentalReadingSchema().assign({
            observationId: visibleSecretId,
            day: 1,
            kind: 'WATER',
            band: 'HIGH',
            trend: 'RISING',
            text: ENVIRONMENTAL_SECRET_TEXT,
          }),
        );
      } else {
        serverState.biologicalPrivate?.observations.push(
          new BiologicalObservationSchema().assign({
            observationId: visibleSecretId,
            day: 1,
            kind: 'POPULATION_TREND',
            trend: 'FALLING',
            text: BIOLOGICAL_SECRET_TEXT,
          }),
        );
      }

      const privatePatchIterator = { offset: 0 };
      encoder.encode(privatePatchIterator);
      decoder.decode(encoder.encodeView(view, privatePatchIterator.offset, privatePatchIterator));

      expect(JSON.stringify(clientState.toJSON())).toContain(visibleSecretId);
      expect(JSON.stringify(clientState.toJSON())).not.toContain(hiddenSecretId);
    },
  );

  it.each([
    ['ENVIRONMENTAL', ENVIRONMENTAL_SECRET_ID, BIOLOGICAL_SECRET_ID],
    ['BIOLOGICAL', BIOLOGICAL_SECRET_ID, ENVIRONMENTAL_SECRET_ID],
  ] as const)(
    'registers an existing %s private collection when binding after the public snapshot',
    (role, visibleSecretId, hiddenSecretId) => {
      const serverState = populatedState();
      const encoder = new Encoder(serverState);
      const view = createUnassignedStateView();
      const clientState = new TerrariumRoomState();
      const decoder = new Decoder(clientState);

      const initialIterator = { offset: 0 };
      encoder.encodeAll(initialIterator);
      decoder.decode(
        encoder.encodeAllView(view, initialIterator.offset, { offset: initialIterator.offset }),
      );
      encoder.discardChanges();

      bindStateViewRole(view, serverState, role);
      const patchIterator = { offset: 0 };
      encoder.encode(patchIterator);
      decoder.decode(encoder.encodeView(view, patchIterator.offset, patchIterator));

      expect(JSON.stringify(clientState.toJSON())).toContain(visibleSecretId);
      expect(JSON.stringify(clientState.toJSON())).not.toContain(hiddenSecretId);
    },
  );

  it('locks a StateView to its first selected role', () => {
    const state = createTerrariumRoomState();
    new Encoder(state);
    const view = createUnassignedStateView();

    bindStateViewRole(view, state, 'ENVIRONMENTAL');

    expect(getStateViewRole(view, state)).toBe('ENVIRONMENTAL');
    expect(() => bindStateViewRole(view, state, 'BIOLOGICAL')).toThrow(RoleViewAlreadyBoundError);
    expect(getStateViewRole(view, state)).toBe('ENVIRONMENTAL');
    expect(view.hasTag(state, STATE_VIEW_TAGS.BIOLOGICAL)).toBe(false);
  });

  it('encodes only the environmental private root for the environmental view', () => {
    const bytes = encodeFullState(populatedState(), STATE_VIEW_TAGS.ENVIRONMENTAL);
    const decoded = decodeFullState(bytes);

    expect(decoded.environmentalPrivate?.readings[0]?.observationId).toBe(ENVIRONMENTAL_SECRET_ID);
    expect(decoded.biologicalPrivate).toBeUndefined();
    expect(bytesContain(bytes, ENVIRONMENTAL_SECRET_TEXT)).toBe(true);
    expect(bytesContain(bytes, BIOLOGICAL_SECRET_ID)).toBe(false);
    expect(bytesContain(bytes, BIOLOGICAL_SECRET_TEXT)).toBe(false);
  });

  it('encodes only the biological private root for the biological view', () => {
    const bytes = encodeFullState(populatedState(), STATE_VIEW_TAGS.BIOLOGICAL);
    const decoded = decodeFullState(bytes);

    expect(decoded.biologicalPrivate?.observations[0]?.observationId).toBe(BIOLOGICAL_SECRET_ID);
    expect(decoded.environmentalPrivate).toBeUndefined();
    expect(bytesContain(bytes, BIOLOGICAL_SECRET_TEXT)).toBe(true);
    expect(bytesContain(bytes, ENVIRONMENTAL_SECRET_ID)).toBe(false);
    expect(bytesContain(bytes, ENVIRONMENTAL_SECRET_TEXT)).toBe(false);
  });

  it('always exposes a neutral non-final outcome before room completion', () => {
    const decoded = decodeFullState(encodeFullState(populatedState()));

    expect(decoded.outcome.toJSON()).toEqual({
      status: 'NONE',
      outcome: 'INCONCLUSIVE',
      summary: '',
      reasonIds: [],
      abstractionIds: [],
      sourceIds: [],
    });
  });

  it('round-trips public coordinates, stable group identity, and playback group references', () => {
    const state = populatedState();
    const cell = new PublicCellProjectionSchema();
    cell.coordinate.column = 6;
    cell.coordinate.row = 4;
    cell.visibleEntityGroups.push(
      new VisibleEntityGroupSchema().assign({
        groupId: 'group-frog-7',
        contentId: 'organism.jp-paddy.frog',
      }),
    );
    state.publicWorld.cells.set('cell-6-4', cell);
    state.playback.events.push(
      new PlaybackEventSchema().assign({
        eventId: 'event-move-1',
        ordinal: 0,
        cue: 'ENTITY_MOVED',
        actorGroupId: 'group-frog-7',
        targetGroupId: 'group-insect-2',
        actorContentId: 'organism.jp-paddy.frog',
        fromCellId: 'cell-5-4',
        toCellId: 'cell-6-4',
      }),
    );
    const irrigationTool = new InterventionToolProjectionSchema().assign({
      typeId: 'intervention.environment.irrigate-patch',
      role: 'ENVIRONMENTAL',
      target: 'HEX',
      capacityCost: 1,
      playerText: 'Irrigate a public hex',
    });
    irrigationTool.eligibleTargetIds.push('cell-6-4');
    state.study.interventionCatalog.set(irrigationTool.typeId, irrigationTool);
    state.phase = 'COMPLETED';
    state.outcome.status = 'FINAL';
    state.outcome.outcome = 'RECOVERING';
    state.outcome.summary = 'The paddy is recovering.';
    state.outcome.reasonIds.push('reason.water-restored');
    state.outcome.abstractionIds.push('abstraction.habitat-water');
    state.outcome.sourceIds.push('source.paddy-study');

    assertEncodableRoomState(state);
    const decoded = decodeFullState(encodeFullState(state));

    expect(decoded.publicWorld.cells.get('cell-6-4')?.coordinate.toJSON()).toEqual({
      column: 6,
      row: 4,
    });
    expect(decoded.publicWorld.cells.get('cell-6-4')?.visibleEntityGroups[0]?.toJSON()).toEqual({
      groupId: 'group-frog-7',
      contentId: 'organism.jp-paddy.frog',
    });
    expect(decoded.playback.events[0]?.toJSON()).toMatchObject({
      actorGroupId: 'group-frog-7',
      targetGroupId: 'group-insect-2',
    });
    expect(
      decoded.study.interventionCatalog.get('intervention.environment.irrigate-patch')?.toJSON(),
    ).toEqual({
      typeId: 'intervention.environment.irrigate-patch',
      role: 'ENVIRONMENTAL',
      target: 'HEX',
      capacityCost: 1,
      playerText: 'Irrigate a public hex',
      eligibleTargetIds: ['cell-6-4'],
    });
    expect(decoded.outcome.toJSON()).toEqual({
      status: 'FINAL',
      outcome: 'RECOVERING',
      summary: 'The paddy is recovering.',
      reasonIds: ['reason.water-restored'],
      abstractionIds: ['abstraction.habitat-water'],
      sourceIds: ['source.paddy-study'],
    });
  });

  it('keeps every concrete Schema below 64 serialized fields', () => {
    for (const schemaClass of ROOM_SCHEMA_CLASSES) {
      expect(getSchemaFieldCount(schemaClass), schemaClass.name).toBeLessThan(64);
    }
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0, 1.5])(
    'rejects illegal synchronized number %s before encoding',
    (illegalNumber) => {
      const state = populatedState();
      // Colyseus correctly treats assigning -0 over an existing +0 as a no-op;
      // move away from zero first so the invalid value is actually stored.
      state.revision = 1;
      state.revision = illegalNumber;

      expect(() => assertEncodableRoomState(state)).toThrow(TypeError);
    },
  );

  it.each([
    ['column', 7],
    ['row', 7],
    ['column', -1],
    ['row', 1.5],
  ] as const)('rejects public cell coordinate %s=%s before encoding', (axis, coordinate) => {
    const state = populatedState();
    const cell = new PublicCellProjectionSchema();
    cell.coordinate[axis] = coordinate;
    state.publicWorld.cells.set('invalid-cell', cell);

    expect(() => assertEncodableRoomState(state)).toThrow(
      `state.publicWorld.cells["invalid-cell"].coordinate.${axis} must be a safe integer from 0 through 6`,
    );
  });

  it('rejects an intervention capacity cost that cannot be encoded as uint8', () => {
    const state = populatedState();
    const tool = new InterventionToolProjectionSchema();
    tool.capacityCost = 256;
    state.study.interventionCatalog.set('invalid-tool', tool);

    expect(() => assertEncodableRoomState(state)).toThrow(
      'state.study.interventionCatalog["invalid-tool"].capacityCost must be a safe integer from 0 through 255',
    );
  });

  it.each([
    ['WAITING', 'FINAL'],
    ['COMPLETED', 'NONE'],
  ] as const)('rejects phase %s with outcome status %s', (phase, status) => {
    const state = populatedState();
    state.phase = phase;
    state.outcome.status = status;

    expect(() => assertEncodableRoomState(state)).toThrow(
      'state.outcome.status must be FINAL exactly when phase is COMPLETED',
    );
  });

  it('accepts a finite safe-integer state before encoding', () => {
    expect(() => assertEncodableRoomState(populatedState())).not.toThrow();
  });
});
