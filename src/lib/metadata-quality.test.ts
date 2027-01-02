import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALBUM_DATE_MISMATCH_MS,
  assessMetadataQuality,
  MAX_FUTURE_SKEW_MS,
  persistedMetadataOverride,
  validCoordinates,
} from "./metadata-quality";

const uploadedAt = new Date("2026-12-09T12:00:00Z");
const album = {
  eventDate: "2024-07-14T12:00:00Z",
  latitude: 40.7,
  longitude: -74,
};
function assess(exif: Record<string, unknown>, withAlbum = true) {
  return assessMetadataQuality({
    exif,
    uploadedAt,
    album: withAlbum ? album : null,
  });
}

test("invalid/default/future dates fall back to valid trusted album, preserving original", () => {
  for (const value of [
    "not a date",
    "1800-01-01",
    "1970-01-01",
    "1970-01-01T22:00:00Z",
    "2000-01-01T22:00:00Z",
    "2099-12-09",
  ]) {
    const raw = { DateTimeOriginal: value };
    const result = assess(raw);
    assert.equal(
      result.takenAt.toISOString(),
      new Date(album.eventDate).toISOString(),
    );
    assert.equal(result.metadataQuality.original.takenAt, value);
    assert.equal(result.metadataQuality.provenance.date, "album");
    assert.deepEqual(raw, { DateTimeOriginal: value });
    assert.equal(result.metadataQuality.needsReview, true);
  }
});

test("missing/invalid album date cannot poison deterministic upload fallback", () => {
  for (const eventDate of [null, "invalid", "1970-01-01", "2100-01-01"]) {
    const result = assessMetadataQuality({
      exif: {},
      uploadedAt,
      album: { eventDate },
    });
    assert.equal(result.takenAt.toISOString(), uploadedAt.toISOString());
    assert.equal(result.metadataQuality.provenance.date, "upload");
  }
  assert.equal(
    assess({ dateTimeOriginal: "invalid" }, false).takenAt.toISOString(),
    uploadedAt.toISOString(),
  );
});

test("plausible historical and album-year outliers are flagged, not rewritten", () => {
  for (const value of [
    "1970-01-02T00:00:00Z",
    "1970-06-02T12:00:00Z",
    "1995-05-04T12:00:00Z",
    "2000-01-02T00:00:00Z",
    "2014-12-31T12:00:00Z",
  ]) {
    const result = assess({ dateTimeOriginal: value });
    assert.equal(result.takenAt.toISOString(), new Date(value).toISOString());
    assert.ok(result.metadataQuality.flags.includes("album-date-mismatch"));
    assert.equal(result.metadataQuality.provenance.date, "original");
    assert.ok(!result.metadataQuality.flags.includes("default-date"));
  }
});

test("future skew and album mismatch boundaries are explicit", () => {
  const atSkew = new Date(
    uploadedAt.getTime() + MAX_FUTURE_SKEW_MS,
  ).toISOString();
  assert.equal(
    assess({ dateTimeOriginal: atSkew }, false).takenAt.toISOString(),
    atSkew,
  );
  assert.ok(
    assess(
      { dateTimeOriginal: new Date(Date.parse(atSkew) + 1).toISOString() },
      false,
    ).metadataQuality.flags.includes("future-date"),
  );
  const atMismatch = new Date(
    Date.parse(album.eventDate) - ALBUM_DATE_MISMATCH_MS,
  ).toISOString();
  assert.ok(
    !assess({ dateTimeOriginal: atMismatch }).metadataQuality.flags.includes(
      "album-date-mismatch",
    ),
  );
  assert.ok(
    assess({
      dateTimeOriginal: new Date(Date.parse(atMismatch) - 1).toISOString(),
    }).metadataQuality.flags.includes("album-date-mismatch"),
  );
});

test("reject nonfinite/range/partial/zero GPS, but allow equator, meridian and boundary values", () => {
  for (const [latitude, longitude] of [
    [NaN, 1],
    [1, Infinity],
    [91, 1],
    [1, -181],
    [0, 0],
    [1, undefined],
    ["1", 1],
  ]) {
    const result = assess({ gpsLatitude: latitude, gpsLongitude: longitude });
    assert.equal(result.latitude, null);
    assert.equal(result.longitude, null);
    assert.ok(result.metadataQuality.flags.includes("invalid-location"));
  }
  for (const [latitude, longitude] of [
    [0, 1],
    [1, 0],
    [90, 180],
    [-90, -180],
  ]) {
    assert.equal(validCoordinates(latitude, longitude), true);
    assert.equal(
      assess({ gpsLatitude: latitude, gpsLongitude: longitude }, false)
        .latitude,
      latitude,
    );
  }
});

