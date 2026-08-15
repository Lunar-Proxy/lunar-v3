export function renderSettingsPopup(navHtml: string, contentHtml: string) {
  return `
    <div class="st-panel">
      <aside class="st-sidebar">
        <div class="st-sidebar-head">
          <div class="st-title">Settings</div>
          <button class="st-x" aria-label="Close"><i data-lucide="x" class="st-ico"></i></button>
        </div>
        <nav class="st-nav">${navHtml}</nav>
      </aside>
      <div class="st-content">
        <div class="st-scroll">${contentHtml}</div>
      </div>
    </div>
  `;
}