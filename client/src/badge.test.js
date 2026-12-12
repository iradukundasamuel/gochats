import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeText } from './badge.js';
test('hide zero counts', () => assert.equal(badgeText(0), ''));
test('show counts one through nine', () => { for (let n = 1; n <= 9; n++) assert.equal(badgeText(n), String(n)); });
test('cap counts above nine at 9+', () => { assert.equal(badgeText(10), '9+'); assert.equal(badgeText(103), '9+'); });
