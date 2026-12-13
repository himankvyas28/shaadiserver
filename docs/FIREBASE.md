# Google और Email-Password लॉगिन (Firebase) चालू करना

Firebase का Google और Email-Password लॉगिन मुफ़्त है (Spark plan, कोई card नहीं चाहिए)।
मोबाइल OTP वाला लॉगिन (SMS का पैसा) अभी छिपा है; चाहिए तो नीचे "मोबाइल OTP फिर चालू करना" देखें।

## कैसे चलता है

1. वेबसाइट या ऐप Firebase से पहचान पक्की करता है (Google खाता, या email + पासवर्ड)।
2. Firebase एक token देता है। हमारा server Google की सार्वजनिक keys से उसे जाँचता है।
   इसके लिए server को **सिर्फ़ Project ID** चाहिए, कोई गुप्त key नहीं।
3. Email-Password वाले को पहले अपने email पर आया link दबाना होता है। Google वाले सीधे अंदर आते हैं।
4. उसके बाद server अपना 90 दिन वाला token देता है, जैसे पहले OTP के बाद देता था।
5. एडमिन ने परिवार का खाता जिस email से बनाया हो, उसी email से आने पर परिवार को वही खाता और प्रोफ़ाइल मिलती है।

## एक बार की तैयारी (लगभग 15 मिनट)

### 1. Project बनाएँ
1. https://console.firebase.google.com पर अपने Google खाते से जाएँ। **Create a project** चुनें।
2. नाम दें, जैसे `samaj16kheda`। Google Analytics बंद रख सकते हैं।
3. Project बनने के बाद ⚙ **Project settings** खोलें। वहाँ लिखा **Project ID** नोट कर लें, जैसे `samaj16kheda-1a2b3`।

### 2. लॉगिन के तरीक़े चालू करें
**Build → Authentication → Get started → Sign-in method** में जाकर:
- **Email/Password** → Enable → Save।
- **Google** → Enable। Support email चुनें → Save।
  - फिर Google वाली line दोबारा खोलें। **Web SDK configuration** में लिखा **Web client ID** नोट कर लें। ये ऐप के लिए चाहिए।

**Authentication → Settings → Authorized domains** में ये पते होने चाहिए:
- `localhost` (पहले से होता है)
- आगे चलकर अपनी वेबसाइट का असली पता

**Authentication → Templates** में email की भाषा "Hindi" कर सकते हैं (ऐच्छिक)।

### 3. Web app जोड़ें (वेबसाइट और ऐप दोनों इसी से)
1. Project settings → **Your apps** → `</>` (Web) दबाएँ। नाम दें, जैसे `samaj-web`। Hosting की ज़रूरत नहीं।
2. आपको एक `firebaseConfig` दिखेगा। उसमें से ये 4 मान चाहिए: `apiKey`, `authDomain`, `projectId`, `appId`।
3. ये मान गुप्त नहीं हैं, क्योंकि हर browser में दिखते ही हैं। फिर भी इन्हें chat में भेजने की ज़रूरत नहीं।

### 4. मान files में डालें

**Server:** `server/.env` में ये line जोड़ें:
```
FIREBASE_PROJECT_ID=samaj16kheda-1a2b3
```

**वेबसाइट:** `apps/web/.env.example` की copy `apps/web/.env.local` नाम से बनाएँ और भरें:
```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=samaj16kheda-1a2b3.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=samaj16kheda-1a2b3
VITE_FIREBASE_APP_ID=...
```

