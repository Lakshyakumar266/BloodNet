import { describe, expect, it } from 'vitest';
import { cn } from '../src/index.js';

describe('@bloodnet/ui', () => {
  it('merges tailwind utility classes cleanly', () => {
    expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
  });
});
