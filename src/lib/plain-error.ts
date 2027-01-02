const PLAIN: Record<string, string> = {
  Unauthorized: "Sign in first.",
  Forbidden: "You can't do that here.",
  "Media not found": "That photo is gone.",
  "Album not found": "That album is gone.",
  "Invite code required": "You need an invite code for this one.",
  "Invalid invite code": "That code isn't right.",
  "User not found": "Can't find that person.",
  "User already mentioned": "They're already tagged.",
  "Suggestion not found": "That one's gone.",
  "Suggestion was already reviewed": "You already did that one.",
  "Handle is already taken": "Someone already has that one.",
  "Handle must be between 3 and 20 characters": "Use 3 to 20 characters.",
  "Handle can only contain letters, numbers, and underscores":
    "Only letters, numbers and _ work.",
  "Reason is too long": "That's a bit long. Can you shorten it?",
  "Too many blur requests": "That's too many at once. Send fewer.",
  "Too many blur regions": "That's too many boxes. Use fewer.",
  "Blur regions cover too much image area": "Those boxes cover too much.",
  "Blur requests only support photos": "This only works on photos, not videos.",
  "Unsupported image format": "We can't blur this kind of file.",
  "Some face matches are no longer valid":
    "Some of these changed. Search for yourself again.",
  "These photos already have blur requests": "You already asked about these.",
  "Album is not indexed": "We haven't looked through this album yet.",
  "A high-quality face scan from the last 30 days is required":
    "Your scan is too old for this. Scan your face again.",
  "Comment is too long (max 1000 characters)":
    "That's too long. 1,000 characters max.",
  "An album with this slug already exists.": "Another album uses that link.",
  "A folder with this slug already exists.": "Another folder uses that link.",
  "Folder is required": "Pick a folder for it.",
  "Only global admins can move albums":
    "Only admins can move it to another folder.",
  "Media is under review": "An admin is checking this photo right now.",
};

/** What the server says, in words a person would use. */
export function plainError(
  error: string | null | undefined,
  fallback = "That didn't work. Try again?",
) {
  if (!error) return fallback;
  if (PLAIN[error]) return PLAIN[error];
  // Anything that reads like a log line.
  return /^(Failed to|Invalid|Internal|Unexpected|Error)/.test(error)
    ? fallback
    : error;
}
