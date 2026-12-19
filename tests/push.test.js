const test = require('node:test');
const assert = require('node:assert/strict');
const makePush = require('../push');
const makeActivity = require('../activity');

const ENV = { VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:a@b.co' };
const fakeWebpush = () => { const w = { sent: [], setVapidDetails: (...a) => { w.vapid = a; }, sendNotification: async (s, body, o) => { w.sent.push({ s, body: JSON.parse(body), o }); } }; return w; };
const SUB = { endpoint: 'https://push.example/abc', keys: { p256dh: 'k1', auth: 'k2' } };

test('without VAPID keys notifications stay off and nothing is sent', async () => {
    const w = fakeWebpush();
    const p = makePush({ query: async () => { throw new Error('no db'); } }, w, {});
    assert.equal(p.enabled, false);
    assert.equal(await p.sendTo(1, { title: 'x' }), 0);
    assert.equal(w.sent.length, 0);
});
test('subscribe stores a valid https subscription for this user only', async () => {
    const calls = []; const db = { query: async (sql, params) => { calls.push({ sql, params }); return [[]]; } };
    const p = makePush(db, fakeWebpush(), ENV);
    assert.equal(await p.subscribe(5, SUB), true);
    assert.match(calls[0].sql, /ON DUPLICATE KEY UPDATE user_id/);
    assert.equal(calls[0].params[1], 5);
    assert.equal(await p.subscribe(5, { endpoint: 'http://insecure', keys: SUB.keys }), false);
    assert.equal(await p.subscribe(5, { endpoint: SUB.endpoint }), false);
    assert.equal(calls.length, 1);
});
test('sendTo pushes to every device of the person and trims long text', async () => {
    const w = fakeWebpush();
    const db = { query: async () => [[{ endpoint_hash: 'h', endpoint: SUB.endpoint, p256dh: 'k1', auth: 'k2' }, { endpoint_hash: 'h2', endpoint: 'https://push.example/def', p256dh: 'k1', auth: 'k2' }]] };
    const p = makePush(db, w, ENV);
    assert.equal(await p.sendTo(1, { title: 'Amina', body: 'x'.repeat(500), url: '/app/chats/2', tag: 'chat-2' }), 2);
    assert.equal(w.sent[0].body.body.length, 140);
    assert.equal(w.sent[0].body.url, '/app/chats/2');
});
test('a device that removed permission (410) is forgotten', async () => {
    const calls = []; const w = fakeWebpush();
    w.sendNotification = async () => { throw Object.assign(new Error('gone'), { statusCode: 410 }); };
    const db = { query: async (sql, params) => { calls.push({ sql, params }); return /SELECT/.test(sql) ? [[{ endpoint_hash: 'h', endpoint: SUB.endpoint, p256dh: 'a', auth: 'b' }]] : [{}]; } };
    assert.equal(await makePush(db, w, ENV).sendTo(1, { title: 't' }), 0);
    assert.match(calls[1].sql, /DELETE FROM push_subscriptions WHERE endpoint_hash/);
});
test('a new alert also sends a phone notification with the person\'s name', async () => {
    const sent = [];
    const db = { query: async (sql) => (/SELECT firstname/.test(sql) ? [[{ firstname: 'Amina', lastname: 'Uwase' }]] : [{ affectedRows: 1 }]) };
    const a = makeActivity(db, () => {}, { sendTo: async (id, p) => sent.push([id, p]) });
    await a.notify({ userId: 1, actorId: 2, type: 'follow_back' });
    assert.equal(sent[0][0], 1);
    assert.equal(sent[0][1].body, 'Amina Uwase followed you back.');
    assert.equal(sent[0][1].url, '/app/people');
});
test('an alert that already existed sends no second phone notification', async () => {
    const sent = [];
    const a = makeActivity({ query: async () => [{ affectedRows: 0 }] }, () => {}, { sendTo: async (...x) => sent.push(x) });
    await a.notify({ userId: 1, actorId: 2, type: 'like', postId: 3 });
    assert.equal(sent.length, 0);
});
