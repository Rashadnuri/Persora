import { route } from "@/server/http/handler";
import { noContent } from "@/server/http/response";

/** POST /api/auth/sign-out — revokes this session's refresh token and clears the auth cookies. */
export const POST = route(async ({ requestId, auth }) => {
  const supabase = auth().client;
  await supabase.auth.signOut({ scope: "local" });
  return noContent(requestId);
}, { auth: "optional", csrf: "always" });
