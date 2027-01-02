import { Field, Input } from "@/components/ui/field";
import { SOCIALS, type SocialLinks } from "@/features/users/lib/socials";

/** One field per site. Also in the admin's "Edit user". */
export function SocialFields({
  links,
  onChange,
}: {
  links: SocialLinks;
  onChange: (links: SocialLinks) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {SOCIALS.map(({ key, label, icon: Icon, placeholder = "username" }) => (
        <Field key={key} label={label}>
          <Input
            prefix={<Icon className="mr-2" size={17} />}
            value={links[key] ?? ""}
            placeholder={placeholder}
            maxLength={300}
            onChange={(event) =>
              onChange({ ...links, [key]: event.target.value })
            }
          />
        </Field>
      ))}
    </div>
  );
}
