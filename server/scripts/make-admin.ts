// पहला (या कोई भी) सुपर एडमिन बनाता है। पैनल से एडमिन जोड़ने के लिए पहले एक सुपर एडमिन चाहिए।
// चलाएँ: npm run make-admin -w server -- aapka.email@gmail.com "नाम"
// (मोबाइल OTP लॉगिन चालू हो तो email की जगह मोबाइल नंबर भी चलता है)
import { parseLoginId } from "@samaj/shared";
import { connectDb, disconnectDb } from "../src/config/db.ts";
import { loadEnv } from "../src/config/env.ts";
import { Account } from "../src/models/index.ts";
import { prepareDatabase } from "../src/models/prepare.ts";

const [rawLogin, ...nameParts] = process.argv.slice(2);
const login = parseLoginId(rawLogin ?? "");
const name = nameParts.join(" ").trim();
if (!login || name.length < 2) {
  console.error('ऐसे चलाएँ: npm run make-admin -w server -- aapka.email@gmail.com "पूरा नाम"');
  process.exit(1);
}

const env = loadEnv();
await connectDb(env.MONGO_URI, env.MONGO_DB);
try {
  await prepareDatabase();
  const account = (await Account.findOne(login)) ?? new Account({ name, ...login });
  account.role = "super_admin";
  account.status = "active";
  await account.save();
  const id = "email" in login ? login.email : login.mobile;
  console.log(`सुपर एडमिन तैयार: ${account.name} (${id}), database "${env.MONGO_DB}"`);
  if ("email" in login) console.log("अब इसी email से Google या Email-Password से अंदर आएँ।");
} finally {
  await disconnectDb();
}
