import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = '/home/antigravity';
const SRC = path.join(ROOT, 'src');
const OUT_HTML = path.join(ROOT, 'index.html');
const OUT_HTML_LEGACY = path.join(ROOT, 'VANGUARD_FIELD_-_FPS_Militar_Indie_v2.html');
const VF_APP_VERSION = '6.1.0';

const read = (p) => fs.readFileSync(p, 'utf8');

const css = read(path.join(SRC, 'styles.css'));
const bodyHtml = read(path.join(SRC, 'body.html'));

const jsFiles = [
  'textures.js',
  'props_throwables.js',
  'audio.js',
  'de_polvo_data.js',
  'graphics_map.js',
  'optics.js',
  'weapons.js',
  'entities.js',
  'gameplay_ui.js',
  'main.js'
];

const jsBody = jsFiles.map((f) => {
  const code = read(path.join(SRC, f));
  return `\n// ==== [${f}] ====\n${code}\n`;
}).join('\n');

const moduleScript = `import * as THREE from 'three';
const VF_APP_VERSION = '${VF_APP_VERSION}';
const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
${jsBody}
`;

// Syntax-check the assembled JS module via node --check
const tmpJs = '/tmp/vf_v3_bundle_check.mjs';
fs.writeFileSync(tmpJs, moduleScript, 'utf8');
execFileSync('node', ['--check', tmpJs], { stdio: 'inherit' });
fs.unlinkSync(tmpJs);

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="description" content="VANGUARD FIELD - FPS Militar Indie Móvil — desarrollado por MaxiDev">
<meta name="theme-color" content="#182019">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpolygon points='16,2 29,9.5 29,22.5 16,30 3,22.5 3,9.5' fill='%23182019' stroke='%23e2a43f' stroke-width='2.5'/%3E%3Cpolygon points='16,9 22,16 16,23 10,16' fill='%23ef764d'/%3E%3C/svg%3E">
<title>VANGUARD FIELD — desarrollado por MaxiDev</title>
<style>
${css}
</style>
<script type="importmap">
{
  "imports": {
    "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js"
  }
}
</script>
</head>
<body>
${bodyHtml}
<script type="module">
${moduleScript}
</script>
</body>
</html>
`;

fs.writeFileSync(OUT_HTML, html, 'utf8');
fs.writeFileSync(OUT_HTML_LEGACY, html, 'utf8');

console.log('Bundled:', OUT_HTML);
console.log('Mirrored:', OUT_HTML_LEGACY);
console.log('Version:', VF_APP_VERSION);
console.log('Bytes:', Buffer.byteLength(html, 'utf8'));
console.log('Lines:', html.split('\n').length);
