// Renderiza PNGs da marca e das aplicações. Uso: node fonte/renderizar.cjs (a partir de marca/)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const raiz = process.cwd();
(async () => {
  const b = await chromium.launch();
  fs.mkdirSync(path.join(raiz, 'png'), { recursive: true });
  const svgPng = async (svg, out, w, h, escala = 1) => {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: escala });
    const tmp = path.join(raiz, 'svg', '_render.html');
    fs.writeFileSync(tmp, `<body style="margin:0;background:transparent"><img src="${svg}" style="width:${w}px;height:${h}px;display:block"></body>`);
    await p.goto('file://' + tmp); await p.waitForFunction(() => document.images[0].complete && document.images[0].naturalWidth > 0);
    fs.unlinkSync(tmp);
    await p.screenshot({ path: path.join(raiz, 'png', out), omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
    await p.close();
  };
  for (const n of [32, 180, 512]) await svgPng('favicon.svg', `favicon-${n}.png`, n, n);
  for (const t of ['escuro', 'claro']) {
    await svgPng(`isotipo-${t}.svg`, `isotipo-${t}-128.png`, 128, 128);
    await svgPng(`isotipo-${t}-fundo.svg`, `isotipo-${t}-1024.png`, 1024, 1024);
  }
  for (const f of fs.readdirSync(path.join(raiz, 'svg')).filter((x) => /^(assinatura|wordmark)-.*-(escuro|claro)\.svg$/.test(x))) {
    const m = fs.readFileSync(path.join(raiz, 'svg', f), 'utf8').match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    await svgPng(f, f.replace('.svg', '@2x.png'), Math.round(+m[1]), Math.round(+m[2]), 2);
  }
  const apps = path.join(raiz, 'aplicacoes');
  for (const f of fs.readdirSync(path.join(apps, 'fonte')).filter((x) => x.endsWith('.html'))) {
    const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await p.goto('file://' + path.join(apps, 'fonte', f)); await p.evaluate(() => document.fonts.ready); await p.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
    const el = await p.$('body > *'); await el.screenshot({ path: path.join(apps, f.replace('.html', '.png')) });
    await p.close();
  }
  await b.close();
})();
