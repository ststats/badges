import assert from 'node:assert/strict';
import test from 'node:test';
import { latestRaceSha, raceCacheSeconds } from '../src/rider-race.mjs';

test('최신 경기 커밋을 읽고, 모양이 틀리면 막는다', async () => {
    const sha = 'a'.repeat(40);
    assert.equal(await latestRaceSha('t', async () => ({ ok: true, json: async () => ({ object: { sha } }) })), sha);
    await assert.rejects(latestRaceSha('t', async () => ({ ok: true, json: async () => ({ object: { sha: 'x' } }) })));
    await assert.rejects(latestRaceSha('t', async () => ({ ok: false })));
});

test('정각 직후 30초는 기억하지 않고, 그 밖에는 다음 정각을 넘지 않게 최대 60초 기억한다', () => {
    const at = (m, sec) => Date.UTC(2026, 9, 30, 3, m, sec);
    assert.equal(raceCacheSeconds(at(10, 0)), 0);
    assert.equal(raceCacheSeconds(at(10, 29)), 0);
    assert.equal(raceCacheSeconds(at(10, 30)), 60);
    assert.equal(raceCacheSeconds(at(19, 59)), 1);
});
