"use client";

import { useState } from "react";

type Target = { target: { value: string } };

/** What's been filled in so far. `bind` connects a text field to its value. */
export function useForm<T extends object>(initial: T) {
  const [values, setValues] = useState(initial);
  const set = (changes: Partial<T>) =>
    setValues((current) => ({ ...current, ...changes }));
  const bind = <K extends keyof T & string>(name: K) => ({
    name,
    value: values[name] as string & T[K],
    onChange: (event: Target) =>
      set({ [name]: event.target.value } as unknown as Partial<T>),
  });
  return { values, set, bind };
}
