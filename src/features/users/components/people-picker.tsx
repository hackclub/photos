"use client";

import { IconUserPlus } from "@tabler/icons-react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Combobox } from "@/components/ui/combobox";
import { useDebounced } from "@/hooks/use-debounced";
import { useQuery } from "@/hooks/use-query";
import type { PublicUser } from "@/lib/user-display";

/** Find someone by name or handle. */
export function PeoplePicker({
  onPick,
  exclude = [],
  value,
  placeholder = "Add someone",
  disabled,
  autoFocus,
}: {
  onPick: (person: PublicUser) => void;
  exclude?: readonly string[];
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const wanted = useDebounced(text.trim());
  const ready = text.trim().length > 1;
  const { data, loading, error } = useQuery(
    "people",
    ready && wanted.length > 1 ? wanted : null,
  );
  const people = ready
    ? (data?.filter((person) => !exclude.includes(person.id)) ?? null)
    : null;
  return (
    <Combobox
      text={text}
      onText={setText}
      value={value}
      items={people}
      itemKey={(person) => person.id}
      onPick={onPick}
      loading={ready && loading}
      message={
        error ?? (ready && people && !loading ? "Can't find them." : null)
      }
      placeholder={placeholder}
      disabled={disabled}
      autoFocus={autoFocus}
      icon={<IconUserPlus size={18} stroke={2.25} />}
      renderItem={(person) => (
        <>
          <Avatar user={person} size="sm" />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold text-ink">
              {person.name}
            </span>
            {person.handle ? (
              <span className="block truncate text-[13px] text-ink-2">
                @{person.handle}
              </span>
            ) : null}
          </span>
        </>
      )}
    />
  );
}
