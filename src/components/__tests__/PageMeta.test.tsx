import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PageMeta } from '@/components/PageMeta';

const visit = (path: string) => render(<MemoryRouter initialEntries={[path]}><PageMeta /></MemoryRouter>);
const canonical = () => document.querySelector('link[rel="canonical"]')?.getAttribute('href');
const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content');

afterEach(cleanup);

it('names the page and gives its one real address', () => {
  visit('/about/');
  expect(document.title).toBe('The story behind Echo');
  expect(canonical()).toBe('https://www.echo-entries.com/about');
});

it('keeps an address that does not exist out of search results', () => {
  visit('/nonsense');
  expect(document.title).toBe('Page not found | Echo');
  expect(robots()).toBe('noindex');
  expect(canonical()).toBeUndefined();
});

it('lets the next page back in', () => {
  visit('/nonsense');
  cleanup();
  visit('/');
  expect(robots()).toBeUndefined();
  expect(canonical()).toBe('https://www.echo-entries.com/');
});
