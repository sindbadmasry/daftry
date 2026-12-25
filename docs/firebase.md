# ربط «دفتري» بـ Firebase و GitHub

لما تخلص الخطوات دي:

- الموقع بيفتح من **https://dafter7esabat.web.app** على أي موبايل أو كمبيوتر.
- بيانات كل الشركات على Firestore، وكل الأجهزة بتشوف نفس الأرقام لحظياً.
- أي تعديل يتدمج في فرع `main` على GitHub بينزل على الموقع لوحده، بعد ما الاختبارات تنجح.

كله على الخطة المجانية (Spark) ومن غير فيزا. لو ظهرت رسالة ترقية لخطة **Blaze** اقفلها، التطبيق مش محتاجها.

> الروابط هنا متظبطة على مشروع `dafter7esabat`. لو هتستخدم مشروع تاني، غيّر الاسم في الرابط، وحط بيانات المشروع في [`config.js`](../config.js) واسمه في [`.firebaserc`](../.firebaserc).

| | الخطوة | فين |
|---|---|---|
| 1 | [المشروع وتطبيق الويب](#1-المشروع-وتطبيق-الويب) | Firebase |
| 2 | [قاعدة البيانات](#2-قاعدة-البيانات-firestore) | Firebase |
| 3 | [الاستضافة](#3-الاستضافة-hosting) | Firebase |
| 4 | [مفتاح النشر](#4-مفتاح-النشر) | Google Cloud |
| 5 | [المفتاح في GitHub](#5-المفتاح-في-github) | GitHub |
| 6 | [النشر](#6-النشر) | GitHub |
| 7 | [تسجيل الدخول](#7-تسجيل-الدخول-authentication) | Firebase |
| 8 | [أول شركة](#8-أول-شركة) | الموقع |

## 1. المشروع وتطبيق الويب

1. افتح https://console.firebase.google.com واضغط **Create a project** (اختيار Google Analytics مش مطلوب).
2. افتح [إعدادات المشروع](https://console.firebase.google.com/project/dafter7esabat/settings/general) ← **Your apps** ← أيقونة الويب **`</>`** ← اكتب أي اسم ← **Register app**.
3. انسخ `firebaseConfig` وحطه في [`config.js`](../config.js) مكان الموجود، واكتب اسم المشروع في [`.firebaserc`](../.firebaserc).

`firebaseConfig` مش سر: بيوصل لأي حد يفتح الموقع. الحماية في قواعد الأمان وحسابات الدخول.

## 2. قاعدة البيانات (Firestore)

1. افتح [صفحة Firestore](https://console.firebase.google.com/project/dafter7esabat/firestore) ← **Create database**.
2. اختار أقرب مكان ليك (زي `eur3` في أوروبا). المكان مش بيتغيّر بعد كده.
3. اختار **Start in production mode** ← **Create**.

قواعد الأمان (ملف [`firestore.rules`](../firestore.rules)) بتتنشر لوحدها في خطوة 6.

## 3. الاستضافة (Hosting)

افتح [صفحة Hosting](https://console.firebase.google.com/project/dafter7esabat/hosting) ← **Get started** ← **Next** لحد الآخر ← **Continue to console**.

الأوامر اللي بتظهر في الصفحة مش محتاج تنفّذها. الخطوة دي بس بتجهّز رابط `web.app`.

## 4. مفتاح النشر

ده حساب صغير بيسمح لـ GitHub يرفع الموقع والقواعد على مشروعك.

1. افتح [إنشاء حساب خدمة](https://console.cloud.google.com/iam-admin/serviceaccounts/create?project=dafter7esabat). اكتب الاسم `github-deploy` ← **Create and continue**.
2. من **Select a role** ضيف التلات أدوار دول (بعد كل واحد اضغط **Add another role**)، وبعدها **Continue** ← **Done**:
   - `Firebase Hosting Admin`
   - `Firebase Rules Admin`
   - `Service Usage Consumer`
3. من [قايمة الحسابات](https://console.cloud.google.com/iam-admin/serviceaccounts?project=dafter7esabat) اضغط على `github-deploy` ← تبويب **Keys** ← **Add key** ← **Create new key** ← **JSON** ← **Create**. هينزل ملف على جهازك.

> الملف ده **سر**، على عكس `firebaseConfig`. مكانه الـ secret في الخطوة الجاية بس: ماتبعتوش لحد، وماترفعوش في الريبو.

## 5. المفتاح في GitHub

1. افتح [secret جديد](https://github.com/sindbadmasry/daftry/settings/secrets/actions/new).
2. **Name:** `FIREBASE_SERVICE_ACCOUNT` (بالحروف دي بالظبط).
3. **Secret:** افتح الملف اللي نزل، انسخ **كل** اللي فيه من أول `{` لحد آخر `}` والصقه.
4. **Add secret**، وبعدها امسح الملف من جهازك.

## 6. النشر

النشر بيشتغل لوحده مع أي دمج في `main`. وتقدر تشغّله بإيدك: افتح [Test & Deploy](https://github.com/sindbadmasry/daftry/actions/workflows/deploy.yml) ← **Run workflow** ← **Run workflow**.

بياخد كام دقيقة: الاختبارات الأول، وبعدها قواعد الأمان، وبعدها الموقع. لو فيه اختبار فشل مفيش حاجة بتتنشر. تابعه من [صفحة Actions](https://github.com/sindbadmasry/daftry/actions): علامة ✓ خضرا معناها الموقع نزل.

## 7. تسجيل الدخول (Authentication)

افتح [صفحة Authentication](https://console.firebase.google.com/project/dafter7esabat/authentication/providers) ← **Get started** ← **Email/Password** ← شغّل أول مفتاح (**Enable**) ← **Save**. مفتاح *Email link* سيبه مقفول.

الخطوة دي في الآخر عن قصد: **أول حد يعمل شركة على الموقع بيبقى صاحب النظام**، وطول ما تسجيل الدخول مقفول محدش يقدر يسبقك.

## 8. أول شركة

افتح https://dafter7esabat.web.app على طول، واكتب اسم الشركة واسم المستخدم وكلمة المرور (6 حروف أو أكتر). كده بقيت صاحب النظام.

- **العملاء:** ابعتلهم نفس الرابط. كل واحد يضغط **اعمل حساب وشركة جديدة**، ومايشوفش غير شركته. تقدر توقف شركة أو تقفل التسجيل من **لوحة المالك**.
- **بريد الاستعادة:** سجّله وإنت بتعمل الحساب. إنت صاحب النظام، ولو نسيت كلمة مرورك من غير بريد محدش يقدر يرجّعها.

- **الموظفين:** تطبيق «المستخدمين» ← **مستخدم جديد**، وابعتلهم الرابط أو كود الـ QR من «دعوة موظف».
- **على الموبايل:** افتح الرابط من Chrome ← ⋮ ← **إضافة إلى الشاشة الرئيسية**.
- **بياناتك القديمة** (من Ma5azen أو من شركة على الجهاز): الشرح في [README](../README.md#نقل-البيانات).

## لو حاجة وقفت

| اللي بيظهر | الحل |
|---|---|
| التطبيق بيقول «فاضل خطوة: قواعد الأمان» | النشر (خطوة 6) لسه ما نجحش. وتقدر تنشرها بإيدك: زرار **نسخ القواعد** في التطبيق ← [صفحة القواعد](https://console.firebase.google.com/project/dafter7esabat/firestore/rules) ← امسح الموجود والصق ← **Publish** |
| التطبيق بيقول «فاضل خطوة: تسجيل الدخول» | خطوة 7 |
| في Actions: «مفتاح النشر FIREBASE_SERVICE_ACCOUNT» | الرسالة نفسها بتقول السبب: الملف ناقص، أو ملف تاني، أو مفتاح مشروع تاني |
| في Actions: `there is no Hosting site` | خطوة 3 |
| في Actions: `403` أو `does not have permission` | فيه دور ناقص: [صفحة IAM](https://console.cloud.google.com/iam-admin/iam?project=dafter7esabat) ← القلم جنب `github-deploy` ← ضيف أدوار خطوة 4 |
| النشر خلص بس الموقع مانزلش وفيه سطر «أضف secret اسمه…» | الـ secret مش موجود أو اسمه مختلف: خطوة 5، وبعدها **Run workflow** |
| `Service account key creation is disabled` | المشروع تابع لمؤسسة (Google Workspace) مقفّلة إنشاء المفاتيح. مدير المؤسسة يفتحها، أو اعمل المشروع بحساب Gmail عادي |
| المفتاح اتسرّب أو ضاع | من تبويب **Keys** احذفه، واعمل واحد جديد، وعدّل الـ secret |

## طرق تانية

### النشر من جهازك (من غير GitHub)

```bash
npm install -g firebase-tools
firebase login
git clone https://github.com/sindbadmasry/daftry.git && cd daftry
firebase deploy --only firestore:rules,hosting
```

### GitHub Pages (رابط تاني لنفس البيانات)

افتح [إعدادات Pages](https://github.com/sindbadmasry/daftry/settings/pages) ← **Deploy from a branch** ← `main` و`/ (root)` ← **Save**. الرابط: https://sindbadmasry.github.io/daftry/. قواعد الأمان لازم تكون منشورة برضه (خطوة 6 أو بإيدك).

## الخطة المجانية (Spark)

الحدود للمشروع كله، يعني كل الشركات مع بعض:

| | الحد | في التطبيق |
|---|---|---|
| القراءة | 50 ألف / يوم | بتزيد مع عدد الأجهزة المفتوحة |
| الكتابة | 20 ألف / يوم | «الإعدادات ← استهلاك Firebase»، وتنبيه للمدير عند 80% |
| المساحة | 1 جيجا | في نفس اللوحة. الحل لو قرّبت: إقفال فترة |
| حجم المستند | 1 ميجا | الجداول الكبيرة بتتقسم لوحدها، والصور بتتصغّر |

العدّادات بتتصفّر كل يوم حوالي 10 الصبح بتوقيت مصر.
