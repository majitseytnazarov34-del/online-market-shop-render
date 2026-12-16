import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Admin live preview at a real device width. The landing is rendered (React portal, live editor state)
 * into a same-origin iframe of that width, so its own responsive rules (sm:, md:, lg:) behave exactly
 * as on a phone / tablet / desktop. The frame is scaled down to fit the editor panel.
 */
export const PREVIEW_DEVICES = {
  phone: { width: 390, height: 760 },
  tablet: { width: 820, height: 1000 },
  desktop: { width: 1366, height: 860 },
} as const;
export type PreviewDevice = keyof typeof PREVIEW_DEVICES;

interface DevicePreviewFrameProps {
  device: PreviewDevice;
  /** Visible height of the scaled frame in px */
  maxHeight: number;
  children: React.ReactNode;
  /** Landing mode to preview ('dark' | 'light'); omitted = mirror the admin panel's own mode */
  theme?: 'dark' | 'light';
}

function copyStyles(from: Document, to: Document) {
  to.head.querySelectorAll('[data-preview-style]').forEach(n => n.remove());
  from.querySelectorAll('link[rel="stylesheet"], style').forEach(node => {
    const clone = node.cloneNode(true) as HTMLElement;
    clone.setAttribute('data-preview-style', '1');
    to.head.appendChild(clone);
  });
}

/** The iframe copies the admin's <html> classes; a chosen landing mode overrides only the `dark` class. */
function syncFrameTheme(doc: Document, theme: 'dark' | 'light' | undefined) {
  doc.documentElement.className = document.documentElement.className;
  if (theme) {
    doc.documentElement.classList.toggle('dark', theme === 'dark');
    doc.documentElement.style.colorScheme = theme;
  } else {
    doc.documentElement.style.colorScheme = '';
  }
}

export const DevicePreviewFrame: React.FC<DevicePreviewFrameProps> = ({ device, maxHeight, children, theme }) => {
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const { width, height } = PREVIEW_DEVICES[device];
  const wrapRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);
  const [available, setAvailable] = useState<number>(width);

  // Fit the device width into the panel
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setAvailable(el.clientWidth || width);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);

  // Prepare the iframe document: same stylesheets, same theme class as the admin page
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const setup = () => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      if (!doc.body) {
        doc.open();
        doc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
        doc.close();
      }
      copyStyles(document, doc);
      syncFrameTheme(doc, themeRef.current);
      doc.body.style.margin = '0';
      let root = doc.getElementById('preview-root');
      if (!root) {
        root = doc.createElement('div');
        root.id = 'preview-root';
        doc.body.appendChild(root);
      }
      setMountNode(root);
    };
    setup();
    iframe.addEventListener('load', setup);
    // Keep the theme in sync when the admin toggles light / dark
    const mo = new MutationObserver(() => {
      const doc = iframe.contentDocument;
      if (doc) syncFrameTheme(doc, themeRef.current);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      iframe.removeEventListener('load', setup);
      mo.disconnect();
    };
  }, []);

  // Editor switched the landing mode → repaint the preview in that mode
  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (doc?.documentElement) syncFrameTheme(doc, theme);
  }, [theme, mountNode]);

  const scale = Math.min(1, available / width);
  const frameHeight = Math.max(320, Math.round(maxHeight / scale));

  return (
    <div ref={wrapRef} className="w-full flex justify-center" data-testid="device-preview" data-device={device}>
      <div
        className="relative overflow-hidden rounded-[22px] border-[5px] border-slate-300 dark:border-[#32343d] shadow-2xl bg-white"
        style={{ width: Math.round(width * scale) + 10, height: Math.round(frameHeight * scale) + 10 }}
      >
        <iframe
          ref={iframeRef}
          title="preview"
          data-testid="device-preview-iframe"
          style={{
            width,
            height: frameHeight,
            border: 0,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            display: 'block',
          }}
        />
        {mountNode && createPortal(children, mountNode)}
      </div>
    </div>
  );
};

export default DevicePreviewFrame;