test("valid Antarctica GPS remains effective far from NY and is flagged for review", () => {
  const raw = { gpsLatitude: -80, gpsLongitude: 20 };
  const result = assess(raw);
  assert.equal(result.latitude, -80);
  assert.equal(result.longitude, 20);
  assert.equal(result.metadataQuality.effective.latitude, -80);
  assert.equal(result.metadataQuality.provenance.location, "original");
  assert.equal(result.metadataQuality.needsReview, true);
  assert.equal(result.metadataQuality.original.latitude, -80);
  assert.ok(result.metadataQuality.flags.includes("distant-location"));
  assert.equal(assess(raw, false).latitude, -80);
  assert.deepEqual(raw, { gpsLatitude: -80, gpsLongitude: 20 });
  assert.equal(
    assess({ gpsLatitude: 40.8, gpsLongitude: -74.1 }).latitude,
    40.8,
  );
  assert.equal(
    assessMetadataQuality({
      exif: raw,
      uploadedAt,
      album: { latitude: -80.1, longitude: 20 },
    }).latitude,
    -80,
  );
});

test("Haversine handles the date line rather than treating it as a distant outlier", () => {
  assert.equal(
    assessMetadataQuality({
      uploadedAt,
      exif: { latitude: 20, longitude: -179 },
      album: { latitude: 20, longitude: 179 },
    }).longitude,
    -179,
  );
});

test("GPS distance threshold retains moderate travel and flags only strong distance", () => {
  for (const [longitude, flagged] of [
    [17.9, false],
    [18.1, true],
  ] as const) {
    const result = assessMetadataQuality({
      uploadedAt,
      exif: { latitude: 0, longitude },
      album: { latitude: 0, longitude: 0.001 },
    });
    assert.equal(result.longitude, longitude);
    assert.equal(
      result.metadataQuality.flags.includes("distant-location"),
      flagged,
    );
    assert.equal(result.metadataQuality.needsReview, flagged);
  }
});

test("manual GPS replaces only effective coordinates and invalid album GPS is ignored", () => {
  const exif = { latitude: -80, longitude: 20 };
  const result = assessMetadataQuality({
    exif,
    uploadedAt,
    album,
    override: { location: { latitude: 40.7, longitude: -74 } },
  });
  assert.equal(result.latitude, 40.7);
  assert.equal(result.metadataQuality.original.latitude, -80);
  assert.equal(result.metadataQuality.provenance.location, "manual");
  assert.equal(
    assessMetadataQuality({
      exif,
      uploadedAt,
      album: { latitude: NaN, longitude: 0 },
    }).latitude,
    -80,
  );
});

test("explicit keep-original recovers legitimate outliers and survives enrichment reassessment", () => {
  const exif = {
    dateTimeOriginal: "1970-01-01T12:00:00Z",
    gpsLatitude: -80,
    gpsLongitude: 20,
  };
  const override = {
    date: "keep-original",
    location: "keep-original",
  } as const;
  const result = assessMetadataQuality({ exif, uploadedAt, album, override });
  assert.equal(
    result.takenAt.toISOString(),
    new Date(exif.dateTimeOriginal).toISOString(),
  );
  assert.equal(result.latitude, -80);
  assert.equal(result.metadataQuality.needsReview, false);
  assert.ok(result.metadataQuality.flags.includes("default-date"));
  const rerun = assessMetadataQuality({
    exif: { ...exif, duration: 10 },
    uploadedAt,
    album,
    override: persistedMetadataOverride({
      metadataQuality: result.metadataQuality,
    }),
  });
  assert.deepEqual(
    rerun.metadataQuality.effective,
    result.metadataQuality.effective,
  );
});

test("manual corrections/exclusion are separate from raw values; automatic reset is recoverable", () => {
  const exif = {
    dateTimeOriginal: "2099-01-01",
    gpsLatitude: -80,
    gpsLongitude: 20,
  };
  const result = assessMetadataQuality({
    exif,
    uploadedAt,
    album,
    override: {
      date: { value: "2024-07-15T12:00:00Z" },
      location: "exclude",
    },
  });
  assert.equal(result.takenAt.toISOString(), "2024-07-15T12:00:00.000Z");
  assert.equal(result.latitude, null);
  assert.equal(result.metadataQuality.original.takenAt, exif.dateTimeOriginal);
  assert.equal(result.metadataQuality.needsReview, false);
  assert.equal(assess(exif).metadataQuality.provenance.date, "album");
  assert.throws(() =>
    assessMetadataQuality({
      exif: {},
      uploadedAt,
      override: { date: "keep-original" },
    }),
  );
  assert.throws(() =>
    assessMetadataQuality({
      exif,
      uploadedAt,
      override: { location: { latitude: 100, longitude: 0 } },
    }),
  );
});

test("reviewing date alone does not clear an unresolved GPS warning", () => {
  const result = assessMetadataQuality({
    exif: { dateTimeOriginal: "1970-01-01", latitude: -80, longitude: 20 },
    uploadedAt,
    album,
    override: { date: { value: album.eventDate } },
  });
  assert.equal(result.metadataQuality.needsReview, true);
});

test("video container aliases use the identical canonical policy", () => {
  const photo = assess({
    dateTimeOriginal: "2000-01-01",
    gpsLatitude: -80,
    gpsLongitude: 20,
  });
  const video = assess({
    creationTime: "2000-01-01",
    latitude: -80,
    longitude: 20,
  });
  assert.deepEqual(video.metadataQuality, photo.metadataQuality);
});
