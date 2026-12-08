import {
  createNight,
  nightPlusLine,
  nightTierName,
  secondsLeft,
  type NightState,
  type VerifyState,
} from '@nightnetwork/night-plus';
import '@nightnetwork/night-plus/style.css';

const NIGHT_THEME: Array<[string, string]> = [
  ['--night-accent', '--color-iris'],
  ['--night-fg', '--color-text-default'],
  ['--night-muted', '--color-text-muted'],
  ['--night-surface', '--color-bg-surface'],
  ['--night-border', '--color-border'],
];

export function syncNightTheme(app: HTMLElement | null): void {
  if (!app) return;
  const computed = getComputedStyle(app);
  const font = computed.fontFamily || 'inherit';
  for (const target of [app, document.documentElement]) {
    target.style.setProperty('--night-radius', '0.625rem');
    target.style.setProperty('--night-font', font);
    for (const [nightVariable, lunarVariable] of NIGHT_THEME) {
      const value = computed.getPropertyValue(lunarVariable).trim();
      if (value) target.style.setProperty(nightVariable, value);
    }
  }
}

function query<T extends Element>(root: ParentNode, selector: string): T | null {
  return root.querySelector<T>(selector);
}

export function initNightSettings(root: ParentNode): void {
  const night = createNight({ service: 'Lunar', authUrl: '/night-auth' });
  const name = query<HTMLElement>(root, '[data-night-name]');
  const email = query<HTMLElement>(root, '[data-night-email]');
  const avatar = query<HTMLElement>(root, '[data-night-avatar]');
  const badge = query<HTMLElement>(root, '[data-night-badge]');
  const membership = query<HTMLElement>(root, '[data-night-membership]');
  const tierName = query<HTMLElement>(root, '[data-night-tier]');
  const plusLine = query<HTMLElement>(root, '[data-night-plus-line]');
  const plusLink = query<HTMLAnchorElement>(root, '[data-night-plus-link]');
  const signIn = query<HTMLButtonElement>(root, '[data-night-signin]');
  const signOut = query<HTMLButtonElement>(root, '[data-night-signout]');
  const verifyRow = query<HTMLElement>(root, '[data-night-verify-row]');
  const verifyState = query<HTMLElement>(root, '[data-night-verify-state]');
  const verifyButton = query<HTMLButtonElement>(root, '[data-night-verify]');
  const status = query<HTMLElement>(root, '[data-night-status]');

  const verifyPanel = query<HTMLElement>(root, '[data-night-verify-panel]');
  const verifyTitle = query<HTMLElement>(root, '[data-night-verify-title]');
  const verifyNotice = query<HTMLElement>(root, '[data-night-verify-notice]');
  const verifyError = query<HTMLElement>(root, '[data-night-verify-error]');
  const emailField = query<HTMLElement>(root, '[data-night-email-field]');
  const codeField = query<HTMLElement>(root, '[data-night-code-field]');
  const emailInput = query<HTMLInputElement>(root, '[data-night-email-input]');
  const codeInput = query<HTMLInputElement>(root, '[data-night-code-input]');
  const sendCode = query<HTMLButtonElement>(root, '[data-night-send-code]');
  const submitCode = query<HTMLButtonElement>(root, '[data-night-submit-code]');
  const dismissVerify = query<HTMLButtonElement>(root, '[data-night-verify-dismiss]');

  plusLink && (plusLink.href = night.plusUrl);

  let resendTimer = 0;

  const render = (state: NightState): void => {
    const session = state.session;
    const signedIn = session.status === 'signed-in';
    const profile = signedIn ? session.profile : null;
    const username = profile?.username || 'Night user';

    if (name) name.textContent = signedIn ? username : 'Not signed in';
    if (email) {
      email.textContent = signedIn
        ? (profile?.email ?? 'Loading account…')
        : 'Sign in with your Night account.';
    }
    if (avatar) {
      avatar.textContent = signedIn ? username.slice(0, 2).toUpperCase() : 'N';
      avatar.style.backgroundImage = profile?.avatar ? `url("${profile.avatar}")` : '';
      avatar.classList.toggle('has-image', !!profile?.avatar);
    }
    if (badge) badge.hidden = !(signedIn && state.plusKnown && state.plus);
    if (membership) membership.hidden = !signedIn;
    if (tierName) tierName.textContent = signedIn ? nightTierName(state.tier ?? 'free') : 'Night';
    if (plusLink) plusLink.hidden = !signedIn || state.plus;
    if (signIn) signIn.hidden = signedIn;
    if (signOut) signOut.hidden = !signedIn;
    if (verifyRow) {
      const needsVerify = !!profile && (profile.emailVerified === false || !!profile.pendingEmail);
      verifyRow.hidden = !signedIn || !needsVerify;
      if (verifyState) {
        verifyState.textContent = profile?.pendingEmail
          ? `Confirm ${profile.pendingEmail}`
          : 'Your email is not verified yet.';
      }
    }
    if (plusLine) {
      const line = signedIn
        ? profile
          ? nightPlusLine(profile, { graceTail: 'Renew it to keep using your Night+.' })
          : null
        : null;
      plusLine.textContent = line ?? (signedIn && profile ? 'Free plan' : '');
    }
    if (!signedIn && verifyPanel) verifyPanel.hidden = true;
  };

  const renderVerify = (state: VerifyState): void => {
    if (!verifyPanel) return;
    verifyPanel.hidden = !state.open;
    if (!state.open) {
      window.clearInterval(resendTimer);
      return;
    }
    if (verifyTitle) {
      verifyTitle.textContent =
        state.step === 'code'
          ? 'Enter the code'
          : state.placeholder
            ? 'Add an email'
            : 'Verify your email';
    }
    if (verifyNotice) verifyNotice.textContent = state.notice ?? '';
    if (verifyError) verifyError.textContent = state.error ?? '';
    if (emailField) emailField.hidden = state.step !== 'email';
    if (codeField) codeField.hidden = state.step !== 'code';
    if (emailInput) {
      emailInput.value = state.address ?? '';
      emailInput.disabled = state.busy || (!state.changeable && !!state.address);
    }
    if (codeInput) {
      codeInput.disabled = state.busy;
      if (state.step === 'code') codeInput.focus();
    }
    if (sendCode) {
      sendCode.hidden = state.step !== 'email';
      sendCode.disabled = state.busy;
    }
    if (submitCode) {
      submitCode.hidden = state.step !== 'code';
      submitCode.disabled = state.busy;
    }

    window.clearInterval(resendTimer);
    if (state.step === 'code' && state.resendAt) {
      const tick = (): void => {
        if (!sendCode) return;
        const left = secondsLeft(state.resendAt, Date.now());
        sendCode.textContent = left > 0 ? `Resend in ${left}s` : 'Resend code';
        sendCode.disabled = state.busy || left > 0;
        if (left <= 0) window.clearInterval(resendTimer);
      };
      tick();
      resendTimer = window.setInterval(tick, 1000);
    } else if (sendCode && state.step === 'code') {
      sendCode.textContent = 'Resend code';
      sendCode.disabled = state.busy;
    }
  };

  signIn?.addEventListener('click', () => {
    if (status) status.textContent = '';
    night.signIn().catch(error => {
      if (status) status.textContent = (error as Error).message || 'Could not sign in.';
    });
  });
  signOut?.addEventListener('click', () => {
    night.signOut().catch(error => {
      if (status) status.textContent = (error as Error).message || 'Could not sign out.';
    });
  });
  verifyButton?.addEventListener('click', () => {
    night.verify.check('settings').catch(error => {
      if (status) status.textContent = (error as Error).message || 'Could not verify email.';
    });
  });
  sendCode?.addEventListener('click', () => {
    const address = emailInput?.value.trim() ?? '';
    const current = night.verify.getState();
    const task =
      address && (current.placeholder || address !== current.address)
        ? night.verify.submitEmail(address)
        : night.verify.sendCode();
    task.catch(() => undefined);
  });
  submitCode?.addEventListener('click', () => {
    night.verify.submitCode(codeInput?.value ?? '').catch(() => undefined);
  });
  dismissVerify?.addEventListener('click', () => night.verify.dismiss());

  let stop = night.start();
  window.addEventListener('pagehide', () => stop());
  window.addEventListener('pageshow', event => {
    if (event.persisted) stop = night.start();
  });

  night.subscribe(() => render(night.getState()));
  night.verify.subscribe(() => renderVerify(night.verify.getState()));
  render(night.getState());
  renderVerify(night.verify.getState());
}
