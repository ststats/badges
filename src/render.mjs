// 뱃지 그림: satori(요소 → SVG) + resvg(SVG → PNG).
import fs from 'node:fs/promises';
import path from 'node:path';
import satori from 'satori';
import sharp from 'sharp';
import { Resvg } from '@resvg/resvg-js';
import { root } from './config.mjs';
import { eventsOn, isMultiDay, mmdd, weekBars, weekdayOf } from './lib.mjs';

// 글꼴은 스타유니브와 같은 IBM Plex Sans KR. 여기에 없는 글자(가나·일부 기호)는 Pretendard로 그린다.
let fontsPromise = null;
const loadFonts = () =>
    (fontsPromise ||= Promise.all(
        [
            ['IBM Plex Sans KR', 'IBMPlexSansKR-Regular', 400],
            ['IBM Plex Sans KR', 'IBMPlexSansKR-SemiBold', 600],
            ['IBM Plex Sans KR', 'IBMPlexSansKR-Bold', 700],
            ['Pretendard', 'Pretendard-Regular', 400],
            ['Pretendard', 'Pretendard-Bold', 700],
        ].map(async ([name, file, weight]) => ({
            name,
            data: await fs.readFile(path.join(root, 'fonts', `${file}.woff`)),
            weight,
            style: 'normal',
        }))
    ));

// 스타유니브 밝은 모드와 같은 색
const C = {
    bg: '#f2f5fa',
    card: '#ffffff',
    tint: '#e7edf6',
    ink: '#10192b',
    sub: '#556176',
    faint: '#7f8ca1',
    red: '#e5484d',
    blue: '#0b55e0',
    accent: '#1f6dfb',
};

// satori는 자식이 둘 이상인 div에 display:flex가 있어야 한다
const h = (type, style = {}, ...children) => {
    const kids = children.flat().filter(c => c !== null && c !== undefined && c !== false && c !== '');
    return {
        type,
        props: {
            style: type === 'div' && !style.display ? { display: 'flex', ...style } : style,
            children: kids.length === 1 ? kids[0] : kids,
        },
    };
};
const img = (src, w, hh, style = {}) => ({
    type: 'img',
    props: { src, width: w, height: hh, style: { width: w, height: hh, ...style } },
});

const svgUri = svg => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const ARROW = svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6h7M6.5 3l3 3-3 3"/></svg>`
);
const MOON = svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="${C.sub}"><path d="M13.5 10.2A6 6 0 0 1 5.8 2.5a6 6 0 1 0 7.7 7.7Z"/></svg>`
);

// 외부 그림은 받아서 data URI로 넣는다. 받은 원본은 주소별로 기억해 같은 그림을 두 번 받지 않는다.
// 못 받으면 null(그 자리를 빼고 그린다). 실패는 다음 요청에서 다시 시도한다.
function remember(cache, key, make) {
    if (!cache.has(key)) {
        const p = make().catch(() => null);
        cache.set(key, p);
        p.then(v => {
            if (!v) cache.delete(key);
        });
        if (cache.size > 200) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
}
const downloads = new Map();
const download = (url, timeoutMs = 6000) =>
    remember(downloads, url, async () => {
        const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
        return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    });
const dataUri = (type, buf) => `data:${type};base64,${buf.toString('base64')}`;

// 사진: 정사각형으로 잘라 줄인 PNG(움짤이면 첫 장면)
const thumbs = new Map();
const thumbOf = (key, buf, size) =>
    remember(
        thumbs,
        `${size}|${key}`,
        async () =>
            buf &&
            dataUri(
                'image/png',
                await sharp(buf, { animated: false }).rotate().resize(size, size, { fit: 'cover' }).png().toBuffer()
            )
    );
// 로고: 자르지 않고 흰 바탕 가운데에 여백을 두고 넣는다(투명 배경 로고)
const logoOf = (key, buf, size) =>
    remember(thumbs, `logo|${size}|${key}`, async () => {
        const pad = Math.round(size * 0.05);
        const inner = await sharp(buf, { animated: false })
            .resize(size - pad * 2, size - pad * 2, {
                fit: 'contain',
                background: { r: 255, g: 255, b: 255, alpha: 0 },
            })
            .png()
            .toBuffer();
        const png = await sharp(inner)
            .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 255, g: 255, b: 255, alpha: 0 } })
            .flatten({ background: '#ffffff' })
            .png()
            .toBuffer();
        return dataUri('image/png', png);
    });

// ----- 프로필 사진 -----
// SOOP 프로필 원본(.jpg 주소)은 1MB가 넘는 움짤 GIF라, 같은 사진의 작은 판(/m/, 100px webp)을 먼저 받는다.
const profileUrls = soopId => {
    const base = `https://profile.img.sooplive.com/LOGO/${soopId.slice(0, 2)}/${soopId}`;
    return [`${base}/m/${soopId}.webp`, `${base}/${soopId}.jpg`];
};
const profileBuf = async soopId => {
    for (const url of profileUrls(soopId)) {
        const buf = await download(url);
        if (buf) return buf;
    }
    return null;
};

