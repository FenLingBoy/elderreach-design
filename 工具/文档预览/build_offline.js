#!/usr/bin/env node
/**
 * 生成离线单文件版大纲： 大纲-离线版.html
 * 把全部文档内容 + 样式 + 脚本塞进一个 HTML，双击就能看，不需要 Node。
 * 用法： node 工具/文档预览/build_offline.js
 */
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', '..');
const PUBLIC = path.join(HERE, 'public');
const DOCS = path.join(ROOT, '策划书');

const { listDocs, scanProgress, projectStats } = require('./server.js');

const docs = listDocs();
const manifest = {
  version: (() => { try { return fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim().split(/\s+/)[0] || '0.1'; } catch (e) { return '0.1'; } })(),
  docs,
  stages: scanProgress(),
  stats: projectStats()
};

const contents = {};
for (const d of docs) {
  const full = path.join(DOCS, d.file);
  try { contents[d.file] = fs.readFileSync(full, 'utf8'); } catch (e) { contents[d.file] = ''; }
}

const payload = JSON.stringify({ manifest, contents }).replace(/</g, '\\u003c');
const css = fs.readFileSync(path.join(PUBLIC, 'style.css'), 'utf8');
const md = fs.readFileSync(path.join(PUBLIC, 'markdown-lite.js'), 'utf8');
const app = fs.readFileSync(path.join(PUBLIC, 'app.js'), 'utf8');
let html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');

html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + css + '\n</style>');
html = html.replace('<script src="markdown-lite.js"></script>',
  '<script>window.__OFFLINE_DATA__ = ' + payload + ';</script>\n<script>\n' + md + '\n</script>');
html = html.replace('<script src="app.js"></script>', '<script>\n' + app + '\n</script>');

const out = path.join(ROOT, '大纲-离线版.html');
fs.writeFileSync(out, html, 'utf8');
console.log('离线单文件已生成: ' + out);
console.log('文档数: ' + docs.length + '，大小: ' + (fs.statSync(out).size / 1024).toFixed(1) + ' KB');
