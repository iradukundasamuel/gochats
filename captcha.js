// "I am not a robot" picture code, made by the server itself (no outside service needed).
// A 6-digit code is drawn as a distorted PNG picture. The answer is never sent to the browser:
// the signed token only lets the server check the typed answer later. Each picture can be tried once.
const crypto = require("crypto");
const zlib = require("zlib");

const TTL_MS = 5 * 60 * 1000;   // a picture is valid for 5 minutes
const MIN_MS = 1500;            // nobody types an answer faster than this
const W = 240, H = 80;
const secret = () => process.env.SESSION_SECRET || "change-me-in-env";
const used = new Map();         // picture id -> expiry (each picture is used once)

/* ---------- signed token ---------- */
const sign = (id, iat, exp, answer) =>
    crypto.createHmac("sha256", secret()).update(`${id}.${iat}.${exp}.${answer}`).digest("base64url");

function makeToken(answer, iat = Date.now()) {
    const id = crypto.randomBytes(8).toString("hex");
    const exp = iat + TTL_MS;
    return `${id}.${iat}.${exp}.${sign(id, iat, exp, answer)}`;
}

function checkPictureCode(token, answer) {
    const parts = String(token || "").split(".");
    const code = String(answer || "").replace(/\s/g, "");
    if (parts.length !== 4 || !/^\d{6}$/.test(code)) return false;
    const [id, iat, exp, sig] = parts;
    const now = Date.now();
    if (!(Number(exp) > now) || now - Number(iat) < MIN_MS) return false;
    if (used.has(id)) return false;
    used.set(id, Number(exp));              // one try per picture, right or wrong
    for (const [k, e] of used) if (e < now) used.delete(k);
    const good = Buffer.from(sign(id, iat, exp, code));
    const given = Buffer.from(sig);
    return good.length === given.length && crypto.timingSafeEqual(good, given);
}

/* ---------- drawing (pure JavaScript, no libraries) ---------- */
// Digits 2-9 as little pen strokes: M = move, L = line, Q = curve
const GLYPHS = {
    2: "M1 4 Q1 0 5 0 Q9 0 9 4 Q9 7 5 10 L1 16 L9 16",
    3: "M1 2 Q5 -1 8 2 Q9 5 4 7.5 M4 7.5 Q10 9 9 12.5 Q6 17 1 15",
    4: "M7 16 L7 0 L1 11 L10 11",
    5: "M9 0 L2 0 L1 7 Q6 5 9 8 Q10 13 6 15.5 Q3 16.5 1 14.5",
    6: "M8 1 Q2 2 1.5 9 Q1 16 5.5 16 Q10 15.5 9.5 11 Q9 7.5 5 7.5 Q2 7.5 1.5 9",
    7: "M1 0 L9.5 0 L4 16",
    8: "M5 7.5 Q1 6 1.5 3.5 Q2.5 0 5 0 Q8 0 8.5 3.5 Q9 6 5 7.5 Q0.5 9 1 12.5 Q1.5 16 5 16 Q9 16 9.5 12.5 Q9.5 9 5 7.5",
    9: "M9 7 Q8.5 0 5 0 Q1 0.5 1 4.5 Q1 8.5 5 8.5 Q9 8.5 9 7 Q9 12 6 15 Q4 16.5 2 15.5"
};

function strokes(d) {
    const t = d.match(/[MLQ]|-?\d+(?:\.\d+)?/g);
    const out = [];
    let cur = [], last = [0, 0], i = 0;
    while (i < t.length) {
        const c = t[i++];
        if (c === "M") { if (cur.length) out.push(cur); cur = []; last = [+t[i++], +t[i++]]; cur.push(last); }
        else if (c === "L") { last = [+t[i++], +t[i++]]; cur.push(last); }
        else if (c === "Q") {
            const cx = +t[i++], cy = +t[i++], x = +t[i++], y = +t[i++];
            for (let k = 1; k <= 10; k++) {
                const u = k / 10, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, e = u * u;
                cur.push([a * last[0] + b * cx + e * x, a * last[1] + b * cy + e * y]);
            }
            last = [x, y];
        }
    }
    if (cur.length) out.push(cur);
    return out;
}

const rand = (a, b) => a + Math.random() * (b - a);
const COLORS = [[28, 58, 140], [160, 36, 60], [18, 105, 68], [108, 48, 150], [175, 88, 18], [20, 90, 110]];
const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)];

function renderPng(answer) {
    const px = Buffer.alloc(W * H * 3);
    for (let i = 0; i < W * H; i++) { const n = Math.floor(rand(0, 9)); px[i * 3] = 236 + n; px[i * 3 + 1] = 240 + (n >> 1); px[i * 3 + 2] = 248 - (n >> 1); }
    const dot = (x, y, r, col) => {
        for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(H - 1, Math.ceil(y + r)); yy++)
            for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(W - 1, Math.ceil(x + r)); xx++)
                if ((xx - x) ** 2 + (yy - y) ** 2 <= r * r) { const o = (yy * W + xx) * 3; px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; }
    };
    const line = (pts, width, col) => {
        for (let k = 1; k < pts.length; k++) {
            const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
            const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
            for (let s = 0; s <= steps; s++) dot(x0 + (x1 - x0) * s / steps, y0 + (y1 - y0) * s / steps, width / 2, col);
        }
    };
    const wave = (col, width) => {            // a wavy line across the picture
        const y0 = rand(12, 68), amp = rand(4, 13), ph = rand(0, 6.3), fr = rand(0.04, 0.09), pts = [];
        for (let x = 0; x <= W; x += 3) pts.push([x, y0 + Math.sin(x * fr + ph) * amp]);
        line(pts, width, col);
    };
    for (let i = 0; i < 3; i++) wave([rand(150, 205), rand(150, 205), rand(150, 205)], rand(1.6, 2.6));

    const slot = W / answer.length;
    [...answer].forEach((ch, i) => {
        const s = rand(2.5, 3.0), rot = rand(-0.34, 0.34), shear = rand(-0.22, 0.22), warp = rand(0.1, 0.5), ph = rand(0, 6.3);
        const ox = slot * i + slot / 2 + rand(-3, 3), oy = H / 2 + rand(-4, 4), col = pick();
        for (const st of strokes(GLYPHS[ch])) {
            const pts = st.map(([x, y]) => {
                let gx = x - 5, gy = y - 8;
                gx += shear * gy + warp * Math.sin(gy * 0.6 + ph);
                return [ox + (gx * Math.cos(rot) - gy * Math.sin(rot)) * s, oy + (gx * Math.sin(rot) + gy * Math.cos(rot)) * s];
            });
            line(pts, rand(2.2, 2.9), col);
        }
    });
    for (let i = 0; i < 2; i++) wave([rand(90, 150), rand(90, 150), rand(90, 150)], rand(1.2, 1.9));   // lines over the digits
    for (let i = 0; i < 90; i++) { const c = rand(110, 190); dot(rand(0, W), rand(0, H), rand(0.5, 1.3), [c, c, c + 20]); }
    return png(px);
}

const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
}
function png(rgb) {
    const raw = Buffer.alloc((W * 3 + 1) * H);
    for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3); }
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// A new picture: the browser gets { token, image }. `answer` is for the server and tests only.
function issue() {
    let answer = "";
    for (let i = 0; i < 6; i++) answer += "23456789"[crypto.randomInt(0, 8)];
    return { answer, token: makeToken(answer), image: "data:image/png;base64," + renderPng(answer).toString("base64") };
}

module.exports = { issue, makeToken, checkPictureCode, renderPng };
