/**
 * Manage who may use the dashboard.
 *
 *   npx tsx scripts/invite.ts                     # list invited addresses
 *   npx tsx scripts/invite.ts add someone@x.com   # invite (they then create an account)
 *   npx tsx scripts/invite.ts remove someone@x.com
 *
 * Public sign-up is off, so an invited person's account has to be created by
 * the owner in Supabase (Authentication → Users → Add user / Invite user).
 * Being on this list is what lets that account see any data.
 */
process.loadEnvFile(".env.local");

import { createAdminClient } from "../src/lib/supabase/admin";

async function main() {
  const [command, rawEmail] = process.argv.slice(2);
  const admin = createAdminClient();
  const email = rawEmail?.trim().toLowerCase();

  if (command === "add" && email) {
    const { error } = await admin.from("app_users").upsert({ email, note: "invited via script" });
    if (error) throw new Error(error.message);
    console.log(`Invited ${email}.`);
  } else if (command === "remove" && email) {
    const { error } = await admin.from("app_users").delete().eq("email", email);
    if (error) throw new Error(error.message);
    console.log(`Removed ${email}. Their account can still log in but sees nothing.`);
  } else if (command) {
    console.error("usage: npx tsx scripts/invite.ts [add|remove <email>]");
    process.exit(1);
  }

  const { data } = await admin.from("app_users").select("email, added_at").order("added_at");
  console.log(`\nInvited (${data?.length ?? 0}):`);
  for (const row of data ?? []) console.log(`  ${row.email}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