// 뱃지 주인의 사진: SOOP 프로필(soopId) 또는 로고 주소(logo). 못 받으면 null
async function avatarOf({ soopId, logo }) {
    const buf = logo ? await download(logo) : await profileBuf(soopId);
    if (!buf) return null;
    return logo ? logoOf(logo, buf, 120) : thumbOf(`profile|${soopId}`, buf, 120);
}

// 이모지는 Twemoji 그림으로 그린다(글꼴에 없음)
const emojis = new Map();
async function loadAdditionalAsset(code, segment) {
    if (code !== 'emoji') return [];
    const cps = [...segment].map(c => c.codePointAt(0).toString(16));
    const key = (segment.includes('\u200d') ? cps : cps.filter(c => c !== 'fe0f')).join('-');
    return remember(emojis, key, async () => {
        const buf = await download(`https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/${key}.svg`, 4000);
        return buf && dataUri('image/svg+xml', buf);
    }).then(v => v || '');
}

const CARD_W = 780; // 안쪽 흰 카드 폭(그리는 기준)
const FRAME = 14; // 바깥 판 여백
const PNG_W = 900; // 내보내는 PNG 가로: 기준 폭으로 그린 뒤 비례 확대
// 옅은 판 위에 머리와 흰 카드. 판 모서리 바깥은 투명하다
const card = (head, ...children) =>
    h(
        'div',
        {
            flexDirection: 'column',
            padding: FRAME,
            borderRadius: 28,
            background: C.bg,
            fontFamily: 'IBM Plex Sans KR, Pretendard',
            color: C.ink,
        },
        head,
        h(
            'div',
            { width: CARD_W, flexDirection: 'column', background: C.card, borderRadius: 20, overflow: 'hidden' },
            ...children
        )
    );

// 사람 프로필은 동그랗게, 로고(square)는 둥근 네모로
const avatarImg = (avatar, size, square) => {
    const style = { borderRadius: square ? 14 : size, background: C.card };
    return avatar
        ? img(avatar, size, size, { ...style, objectFit: 'cover' })
        : h('div', { width: size, height: size, ...style });
};

// 머리: 사진 + 작은 제목 + 이름 + 오른쪽 기간 알약
const headOf = (avatar, { name, subtitle, range, square }) =>
    h(
        'div',
        { alignItems: 'center', gap: 14, padding: '8px 10px 18px' },
        avatarImg(avatar, 52, square),
        h(
            'div',
            { flex: 1, flexDirection: 'column', gap: 1 },
            h('div', { fontSize: 13, color: C.sub }, subtitle),
            h('div', { fontSize: 24, fontWeight: 700, lineHeight: 1.25 }, name)
        ),
        h('div', { fontSize: 14, fontWeight: 700, background: C.card, borderRadius: 99, padding: '9px 16px' }, range)
    );

