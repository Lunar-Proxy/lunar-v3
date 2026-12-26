import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createLunarWindowOpenHandler,
  openLinkInLunarTab,
  type LinkActivationEvent,
} from './linkNavigation';

function activation(overrides: Partial<LinkActivationEvent> = {}): LinkActivationEvent {
  const event: LinkActivationEvent = {
    button: 0,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
    stopPropagation() {},
    stopImmediatePropagation() {},
    ...overrides,
  };
  return event;
}

test('normal same-tab link activation is left to the proxy frame', () => {
  const event = activation();
  const opened: string[] = [];
  assert.equal(
    openLinkInLunarTab(event, 'https://example.com/page', url => opened.push(url)),
    false,
  );
  assert.equal(event.defaultPrevented, false);
  assert.deepEqual(opened, []);
});

test('target=_blank and modifier clicks open a new tab', () => {
  const opened: string[] = [];
  const openTab = (url: string) => {
    opened.push(url);
  };
  assert.equal(
    openLinkInLunarTab(activation(), 'https://example.com/a', openTab, { target: '_blank' }),
    true,
  );
  assert.equal(
    openLinkInLunarTab(activation({ ctrlKey: true }), 'https://example.com/b', openTab),
    true,
  );
  assert.equal(
    openLinkInLunarTab(activation({ button: 1 }), 'https://example.com/c', openTab, {
      button: 1,
      target: '_self',
    }),
    true,
  );
  assert.deepEqual(opened, [
    'https://example.com/a',
    'https://example.com/b',
    'https://example.com/c',
  ]);
});

test('same-tab preference applies to target requests but not explicit modifiers', () => {
  const opened: string[] = [];
  const navigated: string[] = [];
  const options = {
    target: '_blank',
    newTabBehavior: 'same-tab' as const,
    navigateCurrent: (url: string) => navigated.push(url),
  };
  assert.equal(
    openLinkInLunarTab(activation(), 'https://example.com/a', url => opened.push(url), options),
    true,
  );
  assert.deepEqual(navigated, ['https://example.com/a']);
  assert.equal(opened.length, 0);

  assert.equal(
    openLinkInLunarTab(
      activation({ metaKey: true }),
      'https://example.com/b',
      url => opened.push(url),
      options,
    ),
    true,
  );
  assert.deepEqual(opened, ['https://example.com/b']);
});

test('_top and _parent stay inside the current proxy tab', () => {
  const navigated: string[] = [];
  for (const target of ['_top', '_parent']) {
    assert.equal(
      openLinkInLunarTab(activation(), 'https://example.com/a', () => {}, {
        target,
        navigateCurrent: url => navigated.push(url),
      }),
      true,
    );
  }
  assert.deepEqual(navigated, ['https://example.com/a', 'https://example.com/a']);
});

test('prevented and non-http activations are ignored', () => {
  const prevented = activation({ defaultPrevented: true });
  assert.equal(
    openLinkInLunarTab(prevented, 'https://example.com/a', () => {}, { target: '_blank' }),
    false,
  );
  assert.equal(
    openLinkInLunarTab(activation(), 'mailto:someone@example.com', () => {}, { target: '_blank' }),
    false,
  );
});

test('window.open routes new contexts into Lunar tabs and keeps same-window targets native', () => {
  const opened: string[] = [];
  const native: unknown[] = [];
  const open = createLunarWindowOpenHandler(
    'https://example.com/page',
    url => {
      opened.push(url);
      return null;
    },
    (url, target) => {
      native.push([url, target]);
      return null;
    },
  );
  open('/popup');
  open('https://other.example/x', 'popup');
  open('/same');
  open('/same', '_self');
  open('', '_blank');
  assert.deepEqual(opened, [
    'https://example.com/popup',
    'https://other.example/x',
    'https://example.com/same',
    '/new',
  ]);
  assert.deepEqual(native, [['https://example.com/same', '_self']]);
});
