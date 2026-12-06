import { expect, test } from "vitest";

import * as z from "zod/v4";

const beforeBenchmarkDate = new Date(Date.UTC(2022, 10, 4));
const benchmarkDate = new Date(Date.UTC(2022, 10, 5));
const afterBenchmarkDate = new Date(Date.UTC(2022, 10, 6));

const minCheck = z.date().min(benchmarkDate);
const maxCheck = z.date().max(benchmarkDate);

test("passing validations", () => {
  minCheck.parse(benchmarkDate);
  minCheck.parse(afterBenchmarkDate);

  maxCheck.parse(benchmarkDate);
  maxCheck.parse(beforeBenchmarkDate);
});

test("date min", () => {
  const result = minCheck.safeParse(beforeBenchmarkDate);

  expect(result.success).toEqual(false);
  expect(result.error!.issues).toMatchInlineSnapshot(`
    [
      {
        "code": "too_small",
        "inclusive": true,
        "message": "Too small: expected date to be >=1667606400000",
        "minimum": 1667606400000,
        "origin": "date",
        "path": [],
      },
    ]
  `);
});

test("date max", () => {
  const result = maxCheck.safeParse(afterBenchmarkDate);

  expect(result.success).toEqual(false);
  expect(result.error!.issues).toMatchInlineSnapshot(`
    [
      {
        "code": "too_big",
        "inclusive": true,
        "maximum": 1667606400000,
        "message": "Too big: expected date to be <=1667606400000",
        "origin": "date",
        "path": [],
      },
    ]
  `);
});

test("date min/max origin with numeric bound", () => {
  const minRes = z.date().min(benchmarkDate.getTime()).safeParse(beforeBenchmarkDate);
  expect(minRes.error!.issues).toMatchInlineSnapshot(`
    [
      {
        "code": "too_small",
        "inclusive": true,
        "message": "Too small: expected date to be >=1667606400000",
        "minimum": 1667606400000,
        "origin": "date",
        "path": [],
      },
    ]
  `);

  const maxRes = z.date().max(benchmarkDate.getTime()).safeParse(afterBenchmarkDate);
  expect(maxRes.error!.issues).toMatchInlineSnapshot(`
    [
      {
        "code": "too_big",
        "inclusive": true,
        "maximum": 1667606400000,
        "message": "Too big: expected date to be <=1667606400000",
        "origin": "date",
        "path": [],
      },
    ]
  `);
});

test("min max getters", () => {
  expect(minCheck.minDate).toEqual(benchmarkDate);
  expect(minCheck.min(afterBenchmarkDate).minDate).toEqual(afterBenchmarkDate);

  expect(maxCheck.maxDate).toEqual(benchmarkDate);
  expect(maxCheck.max(beforeBenchmarkDate).maxDate).toEqual(beforeBenchmarkDate);

  // numeric Unix epoch 0 is preserved by minDate/maxDate
  expect(z.date().min(0).minDate).toEqual(new Date(0));
  expect(z.date().max(0).maxDate).toEqual(new Date(0));
  expect(z.date().min(new Date(-1000)).min(0).minDate).toEqual(new Date(0));
});

test("date bounds stay live across bound Date mutation and reject invalid Dates", () => {
  const minD = new Date(1000);
  const maxD = new Date(3000);
  const schema = z.date().min(minD).max(maxD);
  expect(schema.safeParse(new Date(2000)).success).toBe(true);
  expect(schema.safeParse(new Date(500)).success).toBe(false);
  expect(schema.safeParse(new Date(3500)).success).toBe(false);
  expect(schema.safeParse(new Date(Number.NaN)).success).toBe(false);

  // mutating the bound Date updates subsequent checks
  minD.setTime(2500);
  expect(schema.safeParse(new Date(2000)).success).toBe(false);
  expect(schema.safeParse(new Date(2500)).success).toBe(true);

  const excl = z.date().check(z.gt(new Date(1000)), z.lt(new Date(3000)));
  expect(excl.safeParse(new Date(1000)).success).toBe(false);
  expect(excl.safeParse(new Date(3000)).success).toBe(false);
  expect(excl.safeParse(new Date(2000)).success).toBe(true);
});
