import React, { useState } from 'react';
import { expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import InteractiveContent from '../InteractiveContent';

const item = (checked: boolean) =>
  `<ul data-type="taskList"><li data-type="taskItem" data-checked="${checked}"><label><input type="checkbox"></label><div>Laundry</div></li></ul>`;
const LETTER = '<div data-future-letter="" data-letter-id="1">Sealed</div>';

/** Holds the entry's text like useEntryState does. "Fail to save" puts the old text back. */
const Entry = () => {
  const [content, setContent] = useState(item(false) + LETTER);
  return (
    <>
      <InteractiveContent content={content} onContentChange={setContent} />
      <button onClick={() => setContent(item(false) + LETTER)}>Fail to save</button>
      <output>{content}</output>
    </>
  );
};
const box = () => screen.getByRole('checkbox') as HTMLInputElement;

it('leaves the rest of the entry in place when an item is ticked', () => {
  render(<Entry />);
  const letter = screen.getByText('Sealed');
  fireEvent.click(box());
  expect(screen.getByText('Sealed')).toBe(letter);
});

it('passes on the ticked item', () => {
  render(<Entry />);
  fireEvent.click(box());
  expect(screen.getByRole('status').textContent).toBe(item(true) + LETTER);
});

it('unticks an item that could not be saved', () => {
  render(<Entry />);
  fireEvent.click(box());
  fireEvent.click(screen.getByText('Fail to save'));
  expect(box().checked).toBe(false);
});
