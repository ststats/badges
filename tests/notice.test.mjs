import test from 'node:test';
import assert from 'node:assert/strict';
import { fixedNotice, latestNotice, noticeOf, stationPostUrl } from '../src/notice.mjs';
import { renderNotice } from '../src/render.mjs';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test('최근 공지: 주인 글 중 가장 최근 하나, 본문은 SOOP 글 모양 그대로', () => {
    const board = {
        contents: [
            { titleNo: 7, userId: 'fan', regDate: '2026-12-20 10:00:00', titleName: '팬 글' },
            {
                titleNo: 5,
                userId: 'jujuing',
                userNick: '쥬쥬쥬세요',
                regDate: '2026-12-19 21:05:11',
                titleName: ' 오늘 방송 ',
                content: { textContent: '\n안녕하세요 여러분<br />8시에 켭니다 ' },
                display: { bbsName: '공지사항' },
                count: { readCnt: 99, likeCnt: 3 },
                photos: [{ url: 'https://stimg.sooplive.com/a.jpg' }],
            },
        ],
        noticeData: [{ titleNo: 2, userId: 'jujuing', regDate: '2026-11-01 10:00:00' }],
    };
    assert.deepEqual(noticeOf(board, 'jujuing'), {
        name: '쥬쥬쥬세요',
        post: {
            titleNo: 5,
            title: '오늘 방송',
            date: '2026-12-19 21:05:11',
            category: '공지사항',
            body: [
                { align: 'left', runs: [{ text: '안녕하세요 여러분' }] },
                { align: 'left', runs: [{ text: '8시에 켭니다' }] },
                { photo: 'https://stimg.sooplive.com/a.jpg', align: 'center' },
            ],
        },
    });
    assert.deepEqual(noticeOf({ contents: [{ titleNo: 7, userId: 'fan' }] }, 'jujuing'), { name: null, post: null });
    // 본문 HTML은 SOOP 모양 그대로: 문단 정렬·빈 줄·글자 크기·굵게, 사진은 글에 나온 자리에 적힌 폭으로
    const html = {
        contents: [
            {
                titleNo: 9,
                userId: 'jujuing',
                content: {
                    textContent: '안녕!!내일 봐요',
                    content:
                        '<figure style="margin-left: auto; margin-right: auto; width: 477px;"><img src="//stimg.sooplive.com/b.jpg?x=1&amp;y=2"></figure>' +
                        '<p data-align="center" style="text-align: center;"></p>' +
                        '<p data-align="center" style="text-align: center;">안녕!!</p>' +
                        '<p>내일&nbsp;<span style="font-size: 18px"><b>꼭</b> 봐요</span><br>&lt;진짜&gt; &amp; ' +
                        '<a href="x" data-emoji="true"><img src="https://ogq.example/e.webp" data-emoji="true"></a>' +
                        '<img src="https://res.example/230.webp" class="emtn" data-emoji="true">' +
                        '<img src="https://static.file.sooplive.com/signature_emoticon/a/b.png"></p>' +
                        '<p></p><div><iframe src="//vod"></iframe></div>',
                },
                photos: [{ url: 'https://stimg.sooplive.com/b.jpg' }],
            },
        ],
    };
    assert.deepEqual(noticeOf(html, 'jujuing').post.body, [
        { photo: 'https://stimg.sooplive.com/b.jpg?x=1&y=2', width: 477, align: 'center' },
        { align: 'center', runs: [] },
        { align: 'center', runs: [{ text: '안녕!!' }] },
        {
            align: 'left',
            runs: [{ text: '내일 ' }, { text: '꼭', size: 18, bold: true }, { text: ' 봐요', size: 18 }],
        },
        {
            align: 'left',
            runs: [
                { text: '<진짜> & ' },
                { emoji: 'https://ogq.example/e.webp' },
                { emoji: 'https://res.example/230.webp', inline: true },
                { emoji: 'https://static.file.sooplive.com/signature_emoticon/a/b.png', inline: true },
            ],
        },
        { align: 'left', runs: [] },
        { video: true },
    ]);
    assert.equal(stationPostUrl('jujuing', 5), 'https://www.sooplive.co.kr/station/jujuing/post/5');
});

