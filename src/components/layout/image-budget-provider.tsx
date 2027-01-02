"use client";

import { createContext, useContext, useLayoutEffect, useState } from "react";

// Start conservatively during server rendering and until capabilities are known.
const ImageBudgetContext = createContext(true);

export function ImageBudgetProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [constrained, setConstrained] = useState(true);
  // Before anything asks for a picture, or it would ask for two sizes.
  useLayoutEffect(() => {
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: EventTarget & { saveData?: boolean };
    };
    const update = () => {
      setConstrained(
        nav.connection?.saveData === true ||
          (nav.deviceMemory !== undefined && nav.deviceMemory <= 4) ||
          (nav.deviceMemory === undefined &&
            (nav.hardwareConcurrency || 2) <= 4),
      );
    };
    update();
    nav.connection?.addEventListener("change", update);
    return () => nav.connection?.removeEventListener("change", update);
  }, []);
  return (
    <ImageBudgetContext.Provider value={constrained}>
      {children}
    </ImageBudgetContext.Provider>
  );
}

export function useConstrainedImages() {
  return useContext(ImageBudgetContext);
}
