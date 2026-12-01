import type { $ZodStringFormats } from "../core/checks.js";
import type * as errors from "../core/errors.js";
import * as util from "../core/util.js";

const error: () => errors.$ZodErrorMap = () => {
  const Sizable: Record<string, { unit: string; verb: string }> = {
    string: { unit: "자", verb: "to have" },
    file: { unit: "바이트", verb: "to have" },
    array: { unit: "개", verb: "to have" },
    set: { unit: "개", verb: "to have" },
    map: { unit: "개", verb: "to have" },
  };

  function getSizing(origin: string): { unit: string; verb: string } | null {
    return Object.prototype.hasOwnProperty.call(Sizable, origin) ? Sizable[origin]! : null;
  }

  const FormatDictionary: {
    [k in $ZodStringFormats | (string & {})]?: string;
  } = {
    regex: "입력",
    email: "이메일 주소",
    url: "URL",
    emoji: "이모지",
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
    datetime: "ISO 날짜시간",
    date: "ISO 날짜",
    time: "ISO 시간",
    duration: "ISO 기간",
    ipv4: "IPv4 주소",
    ipv6: "IPv6 주소",
    mac: "MAC 주소",
    cidrv4: "IPv4 범위",
    cidrv6: "IPv6 범위",
    base64: "base64 인코딩 문자열",
    base64url: "base64url 인코딩 문자열",
    json_string: "JSON 문자열",
    e164: "E.164 번호",
    credit_card: "신용카드 번호",
    currency_code: "통화 코드",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "입력",
  };

  const TypeDictionary: {
    [k in errors.$ZodInvalidTypeExpected | (string & {})]?: string;
  } = {
    nan: "NaN",
    string: "문자열",
    number: "숫자",
    int: "정수",
    bigint: "큰 정수",
    boolean: "불리언",
    symbol: "심볼",
    undefined: "undefined",
    null: "null",
    object: "객체",
    array: "배열",
    date: "날짜",
    function: "함수",
    map: "맵",
    set: "집합",
    file: "파일",
    promise: "프로미스",
  };

  function getTypeName(key: string): string {
    return Object.prototype.hasOwnProperty.call(TypeDictionary, key) ? TypeDictionary[key]! : key;
  }

  function subjectParticle(word: string): string {
    const code = word.charCodeAt(word.length - 1);
    if (code >= 0xac00 && code <= 0xd7a3) {
      return (code - 0xac00) % 28 !== 0 ? "이" : "가";
    }
    return "이(가)";
  }

  return (issue) => {
    switch (issue.code) {
      case "invalid_type": {
        const expected = getTypeName(issue.expected);
        const received = getTypeName(util.parsedTypeForMessage(issue.input));
        if (/^[A-Z]/.test(issue.expected)) {
          return `잘못된 입력: 예상 타입은 instanceof ${issue.expected}, 받은 타입은 ${received}입니다`;
        }
        return `잘못된 입력: 예상 타입은 ${expected}, 받은 타입은 ${received}입니다`;
      }
      case "invalid_value":
        if (issue.values.length === 1)
          return `잘못된 입력: ${util.stringifyPrimitive(issue.values[0])} 값이어야 합니다`;
        return `잘못된 옵션: ${util.joinValues(issue.values, ", ")} 중 하나여야 합니다`;
      case "too_big": {
        const adj = issue.inclusive ? "이하" : "미만";
        const suffix = adj === "미만" ? "이어야 합니다" : "여야 합니다";
        const sizing = getSizing(issue.origin);
        const origin = issue.origin ? getTypeName(issue.origin) : "값";
        const verb = issue.origin === "string" ? "깁니다" : "큽니다";
        if (sizing) {
          return `${origin}${subjectParticle(origin)} 너무 ${verb}: ${issue.maximum.toString()}${sizing.unit} ${adj}${suffix}`;
        }
        return `${origin}${subjectParticle(origin)} 너무 ${verb}: ${issue.maximum.toString()} ${adj}${suffix}`;
      }
      case "too_small": {
        const adj = issue.inclusive ? "이상" : "초과";
        const suffix = adj === "이상" ? "이어야 합니다" : "여야 합니다";
        const sizing = getSizing(issue.origin);
        const origin = issue.origin ? getTypeName(issue.origin) : "값";
        const verb = issue.origin === "string" ? "짧습니다" : "작습니다";
        if (sizing) {
          return `${origin}${subjectParticle(origin)} 너무 ${verb}: ${issue.minimum.toString()}${sizing.unit} ${adj}${suffix}`;
        }
        return `${origin}${subjectParticle(origin)} 너무 ${verb}: ${issue.minimum.toString()} ${adj}${suffix}`;
      }
      case "invalid_format": {
        const _issue = issue as errors.$ZodStringFormatIssues;
        if (_issue.format === "starts_with") {
          return `잘못된 문자열: "${_issue.prefix}"(으)로 시작해야 합니다`;
        }
        if (_issue.format === "ends_with") return `잘못된 문자열: "${_issue.suffix}"(으)로 끝나야 합니다`;
        if (_issue.format === "includes") return `잘못된 문자열: "${_issue.includes}"을(를) 포함해야 합니다`;
        if (_issue.format === "regex") return `잘못된 문자열: 정규식 ${_issue.pattern} 패턴과 일치해야 합니다`;
        const format = Object.prototype.hasOwnProperty.call(FormatDictionary, _issue.format)
          ? FormatDictionary[_issue.format]!
          : issue.format;
        return `잘못된 ${format}`;
      }
      case "not_multiple_of":
        return `잘못된 숫자: ${issue.divisor}의 배수여야 합니다`;
      case "unrecognized_keys":
        return `인식할 수 없는 키: ${util.joinValues(issue.keys, ", ")}`;
      case "invalid_key":
        return `잘못된 키: ${getTypeName(issue.origin)}`;
      case "invalid_union":
        return `잘못된 입력`;
      case "invalid_element":
        return `잘못된 값: ${getTypeName(issue.origin)}`;
      default:
        return `잘못된 입력`;
    }
  };
};

export default function (): { localeError: errors.$ZodErrorMap } {
  return {
    localeError: error(),
  };
}
