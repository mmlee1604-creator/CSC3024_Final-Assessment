// Flag persistence for the Alerts page. No DOM access.
// This is the only file that calls localStorage getItem, setItem or removeItem.
// Loaded as a plain script in the browser (names become globals) and
// required from Node tests via the module.exports guard at the bottom.
// Every top-level name starts with "flag" or "FLAG" to avoid clashing with other scripts.
//
// Every function that touches storage accepts an optional last argument, a storage object
// with getItem, setItem and removeItem. When it is omitted, window.localStorage is used.
// Tests pass a fake storage. Under Node there is no localStorage, so storage is unavailable.

var FLAG_STORAGE_KEY = "floodDashboard.flags";
var FLAG_TYPES = ["inspection", "monitoring"];

// In-memory fallback, used when storage is unavailable or throws.
var flagMemory = {};
var flagUsingMemory = false;

// In the browser LOCATIONS is a global from data/locations.js. In Node the file exports the array.
function flagKnownIds() {
  var list = typeof LOCATIONS !== "undefined" ? LOCATIONS : require("../data/locations.js");
  return list.map(function (location) {
    return location.id;
  });
}

// Returns the given storage, or localStorage, or null if neither can be reached.
function flagResolveStorage(storage) {
  if (storage) return storage;
  try {
    if (typeof localStorage !== "undefined" && localStorage) return localStorage;
  } catch (error) {
    // Accessing localStorage can throw (for example when cookies are blocked).
  }
  return null;
}

function flagCopy(map) {
  var copy = {};
  Object.keys(map).forEach(function (id) {
    copy[id] = { type: map[id].type };
  });
  return copy;
}

// True if storage can be read and the store is not already using the in-memory fallback.
function flagIsAvailable(storage) {
  if (flagUsingMemory) return false;
  var store = flagResolveStorage(storage);
  if (!store) return false;
  try {
    store.getItem(FLAG_STORAGE_KEY);
    return true;
  } catch (error) {
    return false;
  }
}

// Parses the stored JSON. Missing, unparsable or non-object data gives {}. Never throws.
// Throws only to its caller flagGetAll when storage itself fails, so that case is handled there.
function flagParse(text) {
  if (typeof text !== "string") return {};
  try {
    var parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed;
  } catch (error) {
    return {};
  }
}

// Reads and parses the stored data without validating entries. Never throws.
function flagLoadRaw(storage) {
  var store = flagResolveStorage(storage);
  if (!store) return {};
  try {
    return flagParse(store.getItem(FLAG_STORAGE_KEY));
  } catch (error) {
    return {};
  }
}

// Keeps only entries with a known location id and a type of inspection or monitoring.
// Returns a new map of { [id]: { type } }. Does not change its input.
function flagValidate(rawObject, locationIds) {
  var clean = {};
  if (rawObject === null || typeof rawObject !== "object" || Array.isArray(rawObject)) return clean;
  var ids = locationIds || flagKnownIds();
  Object.keys(rawObject).forEach(function (id) {
    var entry = rawObject[id];
    if (ids.indexOf(id) === -1) return;
    if (entry === null || typeof entry !== "object") return;
    if (FLAG_TYPES.indexOf(entry.type) === -1) return;
    clean[id] = { type: entry.type };
  });
  return clean;
}

// Returns the validated Flag map from storage, or from memory when storage is not usable.
function flagGetAll(storage) {
  if (!flagUsingMemory) {
    var store = flagResolveStorage(storage);
    if (store) {
      try {
        return flagValidate(flagParse(store.getItem(FLAG_STORAGE_KEY)));
      } catch (error) {
        flagUsingMemory = true;
      }
    }
  }
  return flagCopy(flagValidate(flagMemory));
}

// Saves the map. Memory is always updated; storage is written when it works.
function flagSave(map, storage) {
  flagMemory = flagCopy(map);
  if (flagUsingMemory) return;
  var store = flagResolveStorage(storage);
  if (!store) return;
  try {
    if (Object.keys(map).length === 0) {
      store.removeItem(FLAG_STORAGE_KEY);
    } else {
      store.setItem(FLAG_STORAGE_KEY, JSON.stringify(map));
    }
  } catch (error) {
    flagUsingMemory = true;
  }
}

// Replaces any existing Flag for the location, so a location has at most one.
// Unknown ids and invalid types are ignored. Returns the updated Flag map.
function flagSet(id, type, storage) {
  var map = flagGetAll(storage);
  if (flagKnownIds().indexOf(id) === -1 || FLAG_TYPES.indexOf(type) === -1) return map;
  map[id] = { type: type };
  flagSave(map, storage);
  return flagCopy(map);
}

// Deletes the Flag for the location. Returns the updated Flag map.
function flagRemove(id, storage) {
  var map = flagGetAll(storage);
  if (Object.prototype.hasOwnProperty.call(map, id)) {
    delete map[id];
    flagSave(map, storage);
  }
  return flagCopy(map);
}

// Clears the in-memory fallback state. Used by tests.
function flagResetMemory() {
  flagMemory = {};
  flagUsingMemory = false;
}

if (typeof module !== "undefined") {
  module.exports = {
    FLAG_STORAGE_KEY: FLAG_STORAGE_KEY,
    flagIsAvailable: flagIsAvailable,
    flagLoadRaw: flagLoadRaw,
    flagValidate: flagValidate,
    flagGetAll: flagGetAll,
    flagSet: flagSet,
    flagRemove: flagRemove,
    flagResetMemory: flagResetMemory
  };
}
