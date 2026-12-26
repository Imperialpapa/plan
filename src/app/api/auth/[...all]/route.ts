import { getAuth } from "@/lib/auth";
import { guarded } from "@/lib/respond";

const handler = guarded(async (request) => (await getAuth()).handler(request));

export { handler as GET, handler as POST };
