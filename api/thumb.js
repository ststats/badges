// 공지 사진 작은 그림: /thumb/NORMAL_BBS/<…>/<번호>.png → 240×240 WebP
// 스타유니브 공지 카드(84px)가 쓴다. SOOP은 줄인 그림을 주지 않고 원본은 한 장에 5MB까지 간다.
// SOOP 게시판 사진 주소만 받는다. 같은 주소의 사진은 바뀌지 않으므로 CDN이 계속 쓴다.
import sharp from 'sharp';
import { query } from '../src/http.mjs';

const SIZE = 240;
const MAX_BYTES = 30 * 1024 * 1024;
const PHOTO = /^NORMAL_BBS\/\d+\/\d+\/\d+\.(?:png|jpe?g|webp|gif)$/i;

export default async function handler(req, res) {
    const path = query(req).get('p') || '';
    try {
        if (!PHOTO.test(path)) throw Object.assign(new Error('없는 사진입니다'), { status: 404 });
        const photo = await fetch(`https://stimg.sooplive.com/${path}`, {
            redirect: 'error',
            signal: AbortSignal.timeout(10_000),
        });
        if (!photo.ok) throw Object.assign(new Error('없는 사진입니다'), { status: 404 });
        if (Number(photo.headers.get('content-length')) > MAX_BYTES)
            throw Object.assign(new Error('사진이 너무 큽니다'), { status: 413 });
        const out = await sharp(Buffer.from(await photo.arrayBuffer()), { animated: false })
            .rotate()
            .resize(SIZE, SIZE, { fit: 'cover' })
            .webp({ quality: 80 })
            .toBuffer();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.end(out);
    } catch (e) {
        if (!e.status) console.error(e);
        res.statusCode = e.status || 502;
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(e.status ? e.message : '사진을 줄이지 못했습니다');
    }
}