// 스타유니브 일정 색(사이트 달력과 같은 이름). 글자는 진하게 섞어 읽기 좋게, 바탕은 아주 연하게.
const EVENT_COLORS = {
    red: '#ff2538',
    orange: '#ff8a00',
    yellow: '#ffd43b',
    green: '#16c75b',
    blue: '#1677ff',
    indigo: '#3346b5',
    purple: '#7c3aed',
    light_gray: '#a1a1aa',
};
const rgbOf = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => {
    const [x, y] = [rgbOf(a), rgbOf(b)];
    return (
        '#' +
        x
            .map((v, i) =>
                Math.round(v + (y[i] - v) * t)
                    .toString(16)
                    .padStart(2, '0')
            )
            .join('')
    );
};
const eventColor = name => {
    const base = EVENT_COLORS[name];
    return base && { bar: base, text: mix(base, C.ink, 0.35), bg: mix(base, '#ffffff', 0.88) };
};

// 카드 오른쪽 아래 버튼
const cornerButton = label =>
    h(
        'div',
        { justifyContent: 'flex-end', padding: '0 22px 20px' },
        h(
            'div',
            {
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                fontWeight: 700,
                borderRadius: 99,
                padding: '8px 14px 8px 16px',
                background: C.ink,
                color: '#fff',
            },
            label,
            img(ARROW, 12, 12)
        )
    );

const textBlock = (text, style) =>
    h('div', { display: 'block', wordBreak: 'keep-all', overflow: 'hidden', ...style }, text);

// 일정 한 줄: [고정 폭 시간] [누가(일정 색 글자)] 내용. 빈 시간은 대시로 표시한다.
// even이면 시간·누가도 내용과 같은 크기(오늘의 일정), 아니면 시간을 조금 작게(주간 일정).
const eventLine = (ev, even) => {
    const digit = /^\d/.test(ev.time);
    return h(
        'div',
        { alignItems: 'baseline', gap: 12 },
        h(
            'div',
            {
                width: 60,
                flexShrink: 0,
                fontSize: even ? 16 : digit ? 14 : 13,
                fontWeight: 700,
                color: digit ? C.sub : C.faint,
            },
            ev.time === '시간미정' ? '미정' : String(ev.time || '').trim() || '-'
        ),
        h(
            'div',
            { flex: 1, flexDirection: 'column', gap: 4 },
            h(
                'div',
                { alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8 },
                ev.who &&
                    h('div', { fontSize: 16, fontWeight: 700, color: eventColor(ev.color)?.text || C.sub }, ev.who),
                h('div', { fontSize: 16, fontWeight: 700, lineHeight: 1.4, wordBreak: 'keep-all' }, ev.text)
            ),
            ev.participants?.length > 0 &&
                h(
                    'div',
                    { fontSize: 13, color: C.sub, lineHeight: 1.4, wordBreak: 'keep-all' },
                    `참가: ${ev.participants.map(p => p.name).join(' · ')}`
                )
        )
    );
};

// 주간 일정
export async function renderSchedule({ name, soopId, days, today, footer }) {
    const avatar = await avatarOf({ soopId });
    const head = headOf(avatar, {
        name,
        subtitle: '이번 주 방송 일정',
        range: `${mmdd(days[0].date)} – ${mmdd(days[6].date)}`,
    });
    const rows = days.map(({ date, offAir, events }, i) => {
        const wd = weekdayOf(date);
        const isToday = date === today;
        // 날짜 사이 구분선. 오늘 줄은 배경으로 구분되므로 그 위아래에는 긋지 않는다.
        const divider = i > 0 && !isToday && days[i - 1].date !== today;
        const wdColor = isToday ? '#fff' : wd === '일' ? C.red : wd === '토' ? C.blue : C.sub;
        const dayBox = h(
            'div',
            {
                width: 52,
                height: 52,
                flexShrink: 0,
                borderRadius: 15,
                background: isToday ? C.accent : C.bg,
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: offAir && !isToday ? 0.55 : 1,
            },
            h('div', { fontSize: 13, fontWeight: 700, color: wdColor }, wd),
            h(
                'div',
                { fontSize: 18, fontWeight: 700, lineHeight: 1.1, color: isToday ? '#fff' : C.ink },
                String(Number(date.slice(8, 10)))
            )
        );
        const items = [
            offAir &&
                h(
                    'div',
                    {
                        alignSelf: 'flex-start',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 14,
                        fontWeight: 700,
                        color: C.sub,
                        background: isToday ? '#fff' : C.tint,
                        borderRadius: 99,
                        padding: '5px 12px 5px 10px',
                    },
                    img(MOON, 13, 13),
                    '휴방'
                ),
            ...events.map(ev => eventLine(ev)),
            !offAir && !events.length && h('div', { fontSize: 14, color: C.faint }, '일정 없음'),
        ].filter(Boolean);
        // 날짜 박스는 줄 맨 위에 두고, 내용이 한 줄이면 박스 높이 안에서 가운데에 온다.
        return h(
            'div',
            {
                alignItems: 'flex-start',
                gap: 16,
                padding: '12px',
                borderRadius: isToday ? 16 : 0,
                borderTop: `1px solid ${divider ? C.tint : 'transparent'}`,
                background: isToday ? C.tint : 'transparent',
            },
            dayBox,
            h('div', { flex: 1, minHeight: 52, flexDirection: 'column', justifyContent: 'center', gap: 6 }, items)
        );
    });
    return png(
        card(head, h('div', { flexDirection: 'column', padding: '8px 14px' }, rows), footer && cornerButton(footer))
    );
}

