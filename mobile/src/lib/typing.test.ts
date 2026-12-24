import { typedInto, undoTyping } from './typing';

let now = 0;
beforeEach(() => jest.spyOn(Date, 'now').mockImplementation(() => now));

/** A field on a screen: what it holds, typed into one key at a time. */
function field(value: string) {
  const f = {
    value,
    key: (ch: string) =>
      typedInto(f.value, (t: string) => {
        f.value = t;
      })(f.value + ch),
  };
  return f;
}

it('takes a scan back out of the field it was typed into, and only the scan', () => {
  now = 1_000;
  const f = field('3');
  f.key('4');
  now += 900;
  for (const ch of '5700302834512') {
    f.key(ch);
    now += 12;
  }
  expect(f.value).toBe('345700302834512');
  undoTyping(144);
  expect(f.value).toBe('34');
  // The last key's change can come just after the scan is known.
  f.key('2');
  expect(f.value).toBe('34');
  now += 500;
  f.key('0');
  expect(f.value).toBe('340');
});

it('leaves a field nobody scanned into', () => {
  now = 10_000;
  const f = field('');
  f.key('9');
  now += 2_000;
  undoTyping(144);
  expect(f.value).toBe('9');
});
