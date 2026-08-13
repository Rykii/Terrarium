import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SpeciesNotebookSection } from './field-notebook';
import { accessibleCellName, SemanticHexGrid } from './semantic-hex-grid';
import { projectionFixture } from '../pages/study/test-fixture';

describe('semantic Study contracts', () => {
  it('renders a synchronous, operable 7 by 7 DOM grid beside the future canvas', () => {
    const projection = projectionFixture();
    const markup = renderToStaticMarkup(
      <SemanticHexGrid
        entities={projection.study.entityCatalog}
        onSelectCell={() => undefined}
        privateObservationCellIds={new Set(['cell-0-0'])}
        world={projection.publicWorld}
      />,
    );

    expect(markup).toContain('role="grid"');
    expect(markup.match(/role="gridcell"/g)).toHaveLength(49);
    expect(markup.match(/tabindex="0"/g)).toHaveLength(1);
    expect(markup).toContain('有仅你可见的专业观察');
    expect(markup).not.toContain('仅你可见的水面范围正在收窄');
  });

  it('uses public labels in accessible cell names and never private report text', () => {
    const projection = projectionFixture();
    const name = accessibleCellName(
      'cell-0-0',
      projection.publicWorld,
      projection.study.entityCatalog,
      true,
    );

    expect(name).toContain('水田摇蚊功能群');
    expect(name).toContain('有仅你可见的专业观察');
    expect(name).not.toContain('水面范围正在收窄');
  });

  it('omits scientific names for functional groups throughout Notebook markup', () => {
    const projection = projectionFixture();
    const markup = renderToStaticMarkup(<SpeciesNotebookSection projection={projection} />);

    expect(markup).toContain('水田摇蚊功能群');
    expect(markup).toContain('功能群代理');
    expect(markup).not.toContain('FORBIDDEN SCIENTIFIC NAME');
  });
});
