"use client";
import { IconCheck } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useDebounce } from "use-debounce";
import { FaceOnboarding } from "@/components/face/FaceOnboarding";
import { type Found, FoundPhotos } from "@/components/face/FoundPhotos";
import { BrandWordmark } from "@/components/ui/BrandWordmark";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [handle, setHandle] = useState("");
  const [pledgeText, setPledgeText] = useState("");
  const [debouncedHandle] = useDebounce(handle, 500);
  const [isHandleAvailable, setIsHandleAvailable] = useState<boolean | null>(
    null,
  );
  const [isCheckingHandle, setIsCheckingHandle] = useState(false);
  const [alreadyOnboarded, setAlreadyOnboarded] = useState(false);
  // undefined = still searching, null = nothing found / search failed.
  const [found, setFound] = useState<Found | null | undefined>(undefined);

  // The results page only appears when photos were already found by the time
  // the person finishes the rules. Never wait on it, never show a spinner.
  const hasFound = Boolean(found && found.count > 0);

  // The scan is the real enrollment. Searching starts right away and runs
  // while the person reads the rules, so the result is usually ready later.
  const startSearch = useCallback((scanId: string) => {
    setFound(undefined);
    fetch("/api/face/discover", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scanId }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => setFound((result as Found | null) ?? null))
      .catch(() => setFound(null));
    setStep(3);
  }, []);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((res) => res.json())
      .then((data) => {
        if (data.user?.handle) {
          setAlreadyOnboarded(true);
          track("onboarding_already_completed");
        } else if (!data.user && !data.onboardingUser) {
          router.push("/");
        } else {
          track("onboarding_started", {
            has_existing_user: Boolean(data.user),
            has_onboarding_user: Boolean(data.onboardingUser),
          });
        }
      });
  }, [router]);

  useEffect(() => {
    track("onboarding_step_viewed", {
      step,
    });
  }, [step]);

  useEffect(() => {
    if (debouncedHandle.length < 3) {
      setIsHandleAvailable(null);
      return;
    }
    const checkHandle = async () => {
      setIsCheckingHandle(true);
      try {
        const { checkHandleAvailability } = await import(
          "@/app/actions/onboarding"
        );
        const result = await checkHandleAvailability(debouncedHandle);
        setIsHandleAvailable(result.available);
        setError(result.available ? "" : result.error || "Handle unavailable");
      } catch (err) {
        logger.error(err);
        setError("Failed to verify handle availability");
      } finally {
        setIsCheckingHandle(false);
      }
    };
    checkHandle();
  }, [debouncedHandle]);

  const handleNext = async () => {
    if (step === 1) {
      if (!isHandleAvailable || handle.length < 3) return;
      setLoading(true);
      try {
        const { checkHandleAvailability } = await import(
          "@/app/actions/onboarding"
        );
        const result = await checkHandleAvailability(handle);
        if (!result.available) {
          setIsHandleAvailable(false);
          setError(result.error || "Handle is unavailable");
          return;
        }
        // The account exists from here on, so the face scan step has a user.
        const { completeOnboarding } = await import("@/app/actions/onboarding");
        const created = await completeOnboarding({ handle });
        if (!created.success) {
          track("onboarding_failed", {
            handle_length: handle.length,
            error: created.error || "unknown",
          });
          setError(created.error || "Failed to create your account");
          return;
        }
        track("onboarding_account_created", { handle_length: handle.length });
      } catch (err) {
        logger.error(err);
        setError("Failed to verify handle availability");
        return;
      } finally {
        setLoading(false);
      }
    }
    track("onboarding_next_clicked", {
      from_step: step,
      handle_length: handle.length,
      handle_available: isHandleAvailable ?? null,
    });
    setStep((current) => (current === 3 && !hasFound ? 5 : current + 1));
  };

  const handleBack = () => {
    track("onboarding_back_clicked", {
      from_step: step,
    });
    setStep((current) => (current === 5 && !hasFound ? 3 : current - 1));
  };

  const handleSubmit = () => {
    track("onboarding_completed", { handle_length: handle.length });
    window.location.href = "/";
  };

  const input =
    "h-9 w-full rounded-ctl border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong";

  if (alreadyOnboarded) {
    return (
      <div className="flex min-h-[80dvh] items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-7 text-center">
          <h1 className="text-lg font-semibold text-ink">You're all set</h1>
          <p className="mt-2 text-sm text-ink-2">
            Your profile is already set up.
          </p>
          <Button
            variant="primary"
            className="mt-6 w-full"
            onClick={() => {
              window.location.href = "/";
            }}
          >
            Go to photos
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[80dvh] items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            Welcome to
            <BrandWordmark className="mx-auto mt-3 w-[360px]" />
          </h1>
          <p className="mt-3 text-xs text-ink-3">
            Step {hasFound || step < 4 ? step : step - 1} of {hasFound ? 6 : 5}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-6">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Choose a handle
                </h2>
                <p className="mt-1 text-sm text-ink-2">
                  This is your public identity across the app.
                </p>
              </div>

              <div>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-ink-3">
                    @
                  </span>
                  <input
                    type="text"
                    value={handle}
                    onChange={(e) => {
                      setHandle(e.target.value.toLowerCase());
                      setError("");
                    }}
                    className={`${input} pl-7 pr-9 ${
                      isHandleAvailable === false ? "border-red-500/60" : ""
                    }`}
                    placeholder="your_handle"
                  />
                  <div className="absolute inset-y-0 right-3 flex items-center">
                    {isCheckingHandle ? (
                      <LoadingSpinner size="sm" />
                    ) : isHandleAvailable === true ? (
                      <IconCheck
                        size={16}
                        stroke={2}
                        className="text-emerald-400"
                      />
                    ) : null}
                  </div>
                </div>
                {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
              </div>

              <Button
                variant="primary"
                className="w-full"
                onClick={handleNext}
                disabled={!isHandleAvailable || loading}
              >
                Continue
              </Button>
            </div>
          )}

          {step === 2 && (
            <FaceOnboarding onScanned={startSearch} onSkip={() => setStep(3)} />
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Community guidelines
                </h2>
                <p className="mt-1 text-sm text-ink-2">
                  Keep uploads respectful and privacy-safe.
                </p>
              </div>

              <div className="space-y-4 rounded-ctl border border-line bg-canvas p-4 text-sm">
                <p className="text-ink">
                  Hack Club Photos is for sharing memories safely.
                </p>
                <ul className="list-inside list-disc space-y-1 text-ink-2">
                  <li>No harassment or hate speech</li>
                  <li>No inappropriate or NSFW content</li>
                  <li>Respect everyone&apos;s privacy</li>
                </ul>
                <div className="border-t border-line pt-4">
                  <label
                    htmlFor="pledge"
                    className="mb-1.5 block select-none text-[13px] font-medium text-ink-2"
                  >
                    Type &quot;I will be respectful&quot; to pledge
                  </label>
                  <input
                    id="pledge"
                    type="text"
                    value={pledgeText}
                    onChange={(e) => setPledgeText(e.target.value)}
                    className={input}
                    placeholder="I will be respectful"
                    onPaste={(e) => {
                      e.preventDefault();
                      setError("Please type it out.");
                      setTimeout(() => setError(""), 2000);
                    }}
                  />
                  {error && (
                    <p className="mt-2 text-sm text-red-400">{error}</p>
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                <Button className="flex-1" onClick={handleBack}>
                  Back
                </Button>
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={handleNext}
                  disabled={pledgeText.toLowerCase() !== "i will be respectful"}
                >
                  I promise
                </Button>
              </div>
            </div>
          )}

          {step === 4 && (
            <FoundPhotos
              found={found}
              onContinue={handleNext}
              onBack={handleBack}
            />
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Platform basics
                </h2>
                <p className="mt-1 text-sm text-ink-2">
                  The operational rules that keep the app safe.
                </p>
              </div>

              <dl className="divide-y divide-line rounded-ctl border border-line bg-canvas">
                {[
                  [
                    "Storage limits",
                    "Accounts start with 50GB by default to prevent abuse.",
                  ],
                  [
                    "Albums and uploads",
                    "Album membership and admin roles determine upload access.",
                  ],
                  [
                    "Public identity",
                    "The app exposes handles and Slack avatars, not auth names.",
                  ],
                ].map(([title, body]) => (
                  <div key={title} className="px-4 py-3">
                    <dt className="text-sm font-medium text-ink">{title}</dt>
                    <dd className="mt-0.5 text-sm text-ink-2">{body}</dd>
                  </div>
                ))}
              </dl>

              <div className="flex gap-2">
                <Button className="flex-1" onClick={handleBack}>
                  Back
                </Button>
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={handleNext}
                >
                  Got it
                </Button>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold text-ink">Confirm</h2>
                <p className="mt-1 text-sm text-ink-2">
                  Your profile will use this public handle.
                </p>
              </div>
              <div className="space-y-3 rounded-ctl border border-line bg-canvas p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-ink-3">Handle</span>
                  <span className="font-mono text-ink">@{handle}</span>
                </div>
                <p className="text-xs text-ink-3">
                  By continuing, you agree to the{" "}
                  <a
                    className="text-ink-2 underline underline-offset-2 hover:text-ink"
                    href="https://hackclub.com/privacy-and-terms"
                  >
                    Privacy Policy
                  </a>{" "}
                  and{" "}
                  <a
                    className="text-ink-2 underline underline-offset-2 hover:text-ink"
                    href="https://hackclub.com/conduct"
                  >
                    Code of Conduct
                  </a>
                  .
                </p>
              </div>
              {error && <p className="text-sm text-red-400">{error}</p>}
              <div className="flex gap-2">
                <Button className="flex-1" onClick={handleBack}>
                  Back
                </Button>
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={handleSubmit}
                >
                  Finish
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
