'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AccountPanel } from './AccountPanel';

/** One entry in the site menu. `current` marks the page the visitor is already on. */
export interface SiteLink {
  label: string;
  className?: string;
  current?: boolean;
  onClick: () => void;
}

/**
 * The site menu. A wide screen keeps the bar of links. A phone or a tablet gets a hamburger that opens the same links in a drawer.
 */
export function SiteNav({ links }: { links: SiteLink[] }) {
  const bar = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState<Element | null>(null);
  // The drawer sits on the page's own root (the bar has a filter, which would pin a fixed child to the bar).
  useEffect(() => setHost(bar.current?.closest('.fp') ?? document.body), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const go = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <header className="fp-nav fp-px" ref={bar}>
      <span className="fp-brand-gap" aria-hidden="true" />
      <nav className="site-nav fp-links" aria-label="Menu">
        {links.map((l) => (
          <button key={l.label} type="button" className={l.className} aria-current={l.current ? 'page' : undefined} onClick={l.onClick}>
            {l.label}
          </button>
        ))}
      </nav>
      <div className="fp-account">
        <AccountPanel bar />
      </div>
      <button type="button" className={`fp-burger${open ? ' on' : ''}`} aria-expanded={open} aria-controls="site-drawer" aria-label={open ? 'Close the menu' : 'Open the menu'} onClick={() => setOpen((v) => !v)}>
        <i />
        <i />
        <i />
      </button>
      <i className="fp-progress" aria-hidden="true" />
      {host &&
        createPortal(
          <div className={`fp-menu-layer${open ? ' open' : ''}`} data-no-play>
            <button type="button" className="fp-drawer-shade" aria-label="Close the menu" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />
            <nav id="site-drawer" className="fp-drawer" aria-label="Menu" aria-hidden={!open}>
              <p className="fp-drawer-kicker">Menu</p>
              {links.map((l) => (
                <button key={l.label} type="button" tabIndex={open ? 0 : -1} className={l.className} aria-current={l.current ? 'page' : undefined} onClick={() => go(l.onClick)}>
                  {l.label}
                </button>
              ))}
            </nav>
          </div>,
          host,
        )}
    </header>
  );
}
