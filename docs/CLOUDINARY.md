# फ़ोटो Cloudinary में

फ़ोटो और कुंडली Cloudinary में **"authenticated"** (निजी) रूप में रहती हैं, folder `samaj16kheda/` में:

- `samaj16kheda/photos/<प्रोफ़ाइल id>/<नाम>`
- `samaj16kheda/kundli/<प्रोफ़ाइल id>/<नाम>`

कोई सीधे Cloudinary का link खोलकर फ़ोटो नहीं देख सकता। सदस्य को फ़ोटो हमेशा server से मिलती है, जो देखने वाले का सदस्य नंबर और तारीख़ लिखता (watermark) है, और रिक्वेस्ट स्वीकार होने से पहले फ़ोटो धुंधली करता है।

`server/.env` में `CLOUDINARY_URL` न हो तो फ़ोटो इसी कंप्यूटर के `server/uploads/` में रहती हैं (सिर्फ़ test के लिए)।

## जोड़ने का तरीक़ा (आपको करना है)

1. cloudinary.com पर अपने खाते से अंदर जाएँ → **Dashboard** (या Settings → **API Keys**)।
2. **API environment variable** वाला मान copy करें। ये `cloudinary://<API_KEY>:<API_SECRET>@<CLOUD_NAME>` जैसा दिखता है। ये **गुप्त** है, chat में न भेजें।
3. `server/.env` में जोड़ें:
   ```
   CLOUDINARY_URL=cloudinary://...
   ```
4. पुरानी फ़ोटो (जो अभी `server/uploads/` में हैं) Cloudinary में भेजें:
   ```powershell
   npm run photos-to-cloudinary -w server
   ```
   ये हर फ़ोटो भेजकर वापस पढ़कर जाँचता है। database नहीं बदलता, क्योंकि नाम वही रहते हैं।
5. server दोबारा चालू करें। server की खिड़की में `फ़ोटो: Cloudinary (folder "samaj16kheda")` दिखना चाहिए।

## ख़र्च

Free plan: 25 credit/महीना (1 credit = 1 GB जगह या 1 GB डेटा या 1000 बदलाव)। एक फ़ोटो लगभग 100-300 KB है, इसलिए हज़ारों प्रोफ़ाइल तक मुफ़्त में चलेगा।
