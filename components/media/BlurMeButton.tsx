"use client";
import { buttonClass } from "@/components/ui/button-class";
import { HiEyeSlash } from "react-icons/hi2";

export default function BlurMeButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("blur-me-toggle"))}
      className={buttonClass("secondary")}
    >
      <HiEyeSlash className="size-4" />
      Blur me
    </button>
  );
}
