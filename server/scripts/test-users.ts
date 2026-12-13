// Test के लिए नक़ली खाते: 1 सुपर एडमिन, 2 एडमिन, 2 लड़के, 2 लड़कियाँ (पूरी चालू प्रोफ़ाइल, फ़ोटो के साथ)।
// बनाना:  npm run test-users -w server
// हटाना:  npm run test-users -w server -- --remove
// सिर्फ़ नीचे लिखे नंबर छूता है। असली SMS सेवा जोड़ने से पहले इन्हें हटा दें।
import type { AddressInfo } from "node:net";
import type { Types } from "mongoose";
import sharp from "sharp";
import { createApp, DEFAULT_UPLOAD_DIR } from "../src/app.ts";
import { connectDb, disconnectDb } from "../src/config/db.ts";
import { loadEnv } from "../src/config/env.ts";
import { Account, Profile } from "../src/models/index.ts";
import { deleteAccounts } from "../src/modules/accounts/cleanup.ts";
import { prepareDatabase } from "../src/models/prepare.ts";
import { storageFromEnv } from "../src/modules/photos/cloudinary.ts";

type Role = "super_admin" | "admin" | "member";

interface TestUser {
  mobile: string;
  /** लॉगिन स्क्रीन के "test खाते" बटन इसी से (सिर्फ़ AUTH_MODE=dev) */
  email: string;
  name: string;
  role: Role;
  profile?: Record<string, unknown> & { relation: string; firstName: string; gender: "male" | "female" };
  color?: string;
}

export const TEST_USERS: TestUser[] = [
  { mobile: "+919000000001",
    email: "superadmin@test.samaj16kheda.example", name: "Test Super Admin", role: "super_admin" },
  { mobile: "+919000000002",
    email: "admin1@test.samaj16kheda.example", name: "Test Admin Ek", role: "admin" },
  { mobile: "+919000000003",
    email: "admin2@test.samaj16kheda.example", name: "Test Admin Do", role: "admin" },
  {
    mobile: "+919000000011",
    email: "rohan@test.samaj16kheda.example",
    name: "Test Ramesh (Rohan ke pita)",
    role: "member",
    color: "#7a1f2b",
    profile: {
      relation: "father", gender: "male", firstName: "Rohan", surname: "Test", dob: "1997-04-12",
      heightCm: 175, maritalStatus: "never_married", manglik: "no", nativePlace: "Test Gaon Ek",
      gotra: "Kashyap", education: "B.Tech", occupation: "Software Engineer", city: "Indore",
      about: "TEST प्रोफ़ाइल: शांत स्वभाव, संयुक्त परिवार।", address: "1, Test Colony, Indore",
      family: { fatherName: "Test Ramesh", motherName: "Test Sunita" },
    },
  },
  {
    mobile: "+919000000012",
    email: "amit@test.samaj16kheda.example",
    name: "Test Amit",
    role: "member",
    color: "#3b5bdb",
    profile: {
      relation: "self", gender: "male", firstName: "Amit", surname: "Test", dob: "1995-09-01",
      heightCm: 170, maritalStatus: "never_married", manglik: "partial", nativePlace: "Test Gaon Do",
      gotra: "Bharadwaj", education: "M.Com", occupation: "Vyapar", city: "Ujjain",
      about: "TEST प्रोफ़ाइल: अपना व्यापार है।", address: "2, Test Market, Ujjain",
      family: { fatherName: "Test Suresh" },
    },
  },
  {
    mobile: "+919000000021",
    email: "priya@test.samaj16kheda.example",
    name: "Test Mahesh (Priya ke pita)",
    role: "member",
    color: "#c96a0b",
    profile: {
      relation: "father", gender: "female", firstName: "Priya", surname: "Test", dob: "1998-02-20",
      heightCm: 160, maritalStatus: "never_married", manglik: "no", nativePlace: "Test Gaon Teen",
      gotra: "Vashishtha", education: "M.A.", occupation: "Teacher", city: "Nagda",
      about: "TEST प्रोफ़ाइल: पढ़ाई और घर दोनों में रुचि।", address: "3, Test Nagar, Nagda",
      family: { fatherName: "Test Mahesh", motherName: "Test Kamla" },
    },
  },
  {
    mobile: "+919000000022",
    email: "neha@test.samaj16kheda.example",
    name: "Test Geeta (Neha ki mata)",
    role: "member",
    color: "#c9a227",
    profile: {
      relation: "mother", gender: "female", firstName: "Neha", surname: "Test", dob: "1999-11-05",
      heightCm: 157, maritalStatus: "never_married", manglik: "yes", nativePlace: "Test Gaon Char",
      gotra: "Kashyap", education: "B.Sc Nursing", occupation: "Nurse", city: "Indore",
      about: "TEST प्रोफ़ाइल: अस्पताल में नौकरी।", address: "4, Test Vihar, Indore",
      family: { fatherName: "Test Dinesh", motherName: "Test Geeta" },
    },
  },
];