// 최근 공지: 머리(사진·이름·올린 때) + 분류·제목 + 글 전체를 SOOP 글 모양 그대로(문단 정렬·빈 줄·글자 크기·굵게, 사진은 자르지 않고 글에 적힌 폭으로)
const NOTICE_PNG_W = 1600; // 커뮤니티에 붙여도 글자가 또렷하게 다른 뱃지보다 크게 내보낸다
const NOTICE_MAX_BYTES = 4_000_000; // Vercel 응답 한도(4.5MB) 안쪽
const NOTICE_PAD = 26;
const NOTICE_PHOTO_W = CARD_W - NOTICE_PAD * 2;
const NOTICE_FONT = 16; // SOOP 글 기본 크기
const NOTICE_LINE = Math.round(NOTICE_FONT * 1.7);
const NOTICE_STICKER = 100; // OGQ 스티커
const NOTICE_EMOJI = 24; // 글자 사이에 쓰는 SOOP 기본 이모티콘(SOOP 글 화면과 같은 크기)
const noticeEmojiSize = run => (run.inline ? NOTICE_EMOJI : NOTICE_STICKER);
const noticeWhen = date => {
    const m = /^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(date);
    return m ? `${Number(m[1])}.${Number(m[2])} ${m[3]}` : '';
};
// 본문 사진: 내보내는 PNG 배율에 맞춰 줄인 JPEG와 그 비율·원래 폭(움짤이면 첫 장면). 못 받으면 null
const photos = new Map();
const noticePhoto = url =>
    remember(photos, url, async () => {
        const buf = await download(url, 8000);
        if (!buf) return null;
        const px = Math.round((NOTICE_PHOTO_W * NOTICE_PNG_W) / CARD_W);
        const image = sharp(buf, { animated: false });
        const { autoOrient } = await image.metadata();
        const { data, info } = await image
            .rotate()
            .resize({ width: px, withoutEnlargement: true })
            .flatten({ background: '#ffffff' })
            .jpeg({ quality: 86 })
            .toBuffer({ resolveWithObject: true });
        return { src: dataUri('image/jpeg', data), ratio: info.height / info.width, width: autoOrient.width };
    });
const noticeEmoji = run =>
    remember(photos, `emoji|${run.emoji}`, async () => {
        const buf = await download(run.emoji);
        if (!buf) return null;
        const size = Math.round((noticeEmojiSize(run) * NOTICE_PNG_W) / CARD_W);
        const out = await sharp(buf, { animated: false }).resize(size, size, { fit: 'contain', background: '#0000' });
        return dataUri('image/png', await out.png().toBuffer());
    });
