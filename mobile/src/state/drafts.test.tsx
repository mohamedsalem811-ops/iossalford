import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { TextInput } from 'react-native';

import { setActor } from './session';
import { useDraftForm } from './drafts';

jest.mock('expo-file-system', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use imports
  return require('@/testing/memory-fs').memoryFs();
});
jest.mock('expo', () => ({ isRunningInExpoGo: () => false }));

type F = { name: string; photo: string | null };
function Form({ name = 'product' }: { name?: string | null }) {
  const { form, setForm, restored, startOver } = useDraftForm<F>(
    'jewelry',
    name,
    () => ({ name: '', photo: null }),
    (f) => ({ ...f, photo: null }),
  );
  return (
    <TextInput
      testID="name"
      value={form.name}
      onChangeText={(t) => setForm({ name: t, photo: 'a.jpg' })}
      accessibilityLabel={`${restored ? 'restored' : 'new'} ${form.photo}`}
      onSubmitEditing={startOver}
    />
  );
}
const sara = { kind: 'employee', id: 'a', name: 'سارة' } as const;
const type = (t: string) => fireEvent.changeText(screen.getByTestId('name'), t);
const value = () => screen.getByTestId('name').props.value as string;
/** The lock: nobody signed in, then the screens close. */
async function lock() {
  setActor(null);
  await screen.unmount();
}

beforeEach(() => setActor({ kind: 'owner' }));
afterEach(() => jest.restoreAllMocks());

it('gives back what was typed when the app locked, once, without the photo', async () => {
  await render(<Form />);
  await type('خاتم');
  await lock();

  setActor({ kind: 'owner' });
  await render(<Form />);
  expect(value()).toBe('خاتم');
  expect(screen.getByLabelText('restored null')).toBeOnTheScreen();
  await fireEvent(screen.getByTestId('name'), 'submitEditing');
  expect(value()).toBe('');
  await screen.unmount();

  // Closed by hand: nothing is kept.
  await render(<Form />);
  expect(value()).toBe('');
  await type('سلسلة');
  await screen.unmount();
  await render(<Form />);
  expect(value()).toBe('');
  await screen.unmount();
});

it('is each person’s own, keeps no edit and nothing untouched, and ends after half a day', async () => {
  await render(<Form />);
  await type('خاتم');
  await lock();
  setActor(sara);
  await render(<Form />);
  expect(value()).toBe('');
  await lock();

  setActor(sara);
  await render(<Form name={null} />);
  await type('تعديل');
  await lock();
  setActor(sara);
  await render(<Form name={null} />);
  expect(value()).toBe('');
  await screen.unmount();

  const later = Date.now() + 13 * 3600_000;
  jest.spyOn(Date, 'now').mockReturnValue(later);
  setActor({ kind: 'owner' });
  await render(<Form />);
  expect(value()).toBe('');
  await act(async () => {});
});