const env = loadEnv();
if (env.NODE_ENV === "production") {
  console.error("production database पर test खाते नहीं बनते।");
  process.exit(1);
}
const remove = process.argv.includes("--remove");
const mobiles = TEST_USERS.map((user) => user.mobile);
const storage = storageFromEnv(env, DEFAULT_UPLOAD_DIR);

async function photo(color: string, label: string): Promise<FormData> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800">
    <rect width="600" height="800" fill="${color}"/>
    <circle cx="300" cy="300" r="140" fill="#f1d2b0"/>
    <rect x="150" y="470" width="300" height="330" rx="80" fill="#fff8ee"/>
    <text x="300" y="120" font-size="64" text-anchor="middle" font-family="sans-serif" fill="#fff">TEST</text>
    <text x="300" y="740" font-size="56" text-anchor="middle" font-family="sans-serif" fill="#7a1f2b">${label}</text>
  </svg>`;
  const bytes = await sharp(Buffer.from(svg)).jpeg().toBuffer();
  const form = new FormData();
  form.append("photo", new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }), "test.jpg");
  return form;
}

async function removeAll() {
  const accounts = await Account.find({ mobile: { $in: mobiles } }, { _id: 1 });
  const result = await deleteAccounts(accounts.map((account) => account._id as Types.ObjectId), storage);
  console.log(`हटा दिए: ${result.accounts} test खाते, ${result.profiles} प्रोफ़ाइल, ${result.photos} फ़ोटो।`);
}

async function createAll() {
  // बीच का API server इसी प्रक्रिया में, ताकि प्रोफ़ाइल के सारे नियम वही लगें जो ऐप में
  const app = createApp({ corsOrigins: [], isDbReady: () => true, authMode: "dev", storage });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  const call = async (method: string, path: string, accountId: string, body?: unknown) => {
    const isForm = body instanceof FormData;
    const response = await fetch(base + path, {
      method,
      headers: { "x-dev-account": accountId, ...(body && !isForm ? { "content-type": "application/json" } : {}) },
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(data)}`);
    return data;
  };

  try {
    for (const user of TEST_USERS) {
      let account = await Account.findOne({ mobile: user.mobile });
      if (account && !account.name.startsWith("Test")) {
        console.log(`छोड़ा: ${user.mobile} पहले से किसी और (${account.name}) का है।`);
        continue;
      }
      account ??= await Account.create({ name: user.name, mobile: user.mobile, email: user.email });
      account.email = user.email;
      account.role = user.role;
      account.status = "active";
      await account.save();

      let line = `${user.name}: ${user.role}`;
      if (user.profile) {
        const existing = await Profile.findOne({ "managedBy.accountId": account._id });
        if (existing) {
          line += `, प्रोफ़ाइल पहले से ${existing.memberCode}`;
        } else {
          const id = account.id as string;
          const created = await call("POST", "/profiles", id, { ...user.profile, contactMobile: user.mobile });
          await call("POST", `/profiles/${created.id}/photos`, id, await photo(user.color!, user.profile.firstName));
          await call("POST", `/profiles/${created.id}/photos`, id, await photo("#556b2f", `${user.profile.firstName} 2`));
          const done = await call("POST", `/profiles/${created.id}/submit`, id, { consent: true });
          line += `, प्रोफ़ाइल ${done.memberCode} (${done.status})`;
        }
      }
      console.log(line);
    }
  } finally {
    server.close();
  }
}

await connectDb(env.MONGO_URI, env.MONGO_DB);
try {
  await prepareDatabase();
  console.log(`database "${env.MONGO_DB}"`);
  if (remove) await removeAll();
  else await createAll();
} finally {
  await disconnectDb();
}
