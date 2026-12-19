import type { Warning } from 'stylelint';

import assert from 'node:assert/strict';

const firstOffset = 0;

export const applySuggestedEdits = (input: string, warnings: Warning[]) => {
  const edits = warnings
    .map(({ fix }) => {
      assert.ok(fix, 'Expected a suggested edit');
      return fix;
    })
    .sort(({ range: [left] }, { range: [right] }) => right - left);
  let edited = input;
  let boundary = input.length;
  for (const {
    range: [start, end],
    text,
  } of edits) {
    assert.ok(Number.isInteger(start) && Number.isInteger(end));
    assert.ok(
      start >= firstOffset && start <= end && end <= input.length,
      `Invalid range [${start}, ${end})`,
    );
    assert.ok(end <= boundary, `Edit [${start}, ${end}) overlaps the next edit at ${boundary}`);
    edited = edited.slice(firstOffset, start) + text + edited.slice(end);
    boundary = start;
  }
  return edited;
};
