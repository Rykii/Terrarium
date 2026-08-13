export interface ReconciliationValue {
  readonly key: string;
}

export interface RegistryAdapter<TValue extends ReconciliationValue, TObject> {
  create(value: TValue): TObject;
  update(object: TObject, value: TValue): void;
  destroy(object: TObject): void;
}

export interface ReconciliationResult {
  readonly created: readonly string[];
  readonly updated: readonly string[];
  readonly removed: readonly string[];
}

export class DuplicateRegistryKeyError extends Error {
  constructor(key: string) {
    super(`Cannot reconcile duplicate registry key ${key}`);
    this.name = 'DuplicateRegistryKeyError';
  }
}

export class ObjectRegistry<TValue extends ReconciliationValue, TObject> {
  readonly #objects = new Map<string, TObject>();
  readonly #adapter: RegistryAdapter<TValue, TObject>;

  constructor(adapter: RegistryAdapter<TValue, TObject>) {
    this.#adapter = adapter;
  }

  get size(): number {
    return this.#objects.size;
  }

  get(key: string): TObject | undefined {
    return this.#objects.get(key);
  }

  reconcile(values: readonly TValue[]): ReconciliationResult {
    const nextKeys = new Set<string>();
    const created: string[] = [];
    const updated: string[] = [];
    const removed: string[] = [];

    for (const value of values) {
      if (nextKeys.has(value.key)) {
        throw new DuplicateRegistryKeyError(value.key);
      }
      nextKeys.add(value.key);
    }

    for (const value of values) {
      const existing = this.#objects.get(value.key);
      if (existing === undefined) {
        this.#objects.set(value.key, this.#adapter.create(value));
        created.push(value.key);
      } else {
        this.#adapter.update(existing, value);
        updated.push(value.key);
      }
    }

    for (const [key, object] of this.#objects) {
      if (!nextKeys.has(key)) {
        this.#adapter.destroy(object);
        this.#objects.delete(key);
        removed.push(key);
      }
    }

    return Object.freeze({
      created: Object.freeze(created),
      updated: Object.freeze(updated),
      removed: Object.freeze(removed),
    });
  }

  clear(): void {
    for (const object of this.#objects.values()) {
      this.#adapter.destroy(object);
    }
    this.#objects.clear();
  }
}
