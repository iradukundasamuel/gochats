const test = require('node:test');
const assert = require('node:assert/strict');
const makeActivity = require('../activity');

function setup(affectedRows = 1) {
    const calls = [], pushed = [];
    const db = { query: async (sql, params) => { calls.push({ sql, params }); return [{ affectedRows }]; } };
    return { calls, pushed, activity: makeActivity(db, (id, ev) => pushed.push([id, ev])) };
}

test('a new alert is saved and pushed live to the person who receives it', async () => {
    const { calls, pushed, activity } = setup();
    assert.equal(await activity.notify({ userId: 1, actorId: 2, type: 'like', postId: 9 }), true);
    assert.match(calls[0].sql, /INSERT IGNORE INTO activity/);
    assert.deepEqual(calls[0].params.slice(0, 6), [1, 2, 'like', 9, 0, 0]);
    assert.deepEqual(pushed, [[1, { type: 'notification' }]]);
});
test('no alert for your own actions or an unknown type', async () => {
    const { calls, activity } = setup();
    assert.equal(await activity.notify({ userId: 3, actorId: 3, type: 'like' }), false);
    assert.equal(await activity.notify({ userId: 1, actorId: 2, type: 'nope' }), false);
    assert.equal(calls.length, 0);
});
test('a repeated alert (already stored) is not pushed again', async () => {
    const { pushed, activity } = setup(0);
    assert.equal(await activity.notify({ userId: 1, actorId: 2, type: 'status_view', statusId: 4 }), false);
    assert.equal(pushed.length, 0);
});
test('comment alerts keep a short preview of the comment', async () => {
    const { calls, activity } = setup();
    await activity.notify({ userId: 1, actorId: 2, type: 'comment', postId: 9, commentId: 5, text: 'x'.repeat(300) });
    assert.equal(calls[0].params[6].length, 120);
});
test('undoing an action removes its alerts, including lists of ids', async () => {
    const { calls, activity } = setup();
    await activity.remove({ user_id: 1, actor_id: 2, type: ['follow', 'follow_back'] });
    assert.match(calls[0].sql, /user_id = \? AND actor_id = \? AND type IN \(\?\)/);
    assert.deepEqual(calls[0].params, [1, 2, ['follow', 'follow_back']]);
    await activity.remove({ bogus: 1 });
    assert.equal(calls.length, 1);
});
test('marking read only touches this person\'s alerts up to the newest one shown', async () => {
    const { calls, activity } = setup();
    await activity.markRead(7, '42');
    assert.match(calls[0].sql, /user_id = \? AND activity_id <= \?/);
    assert.deepEqual(calls[0].params, [7, 42]);
    await activity.markRead(7, undefined);
    await activity.markRead(7, -3);
    assert.equal(calls.length, 1);
});
