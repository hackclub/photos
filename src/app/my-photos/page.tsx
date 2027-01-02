import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";

export default async function MyPhotosPage() {
  const session = await getSession();

  if (!session?.handle) {
    redirect("/");
  }

  redirect(`/users/${session.handle}`);
}
