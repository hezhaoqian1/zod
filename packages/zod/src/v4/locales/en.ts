import type { $ZodStringFormats } from "../core/checks.js";
import type * as errors from "../core/errors.js";
import * as util from "../core/util.js";

const errorMap: errors.$ZodErrorMap = /*@__PURE__*/ (() => {
  const Sizable: Record<string, string> = {
    string: "characters",
    file: "bytes",
    array: "items",
    set: "items",
    map: "entries",
  };
  const sizable: Record<string, string | undefined> = Object.assign(Object.create(null), Sizable);

  const FormatDictionary: {
    [k in $ZodStringFormats | (string & {})]?: string;
  } = {
    regex: "input",
    email: "email address",
    url: "URL",
    emoji: "emoji",
    uuid: "UUID",
    uuidv4: "UUIDv4",
    uuidv6: "UUIDv6",
    nanoid: "nanoid",
    guid: "GUID",
    cuid: "cuid",
    cuid2: "cuid2",
    ulid: "ULID",
    xid: "XID",
    ksuid: "KSUID",
    datetime: "ISO datetime",
    date: "ISO date",
    time: "ISO time",
    duration: "ISO duration",
    ipv4: "IPv4 address",
    ipv6: "IPv6 address",
    mac: "MAC address",
    cidrv4: "IPv4 range",
    cidrv6: "IPv6 range",
    base64: "base64-encoded string",
    base64url: "base64url-encoded string",
    json_string: "JSON string",
    e164: "E.164 number",
    currency_code: "currency code",
    credit_card: "credit card number",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "input",
  };
  const formatDictionary: Record<string, string | undefined> = Object.assign(Object.create(null), FormatDictionary);

  return (issue) => {
    switch (issue.code) {
      case "invalid_type": {
        const expected = issue.expected === "nan" ? "NaN" : issue.expected;
        const received = util.parsedTypeForMessage(issue.input);
        return `Invalid input: expected ${expected}, received ${received === "nan" ? "NaN" : received}`;
      }

      case "invalid_value":
        if (issue.values.length === 1) return `Invalid input: expected ${util.stringifyPrimitive(issue.values[0])}`;
        return `Invalid option: expected one of ${util.joinValues(issue.values, "|")}`;
      case "too_big": {
        const adj = issue.exact ? "exactly " : issue.inclusive ? "<=" : "<";
        const unit = sizable[issue.origin];
        if (unit) return `Too big: expected ${issue.origin} to have ${adj}${issue.maximum} ${unit}`;
        return `Too big: expected ${issue.origin ?? "value"} to be ${adj}${issue.maximum}`;
      }
      case "too_small": {
        const adj = issue.exact ? "exactly " : issue.inclusive ? ">=" : ">";
        const unit = sizable[issue.origin];
        if (unit) return `Too small: expected ${issue.origin} to have ${adj}${issue.minimum} ${unit}`;
        return `Too small: expected ${issue.origin} to be ${adj}${issue.minimum}`;
      }
      case "invalid_format": {
        const _issue = issue as errors.$ZodStringFormatIssues;
        if (_issue.format === "starts_with") return `Invalid string: must start with "${_issue.prefix}"`;
        if (_issue.format === "ends_with") return `Invalid string: must end with "${_issue.suffix}"`;
        if (_issue.format === "includes") return `Invalid string: must include "${_issue.includes}"`;
        if (_issue.format === "regex") return `Invalid string: must match pattern ${_issue.pattern}`;
        return `Invalid ${formatDictionary[_issue.format] ?? _issue.format}`;
      }
      case "not_multiple_of":
        return `Invalid number: must be a multiple of ${issue.divisor}`;
      case "unrecognized_keys":
        return `Unrecognized key${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
      case "invalid_key":
        return `Invalid key in ${issue.origin}`;
      case "invalid_union":
        if (Array.isArray(issue.options) && issue.options.length > 0) {
          return `Invalid discriminator value. Expected ${issue.options.map((o) => `'${o}'`).join(" | ")}`;
        }
        if (issue.inclusive === false) {
          return "Invalid input: more than one option matched";
        }
        return "Invalid input";
      case "invalid_element":
        return `Invalid value in ${issue.origin}`;
      default:
        return `Invalid input`;
    }
  };
})();

export default function (): { localeError: errors.$ZodErrorMap } {
  return {
    localeError: errorMap,
  };
}
