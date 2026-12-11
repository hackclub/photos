"use client";
import {
  IconArrowDown,
  IconArrowLeft,
  IconCheck,
  IconClipboard,
  IconCopy,
  IconDownload,
  IconPlus,
  IconTrash,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import { useEffect, useRef, useState } from "react";
import { bulkCreateEvents } from "@/app/actions/bulk";
import { checkSlugAvailability } from "@/app/actions/events";
import { searchLocation } from "@/app/actions/location";
import { getUsersBySlackIds } from "@/app/actions/users";
import LocationSearch from "@/components/map/LocationSearch";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import UserAvatar from "@/components/ui/UserAvatar";
import UserSearch from "@/components/ui/UserSearch";
import { logger } from "@/lib/client-logger";
import { parseSlackIds } from "@/lib/slack-id";

interface CsvRow {
  "Album Name": string;
  "Event Name": string;
  Description: string;
  "Date (YYYY-MM-DD)": string;
  Location: string;
  "Admins (Slack IDs comma separated)": string;
  [key: string]: string;
}
interface SlackUser {
  id: string;
  name: string;
  slackId: string | null;
  avatarUrl?: string | null;
}
interface BulkEventRow {
  id: string;
  name: string;
  description: string;
  location: string;
  locationCity: string;
  locationCountry: string;
  latitude: number | null;
  longitude: number | null;
  eventDate: string;
  admins: {
    id: string;
    name: string;
    slackId?: string | null;
    avatarUrl?: string | null;
  }[];
  pendingAdminSlackIds: string[];
  slug: string;
  slugManuallyEdited?: boolean;
  visibility: "public" | "auth_required" | "unlisted";
  allowPublicSharing: boolean;
  error?: string;
}
interface BulkCreateClientProps {
  seriesId: string;
  seriesName: string;
  seriesSlug: string;
}
export default function BulkCreateClient({
  seriesId,
  seriesName,
  seriesSlug,
}: BulkCreateClientProps) {
  const router = useRouter();
  const [rows, setRows] = useState<BulkEventRow[]>([createEmptyRow()]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
  const [isLoaded, setIsLoaded] = useState(false);
  useEffect(() => {
    const normalizeSavedRow = (row: Partial<BulkEventRow>): BulkEventRow => {
      const emptyRow: BulkEventRow = {
        id: Math.random().toString(36).substring(7),
        name: "",
        description: "",
        location: "",
        locationCity: "",
        locationCountry: "",
        latitude: null,
        longitude: null,
        eventDate: "",
        admins: [],
        pendingAdminSlackIds: [],
        slug: "",
        slugManuallyEdited: false,
        visibility: "auth_required",
        allowPublicSharing: true,
      };

      return {
        ...emptyRow,
        ...row,
        admins: row.admins || [],
        pendingAdminSlackIds: row.pendingAdminSlackIds || [],
      };
    };
    const saved = localStorage.getItem(`bulk-create-draft-${seriesId}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRows(parsed.map(normalizeSavedRow));
        }
      } catch (e) {
        logger.error("Failed to load draft", e);
      }
    }
    setIsLoaded(true);
  }, [seriesId]);
  useEffect(() => {
    if (!isLoaded) return;
    const timeout = setTimeout(() => {
      localStorage.setItem(
        `bulk-create-draft-${seriesId}`,
        JSON.stringify(rows),
      );
    }, 1000);
    return () => clearTimeout(timeout);
  }, [rows, seriesId, isLoaded]);
  const [showReview, setShowReview] = useState(false);
  const [reviewTimer, setReviewTimer] = useState(5);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteContent, setPasteContent] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  function createEmptyRow(): BulkEventRow {
    return {
      id: Math.random().toString(36).substring(7),
      name: "",
      description: "",
      location: "",
      locationCity: "",
      locationCountry: "",
      latitude: null,
      longitude: null,
      eventDate: "",
      admins: [],
      pendingAdminSlackIds: [],
      slug: "",
      slugManuallyEdited: false,
      visibility: "auth_required",
      allowPublicSharing: true,
    };
  }
  const handleAddRow = () => {
    setRows([...rows, createEmptyRow()]);
  };
  const handleDuplicateRow = (id: string) => {
    const rowToDuplicate = rows.find((r) => r.id === id);
    if (!rowToDuplicate) return;
    const newRow = {
      ...rowToDuplicate,
      id: Math.random().toString(36).substring(7),
      name: `${rowToDuplicate.name} (Copy)`,
      slug: `${rowToDuplicate.slug}-copy`,
    };
    const index = rows.findIndex((r) => r.id === id);
    const newRows = [...rows];
    newRows.splice(index + 1, 0, newRow);
    setRows(newRows);
  };
  const handleRemoveRow = (id: string) => {
    if (rows.length === 1) return;
    setRows(rows.filter((row) => row.id !== id));
    const newSelected = new Set(selectedRows);
    newSelected.delete(id);
    setSelectedRows(newSelected);
  };
  const updateRow = (id: string, updates: Partial<BulkEventRow>) => {
    setRows(
      rows.map((row) => {
        if (row.id !== id) return row;
        const updatedRow = { ...row, ...updates };
        if (updates.slug !== undefined) {
          updatedRow.slugManuallyEdited = true;
        }
        if (updates.name && !row.slugManuallyEdited && !updates.slug) {
          updatedRow.slug = slugify(updates.name);
        }
        return updatedRow;
      }),
    );
  };
  const slugify = (text: string) => {
    return text
      .toString()
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^\w-]+/g, "")
      .replace(/--+/g, "-");
  };
  const handleLocationSelect = (
    rowId: string,
    location: {
      displayName: string;
      city: string;
      country: string;
      latitude: number;
      longitude: number;
    },
  ) => {
    updateRow(rowId, {
      location: location.displayName,
      locationCity: location.city,
      locationCountry: location.country,
      latitude: location.latitude,
      longitude: location.longitude,
    });
  };
  const handleAddAdmin = (
    rowId: string,
    user: {
      id: string;
      name: string;
      slackId?: string | null;
      avatarUrl?: string | null;
    },
  ) => {
    const row = rows.find((r) => r.id === rowId);
    if (!row) return;
    if (!row.admins.some((a) => a.id === user.id)) {
      updateRow(rowId, { admins: [...row.admins, user] });
    }
  };
  const handleRemoveAdmin = (rowId: string, userId: string) => {
    const row = rows.find((r) => r.id === rowId);
    if (!row) return;
    updateRow(rowId, {
      admins: row.admins.filter((a) => a.id !== userId),
    });
  };
  const handleAddPendingAdmins = (rowId: string, input: string) => {
    const row = rows.find((r) => r.id === rowId);
    if (!row) return;
    const slackIds = parseSlackIds(input);
    if (slackIds.length === 0) return;
    const pendingAdminSlackIds = row.pendingAdminSlackIds || [];
    const existing = new Set(pendingAdminSlackIds);
    updateRow(rowId, {
      pendingAdminSlackIds: [
        ...pendingAdminSlackIds,
        ...slackIds.filter((slackId) => !existing.has(slackId)),
      ],
    });
  };
  const handleRemovePendingAdmin = (rowId: string, slackId: string) => {
    const row = rows.find((r) => r.id === rowId);
    if (!row) return;
    const pendingAdminSlackIds = row.pendingAdminSlackIds || [];
    updateRow(rowId, {
      pendingAdminSlackIds: pendingAdminSlackIds.filter((id) => id !== slackId),
    });
  };
  const toggleRowSelection = (id: string) => {
    const newSelected = new Set(selectedRows);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedRows(newSelected);
  };
  const toggleAllSelection = () => {
    if (selectedRows.size === rows.length) {
      setSelectedRows(new Set());
    } else {
      setSelectedRows(new Set(rows.map((r) => r.id)));
    }
  };
  const handleBulkEdit = (
    field: keyof BulkEventRow,
    value: string | boolean | number | null,
  ) => {
    if (selectedRows.size === 0) return;
    setRows(
      rows.map((row) => {
        if (!selectedRows.has(row.id)) return row;
        return { ...row, [field]: value };
      }),
    );
  };
  const handleBulkAddAdmin = (user: {
    id: string;
    name: string;
    slackId?: string | null;
    avatarUrl?: string | null;
  }) => {
    if (selectedRows.size === 0) return;
    setRows(
      rows.map((row) => {
        if (!selectedRows.has(row.id)) return row;
        if (row.admins.some((a) => a.id === user.id)) return row;
        return { ...row, admins: [...row.admins, user] };
      }),
    );
  };
  const handleFillDown = () => {
    if (selectedRows.size < 2) return;
    const selectedIndices = rows
      .map((r, i) => (selectedRows.has(r.id) ? i : -1))
      .filter((i) => i !== -1);
    if (selectedIndices.length === 0) return;
    const firstIndex = selectedIndices[0];
    const sourceRow = rows[firstIndex];
    setRows(
      rows.map((row, index) => {
        if (!selectedRows.has(row.id) || index === firstIndex) return row;
        return {
          ...row,
          description: sourceRow.description,
          eventDate: sourceRow.eventDate,
          location: sourceRow.location,
          locationCity: sourceRow.locationCity,
          locationCountry: sourceRow.locationCountry,
          latitude: sourceRow.latitude,
          longitude: sourceRow.longitude,
          admins: [...sourceRow.admins],
          pendingAdminSlackIds: [...(sourceRow.pendingAdminSlackIds || [])],
          visibility: sourceRow.visibility,
          allowPublicSharing: sourceRow.allowPublicSharing,
        };
      }),
    );
  };
  const handleDownloadTemplate = () => {
    const csvContent =
      "Album Name,Description,Date (YYYY-MM-DD),Location,Admins (Slack IDs comma separated)\nExample Album,This is a description,2025-01-01,San Francisco,U123456,U789012";
    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "bulk_albums_template.csv";
    a.click();
    window.URL.revokeObjectURL(url);
  };
  const processParsedResults = async (results: Papa.ParseResult<CsvRow>) => {
    const parsedRows = results.data.filter(
      (row) => row["Album Name"] || row["Event Name"],
    );
    const allSlackIds = new Set<string>();
    parsedRows.forEach((row) => {
      if (row["Admins (Slack IDs comma separated)"]) {
        row["Admins (Slack IDs comma separated)"]
          .split(",")
          .map((id: string) => id.trim())
          .filter(Boolean)
          .forEach((id: string) => {
            for (const slackId of parseSlackIds(id)) {
              allSlackIds.add(slackId);
            }
          });
      }
    });
    const slackUsers: Record<string, SlackUser> = {};
    if (allSlackIds.size > 0) {
      const result = await getUsersBySlackIds(Array.from(allSlackIds));
      if (result.success && result.users) {
        result.users.forEach((user) => {
          if (user.slackId) {
            slackUsers[user.slackId] = user;
          }
        });
      }
    }
    const newRows: BulkEventRow[] = [];
    for (const row of parsedRows) {
      const adminSlackIds = row["Admins (Slack IDs comma separated)"]
        ? parseSlackIds(row["Admins (Slack IDs comma separated)"])
        : [];
      const admins = adminSlackIds
        .map((id: string) => slackUsers[id])
        .filter(Boolean);
      const resolvedSlackIds = new Set(admins.map((admin) => admin.slackId));
      const pendingAdminSlackIds = adminSlackIds.filter(
        (slackId) => !resolvedSlackIds.has(slackId),
      );
      let locationData = {
        location: row.Location || "",
        locationCity: "",
        locationCountry: "",
        latitude: null as number | null,
        longitude: null as number | null,
      };
      if (row.Location) {
        const locResult = await searchLocation(row.Location);
        if (
          locResult.success &&
          locResult.locations &&
          locResult.locations.length > 0
        ) {
          const loc = locResult.locations[0];
          locationData = {
            location: loc.displayName,
            locationCity: loc.city,
            locationCountry: loc.country,
            latitude: loc.latitude,
            longitude: loc.longitude,
          };
        }
      }
      newRows.push({
        id: Math.random().toString(36).substring(7),
        name: row["Album Name"] || row["Event Name"] || "",
        description: row.Description || "",
        ...locationData,
        eventDate: row["Date (YYYY-MM-DD)"] || "",
        admins: admins,
        pendingAdminSlackIds,
        slug: slugify(row["Album Name"] || row["Event Name"] || ""),
        slugManuallyEdited: false,
        visibility: "auth_required",
        allowPublicSharing: true,
      });
    }
    if (newRows.length > 0) {
      setRows((prev) => {
        if (prev.length === 1 && !prev[0].name) {
          return newRows;
        }
        return [...prev, ...newRows];
      });
    }
  };
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      complete: processParsedResults,
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };
  const handlePasteProcess = () => {
    if (!pasteContent.trim()) return;
    Papa.parse<CsvRow>(pasteContent, {
      header: true,
      complete: (results) => {
        processParsedResults(results);
        setShowPasteModal(false);
        setPasteContent("");
      },
    });
  };
  const handleReview = async () => {
    setIsSubmitting(true);
    const _errors: Record<string, string> = {};
    let hasErrors = false;
    const slugCounts = new Map<string, number>();
    rows.forEach((row) => {
      if (row.slug) {
        slugCounts.set(row.slug, (slugCounts.get(row.slug) || 0) + 1);
      }
    });
    const slugAvailability = new Map<string, boolean>();
    for (const row of rows) {
      if (row.slug) {
        const { available } = await checkSlugAvailability(row.slug);
        slugAvailability.set(row.slug, available);
      }
    }
    const validatedRows = rows.map((row) => {
      if (!row.name.trim()) {
        hasErrors = true;
        return { ...row, error: "Name is required" };
      }
      if (!row.slug.trim()) {
        hasErrors = true;
        return { ...row, error: "Slug is required" };
      }
      if (slugCounts.get(row.slug)! > 1) {
        hasErrors = true;
        return { ...row, error: "Duplicate slug in list" };
      }
      if (!slugAvailability.get(row.slug)) {
        hasErrors = true;
        return { ...row, error: "Slug already taken" };
      }
      return { ...row, error: undefined };
    });
    setIsSubmitting(false);
    if (hasErrors) {
      setRows(validatedRows);
      alert("Please fix errors before submitting");
      return;
    }
    setShowReview(true);
    setReviewTimer(5);
    const timer = setInterval(() => {
      setReviewTimer((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };
  const handleConfirmSubmit = async () => {
    setIsSubmitting(true);
    try {
      const eventsData = rows.map((row) => ({
        name: row.name,
        slug: row.slug,
        description: row.description,
        location: row.location,
        locationCity: row.locationCity,
        locationCountry: row.locationCountry,
        latitude: row.latitude,
        longitude: row.longitude,
        eventDate: row.eventDate ? new Date(row.eventDate) : null,
        adminUserIds: row.admins.map((a) => a.id),
        pendingAdminSlackIds: row.pendingAdminSlackIds || [],
        visibility: row.visibility,
        allowPublicSharing: row.allowPublicSharing,
        requiresInvite: false,
      }));
      const result = await bulkCreateEvents(seriesId, eventsData);
      if (result.success && "created" in result) {
        alert(`Successfully created ${result.created} albums!`);
        router.push(`/series/${seriesSlug}`);
      } else {
        throw new Error(result.error || "Failed to create albums");
      }
      localStorage.removeItem(`bulk-create-draft-${seriesId}`);
    } catch (error: unknown) {
      logger.error("Bulk create error:", error);
      const message =
        error instanceof Error ? error.message : "Failed to create albums";
      alert(message);
    } finally {
      setIsSubmitting(false);
    }
  };
  return (
    <div className="pb-20">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pb-4 pt-6 sm:px-6">
        <div className="min-w-0">
          <Link
            prefetch={false}
            href={`/series/${seriesSlug}`}
            className="mb-2 inline-flex items-center gap-1.5 text-sm text-ink-2 transition-colors hover:text-ink"
          >
            <IconArrowLeft size={16} stroke={1.75} />
            {seriesName}
          </Link>
          <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">
            Bulk create albums
          </h1>
          <p className="mt-1 text-sm text-ink-2">
            Add many albums to <span className="text-ink">{seriesName}</span> at
            once. Fill the table, or import a CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileUpload}
            className="hidden"
          />
          <Button onClick={handleDownloadTemplate}>
            <IconDownload size={16} stroke={1.75} />
            Template
          </Button>
          <Button onClick={() => setShowPasteModal(true)}>
            <IconClipboard size={16} stroke={1.75} />
            Paste
          </Button>
          <Button onClick={() => fileInputRef.current?.click()}>
            <IconUpload size={16} stroke={1.75} />
            Import CSV
          </Button>
        </div>
      </header>

      <div className="px-4 sm:px-6 pt-2">
        {selectedRows.size > 0 && (
          <div className="mb-4 px-4 py-3 bg-surface border border-line rounded-panel flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-4">
              <span className="text-sm font-medium text-ink whitespace-nowrap">
                {selectedRows.size} selected
              </span>
              <div className="h-4 w-px bg-raised" />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-2 whitespace-nowrap">
                Set Date:
              </span>
              <input
                type="date"
                onChange={(e) => handleBulkEdit("eventDate", e.target.value)}
                className="bg-raised border border-line-strong rounded-ctl px-2 py-1.5 text-sm text-ink focus:outline-none focus:border-line-strong"
              />
            </div>

            <div className="h-4 w-px bg-raised hidden sm:block" />

            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-2 whitespace-nowrap">
                Set Location:
              </span>
              <div className="w-48">
                <LocationSearch
                  onLocationSelect={(loc) => {
                    setRows(
                      rows.map((row) => {
                        if (!selectedRows.has(row.id)) return row;
                        return {
                          ...row,
                          location: loc.displayName,
                          locationCity: loc.city,
                          locationCountry: loc.country,
                          latitude: loc.latitude,
                          longitude: loc.longitude,
                        };
                      }),
                    );
                  }}
                  placeholder="Apply to selected..."
                />
              </div>
            </div>

            <div className="h-4 w-px bg-raised hidden sm:block" />

            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-2 whitespace-nowrap">
                Add Admin:
              </span>
              <div className="w-48">
                <UserSearch
                  onSelectUser={handleBulkAddAdmin}
                  placeholder="Add to selected..."
                />
              </div>
            </div>

            <div className="h-4 w-px bg-raised hidden sm:block" />

            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="text-sm text-ink-2 whitespace-nowrap">
                Description:
              </span>
              <input
                type="text"
                placeholder="Set description for selected..."
                onChange={(e) => handleBulkEdit("description", e.target.value)}
                className="w-full bg-raised border border-line-strong rounded-ctl px-3 py-1.5 text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:border-line-strong"
              />
            </div>

            <div className="h-4 w-px bg-raised hidden sm:block" />

            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-2 whitespace-nowrap">
                Visibility:
              </span>
              <select
                onChange={(e) => handleBulkEdit("visibility", e.target.value)}
                className="bg-raised border border-line-strong rounded-ctl px-2 py-1.5 text-sm text-ink focus:outline-none focus:border-line-strong"
              >
                <option value="">Select...</option>
                <option value="public">Public</option>
                <option value="auth_required">Members only</option>
                <option value="unlisted">Unlisted</option>
              </select>
            </div>

            <div className="h-4 w-px bg-raised hidden sm:block" />

            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-2 whitespace-nowrap">
                Sharing:
              </span>
              <select
                onChange={(e) =>
                  handleBulkEdit(
                    "allowPublicSharing",
                    e.target.value === "true",
                  )
                }
                className="bg-raised border border-line-strong rounded-ctl px-2 py-1.5 text-sm text-ink focus:outline-none focus:border-line-strong"
              >
                <option value="">Select...</option>
                <option value="true">Allowed</option>
                <option value="false">Disabled</option>
              </select>
            </div>

            <div className="h-4 w-px bg-raised hidden sm:block" />

            <button
              onClick={handleFillDown}
              title="Copy values from first selected row to others"
              className="text-ink-2 hover:text-ink text-sm font-medium flex items-center gap-2 whitespace-nowrap px-2"
            >
              <IconArrowDown stroke={1.75} className="w-5 h-5" />
              Fill Down
            </button>

            <button
              onClick={() => {
                const newRows = rows.filter((r) => !selectedRows.has(r.id));
                setRows(newRows.length ? newRows : [createEmptyRow()]);
                setSelectedRows(new Set());
              }}
              className="ml-auto text-red-400 hover:text-red-300 text-sm font-medium flex items-center gap-2 whitespace-nowrap px-2"
            >
              <IconTrash stroke={1.75} className="w-5 h-5" />
              Delete Selected
            </button>
          </div>
        )}

        <div className="border border-line rounded-panel overflow-hidden overflow-x-auto">
          <table className="w-full min-w-[1200px]">
            <thead>
              <tr className="bg-surface border-b border-line">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={
                      selectedRows.size === rows.length && rows.length > 0
                    }
                    onChange={toggleAllSelection}
                    className="size-4 accent-accent"
                  />
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-ink-3 w-64">
                  Album name and slug
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-ink-3 w-64">
                  Description
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-ink-3 w-48">
                  Date
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-ink-3 w-64">
                  Location
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-ink-3 w-64">
                  Admins
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-ink-3 w-32">
                  Visibility
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-ink-3 w-24">
                  Sharing
                </th>
                <th className="w-20 px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row, index) => (
                <tr
                  key={row.id}
                  className={`group hover:bg-raised/50 transition-colors ${row.error ? "bg-red-600/5" : ""}`}
                >
                  <td className="px-3 py-2.5 align-top pt-5">
                    <input
                      type="checkbox"
                      checked={selectedRows.has(row.id)}
                      onChange={() => toggleRowSelection(row.id)}
                      className="size-4 accent-accent"
                    />
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) =>
                          updateRow(row.id, { name: e.target.value })
                        }
                        placeholder="Album name"
                        className={`w-full bg-canvas border rounded-ctl px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-0 ${
                          row.error && !row.name
                            ? "border-red-600"
                            : "border-line-strong"
                        }`}
                      />
                      <div className="flex items-center gap-1 text-xs text-ink-3">
                        <span className="select-none">/events/</span>
                        <input
                          type="text"
                          value={row.slug}
                          onChange={(e) =>
                            updateRow(row.id, { slug: e.target.value })
                          }
                          placeholder="slug"
                          className="bg-transparent border-b border-line focus:border-line-strong focus:outline-none text-ink-2 w-full"
                        />
                      </div>
                      {row.error && !row.name && (
                        <p className="text-xs text-red-400">Name is required</p>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    <textarea
                      value={row.description}
                      onChange={(e) =>
                        updateRow(row.id, { description: e.target.value })
                      }
                      placeholder="Description..."
                      rows={3}
                      className="w-full bg-canvas border border-line-strong rounded-ctl px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-0 resize-none"
                    />
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    <div className="relative">
                      <input
                        type="date"
                        value={row.eventDate}
                        onChange={(e) =>
                          updateRow(row.id, { eventDate: e.target.value })
                        }
                        className="w-full bg-canvas border border-line-strong rounded-ctl px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-0"
                      />
                    </div>
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    <div className="space-y-2">
                      <LocationSearch
                        onLocationSelect={(loc) =>
                          handleLocationSelect(row.id, loc)
                        }
                        placeholder="Search location..."
                      />
                      {row.location && (
                        <div className="text-xs text-ink-2 bg-surface px-3 py-2 rounded-ctl border border-line">
                          <p className="font-medium text-ink-2">
                            {row.location}
                          </p>
                          <p>
                            {[row.locationCity, row.locationCountry]
                              .filter(Boolean)
                              .join(", ")}
                          </p>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    <div className="space-y-2">
                      <UserSearch
                        onSelectUser={(user) => handleAddAdmin(row.id, user)}
                        excludeUserIds={row.admins.map((a) => a.id)}
                        placeholder="Add admin..."
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {row.admins.map((admin) => (
                          <span
                            key={admin.id}
                            className="inline-flex items-center gap-1.5 px-2 py-1 bg-raised/10 rounded-full text-xs text-ink-2 border border-line-strong/20 pr-3"
                          >
                            <UserAvatar user={admin} size="xs" />
                            {admin.name}
                            <button
                              onClick={() =>
                                handleRemoveAdmin(row.id, admin.id)
                              }
                              className="hover:text-red-400 ml-0.5"
                            >
                              <IconX stroke={1.75} className="w-4 h-4" />
                            </button>
                          </span>
                        ))}
                        {(row.pendingAdminSlackIds || []).map((slackId) => (
                          <span
                            key={slackId}
                            className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-1 pr-3 font-mono text-xs text-amber-300"
                            title="Pending admin grant by Slack ID"
                          >
                            {slackId}
                            <button
                              type="button"
                              onClick={() =>
                                handleRemovePendingAdmin(row.id, slackId)
                              }
                              className="ml-0.5 hover:text-red-400"
                            >
                              <IconX stroke={1.75} className="h-4 w-4" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <form
                        className="flex gap-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          const input = form.elements.namedItem(
                            "pendingSlackIds",
                          ) as HTMLInputElement;
                          handleAddPendingAdmins(row.id, input.value);
                          input.value = "";
                        }}
                      >
                        <input
                          name="pendingSlackIds"
                          type="text"
                          placeholder="Slack IDs"
                          className="min-h-9 min-w-0 flex-1 rounded-ctl border border-line-strong bg-canvas px-2 py-1.5 font-mono text-xs text-ink placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-0"
                        />
                        <button
                          type="submit"
                          className="min-h-9 rounded-ctl border border-line-strong bg-raised px-2 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:bg-raised hover:text-ink"
                        >
                          Add
                        </button>
                      </form>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 align-top pt-5">
                    <select
                      value={row.visibility}
                      onChange={(e) =>
                        updateRow(row.id, { visibility: e.target.value as any })
                      }
                      className="w-full bg-canvas border border-line-strong rounded-ctl px-2 py-1.5 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-0"
                    >
                      <option value="public">Public</option>
                      <option value="auth_required">Members only</option>
                      <option value="unlisted">Unlisted</option>
                    </select>
                  </td>
                  <td className="px-3 py-2.5 align-top pt-5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.allowPublicSharing}
                        onChange={(e) =>
                          updateRow(row.id, {
                            allowPublicSharing: e.target.checked,
                          })
                        }
                        className="size-4 accent-accent"
                      />
                      <span className="text-sm text-ink-2">Allow</span>
                    </label>
                  </td>
                  <td className="px-3 py-2.5 align-top pt-5">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleDuplicateRow(row.id)}
                        className="text-ink-3 hover:text-ink transition-colors"
                        title="Duplicate row"
                      >
                        <IconCopy stroke={1.75} className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => handleRemoveRow(row.id)}
                        className="text-ink-3 hover:text-red-400 transition-colors"
                        title="Remove row"
                      >
                        <IconTrash stroke={1.75} className="w-5 h-5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button
          type="button"
          onClick={handleAddRow}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-panel border border-dashed border-line py-2.5 text-sm text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2"
        >
          <IconPlus size={16} stroke={1.75} />
          Add another album
        </button>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-canvas px-4 py-3 sm:px-6">
        <div className="flex items-center justify-end gap-4">
          <span className="text-sm text-ink-3">
            {rows.length} album{rows.length !== 1 ? "s" : ""} to be created
          </span>
          <Button
            variant="primary"
            onClick={handleReview}
            disabled={isSubmitting}
          >
            Review and create
          </Button>
        </div>
      </div>

      {showPasteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-surface border border-line-strong rounded-2xl max-w-2xl w-full flex flex-col ">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <h2 className="text-sm font-medium text-ink">
                Paste from a spreadsheet
              </h2>
              <button
                onClick={() => setShowPasteModal(false)}
                className="text-ink-2 hover:text-ink"
              >
                <IconX stroke={1.75} className="size-5" />
              </button>
            </div>

            <div className="p-5">
              <p className="text-ink-2 text-sm mb-4">
                Copy and paste your data from Excel or Google Sheets. Make sure
                to include the headers:
                <br />
                <code className="text-xs bg-raised px-1 py-0.5 rounded-md text-ink-2">
                  Album Name
                </code>
                ,{" "}
                <code className="text-xs bg-raised px-1 py-0.5 rounded-md text-ink-2">
                  Description
                </code>
                ,{" "}
                <code className="text-xs bg-raised px-1 py-0.5 rounded-md text-ink-2">
                  Date (YYYY-MM-DD)
                </code>
                ,{" "}
                <code className="text-xs bg-raised px-1 py-0.5 rounded-md text-ink-2">
                  Location
                </code>
                ,{" "}
                <code className="text-xs bg-raised px-1 py-0.5 rounded-md text-ink-2">
                  Admins (Slack IDs comma separated)
                </code>
              </p>
              <textarea
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder="Paste your data here..."
                className="w-full h-64 bg-canvas border border-line-strong rounded-ctl p-4 text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-0 font-mono"
              />
            </div>

            <div className="px-5 py-3 border-t border-line flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowPasteModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handlePasteProcess}
                disabled={!pasteContent.trim()}
              >
                Process data
              </Button>
            </div>
          </div>
        </div>
      )}

      {showReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-surface border border-line-strong rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col ">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <h2 className="text-sm font-medium text-ink">Review albums</h2>
              <button
                onClick={() => setShowReview(false)}
                className="text-ink-2 hover:text-ink"
              >
                <IconX stroke={1.75} className="size-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              <p className="text-ink-2 mb-6">
                You are about to create{" "}
                <span className="font-bold text-ink">{rows.length}</span> albums
                in <span className="font-bold text-ink">{seriesName}</span>.
                Please review the details below.
              </p>

              <div className="space-y-4">
                {rows.map((row, i) => (
                  <div
                    key={row.id}
                    className="bg-canvas border border-line rounded-ctl p-4"
                  >
                    <div className="flex items-start justify-between mb-2">
                      <h3 className="font-semibold text-ink">
                        {row.name || "Untitled album"}
                      </h3>
                      <span className="text-xs text-ink-3 font-mono">
                        /events/{row.slug}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-ink-3 block text-xs mb-1">
                          Date
                        </span>
                        <span className="text-ink-2">
                          {row.eventDate || "No date set"}
                        </span>
                      </div>
                      <div>
                        <span className="text-ink-3 block text-xs mb-1">
                          Location
                        </span>
                        <span className="text-ink-2">
                          {row.location || "No location set"}
                        </span>
                      </div>
                      {(row.admins.length > 0 ||
                        (row.pendingAdminSlackIds || []).length > 0) && (
                        <div className="col-span-2">
                          <span className="text-ink-3 block text-xs mb-1">
                            Admins
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {row.admins.map((a) => (
                              <span
                                key={a.id}
                                className="inline-flex items-center gap-1.5 px-2 py-1 bg-raised/10 rounded-full text-xs text-ink-2 border border-line-strong/20"
                              >
                                <UserAvatar user={a} size="xs" />
                                {a.name}
                              </span>
                            ))}
                            {(row.pendingAdminSlackIds || []).map((slackId) => (
                              <span
                                key={slackId}
                                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-1 font-mono text-xs text-amber-300"
                              >
                                {slackId}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-line flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowReview(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleConfirmSubmit}
                disabled={reviewTimer > 0 || isSubmitting}
                className="min-w-[160px]"
              >
                {isSubmitting ? (
                  <LoadingSpinner size="sm" label="Creating…" />
                ) : reviewTimer > 0 ? (
                  `Confirm in ${reviewTimer}s`
                ) : (
                  "Create albums"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
