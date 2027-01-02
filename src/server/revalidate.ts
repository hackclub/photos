import { revalidatePath } from "next/cache";

/** Nothing is cached on the server. This makes the browser ask again. */
export const refreshPages = () => revalidatePath("/", "layout");
