// How the code runner prints values: the way Node's console.log does, so a
// lesson's "Expected output" (written for Node) matches. A port of the parts
// of Node's util.inspect and util.format that lesson code reaches: depth 2,
// lines broken past 80 characters, arrays of more than 6 items grouped into
// columns, at most 100 items, Node's choice of quotes, class names,
// <ref *1> for a value that contains itself, and %s %d %i %f %j %o %O %c.
// Plain JavaScript, because the worker that imports it is served as-is from
// /runner/ with its own security policy (lib/security/headers.ts).
// Unit tested in lib/runner/format.test.ts, against Node's own util.format.

/** Output past this many characters is cut off, so a runaway loop can't flood the page. */
export const MAX_OUTPUT = 20_000;

const DEPTH = 2;
const BREAK_LENGTH = 80;
const COMPACT = 3;
const MAX_ARRAY_LENGTH = 100;
const OBJECT = 0;
const ARRAY = 1;
const IDENTIFIER = /^[a-zA-Z_][a-zA-Z_0-9]*$/;

/**
 * One value as console.log shows it: strings as they are, everything else inspected.
 * @param {unknown} value
 */
export function formatValue(value) {
  return typeof value === "string" ? value : inspect(value);
}

/**
 * A whole console.log call, like Node's util.format: a first string may hold
 * %s %d %i %f %j %o %O %c %%, and the rest are added after a space.
 * @param {unknown[]} args
 */
export function formatArgs(args) {
  const first = args[0];
  let a = 0;
  let str = "";
  let join = "";
  if (typeof first === "string") {
    if (args.length === 1) return first;
    let lastPos = 0;
    for (let i = 0; i < first.length - 1; i++) {
      if (first[i] !== "%") continue;
      const next = first[++i];
      if (a + 1 !== args.length) {
        let text;
        switch (next) {
          case "s": {
            const arg = args[++a];
            if (typeof arg === "number") text = formatNumber(arg);
            else if (typeof arg === "bigint") text = `${arg}n`;
            else if (typeof arg !== "object" || arg === null || !hasBuiltInToString(arg)) text = String(arg);
            else text = inspect(arg, 0);
            break;
          }
          case "j":
            text = tryStringify(args[++a]);
            break;
          case "d": {
            const arg = args[++a];
            text = typeof arg === "bigint" ? `${arg}n` : typeof arg === "symbol" ? "NaN" : formatNumber(Number(arg));
            break;
          }
          case "O":
            text = inspect(args[++a]);
            break;
          case "o":
            // Hidden properties too (an array's [length]), and deeper.
            text = inspect(args[++a], 4, true);
            break;
          case "i": {
            const arg = args[++a];
            text = typeof arg === "bigint" ? `${arg}n` : typeof arg === "symbol" ? "NaN" : formatNumber(Number.parseInt(arg));
            break;
          }
          case "f": {
            const arg = args[++a];
            text = typeof arg === "symbol" ? "NaN" : formatNumber(Number.parseFloat(arg));
            break;
          }
          case "c":
            a += 1;
            text = "";
            break;
          case "%":
            str += first.slice(lastPos, i);
            lastPos = i + 1;
            continue;
          default:
            continue;
        }
        if (lastPos !== i - 1) str += first.slice(lastPos, i - 1);
        str += text;
        lastPos = i + 1;
      } else if (next === "%") {
        str += first.slice(lastPos, i);
        lastPos = i + 1;
      }
    }
    if (lastPos !== 0) {
      a++;
      join = " ";
      if (lastPos < first.length) str += first.slice(lastPos);
    }
  }
  while (a < args.length) {
    const value = args[a];
    str += join + (typeof value === "string" ? value : inspect(value));
    join = " ";
    a++;
  }
  return str;
}

function tryStringify(value) {
  try {
    return JSON.stringify(value);
  } catch (error) {
    if (error instanceof TypeError && /circular/i.test(error.message)) return "[Circular]";
    throw error;
  }
}

const BUILT_IN_TO_STRING = new Set([
  Object.prototype.toString,
  Array.prototype.toString,
  Error.prototype.toString,
  Date.prototype.toString,
  RegExp.prototype.toString,
  Function.prototype.toString,
]);

