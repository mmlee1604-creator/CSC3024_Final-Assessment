// Placeholder incident history, keyed by location id (H-1 shape: id, date, note,
// durationHours, floodDepthM, affectedAreaHa, source). null = not recorded.
// Locations with no history have an empty array (loc-004, 010, 014) or no key (loc-007, loc-012).
// Reference date 2024-06-08; 5-year window is 2019-06-08 to 2024-06-08.
// Older incidents (2015 to 2019-06-07, H-4) sit outside the window and do not affect risk.
// In-window counts (history points): loc-001 2, loc-002 4, loc-003 4, loc-005 4, loc-006 1, loc-008 5,
// loc-009 2, loc-011 3, loc-013 1, loc-015 4, loc-016 4. Where the rainfall or river score is 1,
// 4 or more incidents raise the level to High (loc-003, 005, 015, 016).
// Entries are deliberately not all in date order so sorting is exercised.
const INCIDENTS = {
  "loc-001": [
    { id: "inc-001", date: "2022-10-02", note: "Flash flood, placeholder description", durationHours: 6.5, floodDepthM: 0.25, affectedAreaHa: 3.5, source: "JPS incident report (mock)" },
    { id: "inc-002", date: "2023-12-18", note: "Flash flood, placeholder description", durationHours: 9.0, floodDepthM: 0.40, affectedAreaHa: 5.0, source: "Bomba incident log (mock)" },
    { id: "inc-003", date: "2017-01-14", note: "Flash flood, placeholder description", durationHours: 8.0, floodDepthM: 0.45, affectedAreaHa: 4.2, source: "Bomba incident log (mock)" },
    { id: "inc-004", date: "2018-12-03", note: "Flash flood, placeholder description", durationHours: 5.5, floodDepthM: 0.30, affectedAreaHa: 2.6, source: "MBSA complaint record (mock)" },
  ],
  "loc-002": [
    { id: "inc-005", date: "2021-12-18", note: "Major river overflow, placeholder description", durationHours: 18.5, floodDepthM: 1.20, affectedAreaHa: 14.0, source: "JPS incident report (mock)" },
    { id: "inc-006", date: "2024-03-11", note: "Road submerged, placeholder description", durationHours: null, floodDepthM: 0.40, affectedAreaHa: 3.5, source: "MBSA complaint record (mock)" },
    { id: "inc-007", date: "2023-01-07", note: "Flash flood, placeholder description", durationHours: 7.5, floodDepthM: 0.35, affectedAreaHa: 4.0, source: "Bomba incident log (mock)" },
    { id: "inc-008", date: "2022-11-20", note: "Flash flood, placeholder description", durationHours: 5.0, floodDepthM: 0.30, affectedAreaHa: 2.5, source: "JPS incident report (mock)" },
    { id: "inc-009", date: "2016-11-22", note: "Major river overflow, placeholder description", durationHours: 26.0, floodDepthM: 1.60, affectedAreaHa: 30.0, source: "JPS incident report (mock)" },
    { id: "inc-010", date: "2019-01-19", note: "Road submerged, placeholder description", durationHours: 6.5, floodDepthM: 0.35, affectedAreaHa: 3.1, source: "Bomba incident log (mock)" },
  ],
  "loc-003": [
    { id: "inc-011", date: "2023-10-29", note: "Houses affected, placeholder description", durationHours: 12.0, floodDepthM: 0.60, affectedAreaHa: 8.5, source: "Bomba incident log (mock)" },
    { id: "inc-012", date: "2021-12-19", note: "Major river overflow, placeholder description", durationHours: 24.0, floodDepthM: 1.50, affectedAreaHa: 22.0, source: "JPS incident report (mock)" },
    { id: "inc-013", date: "2024-04-05", note: "Flash flood, placeholder description", durationHours: 4.0, floodDepthM: 0.20, affectedAreaHa: 1.5, source: "MBSA complaint record (mock)" },
    { id: "inc-014", date: "2015-12-07", note: "Major river overflow, placeholder description", durationHours: 32.0, floodDepthM: 1.30, affectedAreaHa: 25.0, source: "MBSA complaint record (mock)" },
    { id: "inc-045", date: "2020-01-23", note: "Road submerged, placeholder description", durationHours: 6.0, floodDepthM: 0.35, affectedAreaHa: 3.2, source: "Bomba incident log (mock)" },
  ],
  "loc-004": [
  ],
  "loc-005": [
    { id: "inc-015", date: "2023-05-14", note: "Underpass closed, placeholder description", durationHours: 8.0, floodDepthM: 0.80, affectedAreaHa: 0.8, source: "MBSA complaint record (mock)" },
    { id: "inc-016", date: "2015-10-20", note: "Underpass closed, placeholder description", durationHours: 3.5, floodDepthM: 0.60, affectedAreaHa: 0.5, source: "JPS incident report (mock)" },
    { id: "inc-046", date: "2022-04-19", note: "Underpass closed, placeholder description", durationHours: 4.0, floodDepthM: 0.55, affectedAreaHa: 0.6, source: "MBSA complaint record (mock)" },
    { id: "inc-047", date: "2021-10-08", note: "Underpass closed, placeholder description", durationHours: 5.5, floodDepthM: 0.70, affectedAreaHa: 0.7, source: "JPS incident report (mock)" },
    { id: "inc-048", date: "2024-02-13", note: "Underpass closed, placeholder description", durationHours: 3.0, floodDepthM: 0.45, affectedAreaHa: 0.5, source: "Bomba incident log (mock)" },
  ],
  "loc-006": [
    { id: "inc-017", date: "2022-03-30", note: "Pond overflow, placeholder description", durationHours: 10.5, floodDepthM: 0.50, affectedAreaHa: 6.0, source: "Bomba incident log (mock)" },
  ],
  "loc-008": [
    { id: "inc-018", date: "2022-09-14", note: "Flash flood, placeholder description", durationHours: 6.0, floodDepthM: 0.30, affectedAreaHa: 3.0, source: "JPS incident report (mock)" },
    { id: "inc-019", date: "2024-01-22", note: "Drain overflow, placeholder description", durationHours: 3.5, floodDepthM: 0.15, affectedAreaHa: 1.0, source: "Bomba incident log (mock)" },
    { id: "inc-020", date: "2021-12-19", note: "Major river overflow, placeholder description", durationHours: 30.0, floodDepthM: 1.80, affectedAreaHa: 40.0, source: "JPS incident report (mock)" },
    { id: "inc-021", date: "2023-06-03", note: "Road submerged, placeholder description", durationHours: 5.5, floodDepthM: null, affectedAreaHa: 2.0, source: "MBSA complaint record (mock)" },
    { id: "inc-022", date: "2024-05-17", note: "Flash flood, placeholder description", durationHours: 2.5, floodDepthM: 0.25, affectedAreaHa: null, source: "Bomba incident log (mock)" },
    { id: "inc-023", date: "2018-03-25", note: "Drain overflow, placeholder description", durationHours: 4.5, floodDepthM: 0.20, affectedAreaHa: 1.4, source: "Bomba incident log (mock)" },
  ],
  "loc-009": [
    { id: "inc-024", date: "2023-03-08", note: "Houses affected, placeholder description", durationHours: 14.0, floodDepthM: 0.70, affectedAreaHa: 9.5, source: "MBSA complaint record (mock)" },
    { id: "inc-025", date: "2022-12-01", note: "Flash flood, placeholder description", durationHours: 7.0, floodDepthM: 0.35, affectedAreaHa: 4.5, source: "JPS incident report (mock)" },
    { id: "inc-026", date: "2017-05-09", note: "Houses affected, placeholder description", durationHours: 10.0, floodDepthM: 0.50, affectedAreaHa: 6.8, source: "MBSA complaint record (mock)" },
  ],
  "loc-010": [
  ],
  "loc-011": [
    { id: "inc-027", date: "2021-12-18", note: "Major river overflow, placeholder description", durationHours: 22.0, floodDepthM: 1.40, affectedAreaHa: 18.0, source: "Bomba incident log (mock)" },
    { id: "inc-028", date: "2023-11-09", note: "Riverbank breach, placeholder description", durationHours: 16.0, floodDepthM: 0.90, affectedAreaHa: 12.0, source: "MBSA complaint record (mock)" },
    { id: "inc-029", date: "2024-02-26", note: "Houses affected, placeholder description", durationHours: 11.0, floodDepthM: 0.55, affectedAreaHa: 7.0, source: "JPS incident report (mock)" },
    { id: "inc-030", date: "2016-08-13", note: "Riverbank breach, placeholder description", durationHours: 20.0, floodDepthM: 1.10, affectedAreaHa: 15.0, source: "JPS incident report (mock)" },
    { id: "inc-031", date: "2019-02-11", note: "Flash flood, placeholder description", durationHours: 6.0, floodDepthM: 0.35, affectedAreaHa: 3.3, source: "Bomba incident log (mock)" },
  ],
  "loc-013": [
    { id: "inc-032", date: "2022-07-21", note: "Channel overflow, placeholder description", durationHours: 6.0, floodDepthM: 0.30, affectedAreaHa: 2.8, source: "Bomba incident log (mock)" },
    { id: "inc-033", date: "2018-11-05", note: "Channel overflow, placeholder description", durationHours: 9.0, floodDepthM: 0.45, affectedAreaHa: 5.2, source: "MBSA complaint record (mock)" },
  ],
  "loc-014": [
  ],
  "loc-015": [
    { id: "inc-034", date: "2020-11-14", note: "Road submerged, placeholder description", durationHours: 4.5, floodDepthM: 0.25, affectedAreaHa: 1.2, source: "MBSA complaint record (mock)" },
    { id: "inc-035", date: "2022-12-05", note: "Flash flood, placeholder description", durationHours: 8.5, floodDepthM: 0.45, affectedAreaHa: 5.5, source: "JPS incident report (mock)" },
    { id: "inc-036", date: "2021-08-23", note: "Flash flood, placeholder description", durationHours: 3.0, floodDepthM: 0.20, affectedAreaHa: null, source: "Bomba incident log (mock)" },
    { id: "inc-037", date: "2024-01-09", note: "Road submerged, placeholder description", durationHours: 5.0, floodDepthM: 0.30, affectedAreaHa: 2.2, source: "MBSA complaint record (mock)" },
    { id: "inc-038", date: "2018-09-30", note: "Road submerged, placeholder description", durationHours: 3.0, floodDepthM: 0.25, affectedAreaHa: 1.0, source: "JPS incident report (mock)" },
  ],
  "loc-016": [
    { id: "inc-039", date: "2023-09-12", note: "Flash flood, placeholder description", durationHours: 9.5, floodDepthM: 0.50, affectedAreaHa: 6.5, source: "JPS incident report (mock)" },
    { id: "inc-040", date: "2024-03-30", note: "Road submerged, placeholder description", durationHours: 4.0, floodDepthM: 0.25, affectedAreaHa: 1.8, source: "Bomba incident log (mock)" },
    { id: "inc-041", date: "2021-11-27", note: "Houses affected, placeholder description", durationHours: 13.0, floodDepthM: 0.65, affectedAreaHa: 10.0, source: "MBSA complaint record (mock)" },
    { id: "inc-042", date: "2022-10-15", note: "Flash flood, placeholder description", durationHours: 7.0, floodDepthM: 0.40, affectedAreaHa: 3.8, source: "JPS incident report (mock)" },
  ],
};

if (typeof module !== "undefined") module.exports = INCIDENTS;
