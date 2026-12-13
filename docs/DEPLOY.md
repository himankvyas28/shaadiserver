# लॉन्च की तैयारी

> **लॉगिन (मोबाइल OTP) बन गया है।** लॉन्च से पहले एक असली SMS सेवा चुननी है (नीचे "SMS सेवा"); उसके बिना production server चालू ही नहीं होगा।

## SMS सेवा (OTP के लिए) — आपको चुननी है

भारत में हर SMS के लिए TRAI का **DLT registration** ज़रूरी है (कंपनी/संस्था का नाम और SMS का template पहले से मंज़ूर)। इसमें कुछ दिन लगते हैं।

| सेवा | कैसे | .env में |
|---|---|---|
| **Fast2SMS** (शुरू करना सबसे आसान) | उनका "OTP" route उनका अपना मंज़ूर template इस्तेमाल करता है; सिर्फ़ भारत के नंबर | `SMS_PROVIDER=fast2sms`, `FAST2SMS_API_KEY=…` |
| **MSG91** (बड़े पैमाने पर, विदेश के नंबर भी) | अपना DLT template (जिसमें `##otp##` हो) MSG91 पर Flow बनाकर | `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY=…`, `MSG91_TEMPLATE_ID=…` |

दोनों का code तैयार है, पर असली key से अभी जाँचा नहीं गया; key मिलते ही एक बार अपने नंबर पर जाँच लें। key `.env` में ही रखें, कहीं share न करें।

## 1. ज़रूरी चीज़ें (आपको लेनी हैं)

| चीज़ | किसलिए | अंदाज़न ख़र्च |
|---|---|---|
| Domain (जैसे `16khedarishte.in`) | वेबसाइट और API का पता | ₹800/साल |
| Server (Render / Railway / कोई VPS, Mumbai region) | `server/` चलाने के लिए, Node 26 | ₹500–1,500/महीना |
| MongoDB Atlas | database (अभी वाला चल जाएगा; लॉन्च पर M10 या backup वाला plan) | शुरू में मुफ़्त |
| Cloudinary | फ़ोटो रखने के लिए (server के disk की जगह) | 25 credit/महीना मुफ़्त |
| Firebase | लॉगिन और push सूचना | मुफ़्त (Spark) |
| Google Play Developer account | ऐप Play Store पर | $25 एक बार |
| SMS OTP सेवा (लॉगिन के लिए, बाद में) | मोबाइल नंबर पक्का करना | ₹0.15–0.25/SMS |

## 2. Server

Render पर क़दम-दर-क़दम: [RENDER.md](RENDER.md)

Environment variables (`server/.env.example` देखें):

```
NODE_ENV=production
PORT=4000
MONGO_URI=<Atlas का connection string>
MONGO_DB=samaj16kheda
CORS_ORIGINS=https://<आपका domain>
AUTH_MODE=none
SMS_PROVIDER=fast2sms   # या msg91, ऊपर देखें
FAST2SMS_API_KEY=<गुप्त>
TRUST_PROXY=1           # Render / Nginx के पीछे हो तो
CLOUDINARY_URL=<Cloudinary Dashboard का API environment variable, गुप्त>
FIREBASE_SERVICE_ACCOUNT_JSON=<service account की JSON file का base64, गुप्त>
```

चलाने का command: `node --env-file=.env src/server.ts` (Node 26 TypeScript सीधा चलाता है, build की ज़रूरत नहीं)।

पहला सुपर एडमिन:

```powershell
npm run make-admin -w server -- 98765xxxxx "पूरा नाम"
```

## 3. वेबसाइट (एडमिन पैनल भी इसी में, `/admin` पर)

```powershell
$env:VITE_API_URL="https://api.<domain>/api/v1"; npm run build -w @samaj/web
```

`apps/web/dist/` फ़ोल्डर किसी भी static hosting (Cloudflare Pages, Netlify) पर डालें। सब रास्ते `index.html` पर जाने चाहिए (SPA rewrite), वरना `/admin` या `/browse` सीधा खोलने पर 404 आएगा।

## 4. मोबाइल ऐप

`apps/mobile/eas.json` में `EXAMPLE` की जगह असली API का पता डालें, फिर:

```powershell
npm install -g eas-cli
```

```powershell
cd apps/mobile; eas login; eas build --platform android --profile preview
```

`preview` से APK बनता है जो सीधे फ़ोन पर डालकर जाँच सकते हैं। Play Store के लिए `--profile production`।

Play Store पर ज़रूरी: Privacy Policy का link, Data safety form (नाम, मोबाइल, फ़ोटो, जन्म तारीख़ लेते हैं; किसी को बेचते नहीं), और "Dating" नहीं, "Matrimony / Social" category।

## 5. लॉन्च से पहले जाँच-सूची

- [x] लॉगिन (मोबाइल OTP) बना
- [ ] Test खाते हटाए (`npm run test-users -w server -- --remove`)
- [ ] SMS सेवा चुनी, DLT हुआ, अपने नंबर पर असली OTP जाँचा
- [ ] फ़ोटो Cloudinary पर (`CLOUDINARY_URL`), पुरानी फ़ोटो `npm run photos-to-cloudinary -w server` से
- [ ] Push के लिए `FIREBASE_SERVICE_ACCOUNT_JSON`; असली domain Firebase के Authorized domains में
- [ ] Atlas के पुराने ख़ाली database (`test`, `makendate`) हटाने का फ़ैसला
- [ ] असली फ़ोन पर screenshot रोक जाँची (Android पर काली स्क्रीन आनी चाहिए)
- [ ] Privacy Policy और नियम (हिंदी में) वेबसाइट पर
- [ ] एडमिन तय: कौन-कौन, किसके मोबाइल से
- [ ] वेबसाइट और ऐप से "test mode" वाली पट्टी हटाना
- [ ] Atlas backup चालू
