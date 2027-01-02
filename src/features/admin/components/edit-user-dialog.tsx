"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Problem, Select, Textarea } from "@/components/ui/field";
import { updateUser } from "@/features/admin/actions";
import type { AdminUser } from "@/features/admin/queries";
import { SocialFields } from "@/features/users/components/social-fields";
import { filledIn, type SocialLinks } from "@/features/users/lib/socials";
import { useAction } from "@/hooks/use-action";
import { useForm } from "@/hooks/use-form";

const GB = 1024 ** 3;
const UNLIMITED = -1;
const PRESETS = [50 * GB, 100 * GB, UNLIMITED];

export function EditUserDialog({
  user,
  onClose,
}: {
  user: AdminUser;
  onClose: () => void;
}) {
  const { handle } = user;
  const { values, set, bind } = useForm({
    preferredName: user.preferredName ?? "",
    handle: handle ?? "",
    slackId: user.slackId ?? "",
    bio: user.bio ?? "",
    socialLinks: (user.socialLinks ?? {}) as SocialLinks,
    storageLimit: Number(user.storageLimit),
  });
  const { socialLinks, storageLimit } = values;
  const [custom, setCustom] = useState(!PRESETS.includes(storageLimit));
  const [save, { pending, error }] = useAction(
    () =>
      updateUser(user.id, {
        ...values,
        // People who haven't picked one yet don't have one.
        handle: values.handle || undefined,
        socialLinks: filledIn(socialLinks),
      }),
    { onSuccess: onClose },
  );
  return (
    <Dialog
      title="Edit user"
      size="md"
      onClose={onClose}
      locked={pending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="edit-user"
            variant="primary"
            pending={pending && "Saving…"}
          >
            Save
          </Button>
        </>
      }
    >
      <form id="edit-user" action={() => void save()} className="space-y-5">
        <Problem>{error}</Problem>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            <Input {...bind("preferredName")} placeholder={user.name} />
          </Field>
          <Field label="Username">
            <Input {...bind("handle")} prefix="@" spellCheck={false} />
          </Field>
          <Field label="Slack ID">
            <Input
              {...bind("slackId")}
              className="font-mono"
              placeholder="U0123456789"
            />
          </Field>
          <Field label="Storage">
            <span className="flex gap-2">
              <Select
                className="flex-1"
                value={custom ? "custom" : storageLimit}
                onChange={({ target }) => {
                  setCustom(target.value === "custom");
                  if (target.value !== "custom") {
                    set({ storageLimit: Number(target.value) });
                  } else if (storageLimit === UNLIMITED) {
                    set({ storageLimit: 50 * GB });
                  }
                }}
              >
                <option value={50 * GB}>50 GB, like everyone</option>
                <option value={100 * GB}>100 GB</option>
                <option value={UNLIMITED}>Unlimited</option>
                <option value="custom">Something else</option>
              </Select>
              {custom ? (
                <Input
                  type="number"
                  aria-label="Gigabytes"
                  min={1}
                  step="any"
                  required
                  suffix="GB"
                  className="flex-1"
                  defaultValue={Number((storageLimit / GB).toFixed(2))}
                  onChange={({ target }) =>
                    target.valueAsNumber > 0 &&
                    set({
                      storageLimit: Math.floor(target.valueAsNumber * GB),
                    })
                  }
                />
              ) : null}
            </span>
          </Field>
        </div>
        <Field label="Bio">
          <Textarea {...bind("bio")} maxLength={1000} />
        </Field>
        <SocialFields
          links={socialLinks}
          onChange={(links) => set({ socialLinks: links })}
        />
      </form>
    </Dialog>
  );
}
