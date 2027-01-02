"use client";

import {
  IconLogout,
  IconMenu2,
  IconSettingsFilled,
  IconShieldCheckFilled,
  IconTerminal2,
  IconUserFilled,
} from "@tabler/icons-react";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { JigglePicker } from "@/components/ui/jiggle-picker";
import { MenuItem, MenuLink, Popover } from "@/components/ui/menu";
import { signOut } from "@/features/users/actions";
import { useAction } from "@/hooks/use-action";
import { profileOf } from "./nav";
import { useViewer } from "./viewer-provider";

export function useSignOut() {
  const [run] = useAction(signOut, {
    // A full load, so nothing of theirs stays in memory.
    onSuccess: () => window.location.assign("/"),
    toast: true,
  });
  return () => void run();
}

export function AccountMenu() {
  const viewer = useViewer();
  const leave = useSignOut();
  return (
    <Popover
      label={viewer ? "Account" : "Menu"}
      buttonClassName="size-9 bg-raised text-ink"
      trigger={
        viewer ? (
          <Avatar user={viewer} className="size-9" />
        ) : (
          <IconMenu2 size={20} stroke={2.75} />
        )
      }
    >
      {viewer ? (
        <>
          <div className="px-3 pb-2.5 pt-2">
            <p className="lettering truncate text-xl leading-tight text-ink">
              {viewer.name}
            </p>
            {viewer.handle ? (
              <p className="truncate text-[13px] text-ink-2">
                @{viewer.handle}
              </p>
            ) : null}
          </div>
          <MenuLink href={profileOf(viewer)}>
            <IconUserFilled />
            Your profile
          </MenuLink>
          <MenuLink href="/settings">
            <IconSettingsFilled />
            Settings
          </MenuLink>
        </>
      ) : null}
      {viewer?.hasAdminAccess ? (
        <MenuLink href={viewer.isGlobalAdmin ? "/admin" : "/admin/events"}>
          <IconShieldCheckFilled />
          Admin
        </MenuLink>
      ) : null}
      <MenuLink href="/developer">
        <IconTerminal2 stroke={2.25} />
        API
      </MenuLink>
      {viewer ? (
        <MenuItem onClick={leave}>
          <IconLogout stroke={2.25} />
          Sign out
        </MenuItem>
      ) : null}
      <div className="mt-1 border-t border-line px-3 pb-3 pt-3">
        <p className="mb-2 text-[13px] font-semibold text-ink-2">Jiggle</p>
        <JigglePicker small />
      </div>
      <div className="flex gap-4 border-t border-line px-3 pb-1 pt-3 text-[13px] font-medium text-ink-3 *:hover:text-ink">
        <Link href="/privacy">Privacy</Link>
        <Link href="/imprint">Imprint</Link>
      </div>
    </Popover>
  );
}
