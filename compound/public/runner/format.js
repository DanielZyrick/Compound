// How the code runner prints values: close to what Node's console.log shows,
// so a lesson's "Expected output" (written for Node) matches. Plain
// JavaScript, because the worker that imports it is served as-is from
// /runner/ with its own security policy (lib/security/headers.ts).
// Unit tested in lib/runner/format.test.ts.

/** Output past this many characters is cut off, so a runaway loop can't flood the page. */
export const MAX_OUTPUT = 20_000;

const MAX_DEPTH = 2;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/**
 * One console.log argument as text. Strings print as they are at the top
 * level and in quotes inside arrays and objects, as in Node.
 * @param {unknown} value
 * @returns {string}
 */
export function formatValue(value) {
  return typeof value === "string" ? value : inspect(value, 0, new Set());
}

/**
 * A whole console.log call: its arguments, separated by spaces.
 * @param {unknown[]} args
 * @returns {string}
 */
export function formatArgs(args) {
  return args.map(formatValue).join(" ");
}

/**
 * @param {unknown} value
 * @param {number} depth
 * @param {Set<object>} seen
 * @returns {string}
 */
function inspect(value, depth, seen) {
  if (value === null) return "null";
  switch (typeof value) {
    case "string":
      return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n")}'`;
    case "number":
      return Object.is(value, -0) ? "-0" : String(value);
    case "bigint":
      return `${value}n`;
    case "undefined":
    case "boolean":
      return String(value);
    case "symbol":
      return value.toString();
    case "function":
      return value.name ? `[Function: ${value.name}]` : "[Function (anonymous)]";
  }

  const object = /** @type {object} */ (value);
  if (seen.has(object)) return "[Circular]";
  if (object instanceof Date) return Number.isNaN(object.getTime()) ? "Invalid Date" : object.toISOString();
  if (object instanceof RegExp) return String(object);
  if (object instanceof Error) return `${object.name}: ${object.message}`;

  seen.add(object);
  try {
    const nested = (/** @type {unknown} */ item) => inspect(item, depth + 1, seen);
    if (Array.isArray(object)) {
      if (object.length === 0) return "[]";
      if (depth > MAX_DEPTH) return "[Array]";
      return `[ ${object.map(nested).join(", ")} ]`;
    }
    if (object instanceof Map) {
      if (depth > MAX_DEPTH) return "[Map]";
      const entries = [...object].map(([k, v]) => `${nested(k)} => ${nested(v)}`);
      return entries.length === 0 ? `Map(0) {}` : `Map(${object.size}) { ${entries.join(", ")} }`;
    }
    if (object instanceof Set) {
      if (depth > MAX_DEPTH) return "[Set]";
      const items = [...object].map(nested);
      return items.length === 0 ? `Set(0) {}` : `Set(${object.size}) { ${items.join(", ")} }`;
    }
    const entries = Object.entries(object);
    if (entries.length === 0) return "{}";
    if (depth > MAX_DEPTH) return "[Object]";
    const key = (/** @type {string} */ k) => (IDENTIFIER.test(k) ? k : inspect(k, 0, seen));
    return `{ ${entries.map(([k, v]) => `${key(k)}: ${nested(v)}`).join(", ")} }`;
  } finally {
    seen.delete(object);
  }
}
