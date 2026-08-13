import { describe, expect, it } from 'vitest';

import { DuplicateRegistryKeyError, ObjectRegistry } from './object-registry';

interface Value {
  readonly key: string;
  readonly label: string;
}

interface RenderObject {
  label: string;
}

describe('ObjectRegistry', () => {
  it('preserves keyed object identity while updating and removing projections', () => {
    const destroyed: RenderObject[] = [];
    const registry = new ObjectRegistry<Value, RenderObject>({
      create: (value) => ({ label: value.label }),
      update: (object, value) => {
        object.label = value.label;
      },
      destroy: (object) => destroyed.push(object),
    });

    registry.reconcile([
      { key: 'group.a', label: 'first' },
      { key: 'group.b', label: 'second' },
    ]);
    const originalA = registry.get('group.a');
    const originalB = registry.get('group.b');

    const result = registry.reconcile([
      { key: 'group.a', label: 'updated' },
      { key: 'group.c', label: 'third' },
    ]);

    expect(registry.get('group.a')).toBe(originalA);
    expect(registry.get('group.a')?.label).toBe('updated');
    expect(result).toEqual({
      created: ['group.c'],
      updated: ['group.a'],
      removed: ['group.b'],
    });
    expect(destroyed).toEqual([originalB]);
  });

  it('rejects duplicate keys instead of selecting an arbitrary projection', () => {
    const registry = new ObjectRegistry<Value, RenderObject>({
      create: (value) => ({ label: value.label }),
      update: () => undefined,
      destroy: () => undefined,
    });

    expect(() =>
      registry.reconcile([
        { key: 'group.same', label: 'one' },
        { key: 'group.same', label: 'two' },
      ]),
    ).toThrow(DuplicateRegistryKeyError);
  });
});
