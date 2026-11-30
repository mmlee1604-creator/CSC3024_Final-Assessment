// ASSUMPTION: placeholder incident history, keyed by location id.
// Locations with no history have an empty array (loc-004) or no key (loc-007, loc-012).
// Reference date 2024-06-08; 5-year window is 2019-06-08 to 2024-06-08.
// Entries are deliberately not all in date order so sorting is exercised.
const INCIDENTS = {
  "loc-001": [
    { date: "2022-10-02", note: "Flash flood, placeholder description" },
    { date: "2023-12-18", note: "Flash flood, placeholder description" },
  ],
  "loc-002": [
    { date: "2021-12-18", note: "Major river overflow, placeholder description" },
    { date: "2024-03-11", note: "Road submerged, placeholder description" },
    { date: "2023-01-07", note: "Flash flood, placeholder description" },
    { date: "2022-11-20", note: "Flash flood, placeholder description" },
  ],
  "loc-003": [
    { date: "2023-10-29", note: "Houses affected, placeholder description" },
    { date: "2021-12-19", note: "Major river overflow, placeholder description" },
    { date: "2024-04-05", note: "Flash flood, placeholder description" },
  ],
  "loc-004": [],
  "loc-005": [
    { date: "2023-05-14", note: "Underpass closed, placeholder description" },
  ],
  "loc-006": [
    { date: "2022-03-30", note: "Pond overflow, placeholder description" },
  ],
  // loc-008 onward: additional placeholder mock incidents (Requirement 6.7).
  // loc-010 and loc-014 have empty arrays; loc-007 and loc-012 have no key.
  "loc-008": [
    { date: "2022-09-14", note: "Flash flood, placeholder description" },
    { date: "2024-01-22", note: "Drain overflow, placeholder description" },
    { date: "2021-12-19", note: "Major river overflow, placeholder description" },
    { date: "2023-06-03", note: "Road submerged, placeholder description" },
    { date: "2024-05-17", note: "Flash flood, placeholder description" },
  ],
  "loc-009": [
    { date: "2023-03-08", note: "Houses affected, placeholder description" },
    { date: "2022-12-01", note: "Flash flood, placeholder description" },
  ],
  "loc-010": [],
  "loc-011": [
    { date: "2021-12-18", note: "Major river overflow, placeholder description" },
    { date: "2023-11-09", note: "Riverbank breach, placeholder description" },
    { date: "2024-02-26", note: "Houses affected, placeholder description" },
  ],
  // loc-013: 1 incident inside the window; the 2018 incident is outside it
  // (window is 2019-06-08 to 2024-06-08), so history points = 0.
  "loc-013": [
    { date: "2018-11-05", note: "Channel overflow (outside 5-year window), placeholder description" },
    { date: "2022-07-21", note: "Channel overflow, placeholder description" },
  ],
  "loc-014": [],
  // loc-015: 4 incidents in window (history points 2), but history cannot raise a score of 0.
  "loc-015": [
    { date: "2020-11-14", note: "Road submerged, placeholder description" },
    { date: "2022-12-05", note: "Flash flood, placeholder description" },
    { date: "2021-08-23", note: "Flash flood, placeholder description" },
    { date: "2024-01-09", note: "Road submerged, placeholder description" },
  ],
  // loc-016: 4 incidents in window (history points 2), raises Moderate to High.
  "loc-016": [
    { date: "2023-09-12", note: "Flash flood, placeholder description" },
    { date: "2024-03-30", note: "Road submerged, placeholder description" },
    { date: "2021-11-27", note: "Houses affected, placeholder description" },
    { date: "2022-10-15", note: "Flash flood, placeholder description" },
  ],
};

if (typeof module !== "undefined") module.exports = INCIDENTS;
