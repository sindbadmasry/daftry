/**
 * أول خطوة في النشر التلقائي (.github/workflows/deploy.yml): يتأكد من المفتاح اللي في الـ secret قبل ما ينشر.
 * - المفتاح لازم يكون بتاع نفس المشروع المكتوب في .firebaserc: مفتاح مشروع تاني كان هينشر فوق موقعه وقواعده.
 * - مابيطبعش أي جزء من المفتاح: سجل GitHub Actions في الريبو العام مفتوح للكل.
 */
const fs = require('fs'), path = require('path');
const stop = m => { console.log('::error title=مفتاح النشر FIREBASE_SERVICE_ACCOUNT::' + m); process.exit(1); };
const want = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.firebaserc'), 'utf8')).projects.default;

let key = null;
try { key = JSON.parse(process.env.SA); } catch (e) { /* الرسالة تحت، من غير نص الخطأ */ }
if (!key || typeof key !== 'object') stop('القيمة مش ملف JSON كامل. افتح ملف المفتاح وانسخ كل اللي فيه من أول { لحد آخر } وحطه في الـ secret.');
if (key.type !== 'service_account' || !key.private_key || !key.project_id) stop('ده مش ملف مفتاح حساب خدمة (service account). المطلوب الملف اللي بينزل من Keys ← Add key ← Create new key ← JSON، مش firebaseConfig.');
if (key.project_id !== want) stop('المفتاح بتاع مشروع «' + key.project_id + '» والتطبيق مربوط بمشروع «' + want + '». اعمل مفتاح من مشروع «' + want + '»، أو لو غيّرت المشروع عدّل config.js و .firebaserc.');

fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'sa.json'), process.env.SA, { mode: 0o600 });
fs.appendFileSync(process.env.GITHUB_ENV, 'PROJECT=' + want + '\n');
console.log('المفتاح سليم، والنشر على مشروع ' + want);