/** %s inspects objects, unless they have a toString of their own. */
function hasBuiltInToString(value) {
  return BUILT_IN_TO_STRING.has(value.toString);
}

function formatNumber(n) {
  return Object.is(n, -0) ? "-0" : `${n}`;
}

// --- util.inspect ----------------------------------------------------------

/**
 * @param {unknown} value
 * @param {number} depth how many levels of nesting to show
 * @param {boolean} showHidden also show properties that aren't enumerable, as [name]
 */
function inspect(value, depth = DEPTH, showHidden = false) {
  const ctx = { seen: [], circular: new Map(), indentationLvl: 0, currentDepth: 0, depth, showHidden };
  return formatAny(ctx, value, 0);
}

/** A string in quotes, as Node picks them: ' unless it contains one, then " or `. */
function quote(str) {
  let mark = "'";
  if (str.includes("'")) {
    if (!str.includes('"')) mark = '"';
    else if (!str.includes("`") && !str.includes("${")) mark = "`";
  }
  let out = "";
  for (const char of str) {
    const code = char.charCodeAt(0);
    if (char === mark || char === "\\") out += `\\${char}`;
    else if (char === "\n") out += "\\n";
    else if (char === "\t") out += "\\t";
    else if (char === "\r") out += "\\r";
    else if (char === "\b") out += "\\b";
    else if (char === "\f") out += "\\f";
    else if (code < 0x20 || code === 0x7f) out += `\\x${code.toString(16).toUpperCase().padStart(2, "0")}`;
    else out += char;
  }
  return `${mark}${out}${mark}`;
}

function formatPrimitive(value) {
  switch (typeof value) {
    case "string":
      return quote(value);
    case "number":
      return formatNumber(value);
    case "bigint":
      return `${value}n`;
    case "symbol":
      return value.toString();
    default:
      return String(value); // boolean, undefined
  }
}

/** The class a value was made from: "Object", "Person", or null for Object.create(null). */
function constructorName(value) {
  let proto = Object.getPrototypeOf(value);
  while (proto !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, "constructor");
    if (descriptor && typeof descriptor.value === "function" && descriptor.value.name !== "") return descriptor.value.name;
    proto = Object.getPrototypeOf(proto);
  }
  return null;
}

