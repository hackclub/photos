"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Problem, Textarea } from "@/components/ui/field";
import { checkHandle, updateProfile } from "@/features/users/actions";
import { filledIn } from "@/features/users/lib/socials";
import type { Profile } from "@/features/users/queries";
import { useAction } from "@/hooks/use-action";
import { useDebounced } from "@/hooks/use-debounced";
import { useForm } from "@/hooks/use-form";
import { plainError } from "@/lib/plain-error";
import { SocialFields } from "./social-fields";

/** Null while it's being looked up, or when it's fine. */
function useHandleProblem(handle: string, profile: Profile) {
  const wanted = useDebounced(handle, 400);
  const [answer, setAnswer] = useState({ handle: "", error: "" });
  useEffect(() => {
    if (!wanted || wanted === profile.handle) return;
    let stale = false;
    void checkHandle(wanted, profile.id).then(({ error }) => {
      if (stale) return;
      setAnswer({ handle: wanted, error: error ? plainError(error) : "" });
    });
    return () => {
      stale = true;
    };
  }, [wanted, profile.handle, profile.id]);
  return (answer.handle === handle && answer.error) || null;
}

export function EditProfileDialog({
  profile,
  onClose,
}: {
  profile: Profile;
  onClose: () => void;
}) {
  const router = useRouter();
  const form = useForm({
    preferredName: profile.preferredName ?? "",
    handle: profile.handle ?? "",
    bio: profile.bio ?? "",
    socialLinks: profile.socialLinks ?? {},
  });
  const { handle, socialLinks } = form.values;
  const handleProblem = useHandleProblem(handle, profile);
  const [save, { pending, error }] = useAction(
    () =>
      updateProfile(profile.id, {
        ...form.values,
        socialLinks: filledIn(socialLinks),
      }),
    {
      onSuccess: () => {
        // The address of this page has the name in it.
        if (handle !== profile.handle) router.replace(`/users/${handle}`);
        onClose();
      },
    },
  );

  return (
    <Dialog
      title="Edit profile"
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
            form="edit-profile"
            variant="primary"
            disabled={Boolean(handleProblem)}
            pending={pending && "Saving"}
          >
            Save
          </Button>
        </>
      }
    >
      <form id="edit-profile" action={() => void save()} className="space-y-5">
        <Problem>{error}</Problem>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" hint="What people see on your photos.">
            <Input
              {...form.bind("preferredName")}
              maxLength={50}
              placeholder={profile.name}
            />
          </Field>
          <Field
            label="Username"
            hint="It's in the link to your profile."
            error={handleProblem}
          >
            <Input
              {...form.bind("handle")}
              prefix="@"
              required
              minLength={3}
              maxLength={20}
              pattern="\w+"
              autoCapitalize="off"
              spellCheck={false}
            />
          </Field>
        </div>
        <Field label="Bio">
          <Textarea
            {...form.bind("bio")}
            maxLength={500}
            placeholder="Say something about yourself"
          />
        </Field>
        <h3 className="lettering pt-2 text-xl text-ink">Find me on</h3>
        <SocialFields
          links={socialLinks}
          onChange={(links) => form.set({ socialLinks: links })}
        />
      </form>
    </Dialog>
  );
}
