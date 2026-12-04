import { cache } from "react";
import { createServerSupabase, getUser } from "@/lib/supabase/server";

/**
 * Whether the logged-in user is on the invite list (public.app_users).
 *
 * Asked of the database as the user, through the same is_invited() function
 * the row-level security policies use, so the app and the database can never
 * disagree about who is allowed in.
 */
export const isInvited = cache(async (): Promise<boolean> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("is_invited");
  return !error && data === true;
});

/**
 * The logged-in user if they are invited, otherwise null.
 *
 * Every server action must use this rather than only checking for a session:
 * actions run with the admin client, so the database's own lock does not
 * protect them, and an uninvited account could otherwise spend Claude credit
 * or send email.
 */
export async function getInvitedUser() {
  const { data: { user } } = await getUser();
  if (!user) return null;
  return (await isInvited()) ? user : null;
}
