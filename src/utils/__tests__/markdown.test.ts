import { describe, expect, it } from 'vitest';
import { applyLinePrefixToSelection } from '../markdown';

describe('applyLinePrefixToSelection', () => {
  it('adds and toggles off a checklist on a single line', () => {
    const added = applyLinePrefixToSelection('Write docs', 0, 5, '- [ ] ');
    expect(added.value).toBe('- [ ] Write docs');
    expect(added.selectionStart).toBe(added.value.length);
    expect(added.selectionEnd).toBe(added.value.length);

    const toggledOff = applyLinePrefixToSelection(added.value, 0, added.value.length, '- [ ] ');
    expect(toggledOff.value).toBe('Write docs');

    const checkedOff = applyLinePrefixToSelection('- [x] Done task', 2, 2, '- [ ] ');
    expect(checkedOff.value).toBe('Done task');
  });

  it('adds checklist prefix to every selected line and selects the updated block', () => {
    const text = 'First\nSecond\nThird';
    const result = applyLinePrefixToSelection(text, 2, 16, '- [ ] ');
    expect(result.value).toBe('- [ ] First\n- [ ] Second\n- [ ] Third');
    expect(result.selectionStart).toBe(0);
    expect(result.selectionEnd).toBe(result.value.length);
  });

  it('skips blank separator lines in multi-line selections', () => {
    const text = 'First\n\nSecond\nThird';
    const result = applyLinePrefixToSelection(text, 0, text.length, '- [ ] ');
    expect(result.value).toBe('- [ ] First\n\n- [ ] Second\n- [ ] Third');
  });

  it('only prefixes remaining lines when some lines already have checkboxes', () => {
    const text = '- [x] Done\nPending\n- [ ] Existing';
    const result = applyLinePrefixToSelection(text, 0, text.length, '- [ ] ');
    expect(result.value).toBe('- [x] Done\n- [ ] Pending\n- [ ] Existing');
  });

  it('toggles all lines off when every non-empty selected line is already a checklist', () => {
    const text = '- [ ] One\n- [x] Two\n\n- [ ] Three';
    const result = applyLinePrefixToSelection(text, 0, text.length, '- [ ] ');
    expect(result.value).toBe('One\nTwo\n\nThree');
  });

  it('converts plain bullets into checklist items cleanly without double dashes', () => {
    const text = '  - Alpha\n  * Beta';
    const result = applyLinePrefixToSelection(text, 0, text.length, '- [ ] ');
    expect(result.value).toBe('  - [ ] Alpha\n  - [ ] Beta');
  });

  it('does not include a trailing line when selection ends right after a newline', () => {
    const text = 'Line 1\nLine 2\nLine 3';
    const endAfterSecondLine = 'Line 1\nLine 2\n'.length;
    const result = applyLinePrefixToSelection(text, 0, endAfterSecondLine, '- [ ] ');
    expect(result.value).toBe('- [ ] Line 1\n- [ ] Line 2\nLine 3');
  });

  it('supports multi-line bullet lists and sequential numbered lists', () => {
    const text = 'Alpha\nBeta\nGamma';
    const bullets = applyLinePrefixToSelection(text, 0, text.length, '- ');
    expect(bullets.value).toBe('- Alpha\n- Beta\n- Gamma');
    const bulletsOff = applyLinePrefixToSelection(bullets.value, 0, bullets.value.length, '- ');
    expect(bulletsOff.value).toBe(text);

    const numbered = applyLinePrefixToSelection(text, 0, text.length, '1. ');
    expect(numbered.value).toBe('1. Alpha\n2. Beta\n3. Gamma');
    const numberedOff = applyLinePrefixToSelection(numbered.value, 0, numbered.value.length, '1. ');
    expect(numberedOff.value).toBe(text);
  });
});
