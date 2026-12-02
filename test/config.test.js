import test from 'node:test';
import assert from 'node:assert/strict';
import { serverUrl, sessionKey } from '../games/config.js';

const at = (href) => new URL(href);

test('a saved seat is keyed by game and by the server that issued it', () => {
  const real = serverUrl(at('http://localhost:8000/#games'));
  const evil = serverUrl(at('http://localhost:8000/?server=wss://evil.example/ws&game=avalon#games'));
  assert.equal(real, 'ws://localhost:8787/ws');
  assert.equal(evil, 'wss://evil.example/ws');
  assert.notEqual(sessionKey('avalon', real), sessionKey('avalon', evil));
  assert.notEqual(sessionKey('avalon', real), sessionKey('chess', real));
  assert.equal(sessionKey('avalon', real), sessionKey('avalon', serverUrl(at('http://localhost:8000/?game=avalon'))));
});

test('the server override only accepts ws:// or wss:// URLs', () => {
  assert.equal(serverUrl(at('https://williexia.github.io/?server=javascript:alert(1)')), null);
  assert.equal(serverUrl(at('https://williexia.github.io/')), null);
});