function functionBase(fn) {
  const source = Function.prototype.toString.call(fn);
  if (source.startsWith("class") && /^class\s*[\w$]*\s*(extends|{)/.test(source)) {
    const parent = Object.getPrototypeOf(fn);
    const extendsPart = parent && parent.name ? ` extends ${parent.name}` : "";
    return `[class ${fn.name || "(anonymous)"}${extendsPart}]`;
  }
  const kind = fn.constructor && fn.constructor.name ? fn.constructor.name : "Function";
  return fn.name ? `[${kind}: ${fn.name}]` : `[${kind} (anonymous)]`;
}

function formatAny(ctx, value, recurseTimes) {
  if (value === null) return "null";
  if (typeof value !== "object" && typeof value !== "function") return formatPrimitive(value);
  if (ctx.seen.includes(value)) {
    let index = ctx.circular.get(value);
    if (index === undefined) {
      index = ctx.circular.size + 1;
      ctx.circular.set(value, index);
    }
    return `[Circular *${index}]`;
  }
  return formatRaw(ctx, value, recurseTimes);
}

/** Own enumerable keys, symbols included; for arrays, only the ones that aren't indexes. */
function ownKeys(value, isArray, showHidden) {
  const names = showHidden ? Object.getOwnPropertyNames(value) : Object.keys(value);
  const keys = names.filter((key) => !isArray || !/^(0|[1-9]\d*)$/.test(key));
  const symbols = Object.getOwnPropertySymbols(value).filter((s) => Object.prototype.propertyIsEnumerable.call(value, s));
  return [...keys, ...symbols];
}

function formatRaw(ctx, value, recurseTimes) {
  const name = constructorName(value);
  const isArray = Array.isArray(value);
  const keys = ownKeys(value, isArray, ctx.showHidden);
  let braces;
  let formatter = () => [];
  let extras = OBJECT;
  let base = "";

  if (isArray) {
    const prefix = name !== "Array" && name !== null ? `${name}(${value.length}) ` : "";
    braces = [`${prefix}[`, "]"];
    if (value.length === 0 && keys.length === 0) return `${braces[0]}]`;
    extras = ARRAY;
    formatter = formatArray;
  } else if (value instanceof Set) {
    braces = [`${name ?? "Set"}(${value.size}) {`, "}"];
    if (value.size === 0 && keys.length === 0) return `${braces[0]}}`;
    formatter = formatSet;
  } else if (value instanceof Map) {
    braces = [`${name ?? "Map"}(${value.size}) {`, "}"];
    if (value.size === 0 && keys.length === 0) return `${braces[0]}}`;
    formatter = formatMap;
  } else {
    braces = ["{", "}"];
    if (typeof value === "function") {
      base = functionBase(value);
      if (keys.length === 0) return base;
    } else if (value instanceof RegExp) {
      base = RegExp.prototype.toString.call(value);
      if (keys.length === 0) return base;
    } else if (value instanceof Date) {
      base = Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
      if (keys.length === 0) return base;
    } else if (value instanceof Error) {
      base = `${value.name}: ${value.message}`;
      if (keys.length === 0) return base;
    } else if (name === null) {
      braces[0] = "[Object: null prototype] {";
      if (keys.length === 0) return `${braces[0]}}`;
    } else if (name !== "Object") {
      braces[0] = `${name} {`;
      if (keys.length === 0) return `${braces[0]}}`;
    } else if (keys.length === 0) {
      return "{}";
    }
  }

  if (recurseTimes > ctx.depth) {
    if (isArray) return "[Array]";
    if (name === null) return "[Object: null prototype]";
    return `[${name}]`;
  }

  recurseTimes += 1;
  ctx.seen.push(value);
  ctx.currentDepth = recurseTimes;
  const output = formatter(ctx, value, recurseTimes);
  for (const key of keys) output.push(formatProperty(ctx, value, recurseTimes, key, OBJECT));
  ctx.seen.pop();

  const index = ctx.circular.get(value);
  if (index !== undefined) {
    const reference = `<ref *${index}>`;
    base = base === "" ? reference : `${reference} ${base}`;
  }
  return reduceToSingleString(ctx, output, base, braces, extras, recurseTimes, value);
}

function formatProperty(ctx, value, recurseTimes, key, type) {
  const descriptor = Object.getOwnPropertyDescriptor(value, key) ?? { value: value[key], enumerable: true };
  let str;
  if (descriptor.value !== undefined) {
    ctx.indentationLvl += 2;
    str = formatAny(ctx, descriptor.value, recurseTimes);
    ctx.indentationLvl -= 2;
  } else if (descriptor.get !== undefined) {
    str = descriptor.set !== undefined ? "[Getter/Setter]" : "[Getter]";
  } else if (descriptor.set !== undefined) {
    str = "[Setter]";
  } else {
    str = "undefined";
  }
  if (type === ARRAY) return str;
  // A hidden property (only shown by %o) is written as [name].
  if (descriptor.enumerable === false) return `[${typeof key === "symbol" ? key.toString() : key}]: ${str}`;
  const shownKey = typeof key === "symbol" ? `[${key.toString()}]` : IDENTIFIER.test(key) ? key : quote(key);
  return `${shownKey}: ${str}`;
}

function formatArray(ctx, value, recurseTimes) {
  const output = [];
  let i = 0;
  while (i < value.length && output.length < MAX_ARRAY_LENGTH) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      // A run of holes, as Node shows it: <2 empty items>.
      let holes = 0;
      while (i < value.length && !Object.prototype.hasOwnProperty.call(value, i)) {
        holes += 1;
        i += 1;
      }
      output.push(`<${holes} empty item${holes > 1 ? "s" : ""}>`);
      continue;
    }
    output.push(formatProperty(ctx, value, recurseTimes, i, ARRAY));
    i += 1;
  }
  const remaining = value.length - i;
  if (remaining > 0) output.push(`... ${remaining} more item${remaining > 1 ? "s" : ""}`);
  return output;
}

