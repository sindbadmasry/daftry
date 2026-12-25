/**
 * إعدادات «دفتري»
 *
 * firebase: إعدادات مشروع Firebase بتاعك (firebaseConfig من Firebase Console).
 *   - null  = الشركات كلها محفوظة على الجهاز ده بس (من غير إنترنت ومن غير أي إعداد).
 *   - بعد ما تحط الإعدادات = الشركات أونلاين وكل الأجهزة بتشوف نفس البيانات لحظياً.
 *   لو الموقع منشور على Firebase Hosting (web.app) الإعدادات بتتقري لوحدها ومش محتاج تكتب حاجة هنا.
 *
 * googleClientId: معرّف عميل الويب (Web client ID) من Google Cloud، لحفظ النسخ الاحتياطية على Drive صاحب الشركة (اختياري).
 */
window.DAFTRY_CONFIG = Object.assign({
  // مزامنة النسخ مع Google Drive (مقفولة افتراضياً، والنسخ الاحتياطي على الجهاز)
  enableDriveSync: false,
  googleClientId: '',
  // رابط التطبيق على الويب (فاضي = الموقع المفتوح منه التطبيق). مثال: 'https://my-project.web.app/'
  appUrl: '',
  // مثال: { apiKey: '...', authDomain: 'x.firebaseapp.com', projectId: 'x', appId: '...' }
  firebase: null
}, window.DAFTRY_CONFIG || {});
