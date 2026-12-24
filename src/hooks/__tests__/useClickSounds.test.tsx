import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { playClickSound } from '@/lib/clickSound';
import { useClickSounds } from '../useClickSounds';

vi.mock('@/lib/clickSound', () => ({ playClickSound: vi.fn() }));

const Page = ({ isActive = true }: { isActive?: boolean }) => {
  useClickSounds(isActive);
  return (
    <>
      <button onClick={(event) => event.stopPropagation()}><span>Save</span></button>
      <button disabled>Locked</button>
      <label htmlFor="habit">Habit</label>
      <button id="habit" aria-label="Done" />
      <input type="checkbox" aria-label="To-do" />
      <p>Words</p>
    </>
  );
};

const press = (element: Element, pointerType: string) => {
  const event = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  fireEvent(element, event);
};

beforeEach(() => vi.mocked(playClickSound).mockClear());
afterEach(cleanup);

it('sounds once for a mouse, on the way down', () => {
  render(<Page />);
  press(screen.getByText('Save'), 'mouse');
  expect(playClickSound).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Save'));
  expect(playClickSound).toHaveBeenCalledTimes(1);
});

it('waits for the click on touch, so scrolling is silent', () => {
  render(<Page />);
  press(screen.getByText('Save'), 'touch');
  expect(playClickSound).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Save'));
  expect(playClickSound).toHaveBeenCalledTimes(1);
});

it('sounds once for a label and the control it presses', () => {
  render(<Page />);
  press(screen.getByText('Habit'), 'mouse');
  fireEvent.click(screen.getByText('Habit'));
  expect(playClickSound).toHaveBeenCalledTimes(1);
});

it('sounds once for a to-do', () => {
  render(<Page />);
  press(screen.getByLabelText('To-do'), 'mouse');
  fireEvent.click(screen.getByLabelText('To-do'));
  expect(playClickSound).toHaveBeenCalledTimes(1);
});

it.each(['Words', 'Locked'])('is silent on %s', (text) => {
  render(<Page />);
  press(screen.getByText(text), 'mouse');
  fireEvent.click(screen.getByText(text));
  expect(playClickSound).not.toHaveBeenCalled();
});

it('is silent when inactive', () => {
  render(<Page isActive={false} />);
  fireEvent.click(screen.getByText('Save'));
  expect(playClickSound).not.toHaveBeenCalled();
});
