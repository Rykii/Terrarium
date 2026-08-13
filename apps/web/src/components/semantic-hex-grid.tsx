import { useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';

import type { ImmutablePublicWorld, StudyEntityProjection } from '@terrarium/game-protocol/client';

const GRID_SIZE = 7;

const terrainLabels = {
  SHALLOW_WATER: '浅水',
  MUD: '泥地',
  RICE: '稻株',
  BANK: '田埂',
  DITCH: '水沟',
  VEGETATION: '湿生植被',
} as const;

const wetnessLabels = {
  DRY: '干',
  DAMP: '潮湿',
  WET: '湿润',
  FLOODED: '有可见积水',
} as const;

const lightLabels = {
  SHADED: '阴影',
  MIXED: '明暗交错',
  BRIGHT: '明亮',
} as const;

export interface SemanticHexGridProps {
  readonly world: ImmutablePublicWorld;
  readonly entities: ReadonlyMap<string, StudyEntityProjection>;
  readonly selectedCellId?: string | undefined;
  readonly privateObservationCellIds?: ReadonlySet<string> | undefined;
  readonly eligibleCellIds?: ReadonlySet<string> | undefined;
  readonly invalidTargetMode?: boolean | undefined;
  readonly onSelectCell: (cellId: string) => void;
}

interface PositionedCell {
  readonly cellId: string;
  readonly coordinate: { readonly column: number; readonly row: number };
}

function coordinateKey(column: number, row: number): string {
  return `${column}:${row}`;
}

export function accessibleCellName(
  cellId: string,
  world: ImmutablePublicWorld,
  entities: ReadonlyMap<string, StudyEntityProjection>,
  hasPrivateObservation: boolean,
): string {
  const cell = world.cells.get(cellId);
  if (cell === undefined) {
    return `${cellId}，尚未收到公开状态`;
  }
  const entityLabels = cell.visibleEntityGroups
    .map(({ contentId }) => entities.get(contentId)?.commonName)
    .filter((label): label is string => label !== undefined);
  const parts = [
    `第 ${cell.coordinate.row + 1} 行，第 ${cell.coordinate.column + 1} 列`,
    terrainLabels[cell.terrain],
    wetnessLabels[cell.wetnessBand],
    lightLabels[cell.lightBand],
    ...(entityLabels.length === 0
      ? ['没有清晰可见的生物群']
      : [`可见：${entityLabels.join('、')}`]),
    ...cell.publicCues,
  ];
  if (hasPrivateObservation) {
    parts.push('有仅你可见的专业观察');
  }
  return parts.join('，');
}

function nextCoordinate(
  column: number,
  row: number,
  key: KeyboardEvent['key'],
): readonly [number, number] | undefined {
  switch (key) {
    case 'ArrowLeft':
      return [column - 1, row];
    case 'ArrowRight':
      return [column + 1, row];
    case 'ArrowUp':
      return [column, row - 1];
    case 'ArrowDown':
      return [column, row + 1];
    default:
      return undefined;
  }
}

export function SemanticHexGrid({
  eligibleCellIds,
  entities,
  invalidTargetMode = false,
  onSelectCell,
  privateObservationCellIds = new Set(),
  selectedCellId,
  world,
}: SemanticHexGridProps): ReactElement {
  const cells = useMemo(
    () =>
      [...world.cells.entries()]
        .map(([cellId, cell]): PositionedCell => ({ cellId, coordinate: cell.coordinate }))
        .sort(
          (left, right) =>
            left.coordinate.row - right.coordinate.row ||
            left.coordinate.column - right.coordinate.column,
        ),
    [world],
  );
  const coordinateToId = useMemo(
    () =>
      new Map(
        cells.map(({ cellId, coordinate }) => [
          coordinateKey(coordinate.column, coordinate.row),
          cellId,
        ]),
      ),
    [cells],
  );
  const firstCellId = cells[0]?.cellId;
  const [activeCellId, setActiveCellId] = useState(selectedCellId ?? firstCellId);
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, cell: PositionedCell): void => {
    const next = nextCoordinate(cell.coordinate.column, cell.coordinate.row, event.key);
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    const nextId = coordinateToId.get(coordinateKey(next[0], next[1]));
    if (nextId === undefined) {
      return;
    }
    setActiveCellId(nextId);
    buttonRefs.current.get(nextId)?.focus({ preventScroll: true });
  };

  return (
    <div
      aria-colcount={GRID_SIZE}
      aria-label="7 乘 7 生态箱区域语义层"
      aria-rowcount={GRID_SIZE}
      className="tr-semantic-grid"
      role="grid"
    >
      {Array.from({ length: GRID_SIZE }, (_, row) => (
        <div className="tr-semantic-grid__row" key={row} role="row">
          {Array.from({ length: GRID_SIZE }, (_unused, column) => {
            const cellId = coordinateToId.get(coordinateKey(column, row));
            if (cellId === undefined) {
              return (
                <span
                  aria-label={`第 ${row + 1} 行，第 ${column + 1} 列，状态未知`}
                  className="tr-semantic-grid__missing"
                  key={`${column}:${row}`}
                  role="gridcell"
                />
              );
            }
            const cell = cells.find((candidate) => candidate.cellId === cellId);
            if (cell === undefined) {
              throw new TypeError(`Missing positioned cell ${cellId}`);
            }
            const eligible = eligibleCellIds?.has(cellId) ?? false;
            const invalid = invalidTargetMode && eligibleCellIds !== undefined && !eligible;
            return (
              <div
                aria-selected={selectedCellId === cellId}
                className="tr-semantic-grid__cell"
                data-eligible={eligible || undefined}
                data-invalid={invalid || undefined}
                key={cellId}
                role="gridcell"
              >
                <button
                  aria-label={accessibleCellName(
                    cellId,
                    world,
                    entities,
                    privateObservationCellIds.has(cellId),
                  )}
                  aria-pressed={selectedCellId === cellId}
                  onClick={() => onSelectCell(cellId)}
                  onFocus={() => setActiveCellId(cellId)}
                  onKeyDown={(event) => moveFocus(event, cell)}
                  ref={(element) => {
                    if (element === null) {
                      buttonRefs.current.delete(cellId);
                    } else {
                      buttonRefs.current.set(cellId, element);
                    }
                  }}
                  tabIndex={activeCellId === cellId ? 0 : -1}
                  type="button"
                >
                  <span aria-hidden="true">
                    {row + 1}·{column + 1}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
