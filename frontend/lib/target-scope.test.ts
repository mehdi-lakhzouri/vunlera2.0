import { expect, it } from "vitest";

import {
  groupPaths,
  judge,
  readAddress,
  readOrigin,
  readPath,
  readRule,
  scopeProblem,
} from "@/lib/target-scope";

const SHOP = "https://shop.example.com";
const scope = {
  allowedOrigins: [SHOP, "https://api.example.com"],
  includePaths: ["/", "/api"],
  excludePaths: ["/api/admin", "/logout"],
};

it("reads an address as the API normalises it", () => {
  expect(readAddress("HTTPS://Shop.Example.com:443/%61pi/")).toEqual({
    origin: SHOP,
    path: "/api",
  });
  expect(readOrigin("http://192.0.2.10:8080/")).toBe("http://192.0.2.10:8080");
  expect(readPath("/admin/")).toBe("/admin");
});

it.each([
  "shop.example.com",
  "ftp://shop.example.com",
  "https://user:pass@shop.example.com",
  "https://*.example.com",
  "https://shop.example.com/a?b=1",
  "https://shop.example.com/a%2fb",
  "https://shop.example.com//a",
])("refuses %s as an address", (text) => {
  expect(readAddress(text)).toBeNull();
});

it("refuses a path that several programs could read differently", () => {
  expect(readPath("api")).toBeNull();
  expect(readPath("//api")).toBeNull();
  expect(readPath("/a b")).toBeNull();
  expect(readOrigin(`${SHOP}/api`)).toBeNull();
});

it("judges by whole segments, and an exclusion wins", () => {
  const verdict = (text: string) => judge(scope, SHOP, text);
  expect(verdict("/api/users")).toEqual({ kind: "IN", path: "/api" });
  expect(verdict("/apiary")).toEqual({ kind: "IN", path: "/" });
  expect(verdict("/api/admin/users?id=1#top")).toEqual({
    kind: "EXCLUDED",
    path: "/api/admin",
  });
  expect(verdict("https://api.example.com/")).toEqual({ kind: "IN", path: "/" });
  expect(verdict("https://other.example.com/")).toEqual({
    kind: "OTHER_ORIGIN",
    origin: "https://other.example.com",
  });
  expect(verdict("shop")).toEqual({ kind: "UNREADABLE" });
  expect(judge({ ...scope, includePaths: ["/api"] }, SHOP, "/home")).toEqual({
    kind: "NOT_INCLUDED",
  });
});

it("puts each exclusion in the closest included path", () => {
  expect(groupPaths(scope)).toEqual({
    zones: [
      { path: "/", excluded: ["/logout"] },
      { path: "/api", excluded: ["/api/admin"] },
    ],
    apart: [],
  });
  expect(groupPaths({ ...scope, includePaths: ["/api"] }).apart).toEqual([
    "/logout",
  ]);
});

it("finds what the API would refuse", () => {
  const check = (includePaths: string[], excludePaths: string[], path = "/") =>
    scopeProblem({ includePaths, excludePaths }, path);
  expect(check(["/"], ["/logout"])).toBeUndefined();
  expect(check(["/", "/api/v1"], ["/api"])).toBe("PATH_ENTIRELY_EXCLUDED");
  expect(check(["/api"], [])).toBe("ADDRESS_OUTSIDE");
  expect(check(["/"], ["/app"], "/app")).toBe("ADDRESS_OUTSIDE");
});

it("reads a typed rule, and explains what cannot be one", () => {
  const read = (kind: "INCLUDE" | "EXCLUDE", text: string) =>
    readRule(kind, text, scope);
  expect(read("INCLUDE", "/docs/")).toEqual({
    list: "includePaths",
    value: "/docs",
  });
  expect(read("INCLUDE", "https://new.example.com")).toEqual({
    list: "allowedOrigins",
    value: "https://new.example.com",
  });
  expect(read("EXCLUDE", `${SHOP}/cart`)).toEqual({
    list: "excludePaths",
    value: "/cart",
  });
  for (const [kind, text, problem] of [
    ["INCLUDE", "/api", /already there/],
    ["INCLUDE", "api.example.com", /start with/],
    ["INCLUDE", "https://new.example.com/v2", /Add https:\/\/new.example.com first/],
    ["INCLUDE", "/a?b=1", /remove the query/],
    ["EXCLUDE", SHOP, /Only a path/],
    ["EXCLUDE", "https://new.example.com/v2", /never tested/],
  ] as const) {
    expect(read(kind, text)).toEqual({
      problem: expect.stringMatching(problem),
    });
  }
});
