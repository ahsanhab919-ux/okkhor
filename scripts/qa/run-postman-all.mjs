#!/usr/bin/env node
import { spawn } from "node:child_process";
import path from "node:path";

const postmanBin = path.resolve("node_modules/postman-cli/bin/postman.js");
const envPath = process.env.POSTMAN_ENV || "postman/environments/Local.environment.yaml";
const runCollection = (collection, extraArgs = []) =>
  new Promise((resolve) => {
    const args = [postmanBin, "collection", "run", collection, "-e", envPath, ...extraArgs];
    const child = spawn(process.execPath, args, {
      stdio: "inherit",
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });

const memberEmail = process.env.POSTMAN_MEMBER_EMAIL || "";
const memberPassword = process.env.POSTMAN_MEMBER_PASSWORD || "";
const memberDeviceToken = process.env.POSTMAN_MEMBER_DEVICE_TOKEN || "";
const adminEmail = process.env.POSTMAN_ADMIN_EMAIL || "";
const adminPassword = process.env.POSTMAN_ADMIN_PASSWORD || "";
const ownerTotpSecret = process.env.OWNER_TOTP_SECRET || "";

const memberArgs = [
  ...(memberEmail ? ["--env-var", `member_email=${memberEmail}`] : []),
  ...(memberPassword ? ["--env-var", `member_password=${memberPassword}`] : []),
  ...(memberDeviceToken ? ["--env-var", `member_device_token=${memberDeviceToken}`] : []),
];

const adminArgs = [
  ...(adminEmail ? ["--env-var", `admin_email=${adminEmail}`] : []),
  ...(adminPassword ? ["--env-var", `admin_password=${adminPassword}`] : []),
  ...(ownerTotpSecret ? ["--env-var", `owner_totp_secret=${ownerTotpSecret}`] : []),
];

const runs = [
  ["postman/collections/Okkhor API", []],
  ["postman/collections/Okkhor Member Flow", memberArgs],
  ["postman/collections/Okkhor Frontend Mutations", memberArgs],
  ["postman/collections/Okkhor Staff Admin Flow", adminArgs],
];

for (const [collection, args] of runs) {
  const code = await runCollection(collection, args);
  if (code !== 0) {
    process.exit(code);
  }
}
