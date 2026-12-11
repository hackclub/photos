"use client";
import { IconFile, IconX } from "@tabler/icons-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import UserAvatar from "@/components/ui/UserAvatar";

interface User {
  name: string;
  email?: string;
  slackId?: string | null;
}
interface Upload {
  id: string;
  thumbnailUrl?: string | null;
  thumbnailS3Key?: string | null;
  s3Key?: string;
}
interface Props {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  user?: User;
  uploads?: Upload[];
  stats?: {
    photos: number;
    videos: number;
    likes: number;
    events: number;
  };
}
export default function DeleteAccountModal({
  isOpen,
  onClose,
  onConfirm,
  user,
  uploads = [],
  stats,
}: Props) {
  const [step, setStep] = useState(0);
  const [timer, setTimer] = useState(5);
  const [deletingIndex, setDeletingIndex] = useState(-1);
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const holdIntervalRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (isOpen) {
      setStep(0);
      setTimer(5);
      setDeletingIndex(-1);
      setHoldProgress(0);
      setIsHolding(false);
    }
  }, [isOpen]);
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (step < 2 && timer > 0) {
      interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000) as unknown as NodeJS.Timeout;
    }
    return () => clearInterval(interval);
  }, [step, timer]);
  useEffect(() => {
    if (step === 3) {
      const totalItems = Math.min(uploads.length, 50);
      let current = 0;
      const interval = setInterval(() => {
        setDeletingIndex(current);
        current++;
        if (current > totalItems + 5) {
          clearInterval(interval);
          setTimeout(() => {
            onConfirm();
          }, 1000);
        }
      }, 100);
      return () => clearInterval(interval);
    }
  }, [step, onConfirm, uploads.length]);
  const handleNext = () => {
    if (step === 0) {
      setStep(1);
      setTimer(5);
    } else if (step === 1) {
      setStep(2);
    }
  };
  const handleHoldStart = () => {
    if (holdProgress >= 100) return;
    setIsHolding(true);
  };
  const handleHoldEnd = () => {
    if (holdProgress >= 100) return;
    setIsHolding(false);
  };
  useEffect(() => {
    if (isHolding) {
      holdIntervalRef.current = setInterval(() => {
        setHoldProgress((prev) => {
          if (prev >= 100) {
            if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
            setStep(3);
            return 100;
          }
          return prev + 0.133;
        });
      }, 20) as unknown as NodeJS.Timeout;
    } else {
      if (holdIntervalRef.current) {
        clearInterval(holdIntervalRef.current);
      }
      setHoldProgress(0);
    }
    return () => {
      if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
    };
  }, [isHolding]);
  if (!isOpen) return null;
  const secondary =
    "h-10 w-full rounded-ctl border border-line bg-raised text-sm font-medium text-ink transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="relative flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h3 className="text-base font-semibold text-ink">Delete account</h3>
          {step !== 3 && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
            >
              <IconX size={18} stroke={1.75} />
            </button>
          )}
        </div>

        <div className="overflow-y-auto p-5">
          {step === 0 && (
            <div className="space-y-5 text-center">
              {user && (
                <div className="flex justify-center">
                  <UserAvatar user={user} size="xl" className="opacity-60" />
                </div>
              )}
              <div className="space-y-1.5">
                <h4 className="text-base font-semibold text-ink">
                  Are you sure?
                </h4>
                <p className="text-sm text-ink-2">
                  This will permanently delete your profile, including your
                  avatar, bio, and all your settings.
                </p>
              </div>
              <button
                type="button"
                onClick={handleNext}
                disabled={timer > 0}
                className={secondary}
              >
                {timer > 0 ? `Please wait ${timer}s…` : "Yes, continue"}
              </button>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-1.5 text-center">
                <h4 className="text-base font-semibold text-ink">Your data</h4>
                <p className="text-sm text-ink-2">
                  All your uploaded content will be permanently removed.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {uploads.slice(0, 6).map((upload, i) => {
                  const url = upload.thumbnailUrl;
                  return (
                    <div
                      key={i}
                      className="relative aspect-square overflow-hidden rounded-ctl bg-raised"
                    >
                      {url ? (
                        <Image
                          src={url}
                          alt="Preview"
                          fill
                          sizes="128px"
                          className="object-cover opacity-60"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center text-ink-3">
                          <IconFile size={24} stroke={1.5} />
                        </div>
                      )}
                    </div>
                  );
                })}
                {uploads.length > 6 && (
                  <div className="flex aspect-square items-center justify-center rounded-ctl bg-raised text-xs font-medium text-ink-3">
                    +{uploads.length - 6} more
                  </div>
                )}
                {uploads.length === 0 && (
                  <div className="col-span-3 py-6 text-center text-sm text-ink-3">
                    No files to delete
                  </div>
                )}
              </div>

              {stats && (
                <div className="flex justify-center gap-8 text-center">
                  {[
                    ["Photos", stats.photos],
                    ["Videos", stats.videos],
                    ["Likes", stats.likes],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span className="block text-lg font-medium tabular-nums text-ink">
                        {value}
                      </span>
                      <span className="text-xs text-ink-3">{label}</span>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleNext}
                disabled={timer > 0}
                className={secondary}
              >
                {timer > 0
                  ? `Reviewing files (${timer}s)…`
                  : "I understand, delete everything"}
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-1.5 text-center">
                <h4 className="text-base font-semibold text-ink">
                  Final confirmation
                </h4>
                <p className="text-sm text-ink-2">
                  Hold the button below to fully delete your profile.
                </p>
              </div>

              {user && (
                <div
                  className="flex justify-center py-2"
                  style={{
                    opacity: Math.max(0.2, 1 - holdProgress / 100),
                    filter: `grayscale(${holdProgress}%)`,
                  }}
                >
                  <UserAvatar user={user} size="xl" />
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  onMouseDown={handleHoldStart}
                  onMouseUp={handleHoldEnd}
                  onMouseLeave={handleHoldEnd}
                  onTouchStart={handleHoldStart}
                  onTouchEnd={handleHoldEnd}
                  className="relative h-11 w-full select-none overflow-hidden rounded-ctl border border-line bg-raised text-sm font-medium text-ink transition-colors hover:bg-hover"
                >
                  <div
                    className="absolute inset-y-0 left-0 bg-red-600 transition-all duration-75 ease-linear"
                    style={{
                      width: `${holdProgress}%`,
                      opacity: isHolding ? 1 : 0,
                    }}
                  />
                  <span className="relative z-10">
                    {holdProgress > 0
                      ? holdProgress > 95
                        ? "Goodbye"
                        : `Hold for ${Math.ceil((15 * (100 - holdProgress)) / 100)} more seconds`
                      : "Hold to delete data"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 w-full rounded-ctl text-sm text-ink-2 transition-colors hover:text-ink"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col items-center space-y-3 py-10 text-center">
              <LoadingSpinner size="lg" />
              <h4 className="text-sm font-medium text-ink">
                Deleting your data…
              </h4>
              <p className="text-xs text-ink-3">
                Goodbye, {user?.name?.split(" ")[0]}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
