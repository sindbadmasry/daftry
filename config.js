/**
 * إعدادات «دفتري»
 *
 * firebase: إعدادات مشروع Firebase بتاعك (firebaseConfig من Firebase Console).
 *   - الشركات أونلاين، وكل الأجهزة بتشوف نفس البيانات لحظياً.
 *   - الإعدادات دي مش سر: بتوصل لأي حد يفتح الموقع. الحماية في قواعد الأمان (firestore.rules) وحسابات الدخول.
 *   - لو خليتها null = الشركات كلها محفوظة على الجهاز ده بس (من غير إنترنت ومن غير أي إعداد).
 *
 * googleClientId: معرّف عميل الويب (Web client ID) من Google Cloud، لحفظ النسخ الاحتياطية على Drive صاحب الشركة (اختياري).
 */
window.DAFTRY_CONFIG = Object.assign({
  // مزامنة النسخ مع Google Drive (مقفولة افتراضياً، والنسخ الاحتياطي على الجهاز)
  enableDriveSync: false,
  googleClientId: '',
  // رابط التطبيق على الويب (فاضي = الموقع المفتوح منه التطبيق). مثال: 'https://my-project.web.app/'
  appUrl: '',
  firebase: {
    apiKey: 'AIzaSyAJ9YYVKJMX_puwHG3utxoNpZyZMJHBa7Q',
    authDomain: 'dafter7esabat.firebaseapp.com',
    projectId: 'dafter7esabat',
    storageBucket: 'dafter7esabat.firebasestorage.app',
    messagingSenderId: '593797959078',
    appId: '1:593797959078:web:980ffd0e6e9066a2975367'
  }
}, window.DAFTRY_CONFIG || {});
