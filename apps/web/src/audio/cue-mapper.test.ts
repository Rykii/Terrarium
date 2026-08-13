import { describe, expect, it } from 'vitest';

import type { ClientProjection } from '@terrarium/game-protocol/client';

import { projectionFixture } from '../pages/study/test-fixture';
import { ProjectionAudioCueMapper } from './cue-mapper';

function withRevision(projection: ClientProjection, revision: number): ClientProjection {
  return { ...projection, revision };
}

describe('projection audio cue allowlist', () => {
  it('does not duplicate a revision or replay one-shots present in a reconnect baseline', () => {
    const mapper = new ProjectionAudioCueMapper();
    const watching = projectionFixture({ phase: 'WATCHING' });

    expect(mapper.reconcile(watching)).toEqual([
      { kind: 'START_LOOP', owner: 'ambience.base', cueId: 'ambience.field-day' },
    ]);
    expect(mapper.reconcile(watching)).toEqual([]);

    const next = withRevision(
      {
        ...watching,
        playback: {
          ...watching.playback,
          events: [
            ...watching.playback.events,
            { eventId: 'event-weather', ordinal: 1, cue: 'WEATHER_CHANGED' },
          ],
        },
      },
      watching.revision + 1,
    );
    expect(mapper.reconcile(next)).toContainEqual({
      kind: 'PLAY_ONE_SHOT',
      cueId: 'watch.weather-change',
    });
  });

  it('produces identical audio for role-private differences and never encodes private data', () => {
    const environmental = projectionFixture({ role: 'ENVIRONMENTAL' });
    const biological = projectionFixture({ role: 'BIOLOGICAL' });
    const environmentalMapper = new ProjectionAudioCueMapper();
    const biologicalMapper = new ProjectionAudioCueMapper();

    expect(environmentalMapper.reconcile(environmental)).toEqual(
      biologicalMapper.reconcile(biological),
    );

    const environmentalChanged = withRevision(
      {
        ...environmental,
        myPrivateReport: {
          reportRevision: 999,
          readings: [
            {
              observationId: 'private-marker-do-not-encode',
              day: 2,
              kind: 'WATER',
              band: 'SECRET',
              trend: 'RISING',
              text: 'private claim text must never reach cue IDs',
            },
          ],
        },
      },
      environmental.revision + 1,
    );
    expect(environmentalMapper.reconcile(environmentalChanged)).toEqual([]);
  });

  it('replaces the weather loop from public weather state only', () => {
    const mapper = new ProjectionAudioCueMapper();
    const cloudy = projectionFixture();
    mapper.reconcile(cloudy);
    const rain = withRevision(
      { ...cloudy, publicWorld: { ...cloudy.publicWorld, weather: 'RAIN' } },
      cloudy.revision + 1,
    );
    expect(mapper.reconcile(rain)).toContainEqual({
      kind: 'START_LOOP',
      owner: 'ambience.weather',
      cueId: 'ambience.light-rain',
    });
    expect(
      mapper.reconcile(
        withRevision(
          { ...rain, publicWorld: { ...rain.publicWorld, weather: 'CLEAR' } },
          rain.revision + 1,
        ),
      ),
    ).toContainEqual({ kind: 'STOP_LOOP', owner: 'ambience.weather' });
  });
});
