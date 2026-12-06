import type { $ZodStringFormats } from "../core/checks.js";
import type * as errors from "../core/errors.js";
import * as util from "../core/util.js";

const error: () => errors.$ZodErrorMap = () => {
  const Sizable: Record<string, { unit: string; verb: string }> = {
    string: { unit: "অক্ষর", verb: "থাকতে হবে" },
    file: { unit: "বাইট", verb: "থাকতে হবে" },
    array: { unit: "আইটেম", verb: "থাকতে হবে" },
    set: { unit: "আইটেম", verb: "থাকতে হবে" },
    map: { unit: "এন্ট্রি", verb: "থাকতে হবে" },
  };

  function getSizing(origin: string): { unit: string; verb: string } | null {
    return Object.prototype.hasOwnProperty.call(Sizable, origin) ? Sizable[origin]! : null;
  }

  const FormatDictionary: {
    [k in $ZodStringFormats | (string & {})]?: string;
  } = {
    regex: "ইনপুট",
    email: "ইমেইল ঠিকানা",
    url: "URL",
    emoji: "ইমোজি",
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
    datetime: "ISO তারিখ ও সময়",
    date: "ISO তারিখ",
    time: "ISO সময়",
    duration: "ISO সময়কাল",
    ipv4: "IPv4 ঠিকানা",
    ipv6: "IPv6 ঠিকানা",
    mac: "MAC ঠিকানা",
    cidrv4: "IPv4 রেঞ্জ",
    cidrv6: "IPv6 রেঞ্জ",
    base64: "base64-এনকোডেড স্ট্রিং",
    base64url: "base64url-এনকোডেড স্ট্রিং",
    json_string: "JSON স্ট্রিং",
    e164: "E.164 নম্বর",
    credit_card: "ক্রেডিট কার্ড নম্বর",
    currency_code: "মুদ্রা কোড",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "ইনপুট",
  };

  const TypeDictionary: {
    [k in errors.$ZodInvalidTypeExpected | (string & {})]?: string;
  } = {
    nan: "NaN",
    string: "স্ট্রিং",
    number: "নম্বর",
    int: "পূর্ণসংখ্যা",
    bigint: "বিগইন্ট",
    boolean: "বুলিয়ান",
    symbol: "সিম্বল",
    undefined: "undefined",
    null: "null",
    object: "অবজেক্ট",
    array: "অ্যারে",
    date: "তারিখ",
    function: "ফাংশন",
    map: "ম্যাপ",
    set: "সেট",
    file: "ফাইল",
    promise: "প্রমিস",
    record: "রেকর্ড",
    tuple: "টাপল",
  };

  function getTypeName(key: string): string {
    return Object.prototype.hasOwnProperty.call(TypeDictionary, key) ? TypeDictionary[key]! : key;
  }

  return (issue) => {
    switch (issue.code) {
      case "invalid_type": {
        const expected = getTypeName(issue.expected);
        const received = getTypeName(util.parsedTypeForMessage(issue.input));
        return `অবৈধ ইনপুট: প্রত্যাশিত ${expected}, প্রাপ্ত ${received}`;
      }

      case "invalid_value":
        if (issue.values.length === 1) return `অবৈধ ইনপুট: প্রত্যাশিত ${util.stringifyPrimitive(issue.values[0])}`;
        return `অবৈধ অপশন: ${util.joinValues(issue.values, " | ")} এর মধ্যে একটি প্রত্যাশিত`;
      case "too_big": {
        const sizing = getSizing(issue.origin);
        const origin = issue.origin ? getTypeName(issue.origin) : "মান";
        const max = issue.maximum.toString();
        if (sizing) {
          if (issue.exact) return `অনেক বড়: ${origin}-এ ঠিক ${max} ${sizing.unit} ${sizing.verb}`;
          if (issue.inclusive) return `অনেক বড়: ${origin}-এ সর্বোচ্চ ${max} ${sizing.unit} ${sizing.verb}`;
          return `অনেক বড়: ${origin}-এ ${max} ${sizing.unit}-এর কম ${sizing.verb}`;
        }
        if (issue.exact) return `অনেক বড়: ${origin} ঠিক ${max} হতে হবে`;
        if (issue.inclusive) return `অনেক বড়: ${origin} সর্বোচ্চ ${max} হতে হবে`;
        return `অনেক বড়: ${origin} ${max}-এর কম হতে হবে`;
      }
      case "too_small": {
        const sizing = getSizing(issue.origin);
        const origin = issue.origin ? getTypeName(issue.origin) : "মান";
        const min = issue.minimum.toString();
        if (sizing) {
          if (issue.exact) return `অনেক ছোট: ${origin}-এ ঠিক ${min} ${sizing.unit} ${sizing.verb}`;
          if (issue.inclusive) return `অনেক ছোট: ${origin}-এ কমপক্ষে ${min} ${sizing.unit} ${sizing.verb}`;
          return `অনেক ছোট: ${origin}-এ ${min} ${sizing.unit}-এর বেশি ${sizing.verb}`;
        }
        if (issue.exact) return `অনেক ছোট: ${origin} ঠিক ${min} হতে হবে`;
        if (issue.inclusive) return `অনেক ছোট: ${origin} কমপক্ষে ${min} হতে হবে`;
        return `অনেক ছোট: ${origin} ${min}-এর বেশি হতে হবে`;
      }
      case "invalid_format": {
        const _issue = issue as errors.$ZodStringFormatIssues;
        if (_issue.format === "starts_with") {
          return `অবৈধ স্ট্রিং: "${_issue.prefix}" দিয়ে শুরু হতে হবে`;
        }
        if (_issue.format === "ends_with") return `অবৈধ স্ট্রিং: "${_issue.suffix}" দিয়ে শেষ হতে হবে`;
        if (_issue.format === "includes") return `অবৈধ স্ট্রিং: "${_issue.includes}" অন্তর্ভুক্ত থাকতে হবে`;
        if (_issue.format === "regex") return `অবৈধ স্ট্রিং: ${_issue.pattern} প্যাটার্ন মিলতে হবে`;
        const format = Object.prototype.hasOwnProperty.call(FormatDictionary, _issue.format)
          ? FormatDictionary[_issue.format]!
          : issue.format;
        return `অবৈধ ${format}`;
      }
      case "not_multiple_of":
        return `অবৈধ নম্বর: ${issue.divisor} এর গুণিতক হতে হবে`;
      case "unrecognized_keys":
        return `অচেনা কী${issue.keys.length > 1 ? "গুলো" : ""}: ${util.joinValues(issue.keys, ", ")}`;
      case "invalid_key":
        return `${getTypeName(issue.origin)}-এ অবৈধ কী`;
      case "invalid_union":
        if (issue.options && Array.isArray(issue.options) && issue.options.length > 0) {
          const opts = issue.options.map((o) => `'${String(o)}'`).join(" | ");
          return `অবৈধ ডিসক্রিমিনেটর মান। প্রত্যাশিত ${opts}`;
        }
        if (issue.inclusive === false) {
          return "অবৈধ ইনপুট: একাধিক অপশন মিলে গেছে";
        }
        return "অবৈধ ইনপুট";
      case "invalid_element":
        return `${getTypeName(issue.origin)}-এ অবৈধ মান`;
      default:
        return "অবৈধ ইনপুট";
    }
  };
};

export default function (): { localeError: errors.$ZodErrorMap } {
  return {
    localeError: error(),
  };
}
