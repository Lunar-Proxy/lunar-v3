export function renderSettingsPopup(navHtml: string, contentHtml: string) {
  return `
    <div class="st-panel">
      <div class="st-hdr">
        <div class="st-hdr-left">
          <div class="st-brand-mark"><i data-lucide="settings-2" class="st-ico"></i></div>
          <div class="st-brand-copy">
            <h2>Settings</h2>
            <p>Customize Lunar with the same palette, spacing, and polished feel used across the app.</p>
          </div>
        </div>
        <button class="st-x" aria-label="Close"><i data-lucide="x" class="st-ico"></i></button>
      </div>
      <div class="st-body">
        <aside class="st-nav-wrap">
          <div class="st-nav-card">
            <div class="st-nav-eyebrow">Lunar</div>
            <div class="st-nav-title">App-wide controls</div>
            <div class="st-nav-copy">Appearance, privacy, search, and full-site backup in one place.</div>
          </div>
          <div class="st-nav">${navHtml}</div>
        </aside>
        <div class="st-scroll">${contentHtml}</div>
      </div>
    </div>
  `;
}
