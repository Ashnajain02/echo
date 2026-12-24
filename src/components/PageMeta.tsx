import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_URL = 'https://www.echo-entries.com';
// The home page's title is the one in index.html.
const HOME_TITLE = document.title;

const PAGES: Record<string, { title: string }> = {
  '/': { title: HOME_TITLE },
  '/auth': { title: 'Sign in | Echo' },
  '/memories': { title: 'Memories | Echo' },
  '/habits': { title: 'Habits | Echo' },
  '/settings': { title: 'Settings | Echo' },
  '/unsubscribe': { title: 'Turn off emails | Echo' },
};

function setHeadTag(tag: 'meta' | 'link', name: string, value: string | null) {
  const [nameAttribute, valueAttribute] = tag === 'meta' ? ['name', 'content'] : ['rel', 'href'];
  const existing = document.head.querySelector(`${tag}[${nameAttribute}="${name}"]`);
  if (value === null) {
    existing?.remove();
    return;
  }
  const element = existing ?? document.head.appendChild(document.createElement(tag));
  element.setAttribute(nameAttribute, name);
  element.setAttribute(valueAttribute, value);
}

/** Gives each page its own title in the browser tab and in search results. */
export const PageMeta: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const path = pathname.replace(/(.)\/+$/, '$1');
    const page = PAGES[path];
    document.title = page?.title ?? 'Page not found | Echo';
    // Every address answers with the same file, so search engines need telling
    // which ones are real pages.
    setHeadTag('link', 'canonical', page ? SITE_URL + path : null);
    setHeadTag('meta', 'robots', page ? null : 'noindex');
  }, [pathname]);

  return null;
};