function formatSet(ctx, value, recurseTimes) {
  ctx.indentationLvl += 2;
  const output = [...value].map((item) => formatAny(ctx, item, recurseTimes));
  ctx.indentationLvl -= 2;
  return output;
}

function formatMap(ctx, value, recurseTimes) {
  ctx.indentationLvl += 2;
  const output = [...value].map(([k, v]) => `${formatAny(ctx, k, recurseTimes)} => ${formatAny(ctx, v, recurseTimes)}`);
  ctx.indentationLvl -= 2;
  return output;
}

/** Whether the entries fit on one line of BREAK_LENGTH. */
function isBelowBreakLength(output, start, base) {
  let totalLength = output.length + start;
  if (totalLength + output.length > BREAK_LENGTH) return false;
  for (const entry of output) {
    totalLength += entry.length;
    if (totalLength > BREAK_LENGTH) return false;
  }
  return base === "" || !base.includes("\n");
}

function reduceToSingleString(ctx, output, base, braces, extras, recurseTimes, value) {
  const entries = output.length;
  if (extras === ARRAY && entries > 6) output = groupArrayElements(ctx, output, value);
  // The innermost levels go on one line, when they fit.
  if (ctx.currentDepth - recurseTimes < COMPACT && entries === output.length) {
    const start = output.length + ctx.indentationLvl + braces[0].length + base.length + 10;
    if (isBelowBreakLength(output, start, base)) {
      const joined = output.join(", ");
      if (!joined.includes("\n")) return `${base ? `${base} ` : ""}${braces[0]} ${joined} ${braces[1]}`;
    }
  }
  const indentation = `\n${" ".repeat(ctx.indentationLvl)}`;
  return `${base ? `${base} ` : ""}${braces[0]}${indentation}  ${output.join(`,${indentation}  `)}${indentation}${braces[1]}`;
}

/** Many short array items go into aligned columns, as Node does. */
function groupArrayElements(ctx, output, value) {
  let totalLength = 0;
  let maxLength = 0;
  let outputLength = output.length;
  // The "... n more items" line isn't part of the grid.
  if (value.length > MAX_ARRAY_LENGTH && output.length > MAX_ARRAY_LENGTH) outputLength--;
  const separatorSpace = 2;
  const dataLen = [];
  for (let i = 0; i < outputLength; i++) {
    const len = output[i].length;
    dataLen[i] = len;
    totalLength += len + separatorSpace;
    if (maxLength < len) maxLength = len;
  }
  const actualMax = maxLength + separatorSpace;
  if (actualMax * 3 + ctx.indentationLvl < BREAK_LENGTH && (totalLength / actualMax > 5 || maxLength <= 6)) {
    const averageBias = Math.sqrt(actualMax - totalLength / output.length);
    const biasedMax = Math.max(actualMax - 3 - averageBias, 1);
    const columns = Math.min(
      Math.round(Math.sqrt(2.5 * biasedMax * outputLength) / biasedMax),
      Math.floor((BREAK_LENGTH - ctx.indentationLvl) / actualMax),
      COMPACT * 4,
      15,
    );
    if (columns <= 1) return output;
    const maxLineLength = [];
    for (let i = 0; i < columns; i++) {
      let lineLength = 0;
      for (let j = i; j < output.length; j += columns) if (dataLen[j] > lineLength) lineLength = dataLen[j];
      maxLineLength.push(lineLength + separatorSpace);
    }
    // Numbers line up on the right, anything else on the left.
    let padStart = true;
    for (let i = 0; i < output.length; i++) {
      if (typeof value[i] !== "number" && typeof value[i] !== "bigint") {
        padStart = false;
        break;
      }
    }
    const grouped = [];
    for (let i = 0; i < outputLength; i += columns) {
      const max = Math.min(i + columns, outputLength);
      let str = "";
      let j = i;
      for (; j < max - 1; j++) {
        const cell = `${output[j]}, `;
        str += padStart ? cell.padStart(maxLineLength[j - i]) : cell.padEnd(maxLineLength[j - i]);
      }
      str += padStart ? output[j].padStart(maxLineLength[j - i] - separatorSpace) : output[j];
      grouped.push(str);
    }
    if (outputLength < output.length) grouped.push(output[outputLength]);
    return grouped;
  }
  return output;
}
