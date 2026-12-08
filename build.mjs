// Builds the deployable site: site/ (readable source) → dist/ (minified, what Cloudflare Pages serves).
//   npm install && npm run build
// Cloudflare Pages runs the same thing on every push: build command "npm run build", output directory "dist".
// (TERSER_DIR can point at a terser installed elsewhere instead of node_modules.)
// What it does:
//   - the GLSL inside the JS template strings loses comments and whitespace (terser leaves strings alone);
//     identifiers are kept, because uniforms are looked up by name
//   - the JS is minified by terser (3 passes, top-level names mangled)
//   - the CSS is minified and inlined into both pages (one request fewer)
//   - the HTML loses comments and the whitespace between tags (<pre> is left as it is)
//   - the script gets a content hash in its name and a one-year immutable cache header (_headers)
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const require = createRequire(process.env.TERSER_DIR ? process.env.TERSER_DIR.replace(/\/?$/, '/') : import.meta.url);
const { minify } = require('terser');
const SRC = new URL('./site/', import.meta.url), OUT = new URL('./dist/', import.meta.url);
const read = (p) => readFileSync(new URL(p, SRC), 'utf8');

// ---- GLSL in template strings
// A template's text parts are squeezed; its ${...} parts are kept as they are (they become identifiers or numbers).
function squeezeGLSL(text) {
  const lines = text.replace(/\/\/[^\n]*/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  let out = '', prevPre = true;
  for (const l of lines) {
    if (l.startsWith('#')) { out += (prevPre ? '' : '\n') + l + '\n'; prevPre = true; continue; }   // directives keep their own line
    let s = l.replace(/\s+/g, ' ')
      .replace(/ ?([{}()[\];,=<>!&|?:*/%]) ?/g, '$1')
      .replace(/([^+\-]) ?([+\-]) ?(?=[^+\-])/g, '$1$2')   // a + b → a+b, but never fuse + + or - -
      .replace(/(?<![\w.])0\.(\d)/g, '.$1')                // 0.5 → .5
      .replace(/(\d)\.0(?![\d])/g, '$1.');                 // 1.0 → 1.
    if (!prevPre && /^[\w.$]/.test(s) && /[\w.]$/.test(out)) out += ' ';
    out += s; prevPre = false;
  }
  return out;
}
// find each template string whose text looks like a shader and squeeze its text parts
function squeezeShaders(js) {
  let res = '', i = 0;
  while (i < js.length) {
    const start = js.indexOf('`', i);
    if (start < 0) { res += js.slice(i); break; }
    res += js.slice(i, start + 1);
    // walk the template: text parts and ${...} parts (no nested templates inside the shaders)
    const parts = []; let j = start + 1, buf = '';
    for (;;) {
      const ch = js[j];
      if (ch === '\\') { buf += ch + js[j + 1]; j += 2; continue; }
      if (ch === '`') break;
      if (ch === '$' && js[j + 1] === '{') {
        parts.push({ t: buf }); buf = '';
        let depth = 0, k = j + 1;
        for (; k < js.length; k++) { if (js[k] === '{') depth++; else if (js[k] === '}' && --depth === 0) break; }
        parts.push({ e: js.slice(j, k + 1) }); j = k + 1; continue;
      }
      buf += ch; j++;
    }
    parts.push({ t: buf });
    const whole = parts.map((p) => p.t ?? p.e).join('');
    const shader = /void main\(|precision |uniform /.test(whole) && !/`/.test(whole);
    if (shader) {
      // squeeze with placeholders standing in for the ${...} parts, then put them back
      const ph = parts.map((p, n) => (p.t !== undefined ? p.t : `PH${n}Q`)).join('');
      let sq = squeezeGLSL(ph);
      parts.forEach((p, n) => { if (p.e) sq = sq.replace(`PH${n}Q`, p.e); });
      res += sq;
    } else res += whole;
    res += '`'; i = j + 1;
  }
  return res;
}

// ---- CSS
const minCSS = (css) => css
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/ ?([{};,>]) ?/g, '$1')
  .replace(/: /g, ':')
  .replace(/;}/g, '}')
  .replace(/(?<![\w.])0\.(\d)/g, '.$1')
  .trim();

// ---- HTML (keeps <pre> blocks untouched)
const minHTML = (html, css, js) => {
  const pres = [];
  html = html.replace(/<pre[\s\S]*?<\/pre>/g, (m) => { pres.push(m); return `\u0000${pres.length - 1}\u0000`; });
  html = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<link rel="stylesheet" href="\/style.css">/, `<style>${css}</style>`)
    .replace(/<script src="\/anime-eye.js" defer><\/script>/, `<script src="/${js}" defer></script>`)
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return html.replace(/\u0000(\d+)\u0000/g, (_, n) => pres[+n]);
};

// ---- build
rmSync(OUT, { recursive: true, force: true });
mkdirSync(new URL('privacy/', OUT), { recursive: true });

const jsSrc = read('anime-eye.js');
const { code } = await minify(squeezeShaders(jsSrc), {
  ecma: 2020, toplevel: true,
  compress: { passes: 3, ecma: 2020, pure_getters: true, unsafe_arrows: true, unsafe_methods: true },
  mangle: { toplevel: true },
  format: { comments: false, ascii_only: true },
});
const hash = createHash('sha256').update(code).digest('hex').slice(0, 10);
const jsName = `e.${hash}.js`;
writeFileSync(new URL(jsName, OUT), code);

const css = minCSS(read('style.css'));
writeFileSync(new URL('index.html', OUT), minHTML(read('index.html'), css, jsName));
writeFileSync(new URL('privacy/index.html', OUT), minHTML(read('privacy/index.html'), css, jsName));
copyFileSync(new URL('favicon.svg', SRC), new URL('favicon.svg', OUT));
writeFileSync(new URL('_headers', OUT), `/e.*.js\n  Cache-Control: public, max-age=31536000, immutable\n`);

// ---- report
const rows = [['anime-eye.js', jsSrc, jsName, code], ['style.css', read('style.css'), '(inlined)', css],
  ['index.html', read('index.html'), 'index.html', readFileSync(new URL('index.html', OUT), 'utf8')],
  ['privacy/index.html', read('privacy/index.html'), 'privacy/index.html', readFileSync(new URL('privacy/index.html', OUT), 'utf8')]];
const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' KB';
for (const [a, s, b, d] of rows) {
  console.log(`${a.padEnd(20)}${kb(Buffer.byteLength(s))} → ${b.padEnd(20)}${kb(Buffer.byteLength(d))}   gzip${kb(gzipSync(d).length)}   brotli${kb(brotliCompressSync(d).length)}`);
}
