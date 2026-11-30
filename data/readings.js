// ASSUMPTION: placeholder reading values and shape, keyed by location id.
// Timestamps are ISO 8601 with the +08:00 (MYT) offset.
// loc-006 has a missing rainfall reading (null) to exercise the "No data available" fallback.
// loc-007 has no entry at all (whole reading missing).
const READINGS = {
  "loc-001": {
    rainfallMmPerHour: 12.3,
    rainfallTimestamp: "2024-06-08T14:30:00+08:00",
    riverLevelMetres: 1.25,
    riverLevelTimestamp: "2024-06-08T14:15:00+08:00",
  },
  "loc-002": {
    rainfallMmPerHour: 38.6,
    rainfallTimestamp: "2024-06-08T14:30:00+08:00",
    riverLevelMetres: 3.42,
    riverLevelTimestamp: "2024-06-08T14:30:00+08:00",
  },
  "loc-003": {
    rainfallMmPerHour: 28.6,
    rainfallTimestamp: "2024-06-08T14:25:00+08:00",
    riverLevelMetres: 3.1,
    riverLevelTimestamp: "2024-06-08T14:20:00+08:00",
  },
  "loc-004": {
    rainfallMmPerHour: 4.8,
    rainfallTimestamp: "2024-06-08T14:30:00+08:00",
    riverLevelMetres: 0.62,
    riverLevelTimestamp: "2024-06-08T14:10:00+08:00",
  },
  "loc-005": {
    rainfallMmPerHour: 15.9,
    rainfallTimestamp: "2024-06-08T14:20:00+08:00",
    riverLevelMetres: 1.78,
    riverLevelTimestamp: "2024-06-08T14:20:00+08:00",
  },
  "loc-006": {
    rainfallMmPerHour: null,
    rainfallTimestamp: null,
    riverLevelMetres: 0.45,
    riverLevelTimestamp: "2024-06-08T14:00:00+08:00",
  },
  // loc-008 onward: additional placeholder mock readings (Requirement 6.7).
  // loc-012 has no entry at all; loc-015 has a non-numeric river level.
  "loc-008": {
    rainfallMmPerHour: 42.1,
    rainfallTimestamp: "2024-06-08T14:30:00+08:00",
    riverLevelMetres: 4.05,
    riverLevelTimestamp: "2024-06-08T14:25:00+08:00",
  },
  "loc-009": {
    rainfallMmPerHour: 18.4,
    rainfallTimestamp: "2024-06-08T14:30:00+08:00",
    riverLevelMetres: 2.05,
    riverLevelTimestamp: "2024-06-08T14:20:00+08:00",
  },
  "loc-010": {
    rainfallMmPerHour: 3.2,
    rainfallTimestamp: "2024-06-08T14:25:00+08:00",
    riverLevelMetres: 0.78,
    riverLevelTimestamp: "2024-06-08T14:15:00+08:00",
  },
  "loc-011": {
    rainfallMmPerHour: 35.7,
    rainfallTimestamp: "2024-06-08T14:30:00+08:00",
    riverLevelMetres: 3.28,
    riverLevelTimestamp: "2024-06-08T14:30:00+08:00",
  },
  "loc-013": {
    rainfallMmPerHour: 14.6,
    rainfallTimestamp: "2024-06-08T14:20:00+08:00",
    riverLevelMetres: 1.92,
    riverLevelTimestamp: "2024-06-08T14:10:00+08:00",
  },
  "loc-014": {
    rainfallMmPerHour: 6.1,
    rainfallTimestamp: "2024-06-08T14:30:00+08:00",
    riverLevelMetres: 0.55,
    riverLevelTimestamp: "2024-06-08T14:05:00+08:00",
  },
  "loc-015": {
    rainfallMmPerHour: 10.6,
    rainfallTimestamp: "2024-06-08T14:15:00+08:00",
    riverLevelMetres: "n/a", // non-numeric on purpose
    riverLevelTimestamp: null,
  },
  "loc-016": {
    rainfallMmPerHour: 20.3,
    rainfallTimestamp: "2024-06-08T14:30:00+08:00",
    riverLevelMetres: 2.2,
    riverLevelTimestamp: "2024-06-08T14:25:00+08:00",
  },
};

if (typeof module !== "undefined") module.exports = READINGS;
