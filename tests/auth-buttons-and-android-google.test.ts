import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAndroidAuthReturnUrl } from '../src/lib/socialAuthClient';

test('EmailVerification keeps Send email code clickable and validates missing fields inline', () => {
  const source = readFileSync('src/components/auth/EmailVerification.tsx', 'utf8');
  assert.doesNotMatch(source, /disabled=\{busy \|\| cooldown > 0 \|\| !email\.trim\(\) \|\| !phone\.trim\(\)\}/);
  assert.match(source, /Enter your email address first\./);
  assert.match(source, /Enter your phone number first\./);
});

test('NanivioAuthScreen uses noValidate on all forms, removes name@domain.com leaks, and shows /auth/callback directly', () => {
  const source = readFileSync('src/components/auth/NanivioAuthScreen.tsx', 'utf8');
  const formTags = source.match(/<form\b[^>]*>/g) || [];
  assert.ok(formTags.length >= 6, `Expected at least 6 auth forms, found ${formTags.length}`);
  for (const tag of formTags) {
    assert.match(tag, /\bnoValidate\b/, `Form missing noValidate: ${tag}`);
  }
  assert.doesNotMatch(source, /identifierSubLabel/);
  assert.doesNotMatch(source, /name@domain|@example\.com/);
  assert.match(source, /window\.location\.pathname !== '\/auth\/callback'/);
  assert.match(source, /visibilitychange/);
});

test('i18n auth translations do not leak name@domain.com or example.com placeholders', () => {
  for (const file of [
    'src/i18n/translations/european.ts',
    'src/i18n/translations/africanAndMidEast.ts',
    'src/i18n/translations/asian.ts',
  ]) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /name@domain|@domain\.|@example\./, `Provider/example leak found in ${file}`);
  }
});

test('buildAndroidAuthReturnUrl constructs nanivio://auth/callback deep links', () => {
  assert.equal(buildAndroidAuthReturnUrl('abc123', null), 'nanivio://auth/callback?code=abc123');
  assert.equal(buildAndroidAuthReturnUrl(null, 'access_denied'), 'nanivio://auth/callback?error=access_denied');
  assert.equal(buildAndroidAuthReturnUrl(null, null), 'nanivio://auth/callback');
});
