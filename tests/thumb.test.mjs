import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import handler from '../api/thumb.js';

const call = async p => {
    const res = { headers: {}, setHeader: (k, v) => (res.headers[k] = v), end: body => (res.body = body) };
    await handler({ url: `/api/thumb?p=${encodeURIComponent(p)}` }, res);
    return res;
};

test('공지 사진 작은 그림: SOOP 게시판 사진만 240px WebP로 줄인다', async t => {
    const asked = [];
    const png = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#08f' } })
        .png()
        .toBuffer();
    t.mock.method(globalThis, 'fetch', async url => {
        asked.push(url);
        return new Response(png, { headers: { 'content-length': String(png.length) } });
    });
    const ok = await call('NORMAL_BBS/8/29694708/46751798543418074.png');
    assert.equal(ok.statusCode, 200);
    assert.match(ok.headers['Cache-Control'], /immutable/);
    const meta = await sharp(ok.body).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 240, 240]);

    for (const bad of ['', 'LOGO/a/b.png', '../x.png', 'NORMAL_BBS/1/2/3.png?u=http://a', '//evil.example/a.png'])
        assert.equal((await call(bad)).statusCode, 404);
    assert.deepEqual(asked, ['https://stimg.sooplive.com/NORMAL_BBS/8/29694708/46751798543418074.png']);
});
