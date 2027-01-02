import { beforeEach, expect, mock, test } from "bun:test";

// Exercise the real exported actions; only I/O dependencies are replaced.
let viewer;
let allowed;
let suggestion;
let mentions;
let updates;
let failInsert;
let loseClaim;
let transactionCalls;
let pendingRows;
const policyCalls = [];
mock.module("@/server/auth/session", () => ({
  getSession: async () => (viewer ? { id: viewer.id } : null),
}));
mock.module("@/server/auth/policy", () => ({
  getUserContext: async () => viewer,
  can: async (...args) => {
    policyCalls.push(args);
    return allowed;
  },
}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("@/server/audit", () => ({ auditLog: async () => {} }));
mock.module("@/server/logger", () => ({ logger: { error: () => {} } }));
function update() {
  return {
    set(values) {
      return {
        where() {
          return {
            returning: async () => {
              if (loseClaim) {
                suggestion.status = "accepted";
                return [];
              }
              Object.assign(suggestion, values);
              updates++;
              return [{ id: suggestion.id }];
            },
          };
        },
      };
    },
  };
}
const database = {
  query: {
    faceMatchSuggestions: {
      findFirst: async () => (suggestion ? { ...suggestion } : undefined),
      findMany: async () => pendingRows,
    },
    media: {
      findFirst: async () => ({ id: "photo", eventId: "album", event: {} }),
    },
    mediaMentions: { findMany: async () => [] },
  },
  update,
  insert: () => ({
    values: () => ({
      onConflictDoNothing: async () => {
        if (failInsert) throw new Error("storage failed");
        mentions.add(`${suggestion.mediaId}:${suggestion.userId}`);
      },
    }),
  }),
  transaction: async (run) => {
    transactionCalls++;
    const snapshot = { ...suggestion };
    try {
      return await run(database);
    } catch (error) {
      suggestion = snapshot;
      throw error;
    }
  },
};
mock.module("@/server/db", () => ({ db: database }));
const { confirmFaceSuggestion, rejectFaceSuggestion, getMediaMentions } =
  await import("@/features/lightbox/mention-actions");
const { getMyFaceSuggestions } = await import("./suggestion-actions");

beforeEach(() => {
  viewer = { id: "candidate", isGlobalAdmin: false };
  allowed = true;
  suggestion = {
    id: "suggestion",
    userId: "candidate",
    mediaId: "photo",
    status: "pending",
    media: {
      eventId: "album",
      filename: "Photo",
      event: { name: "Album", slug: "album" },
    },
  };
  pendingRows = [suggestion];
  mentions = new Set();
  updates = 0;
  failInsert = false;
  loseClaim = false;
  transactionCalls = 0;
  policyCalls.length = 0;
});

test("wrong user cannot confirm or reject a suggestion", async () => {
  viewer.id = "someone-else";
  expect((await confirmFaceSuggestion("suggestion")).success).toBe(false);
  expect((await rejectFaceSuggestion("suggestion")).success).toBe(false);
  expect(updates).toBe(0);
  expect(mentions.size).toBe(0);
});
test("global admin cannot confirm or reject someone else's identity", async () => {
  viewer = { id: "admin", isGlobalAdmin: true };
  expect((await confirmFaceSuggestion("suggestion")).error).toBe("Forbidden");
  expect((await rejectFaceSuggestion("suggestion")).error).toBe("Forbidden");
  expect(transactionCalls).toBe(0);
  expect(updates).toBe(0);
});
test("candidate must still have event access", async () => {
  allowed = false;
  expect((await confirmFaceSuggestion("suggestion")).success).toBe(false);
  expect((await rejectFaceSuggestion("suggestion")).success).toBe(false);
  expect(policyCalls[0].slice(1)).toEqual(["view", "event", "album"]);
  expect(updates).toBe(0);
});
test("confirmation is atomic and repeating it is successful without another write", async () => {
  expect((await confirmFaceSuggestion("suggestion")).success).toBe(true);
  expect(suggestion.status).toBe("accepted");
  expect(suggestion.reviewedById).toBe("candidate");
  expect(mentions.size).toBe(1);
  expect((await confirmFaceSuggestion("suggestion")).success).toBe(true);
  expect(updates).toBe(1);
  expect(transactionCalls).toBe(1);
});
test("an existing mention is harmless during confirmation", async () => {
  mentions.add("photo:candidate");
  expect((await confirmFaceSuggestion("suggestion")).success).toBe(true);
  expect(mentions.size).toBe(1);
  expect(suggestion.status).toBe("accepted");
});
test("transaction rollback keeps the suggestion pending on mention insert failure", async () => {
  failInsert = true;
  await expect(confirmFaceSuggestion("suggestion")).rejects.toThrow(
    "storage failed",
  );
  expect(suggestion.status).toBe("pending");
  expect(mentions.size).toBe(0);
});
test("concurrent confirmation that already won is idempotent", async () => {
  loseClaim = true;
  expect((await confirmFaceSuggestion("suggestion")).success).toBe(true);
  expect(updates).toBe(0);
});
test("reject never creates a confirmed mention", async () => {
  expect((await rejectFaceSuggestion("suggestion")).success).toBe(true);
  expect(suggestion.status).toBe("rejected");
  expect(mentions.size).toBe(0);
  expect((await confirmFaceSuggestion("suggestion")).success).toBe(false);
});
test("anonymous users cannot review or open an inbox", async () => {
  viewer = null;
  expect((await confirmFaceSuggestion("suggestion")).error).toBe(
    "Unauthorized",
  );
  await expect(getMyFaceSuggestions()).rejects.toThrow("Unauthorized");
});
test("inbox omits photos in inaccessible events and returns only presentation fields", async () => {
  allowed = false;
  expect(await getMyFaceSuggestions()).toEqual([]);
  allowed = true;
  expect(await getMyFaceSuggestions()).toEqual([
    {
      id: "suggestion",
      mediaId: "photo",
      filename: "Photo",
      album: "Album",
      slug: "album",
    },
  ]);
});
test("anonymous mention response has no pending identity", async () => {
  viewer = null;
  const result = await getMediaMentions("photo");
  expect(result.suggestion).toBeUndefined();
});
