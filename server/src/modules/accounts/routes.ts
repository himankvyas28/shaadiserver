import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { HttpError } from "../../http-error.ts";
import { currentAccount, isAdmin } from "../../middleware/auth.ts";
import type { Storage } from "../photos/storage.ts";
import { deleteAccounts } from "./cleanup.ts";

export function accountRoutes(auth: RequestHandler, storage: Storage): Router {
  const router = Router();

  /** सदस्य अपना खाता और प्रोफ़ाइल हमेशा के लिए मिटाए। गलती से न हो, इसलिए confirm ज़रूरी। */
  router.delete("/me", auth, async (req, res) => {
    const account = currentAccount(res);
    const input = z.object({ confirm: z.string().optional() }).parse(req.body ?? {});
    if (input.confirm !== "DELETE") throw new HttpError(400, "confirm_needed");
    // एडमिन पहले एडमिन से हटे, ताकि पैनल बिना सुपर एडमिन के न रह जाए
    if (isAdmin(account)) throw new HttpError(409, "is_admin");
    await deleteAccounts([account._id], storage);
    res.status(204).end();
  });

  return router;
}
