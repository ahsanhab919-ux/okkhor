#!/usr/bin/env node
// Clears the QA admin's TOTP factor so the next sign-in re-enrolls with a fresh secret — needed
// because the automated flow checker can only capture the secret returned by `totp_enroll_required`.
//
//   doppler run --project okkhor --config stg -- npm run qa:reset-totp
import { connect } from "./_db.mjs";

const adminEmail = process.env.ADMIN_EMAIL || process.env.BOOTSTRAP_ADMIN_EMAIL || "admin@okkhor.io";

const { client } = await connect();

const { rowCount } = await client.query(
  `DELETE FROM auth_totp_credentials
   WHERE user_id = (SELECT id FROM auth_users WHERE email = $1)`,
  [adminEmail],
);

console.log(`cleared TOTP credentials for ${adminEmail} (rows=${rowCount})`);

await client.end();
