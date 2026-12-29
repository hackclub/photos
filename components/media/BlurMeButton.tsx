"use client";
import { IconEyeOff } from "@tabler/icons-react";
import { buttonClass } from "@/components/ui/button-class";

export default function BlurMeButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("blur-me-toggle"))}
      className={buttonClass("secondary")}
    >
      <IconEyeOff size={18} stroke={2.5} />
      Blur me
    </button>
  );
}
