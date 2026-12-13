import { DEFAULT_REPORT_THRESHOLD } from "@samaj/shared";
import { Account, ALL_MODELS, Setting } from "./index.ts";

/** collections और indexes बनाता है, और शुरू की सेटिंग डालता है। बार-बार चलाना सुरक्षित है। */
export async function prepareDatabase(): Promise<void> {
  await migrateAccountMobileIndex();
  for (const model of ALL_MODELS) {
    await model.init();
  }
  await Setting.updateOne(
    { key: "reportThreshold" },
    { $setOnInsert: { value: DEFAULT_REPORT_THRESHOLD } },
    { upsert: true },
  );
}

/**
 * पहले हर खाते का मोबाइल ज़रूरी था (mobile_1 सीधा unique)। अब email वाले खातों में मोबाइल नहीं होता,
 * इसलिए पुराना index हटाकर "सिर्फ़ जिनमें मोबाइल है" वाला बनता है।
 */
async function migrateAccountMobileIndex(): Promise<void> {
  const collection = Account.collection;
  const indexes = await collection.indexes().catch(() => []);
  const old = indexes.find((index) => index.name === "mobile_1" && !index.partialFilterExpression);
  if (old) await collection.dropIndex("mobile_1");
}
