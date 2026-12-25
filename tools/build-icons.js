// يولّد أيقونات PNG وشاشات البداية من icon.svg: node tools/build-icons.js (محتاج playwright)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), svg = fs.readFileSync(path.join(R, 'icon.svg'), 'utf8');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const shot = async (w, h, body, out, transparent) => { await p.setViewportSize({ width: w, height: h }); await p.setContent('<style>*{margin:0}body{width:' + w + 'px;height:' + h + 'px;overflow:hidden;display:flex;align-items:center;justify-content:center}svg{display:block}</style>' + body); await p.screenshot({ path: path.join(R, out), omitBackground: !!transparent }); };
  const at = s => svg.replace(/width="512" height="512">/, 'width="' + s + '" height="' + s + '">');
  await shot(64, 64, at(64), 'favicon.png', true);
  await shot(192, 192, at(192), 'icon-192.png', true);
  await shot(512, 512, at(512), 'icon-512.png', true);
  const full = s => at(s).replace('rx="112" ', '');
  await shot(180, 180, full(180), 'apple-touch-icon.png');
  // الآمن في الـ maskable: الرسم جوه 80% من المساحة
  await shot(512, 512, full(512).replace(/<g filter/, '<g transform="translate(256 256) scale(.82) translate(-256 -256)"><g filter').replace(/<\/svg>/, '</g></svg>'), 'icon-maskable-512.png');
  const sp = '<div style="position:absolute;inset:0;background:linear-gradient(135deg,#8a5f7f,#4d3046)"></div><div style="position:relative">' + at(360) + '</div>';
  await shot(1080, 1920, sp, 'tools/splash/splash.png'); await shot(1920, 1080, sp, 'tools/splash/splash-land.png');
  await b.close();
})();