test('최근 공지는 저장된 쿠키로 즐겨찾기 전용 글까지 읽고, 쿠키가 거절되면 공개 글로, 잘못된 ID는 404', async () => {
    const seen = [];
    const fetcher = cookieOk => async (url, init) => {
        seen.push(init.headers.Cookie);
        if (init.headers.Cookie && !cookieOk) return new Response('', { status: 401 });
        const userId = /channel\/(\w+)\//.exec(url)[1];
        return new Response(JSON.stringify({ contents: [{ titleNo: 1, userId, regDate: '' }] }));
    };
    const { post } = await latestNotice('notice_test', fetcher(true), async () => 'k=v');
    assert.equal(post.titleNo, 1);
    assert.deepEqual(seen, ['k=v']);
    seen.length = 0;
    // 쿠키가 거절되면(.com·.co.kr 둘 다) 쿠키 없이
    assert.equal((await latestNotice('notice_test2', fetcher(false), async () => 'k=v')).post.titleNo, 1);
    assert.deepEqual(seen, ['k=v', 'k=v', undefined]);
    seen.length = 0;
    await latestNotice('notice_test3', fetcher(true), async () => '');
    assert.deepEqual(seen, [undefined]);
    assert.throws(() => latestNotice('../x'), { status: 404 });
});

test('고정 공지: 글 번호로 그 글만, 남의 글·없는 글·잘못된 번호는 404', async () => {
    const seen = [];
    const fetcher = async (url, init) => {
        seen.push([String(url), init.headers.Cookie]);
        const no = Number(/post\/(\d+)$/.exec(url)[1]);
        if (no === 404) return new Response('{"code":"CHA0005"}', { status: 404 });
        const userId = no === 7 ? 'fan' : 'fixed_test';
        return new Response(
            JSON.stringify({
                titleNo: no,
                userId,
                userNick: '주인',
                titleName: '고정 글',
                content: { content: '<p>안녕</p>' },
            })
        );
    };
    const { name, post } = await fixedNotice('fixed_test', '5', fetcher, async () => 'k=v');
    assert.equal(name, '주인');
    assert.deepEqual(post.body, [{ align: 'left', runs: [{ text: '안녕' }] }]);
    assert.deepEqual(seen, [['https://api-channel.sooplive.com/v1.1/channel/fixed_test/post/5', 'k=v']]);
    await assert.rejects(
        fixedNotice('fixed_test', '7', fetcher, async () => ''),
        { status: 404 }
    );
    await assert.rejects(
        fixedNotice('fixed_test', '404', fetcher, async () => ''),
        { status: 404 }
    );
    assert.throws(() => fixedNotice('fixed_test', '5a', fetcher), { status: 404 });
});

test('최근 공지 뱃지를 PNG로 그린다(글이 없거나 사진을 못 받아도)', async () => {
    const soopId = 'no-such-user-for-test';
    const post = {
        titleNo: 1,
        title: '오늘 방송 공지',
        date: '2026-12-19 21:05:11',
        category: '공지사항',
        body: [
            ...Array.from({ length: 10 }, () => ({ align: 'center', runs: [{ text: '첫 줄' }] })),
            { align: 'left', runs: [] },
            { photo: 'http://127.0.0.1:9/none.jpg', width: 300, align: 'center' },
            { video: true },
            {
                align: 'left',
                runs: [
                    { text: '아주 긴 줄 '.repeat(40), size: 20, bold: true },
                    { emoji: 'http://127.0.0.1:9/e.webp' },
                ],
            },
        ],
    };
    assert.deepEqual((await renderNotice({ soopId, name: '멤버A', post })).subarray(0, 4), PNG);
    assert.deepEqual((await renderNotice({ soopId, name: '멤버A', post: null })).subarray(0, 4), PNG);
});