export async function renderNotice({ soopId, name, post }) {
    const avatar = await avatarOf({ soopId });
    const head = headOf(avatar, {
        name,
        subtitle: '최근 공지',
        range: post ? noticeWhen(post.date) || '공지' : '공지 없음',
    });
    if (!post)
        return png(
            card(head, h('div', { padding: '26px 28px 30px', fontSize: 15, color: C.faint }, '아직 올린 글이 없어요')),
            { width: NOTICE_PNG_W }
        );
    const body = post.body ?? [];
    const pics = await Promise.all(body.map(b => b.photo && noticePhoto(b.photo)));
    const emojiPics = await Promise.all(body.map(b => Promise.all((b.runs ?? []).map(r => r.emoji && noticeEmoji(r)))));
    const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' };
    const blocks = body.map((b, i) => {
        if (b.video)
            return h(
                'div',
                {
                    width: NOTICE_PHOTO_W,
                    height: Math.round((NOTICE_PHOTO_W * 9) / 16),
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '6px 0',
                    borderRadius: 12,
                    background: C.ink,
                    color: '#fff',
                    fontSize: 16,
                    fontWeight: 700,
                },
                '▶ 영상은 공지에서 볼 수 있어요'
            );
        if (b.photo) {
            const pic = pics[i];
            if (!pic) return null;
            // 글에 폭이 없으면 원래 크기로(작은 그림을 늘리지 않는다)
            const w = Math.min(b.width || pic.width, NOTICE_PHOTO_W);
            return h(
                'div',
                { justifyContent: JUSTIFY[b.align] ?? 'center', margin: '6px 0' },
                img(pic.src, w, Math.round(w * pic.ratio))
            );
        }
        // 빈 문단은 빈 줄 한 줄
        if (!b.runs.length) return h('div', { height: NOTICE_LINE });
        return h(
            'div',
            {
                display: 'block',
                textAlign: b.align,
                fontSize: NOTICE_FONT,
                lineHeight: 1.7,
                color: C.ink,
                wordBreak: 'keep-all',
            },
            b.runs.map((r, j) => {
                if (r.emoji) {
                    const size = noticeEmojiSize(r);
                    return emojiPics[i][j] ? img(emojiPics[i][j], size, size, { verticalAlign: 'middle' }) : null;
                }
                return {
                    type: 'span',
                    props: {
                        style: {
                            ...(r.size && { fontSize: r.size }),
                            ...(r.bold && { fontWeight: 700 }),
                            ...(r.italic && { fontStyle: 'italic' }),
                            ...((r.underline || r.strike || r.link) && {
                                textDecoration: r.strike ? 'line-through' : 'underline',
                            }),
                            ...(r.link && { color: C.blue }),
                        },
                        children: r.text,
                    },
                };
            })
        );
    });
    const content = h(
        'div',
        { flexDirection: 'column', gap: 8, padding: `22px ${NOTICE_PAD}px 18px` },
        post.category && h('div', { fontSize: 13, fontWeight: 700, color: C.sub }, post.category),
        post.title && textBlock(post.title, { fontSize: 20, fontWeight: 700, lineHeight: 1.4 }),
        blocks.some(Boolean) &&
            h(
                'div',
                { flexDirection: 'column', marginTop: 10, paddingTop: 16, borderTop: `1px solid ${C.tint}` },
                blocks
            )
    );
    return png(card(head, content, cornerButton('공지 보기')), { width: NOTICE_PNG_W, maxBytes: NOTICE_MAX_BYTES });
}

// 오늘의 일정: 일정 목록 + 휴방 멤버(사진·이름, 없으면 '없음')
export async function renderToday({ name, soopId, logo, square, date, events, offAir = [] }) {
    const [avatar, ...offPhotos] = await Promise.all([
        avatarOf({ soopId, logo }),
        ...offAir.map(m => profileBuf(m.soopId).then(buf => thumbOf(`profile|${m.soopId}`, buf, 48))),
    ]);
    const head = headOf(avatar, {
        name,
        subtitle: '오늘의 일정',
        range: `${mmdd(date)} (${weekdayOf(date)})`,
        square,
    });
    const list = events.length
        ? events.map(ev => eventLine(ev, true))
        : [h('div', { fontSize: 15, color: C.faint }, '오늘 등록된 일정이 없습니다')];
    const offRow = h(
        'div',
        { alignItems: 'center', gap: 12, marginTop: 16, paddingTop: 14, borderTop: `1px solid ${C.tint}` },
        h(
            'div',
            {
                alignItems: 'center',
                gap: 6,
                flexShrink: 0,
                fontSize: 14,
                fontWeight: 700,
                color: C.sub,
                background: C.tint,
                borderRadius: 99,
                padding: '5px 12px 5px 10px',
            },
            img(MOON, 13, 13),
            '휴방'
        ),
        offAir.length
            ? h(
                  'div',
                  { flex: 1, flexWrap: 'wrap', gap: 8 },
                  offAir.map((m, i) =>
                      h(
                          'div',
                          { alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 700, color: C.ink },
                          offPhotos[i]
                              ? img(offPhotos[i], 24, 24, { borderRadius: 24 })
                              : h('div', { width: 24, height: 24, borderRadius: 24, background: C.tint }),
                          m.name
                      )
                  )
              )
            : h('div', { fontSize: 14, color: C.faint }, '없음')
    );
    // 모든 일정 뱃지에 같은 가로 폭을 사용한다
    return png(card(head, h('div', { flexDirection: 'column', gap: 10, padding: '20px 26px 22px' }, list, offRow)));
}

