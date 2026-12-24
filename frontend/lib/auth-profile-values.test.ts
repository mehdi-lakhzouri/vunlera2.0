import { describe, expect, it } from "vitest";

import type { AuthProfile, Target } from "@/lib/api/models";
import {
  authProfileSchema,
  readCookies,
  toAuthProfileBody,
  toAuthProfileValues,
  toPath,
  type AuthProfileValues,
} from "@/lib/auth-profile-values";
import { readScript } from "@/lib/zest";

const target = {
  baseUrl: "https://shop.example.com/store",
  scope: {
    allowedOrigins: ["https://shop.example.com"],
    includePaths: ["/"],
    excludePaths: ["/logout"],
  },
} as Target;

const valid: AuthProfileValues = {
  ...toAuthProfileValues(target),
  name: "Customer",
  role: "customer",
  testIdentity: "Alice",
  loginUrl: "https://shop.example.com/login",
  proofUrl: "https://shop.example.com/account",
  loggedInText: "My orders",
};

const problems = (changes: Partial<AuthProfileValues>) => {
  const { error } = authProfileSchema(target).safeParse({ ...valid, ...changes });
  return Object.fromEntries(
    (error?.issues ?? []).map(({ path, message }) => [path.join("."), message]),
  );
};

describe("a profile", () => {
  it("is accepted without credentials, which can come later", () => {
    expect(problems({})).toEqual({});
    expect(toAuthProfileBody(target, valid, true)).not.toHaveProperty("credentials");
  });

  it("stays in the scope, except to sign out", () => {
    expect(problems({ loginUrl: "https://evil.example.org/login" })).toEqual({
      loginUrl: expect.stringContaining("https://evil.example.org is not in the scope"),
    });
    expect(problems({ proofUrl: "https://shop.example.com/logout" })).toEqual({
      proofUrl: expect.stringContaining("The scope excludes /logout."),
    });
    expect(problems({ logoutUrl: "https://shop.example.com/logout?all=1" })).toEqual(
      {},
    );
    expect(problems({ logoutUrl: "https://evil.example.org/logout" })).toHaveProperty(
      "logoutUrl",
    );
  });

  it("takes a path for an address of the target", () => {
    expect(toPath("https://shop.example.com", "https://SHOP.example.com/a?b=1")).toBe(
      "/a?b=1",
    );
    // Another host that starts the same.
    const other = "https://shop.example.com.evil.org/a";
    expect(toPath("https://shop.example.com", other)).toBe(other);

    const paths = { loginUrl: "/login", proofUrl: "/account?tab=1" };
    expect(problems(paths)).toEqual({});
    expect(toAuthProfileBody(target, { ...valid, ...paths }, true)).toMatchObject({
      configuration: { loginUrl: "https://shop.example.com/login" },
      verification: {
        proofUrl: "https://shop.example.com/account?tab=1",
        logoutUrl: null,
      },
    });
    expect(problems({ proofUrl: "/logout" })).toHaveProperty("proofUrl");
    expect(problems({ proofUrl: "//evil.example.org/x" })).toHaveProperty("proofUrl");
    expect(problems({ proofUrl: "account" })).toHaveProperty("proofUrl");
  });

  it("finds the mistakes of every step at once", () => {
    // The first ones do not hide the others, which the steps check one by one.
    expect(Object.keys(problems({ name: "", loginUrl: "", proofUrl: "" })).sort()).toEqual(
      ["loginUrl", "name", "proofUrl"],
    );
  });

  it("only lets a browser open an address with a # part", () => {
    const loginUrl = "https://shop.example.com/#/login";
    expect(problems({ loginUrl })).toEqual({});
    expect(problems({ loginUrl, method: "FORM" })).toHaveProperty("loginUrl");
    expect(problems({ proofUrl: loginUrl })).toHaveProperty("proofUrl");
  });

  it("asks for the whole credentials once some are typed", () => {
    expect(problems({ username: "alice" })).toEqual({
      password: "Type the password.",
      dedicatedAccount: "Only an account made for tests can be used.",
    });
  });

  it("keeps the placeholders that ZAP fills in", () => {
    expect(problems({ method: "FORM", formBody: "u=alice&p=secret" })).toHaveProperty(
      "formBody",
    );
    expect(
      problems({ method: "JSON", jsonBody: "{%username%} {%password%}" }),
    ).toHaveProperty("jsonBody");
  });

  it("only sends what its method uses, and credentials only when it is new", () => {
    const values = {
      ...valid,
      method: "HTTP" as const,
      username: "alice",
      password: " spaces kept ",
      dedicatedAccount: true,
    };
    expect(toAuthProfileBody(target, values, true)).toMatchObject({
      configuration: { method: "HTTP", realm: "" },
      credentials: {
        username: "alice",
        password: " spaces kept ",
        dedicatedAccount: true,
      },
    });
    expect(toAuthProfileBody(target, values, false)).not.toHaveProperty("credentials");
  });

  it("comes back from the API as it was sent", () => {
    const values: AuthProfileValues = {
      ...valid,
      method: "JSON",
      session: "TOKEN",
      tokenPath: "data.token",
      tokenPrefix: "Bearer ",
    };
    const body = toAuthProfileBody(target, values, false);
    const profile = { ...body, method: "JSON" } as unknown as AuthProfile;
    expect(toAuthProfileBody(target, toAuthProfileValues(target, profile), false)).toEqual(body);
  });
});

describe("readCookies", () => {
  it("reads a header as browsers copy it", () => {
    expect(readCookies("Cookie: SESSION=a=b==; theme=")).toEqual([
      { name: "SESSION", value: "a=b==" },
      { name: "theme", value: "" },
    ]);
  });
  it.each(["", "no equal sign", "=value", "a=b c"])("refuses %j", (text) => {
    expect(readCookies(text)).toBeNull();
  });
});

describe("readScript", () => {
  it("says what the script does, and shows what it does not know", () => {
    const statements = [
      { elementType: "ZestClientLaunch", url: "https://shop.example.com/login" },
      {
        elementType: "ZestClientElementSendKeys",
        element: "#pw",
        value: "{{password}}",
      },
      { elementType: "ZestRequest" },
    ];
    expect(readScript(JSON.stringify({ statements }))).toEqual([
      { text: "Open in Firefox", detail: "https://shop.example.com/login" },
      { text: "Type the password in", detail: "#pw" },
      { text: "Unknown instruction", detail: "ZestRequest" },
    ]);
  });
  it("gives up on anything else", () => {
    expect(readScript("not json")).toBeNull();
  });
});
