/** Prints a token for someone on the invented ward, in place of a hospital's sign-in page. */
import { sign } from "hono/jwt";
import { STAFF } from "../src/demo/seed.ts";

const name = process.argv[2] as keyof typeof STAFF;
const secret = process.env.JWT_SECRET;
if (!secret || !(name in STAFF)) {
  console.error(`Usage: JWT_SECRET=… npm run token -- ${Object.keys(STAFF).join("|")}`);
  process.exit(1);
}
const eightHours = 8 * 60 * 60;
console.log(await sign({ sub: STAFF[name], exp: Date.now() / 1000 + eightHours }, secret, "HS256"));
