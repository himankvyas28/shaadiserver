# Backend को Render पर चलाना

Settings `render.yaml` में हैं (Singapore region, free plan)। गुप्त मान उसमें नहीं हैं, Render के dashboard में भरने होते हैं।

## 1. Code GitHub पर

Backend का code `github.com/himankvyas28/shaadiserver` में रहता है (वेबसाइट `shadiweb` में, ऐप `shadimobile` में)। तीनों repository **public** हैं: code में कभी कोई password या key न लिखें।

`C:\NagdaBsamaj` में बदलाव करने के बाद तीनों को update करने के लिए:

```powershell
cd C:\NagdaBsamaj
node scripts/publish-repos.mjs --push --allow-public
```

`.env` और Firebase की service account file कभी upload नहीं होतीं; script push से पहले ये जाँचती भी है।

## 2. Render पर service

dashboard.render.com → **New → Blueprint** → `shaadiserver` चुनें। तीन गुप्त मान पूछे जाएँगे। हर एक को नीचे की command से copy करें (screen पर कुछ नहीं छपता) और Render के डिब्बे में paste करें।

`MONGO_URI`:

```powershell
((Get-Content C:\NagdaBsamaj\server\.env | Where-Object { $_ -like "MONGO_URI=*" }) -replace '^MONGO_URI=','').Trim('"') | Set-Clipboard
```

`CLOUDINARY_URL`:

```powershell
((Get-Content C:\NagdaBsamaj\server\.env | Where-Object { $_ -like "CLOUDINARY_URL=*" }) -replace '^CLOUDINARY_URL=','').Trim('"') | Set-Clipboard
```

`FIREBASE_SERVICE_ACCOUNT_JSON` (push सूचना के लिए):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\NagdaBsamaj\server\firebase-service-account.json")) | Set-Clipboard
```

फिर **Apply**।

## 3. MongoDB Atlas को Render से आने दें

Render → आपकी service → **Connect** → **Outbound** में IP के पते/range दिखेंगे। Atlas → **Network Access** → **Add IP Address** में वो जोड़ें। इसके बिना server database से नहीं जुड़ेगा (जोड़ने के बाद Render में **Manual Deploy**)।

## 4. जाँच

`https://samaj16kheda-api.onrender.com/api/v1/health` खोलें: `"status":"ok"` आना चाहिए। (नाम पहले से लिया हो तो Render पता थोड़ा बदल देता है।)

एक प्रोफ़ाइल फ़ोटो खोलकर देखें कि उस पर हल्का watermark (सदस्य ID और तारीख़) दिख रहा है।

## 5. फिर APK

`apps/mobile/eas.json` के `preview` और `production` में `EXPO_PUBLIC_API_URL` को `https://<आपका पता>.onrender.com/api/v1` करें, फिर [APK.md](APK.md) के क़दम।

## ध्यान रखें

- **Free plan** 15 मिनट कोई न आए तो server सो जाता है; अगली बार खुलने में क़रीब 1 मिनट लगता है। असली लोगों के लिए paid plan लें।
- Render वाला server वही `samaj16kheda` database इस्तेमाल करता है जो आपका कंप्यूटर। लोगों को देने से पहले test प्रोफ़ाइल हटाएँ: `npm run test-users -w server -- --remove`
- Render पर test खातों वाले बटन नहीं होते; Google या Email से ही लॉगिन होता है।
