#!/usr/bin/env node
// scripts/build-manifest.mjs —— 扫描 photos/ 生成 data/gallery.json
// 规则：
//   1. photos/<分类>/<文件>.jpg 里的文件夹名 = 分类名（photos 根目录下的文件归为「未分类」）
//   2. photos/meta.json 可按文件名覆盖标题、分类、标签
//   3. 只读取图片头部的宽高，不解码像素，纯 Node 无依赖

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PHOTOS_DIR = path.join(ROOT, 'photos');
const META_FILE = path.join(PHOTOS_DIR, 'meta.json');
const OUT_FILE = path.join(ROOT, 'data', 'gallery.json');

const EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']);
const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function readSize(file) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch (e) {
    return { width: 0, height: 0 };
  }

  // PNG: IHDR 宽高在 16/20 字节（大端）
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF: 逻辑屏宽高在 6/8 字节（小端）
  if (buf.length > 10 && buf.slice(0, 3).toString('latin1') === 'GIF') {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // BMP: 宽高在 18/22 字节（小端）
  if (buf.length > 26 && buf.slice(0, 2).toString('latin1') === 'BM') {
    return { width: Math.abs(buf.readInt32LE(18)), height: Math.abs(buf.readInt32LE(22)) };
  }
  // WEBP
  if (buf.length > 30 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') {
    const chunk = buf.slice(12, 16).toString('latin1');
    if (chunk === 'VP8 ') {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === 'VP8L') {
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') {
      return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
    }
  }
  // JPEG: 找 SOFn 段
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = buf.readUInt16BE(i + 2);
      if (SOF_MARKERS.has(marker)) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  }
  return { width: 0, height: 0 };
}

function walk(dir, base = '') {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = base ? base + '/' + entry.name : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(abs, rel));
    } else if (EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push({ rel, abs });
    }
  }
  return out;
}

function loadMeta() {
  if (!fs.existsSync(META_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
  } catch (e) {
    console.error('photos/meta.json 解析失败，已忽略：', e.message);
    return {};
  }
}

function cleanTitle(name) {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/^[0-9]+[._-]?/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

const files = walk(PHOTOS_DIR);
const meta = loadMeta();
const items = [];

for (const f of files) {
  const base = path.basename(f.rel);
  const folder = f.rel.includes('/') ? f.rel.split('/')[0] : '';
  const m = meta[f.rel] || meta[base] || {};
  const stat = fs.statSync(f.abs);
  const size = readSize(f.abs);
  const hash = crypto.createHash('sha1').update(fs.readFileSync(f.abs)).digest('hex').slice(0, 8);
  items.push({
    src: './photos/' + f.rel.split('/').map(encodeURIComponent).join('/'),
    title: m.title || cleanTitle(base),
    category: m.category || folder || '未分类',
    tags: Array.isArray(m.tags) ? m.tags : [],
    width: size.width,
    height: size.height,
    bytes: stat.size,
    v: hash,
  });
}

// 分类在前、标题在后排序
items.sort((a, b) => {
  if (a.category !== b.category) return a.category.localeCompare(b.category, 'zh-Hans-CN');
  return a.title.localeCompare(b.title, 'zh-Hans-CN', { numeric: true });
});

const cats = new Map();
for (const it of items) {
  cats.set(it.category, (cats.get(it.category) || 0) + 1);
}
const categories = [...cats.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

const out = {
  generatedAt: new Date().toISOString(),
  count: items.length,
  categories,
  items,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2) + '\n');
console.log('清单已生成：' + items.length + ' 张照片 / ' + categories.length + ' 个分类 → ' + path.relative(ROOT, OUT_FILE));