const test = require('node:test');
const assert = require('node:assert/strict');
const { counts } = require('../notification-counts');
const { sitemapXml } = require('../sitemap');
test('counts add unread messages across conversations and keep posts/status separate', async () => {
    let call = 0;
    const db = { query: async (sql, params) => {
        assert.equal(params[0], 7);
        if (call++ === 0) { assert.match(sql, /read_at IS NULL/); assert.match(sql, /receiver_id = \?/); return [[{sender_id: 2, count: '8'}, {sender_id: 3, count: '4'}]]; }
        assert.deepEqual(params, [7, 7]);
        assert.match(sql, /user_id != \?/); assert.match(sql, /INTERVAL 24 HOUR/); assert.match(sql, /NOT EXISTS/);
        return [[{count: call === 2 ? '11' : '3'}]];
    }};
    assert.deepEqual(await counts(db, 7), {chats: 12, posts: 11, status: 3});
});
test('an account with no unread or unseen content has zero counts', async () => {
    let first = true;
    const db = {query: async () => { if (first) {first=false; return [[]];} return [[{count:0}]]; }};
    assert.deepEqual(await counts(db, 1), {chats:0, posts:0, status:0});
});
test('sitemap includes only the public root and install page at the configured origin', () => {
    const xml = sitemapXml('https://gochats.example/some-path');
    assert.match(xml, /<loc>https:\/\/gochats.example\/<\/loc>/);
    assert.match(xml, /<loc>https:\/\/gochats.example\/install<\/loc>/);
    assert.equal((xml.match(/<url>/g) || []).length, 2);
    assert.doesNotMatch(xml, /\/app|\/login|\/signup/);
});
test('sitemap fails safely without a real configured address', () => {
    assert.throws(() => sitemapXml(undefined));
    assert.throws(() => sitemapXml('file:///private'));
});