**ऐप:** `apps/mobile/.env.example` की copy `apps/mobile/.env` नाम से बनाएँ और भरें:
- वही 4 मान, बस नाम `EXPO_PUBLIC_FIREBASE_...` वाले।
- साथ में `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, जो कदम 2 में नोट किया था।

इसके बाद server, वेबसाइट और Expo, तीनों बंद करके दोबारा चालू करें।

### 5. ऐप में Google लॉगिन (सिर्फ़ APK में)
**Expo Go में Google लॉगिन नहीं चलता**, Email-Password चलता है। Google के लिए अपना APK बनाना होगा (docs/DEPLOY.md देखें)। Firebase को बताना पड़ता है कि APK आपका है:
1. Project settings → Your apps → **Add app → Android**।
   - Package name: `com.samaj16kheda.rishte`
2. APK पर sign करने वाली key का **SHA-1** डालें। EAS से बनाते हैं तो `npx eas credentials` में Android → SHA1 मिलता है।
3. `google-services.json` डाउनलोड करने की ज़रूरत नहीं।

## जाँच
- वेबसाइट: http://localhost:5173 पर "Google से अंदर आएँ" और "नया खाता" दोनों आज़माएँ।
- नया Email खाता बनाने पर email आना चाहिए। Link दबाकर "मैंने link दबा दिया" दबाएँ।
- अपने email को सुपर एडमिन बनाएँ:
  ```
  npm run make-admin -w server -- aapka.email@gmail.com "आपका नाम"
  ```

## Test खाते
- `server/.env` में `AUTH_MODE=dev` हो, तो लॉगिन स्क्रीन के नीचे "🧪 Test खाते" आते हैं। ये TEST_ACCOUNTS.md वाले खाते हैं; एक बटन दबाते ही अंदर।
- ये सिर्फ़ `@test.samaj16kheda.example` वाले नक़ली खातों के लिए हैं।
- Production में `AUTH_MODE=dev` चल ही नहीं सकता।

## मोबाइल OTP फिर चालू करना
`server/.env` में:
```
LOGIN_METHODS=firebase,otp
```
असली SMS के लिए docs/DEPLOY.md का SMS वाला हिस्सा देखें।

## ख़र्च
- Spark (मुफ़्त) plan में Google और Email-Password लॉगिन के कोई पैसे नहीं लगते।
- Email पक्का करने और पासवर्ड बदलने वाले emails भी Firebase मुफ़्त भेजता है।
- समाज के आकार पर कोई सीमा नहीं लगेगी।

---

## अभी की हालत (2026-12-13)

- Firebase project **`samaj16kheda`** बन चुका है, **Himank Vyas** वाले Google खाते में (Spark, मुफ़्त)। Analytics और Gemini बंद रखे हैं।
- Google और Email/Password दोनों चालू हैं। Google consent पर नाम "16 Kheda Rishte" दिखता है।
- Web app `samaj16kheda-web` जुड़ा है; उसके मान `apps/web/.env.local`, `apps/mobile/.env` और `server/.env` (`FIREBASE_PROJECT_ID`) में भरे हैं।
- Android app `com.samaj16kheda.rishte` जुड़ा है; उसकी `google-services.json` `apps/mobile/` में है (गुप्त नहीं)।
- Web Push key (VAPID) `apps/web/.env.local` में है। FCM API (V1) चालू है।
- **बाक़ी:** ऐप में Google लॉगिन के लिए APK बनने पर SHA-1 जोड़ना; असली domain पर लॉन्च के समय उसे Authentication → Settings → Authorized domains में जोड़ना।

## Push सूचना (Firebase Cloud Messaging, मुफ़्त)

कब जाती है: नई रिक्वेस्ट, रिक्वेस्ट स्वीकार, नया चैट संदेश, प्रोफ़ाइल छिपना, और एडमिन/सुपर एडमिन को नई Report। सूचना दबाने पर सही पन्ना खुलता है।

server को भेजने के लिए एक **गुप्त** file चाहिए (ये आपको ख़ुद download करनी है, chat में न भेजें):

1. Firebase console (Himank वाला खाता) → Project settings → **Service accounts** → **Generate new private key** → Generate key।
2. Download हुई file का नाम बदलकर `firebase-service-account.json` करें और `server/` folder में रखें (.gitignore में है)।
3. `server/.env` में ये पंक्ति जोड़ें, फिर server दोबारा चालू करें:
   ```
   FIREBASE_SERVICE_ACCOUNT_FILE=firebase-service-account.json
   ```
   Hosting (Render वग़ैरह) पर file की जगह `FIREBASE_SERVICE_ACCOUNT_JSON` में उसी file का base64 डालें।

- **वेबसाइट:** घर पर "🔔 सूचनाएँ चालू करें" बटन; browser अनुमति माँगता है। सिर्फ़ `localhost` या `https` पर चलता है।
- **ऐप:** सिर्फ़ असली APK में (Expo Go में नहीं)। APK बनते समय `apps/mobile/google-services.json` अपने-आप लगती है।
- बाहर निकलने पर उस फ़ोन/browser की सूचनाएँ बंद हो जाती हैं।
