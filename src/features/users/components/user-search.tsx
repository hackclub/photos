"use client";
import { IconSearch, IconUserPlus, IconX } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { logger } from "@/lib/client-logger";
import LoadingSpinner from "@/components/ui/loading-spinner";
import UserAvatar from "@/components/ui/user-avatar";

interface User {
  id: string;
  name: string;
  handle?: string | null;
  slackId?: string | null;
}
interface UserSearchProps {
  onSelectUser: (user: User) => void;
  excludeUserIds?: string[];
  placeholder?: string;
  isLoading?: boolean;
}
export default function UserSearch({
  onSelectUser,
  excludeUserIds = [],
  placeholder = "Search users by name or email...",
  isLoading = false,
}: UserSearchProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const [dropdownStyle, setDropdownStyle] = useState({
    top: 0,
    left: 0,
    width: 0,
  });
  useEffect(() => {
    if (showDropdown && searchRef.current) {
      const updatePosition = () => {
        const rect = searchRef.current!.getBoundingClientRect();
        setDropdownStyle({
          top: rect.bottom + 8,
          left: rect.left,
          width: rect.width,
        });
      };
      updatePosition();
      window.addEventListener("scroll", updatePosition, true);
      window.addEventListener("resize", updatePosition);
      return () => {
        window.removeEventListener("scroll", updatePosition, true);
        window.removeEventListener("resize", updatePosition);
      };
    }
  }, [showDropdown]);
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchRef.current &&
        !searchRef.current.contains(event.target as Node)
      ) {
        const dropdown = document.getElementById("user-search-dropdown");
        if (dropdown?.contains(event.target as Node)) {
          return;
        }
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (searchQuery.trim().length < 2) {
        setSearchResults([]);
        setShowDropdown(false);
        return;
      }
      setIsSearching(true);
      try {
        const { searchUsers } = await import("@/features/users/actions");
        const result = await searchUsers(searchQuery);
        if (result.success && result.users) {
          const filtered = result.users.filter(
            (user) => !excludeUserIds.includes(user.id),
          );
          setSearchResults(filtered);
          setShowDropdown(filtered.length > 0);
        }
      } catch (error) {
        logger.error("Search error:", error);
      } finally {
        setIsSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, excludeUserIds]);
  const handleSelectUser = (user: User) => {
    onSelectUser(user);
    setSearchQuery("");
    setSearchResults([]);
    setShowDropdown(false);
  };
  const handleClear = () => {
    setSearchQuery("");
    setSearchResults([]);
    setShowDropdown(false);
  };
  return (
    <div ref={searchRef} className="relative">
      <div className="relative">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">
          <IconSearch size={16} stroke={1.75} />
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
          placeholder={placeholder}
          disabled={isLoading}
          className="h-9 w-full rounded-ctl border-2 border-transparent bg-raised pl-9 pr-9 text-sm text-ink placeholder:text-ink-3 disabled:cursor-not-allowed disabled:opacity-50"
        />
        {isLoading ? (
          <span className="absolute right-2 top-1/2 -translate-y-1/2">
            <LoadingSpinner size="sm" />
          </span>
        ) : (
          searchQuery && (
            <button
              type="button"
              onClick={handleClear}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink transition-colors"
            >
              <IconX size={16} stroke={1.75} />
            </button>
          )
        )}
      </div>

      {showDropdown &&
        createPortal(
          <div
            id="user-search-dropdown"
            className="fixed z-[9999] bg-surface border border-line-strong rounded-ctl shadow-xl max-h-64 overflow-y-auto"
            style={{
              top: dropdownStyle.top,
              left: dropdownStyle.left,
              width: dropdownStyle.width,
            }}
          >
            {isSearching ? (
              <div className="p-3 text-center text-sm text-ink-3">
                <LoadingSpinner size="sm" label="Searching…" />
              </div>
            ) : searchResults.length === 0 ? (
              <div className="p-3 text-center text-sm text-ink-3">
                No users found
              </div>
            ) : (
              <div className="py-1">
                {searchResults.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => handleSelectUser(user)}
                    className="w-full px-3 py-2 text-left hover:bg-raised transition-colors flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3">
                      <UserAvatar user={user} size="sm" />
                      <div>
                        <div className="text-sm font-medium text-ink">
                          {user.name}
                        </div>
                        {user.handle && (
                          <div className="text-[13px] text-ink-2">
                            @{user.handle}
                          </div>
                        )}
                      </div>
                    </div>
                    <IconUserPlus
                      size={16}
                      stroke={1.75}
                      className="text-ink-3 group-hover:text-ink transition-colors"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
