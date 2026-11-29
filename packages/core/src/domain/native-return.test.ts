import assert from 'node:assert/strict'
import { test } from 'node:test'
import { APP_RETURN, nativeReturn, nativeSignInMode } from './native-return.ts'

test('native sign-in returns only to the app scheme or a loopback port', () => {
  assert.equal(nativeReturn(undefined), APP_RETURN)
  assert.equal(nativeReturn(''), APP_RETURN)
  assert.equal(nativeReturn(APP_RETURN), APP_RETURN)
  assert.equal(nativeReturn('http://127.0.0.1:53682/auth'), 'http://127.0.0.1:53682/auth')
  for (const bad of [
    'tinymuseums://auth', 'https://evil.example/auth', 'http://localhost:53682/auth', 'http://127.0.0.1:80/auth',
    'http://127.0.0.1:70000/auth', 'http://127.0.0.1:53682/auth?x=1', 'http://127.0.0.1:53682/other',
    'http://127.0.0.1.evil.example:53682/auth', 'http://[::1]:53682/auth', 'com.inspiratiq.tinymuseums://auth/../x',
  ]) assert.equal(nativeReturn(bad), null, bad)
})

test('native sign-in opens on sign-up only when the app asks for it', () => {
  assert.equal(nativeSignInMode('create'), 'create')
  for (const other of [undefined, null, '', 'sign-in', 'Create', 'create ']) assert.equal(nativeSignInMode(other), 'sign-in')
})
