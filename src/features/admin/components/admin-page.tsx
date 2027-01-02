import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page";

export const AdminPage = ({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <>
    <PageHeader title={title} description={description} actions={actions} />
    <div className="px-4 pb-8 sm:px-6">{children}</div>
  </>
);
