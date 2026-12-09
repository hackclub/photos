"use client";
import { useState } from "react";
import { FaLinkedin } from "react-icons/fa";
import { IconWorld, IconX } from "@tabler/icons-react";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import {
  SiBluesky,
  SiDiscord,
  SiGithub,
  SiInstagram,
  SiMastodon,
  SiReddit,
  SiTelegram,
  SiTiktok,
  SiTwitch,
  SiX,
} from "react-icons/si";
import { useDebouncedCallback } from "use-debounce";
import { checkHandleAvailability } from "@/app/actions/onboarding";
import { updateUserProfile } from "@/app/actions/users";
import { Button } from "@/components/ui/kit";
import { logger } from "@/lib/client-logger";

interface EditProfileModalProps {
  user: {
    id: string;
    name: string;
    preferredName?: string | null;
    handle?: string | null;
    bio?: string | null;
    socialLinks?: Record<string, string> | null;
  };
  onClose: () => void;
  onSave: () => void;
}
export default function EditProfileModal({
  user,
  onClose,
  onSave,
}: EditProfileModalProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handleError, setHandleError] = useState<string | null>(null);
  const [checkingHandle, setCheckingHandle] = useState(false);
  const [formData, setFormData] = useState({
    preferredName: user.preferredName || "",
    handle: user.handle || "",
    bio: user.bio || "",
    socials: {
      github: user.socialLinks?.github || "",
      twitter: user.socialLinks?.twitter || "",
      instagram: user.socialLinks?.instagram || "",
      website: user.socialLinks?.website || "",
      bluesky: user.socialLinks?.bluesky || "",
      mastodon: user.socialLinks?.mastodon || "",
      reddit: user.socialLinks?.reddit || "",
      discord: user.socialLinks?.discord || "",
      telegram: user.socialLinks?.telegram || "",
      twitch: user.socialLinks?.twitch || "",
      tiktok: user.socialLinks?.tiktok || "",
      linkedin: user.socialLinks?.linkedin || "",
    },
  });
  const checkHandle = useDebouncedCallback(async (handle: string) => {
    if (!handle || handle === user.handle) {
      setHandleError(null);
      setCheckingHandle(false);
      return;
    }
    setCheckingHandle(true);
    const result = await checkHandleAvailability(handle);
    setCheckingHandle(false);
    if (!result.available) {
      setHandleError(result.error || "Handle is unavailable");
    } else {
      setHandleError(null);
    }
  }, 500);
  const handleSocialChange = (key: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      socials: {
        ...prev.socials,
        [key]: value,
      },
    }));
  };
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (handleError || checkingHandle) return;
    setSaving(true);
    setError(null);
    try {
      if (formData.handle !== user.handle) {
        const result = await checkHandleAvailability(formData.handle);
        if (!result.available) {
          setHandleError(result.error || "Handle is unavailable");
          setSaving(false);
          return;
        }
      }
      const socialLinks: Record<string, string> = {};
      Object.entries(formData.socials).forEach(([key, value]) => {
        if (value.trim()) {
          socialLinks[key] = value.trim();
        }
      });
      const result = await updateUserProfile(user.id, {
        preferredName: formData.preferredName.trim() || undefined,
        handle: formData.handle.trim() || undefined,
        bio: formData.bio.trim() || undefined,
        socialLinks,
      });
      if (result.success) {
        onSave();
        onClose();
      } else {
        setError(result.error || "Failed to update profile");
      }
    } catch (err) {
      logger.error("Error updating profile:", err);
      setError("An unexpected error occurred");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4">
      <div className="relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col rounded-2xl border border-line-strong bg-surface">
        <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-base font-semibold text-ink">Edit profile</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
          >
            <IconX size={18} stroke={1.75} />
          </button>
        </div>

        <div className="custom-scrollbar min-h-0 overflow-y-auto overscroll-contain p-5">
          <form
            id="edit-profile-form"
            onSubmit={handleSubmit}
            className="space-y-6"
          >
            {error && (
              <div className="rounded-ctl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {error}
              </div>
            )}

            <div className="space-y-4">
              <h3 className="text-sm font-medium text-ink">
                Basic Info
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-[13px] font-medium text-ink-2">
                    Preferred Name
                  </label>
                  <input
                    type="text"
                    value={formData.preferredName}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        preferredName: e.target.value,
                      })
                    }
                    placeholder={user.name}
                    className="h-9 w-full rounded-ctl border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong"
                  />
                  <p className="mt-1 text-xs text-ink-3">
                    Overrides your Hack Club directory name.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-medium text-ink-2">
                    Handle
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">
                      @
                    </span>
                    <input
                      type="text"
                      value={formData.handle}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({ ...formData, handle: val });
                        checkHandle(val);
                      }}
                      placeholder="username"
                      className={`h-9 w-full rounded-ctl border bg-canvas pl-7 pr-3 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong ${
                        handleError ? "border-red-500/60" : "border-line"
                      }`}
                    />
                    {checkingHandle && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        <LoadingSpinner size="sm" />
                      </div>
                    )}
                  </div>
                  {handleError ? (
                    <p className="mt-1 text-xs text-red-400">{handleError}</p>
                  ) : (
                    <p className="mt-1 text-xs text-ink-3">
                      Unique identifier for your profile URL.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-ink-2">
                  Bio
                </label>
                <textarea
                  value={formData.bio}
                  onChange={(e) =>
                    setFormData({ ...formData, bio: e.target.value })
                  }
                  placeholder="Tell us about yourself..."
                  rows={3}
                  className="min-h-24 w-full resize-none rounded-ctl border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong"
                  maxLength={500}
                />
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-sm font-medium text-ink">
                Social Links
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SocialInput
                  icon={<IconWorld size={14} stroke={1.75} />}
                  label="Website"
                  value={formData.socials.website}
                  onChange={(v) => handleSocialChange("website", v)}
                  placeholder="https://example.com"
                />
                <SocialInput
                  icon={<SiGithub />}
                  label="GitHub"
                  value={formData.socials.github}
                  onChange={(v) => handleSocialChange("github", v)}
                  placeholder="username"
                />
                <SocialInput
                  icon={<SiX />}
                  label="X (Twitter)"
                  value={formData.socials.twitter}
                  onChange={(v) => handleSocialChange("twitter", v)}
                  placeholder="username"
                />
                <SocialInput
                  icon={<SiInstagram />}
                  label="Instagram"
                  value={formData.socials.instagram}
                  onChange={(v) => handleSocialChange("instagram", v)}
                  placeholder="username"
                />
                <SocialInput
                  icon={<SiBluesky />}
                  label="Bluesky"
                  value={formData.socials.bluesky}
                  onChange={(v) => handleSocialChange("bluesky", v)}
                  placeholder="username.bsky.social"
                />
                <SocialInput
                  icon={<SiMastodon />}
                  label="Mastodon"
                  value={formData.socials.mastodon}
                  onChange={(v) => handleSocialChange("mastodon", v)}
                  placeholder="@user@instance.social"
                />
                <SocialInput
                  icon={<FaLinkedin />}
                  label="LinkedIn"
                  value={formData.socials.linkedin}
                  onChange={(v) => handleSocialChange("linkedin", v)}
                  placeholder="username"
                />
                <SocialInput
                  icon={<SiDiscord />}
                  label="Discord"
                  value={formData.socials.discord}
                  onChange={(v) => handleSocialChange("discord", v)}
                  placeholder="username"
                />
                <SocialInput
                  icon={<SiReddit />}
                  label="Reddit"
                  value={formData.socials.reddit}
                  onChange={(v) => handleSocialChange("reddit", v)}
                  placeholder="username"
                />
                <SocialInput
                  icon={<SiTelegram />}
                  label="Telegram"
                  value={formData.socials.telegram}
                  onChange={(v) => handleSocialChange("telegram", v)}
                  placeholder="username"
                />
                <SocialInput
                  icon={<SiTwitch />}
                  label="Twitch"
                  value={formData.socials.twitch}
                  onChange={(v) => handleSocialChange("twitch", v)}
                  placeholder="username"
                />
                <SocialInput
                  icon={<SiTiktok />}
                  label="TikTok"
                  value={formData.socials.tiktok}
                  onChange={(v) => handleSocialChange("tiktok", v)}
                  placeholder="@username"
                />
              </div>
            </div>
          </form>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-line px-5 py-3">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            form="edit-profile-form"
            disabled={saving || !!handleError || checkingHandle}
          >
            {saving && (
              <LoadingSpinner size="sm" />
            )}
            Save changes
          </Button>
        </div>
      </div>
    </div>
  );
}
function SocialInput({
  icon,
  label,
  value,
  onChange,
  placeholder,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-ink-3">
        {label}
      </label>
      <div className="relative group">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 group-focus-within:text-ink-2 transition-colors">
          {icon}
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-9 w-full rounded-ctl border border-line bg-canvas pl-9 pr-3 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong"
        />
      </div>
    </div>
  );
}
