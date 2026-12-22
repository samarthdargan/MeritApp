import React from 'react';
import { createRoot } from 'react-dom/client';
import contentCss from './content.css?inline';
import { ContentApp } from './ContentApp';

function mountMarginContentScript() {
  if (document.getElementById('margin-shadow-host')) return;

  const host = document.createElement('div');
  host.id = 'margin-shadow-host';
  host.setAttribute('data-margin-ui', 'true');
  // Keep host non-intrusive to webpage layout
  host.style.all = 'initial';
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.zIndex = '2147483640';

  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = contentCss;
  shadow.appendChild(styleEl);

  const container = document.createElement('div');
  shadow.appendChild(container);

  (document.body || document.documentElement).appendChild(host);

  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <ContentApp />
    </React.StrictMode>,
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountMarginContentScript, { once: true });
} else {
  mountMarginContentScript();
}