// 이번 달 달력(일요일부터). 칸마다 일정 칩: 색 막대 + 시간·누가 + 내용. 너무 많으면 +N.
// 여러 날 일정은 주마다 걸친 칸을 잇는 막대 하나로 그린다. 막대는 줄 번호(weekBars)마다 칸 위쪽 같은 높이에
// 놓이고, 칸에는 그 줄 높이만큼 빈 자리를 두어 하루짜리 칩이 막대 아래로 온다.
const CAL_MAX = 6;
// 칩 글자 크기·줄 높이·위아래 여백. 막대 높이는 내용이 한 줄인 칩과 같게 여기서 계산한다
const CHIP_META = 10;
const CHIP_TEXT = 12;
const CHIP_LH = 1.3;
const CHIP_PAD_Y = 4;
const CAL_BAR_H = CHIP_PAD_Y * 2 + (CHIP_META + CHIP_TEXT) * CHIP_LH;
const CAL_GAP = 4;
const CAL_ROW_PAD = 2;
const CAL_CELL_PAD = { top: 6, side: 4 };
const CAL_NUM_H = 24;
export async function renderCalendar({ name, soopId, logo, square, weeks, events, holidays = [], today }) {
    const avatar = await avatarOf({ soopId, logo });
    const month = weeks.flat().find(d => d.inMonth).date;
    const head = headOf(avatar, {
        name,
        subtitle: '이번 달 일정',
        range: `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`,
        square,
    });
    const off = new Set(holidays);
    const colW = (CARD_W - 28) / 7;
    const wdRow = h(
        'div',
        { padding: '12px 14px 4px' },
        ['일', '월', '화', '수', '목', '금', '토'].map((wd, i) =>
            h(
                'div',
                {
                    width: colW,
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    color: i === 0 ? C.red : i === 6 ? C.blue : C.sub,
                },
                wd
            )
        )
    );
    // bar면 막대: 내용을 한 줄로 자르고, 크기는 여백을 포함해 잰다(칸 안 칩과 같은 크기)
    const chip = (ev, bar) => {
        const color = eventColor(ev.color) || { bar: C.faint, text: C.sub, bg: C.tint };
        const time = ev.time === '시간미정' ? '미정' : String(ev.time || '').trim() || '-';
        const label = ev.subjectLabel || ev.who;
        // 색 막대는 칩 안에 따로 세운다(둥근 칩에 왼쪽 테두리를 주면 막대가 휘어 보인다)
        return h(
            'div',
            {
                gap: 5,
                borderRadius: 7,
                background: color.bg,
                padding: `${CHIP_PAD_Y}px 6px ${CHIP_PAD_Y}px 4px`,
                flexShrink: 0,
                ...(bar && { boxSizing: 'border-box', height: CAL_BAR_H, overflow: 'hidden', ...bar }),
            },
            h('div', { width: 3, borderRadius: 3, background: color.bar, flexShrink: 0 }),
            h(
                'div',
                { flex: 1, flexDirection: 'column', overflow: 'hidden' },
                h(
                    'div',
                    { alignItems: 'baseline', gap: 3 },
                    textBlock(time, {
                        width: 30,
                        flexShrink: 0,
                        fontSize: CHIP_META,
                        fontWeight: 700,
                        color: color.text,
                        lineHeight: CHIP_LH,
                    }),
                    label &&
                        textBlock(label, {
                            flex: 1,
                            fontSize: CHIP_META,
                            fontWeight: 700,
                            color: color.text,
                            lineHeight: CHIP_LH,
                            whiteSpace: 'nowrap',
                        })
                ),
                ev.text &&
                    textBlock(ev.text, {
                        fontSize: CHIP_TEXT,
                        fontWeight: 700,
                        color: C.ink,
                        lineHeight: CHIP_LH,
                        lineClamp: bar ? 1 : 2,
                    })
            )
        );
    };
    const cell = ({ date, inMonth }, i, bars) => {
        const isToday = date === today;
        const covering = bars.filter(b => b.start <= i && i < b.start + b.span);
        const shownBars = covering.filter(b => b.lane < CAL_MAX);
        const lanes = shownBars.length ? Math.max(...shownBars.map(b => b.lane)) + 1 : 0;
        const singles = inMonth ? eventsOn(events, date).filter(ev => !isMultiDay(ev)) : [];
        const shown = singles.slice(0, CAL_MAX - lanes);
        const more = singles.length - shown.length + covering.length - shownBars.length;
        const numColor = !inMonth ? C.faint : i === 0 || off.has(date) ? C.red : i === 6 ? C.blue : C.ink;
        return h(
            'div',
            {
                width: colW,
                minHeight: 92,
                flexDirection: 'column',
                gap: CAL_GAP,
                padding: `${CAL_CELL_PAD.top}px ${CAL_CELL_PAD.side}px 8px`,
                borderRadius: 12,
                background: isToday ? C.bg : 'transparent',
            },
            h(
                'div',
                {
                    alignSelf: 'flex-start',
                    justifyContent: 'center',
                    minWidth: CAL_NUM_H,
                    height: CAL_NUM_H,
                    alignItems: 'center',
                    borderRadius: 99,
                    fontSize: 13,
                    fontWeight: 700,
                    color: isToday ? '#fff' : numColor,
                    background: isToday ? C.accent : 'transparent',
                },
                String(Number(date.slice(8, 10)))
            ),
            Array.from({ length: lanes }, () => h('div', { height: CAL_BAR_H, flexShrink: 0 })),
            shown.map(ev => chip(ev)),
            more > 0 && h('div', { fontSize: 12, fontWeight: 700, color: C.sub, paddingLeft: 4 }, `+${more}`)
        );
    };
    const barTop = CAL_ROW_PAD + CAL_CELL_PAD.top + CAL_NUM_H + CAL_GAP;
    const week = (days, wi) => {
        const bars = weekBars(days, events);
        return h(
            'div',
            { position: 'relative', borderTop: wi ? `1px solid ${C.tint}` : 'none', padding: `${CAL_ROW_PAD}px 0` },
            days.map((d, i) => cell(d, i, bars)),
            bars
                .filter(b => b.lane < CAL_MAX)
                .map(b =>
                    chip(b.ev, {
                        position: 'absolute',
                        top: barTop + b.lane * (CAL_BAR_H + CAL_GAP),
                        left: b.start * colW + CAL_CELL_PAD.side,
                        width: b.span * colW - CAL_CELL_PAD.side * 2,
                    })
                )
        );
    };
    const grid = h('div', { flexDirection: 'column', padding: '0 14px 14px' }, weeks.map(week));
    return png(card(head, wdRow, grid));
}

// maxBytes를 넘으면(사진이 많은 공지) 들어갈 때까지 줄이고, 기본 폭에서도 넘으면 색 수를 줄인다
async function png(tree, { width = PNG_W, maxBytes = Infinity } = {}) {
    const svg = await satori(tree, { width: CARD_W + FRAME * 2, fonts: await loadFonts(), loadAdditionalAsset });
    const draw = value =>
        new Resvg(svg, { fitTo: { mode: 'width', value }, font: { loadSystemFonts: false } }).render().asPng();
    let out = draw(width);
    while (out.length > maxBytes && width > PNG_W) {
        width = Math.max(PNG_W, Math.floor(width * Math.min(0.9, Math.sqrt(maxBytes / out.length))));
        out = draw(width);
    }
    return out.length > maxBytes ? sharp(out).png({ palette: true }).toBuffer() : out;
}
