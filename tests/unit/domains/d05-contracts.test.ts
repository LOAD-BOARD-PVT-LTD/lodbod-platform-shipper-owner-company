import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockCookieMap = new Map<string, string>();

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: async () => undefined,
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = mockCookieMap.get(name);
      return value ? { name, value } : undefined;
    },
    set: (name: string, value: string) => {
      mockCookieMap.set(name, value);
    },
    delete: (name: string) => {
      mockCookieMap.delete(name);
    },
  }),
}));

import {
  DELETE as proxyDelete,
  GET as proxyGet,
  POST as proxyPost,
  PUT as proxyPut,
} from "@/app/api/bff/proxy/[...path]/route";
import { createInitialMockState, type MockState } from "@/core/adapters/mock/mockDataset";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import { RustRestAdapter } from "@/core/adapters/rust/rustRestAdapter";
import {
  createSessionRecord,
  SESSION_COOKIE_NAME,
  sessionStore,
} from "@/core/auth/session";
import type { UserProfile } from "@/core/contracts/auth";
import type { ContractDto, DigitalContractDto } from "@/core/contracts/domain";
import {
  isAllowedPostmanEndpoint,
  POSTMAN_BASE_URL,
  POSTMAN_ENDPOINTS,
} from "@/core/contracts/postmanRegistry";
import { RichTextEditor } from "@/features/contracts/RichTextEditor";

const globalForMock = globalThis as Record<string, unknown> & {
  __lodbodMockState?: MockState;
};

let savedMockState: MockState | undefined;
let savedEnv: NodeJS.ProcessEnv;
const createdSids: string[] = [];

function makeAdminProfile(userId = 1): UserProfile {
  return {
    user: {
      userId,
      firstName: "Contract",
      lastName: "Admin",
      email: `contract-admin-${userId}@lodbod.test`,
      contactNumber: "9801000011",
      isApproved: true,
      roles: [
        {
          roleId: 1,
          roleName: "Platform Admin",
          roleCode: "PLATFORM_ADMIN",
          systemDefault: 0,
        },
      ],
      permissions: ["order:list", "order:create", "digital_contract:update", "vehicle:update"],
    },
  };
}

describe("Domain 5 — Contracts (Shipper, Vehicle Owner, Fixed, Variable, Digital & RichTextEditor)", () => {
  beforeEach(() => {
    savedEnv = { ...process.env };
    savedMockState = globalForMock.__lodbodMockState
      ? structuredClone(globalForMock.__lodbodMockState)
      : undefined;
    globalForMock.__lodbodMockState = createInitialMockState();
    mockCookieMap.clear();
    process.env.BACKEND_DRIVER = "mock";
  });

  afterEach(() => {
    while (createdSids.length > 0) {
      const sid = createdSids.pop();
      if (sid) sessionStore.delete(sid);
    }
    mockCookieMap.clear();
    if (savedMockState === undefined) {
      delete globalForMock.__lodbodMockState;
    } else {
      globalForMock.__lodbodMockState = savedMockState;
    }
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe("MockRestAdapter order/contract CRUD & contract type variants", () => {
    it("lists contracts, fetches by ID, and returns NOT_FOUND for unknown contract ID", async () => {
      const adapter = new MockRestAdapter();

      const listRes = await adapter.request<undefined, ContractDto[]>("GET", "order/contract", {
        query: { page: 1, limit: 50 },
      });
      expect(listRes.success).toBe(true);
      expect(Array.isArray(listRes.data)).toBe(true);
      expect(listRes.data?.length).toBeGreaterThanOrEqual(3);

      const types = new Set(listRes.data?.map((c) => c.contractType));
      expect(types.has("SHIPPER")).toBe(true);
      expect(types.has("FIXED_VEHICLE")).toBe(true);
      expect(types.has("VARIABLE_VEHICLE")).toBe(true);

      const singleRes = await adapter.request<undefined, ContractDto>("GET", "order/contract/2");
      expect(singleRes.success).toBe(true);
      expect(singleRes.data?.contractId).toBe(2);
      expect(singleRes.data?.contractType).toBe("FIXED_VEHICLE");

      const missingRes = await adapter.request<undefined, ContractDto>(
        "GET",
        "order/contract/99999"
      );
      expect(missingRes.success).toBe(false);
      expect(missingRes.error?.code).toBe("NOT_FOUND");
    });

    it("supports Shipper, Vehicle Owner, Fixed Vehicle, and Variable Vehicle contract create/update & client type filtering", async () => {
      const adapter = new MockRestAdapter();

      // Create SHIPPER template contract
      const createShipper = await adapter.request<Record<string, unknown>, ContractDto>(
        "POST",
        "order/contract",
        {
          body: {
            type: "shipper",
            contractType: "SHIPPER",
            partyName: "Pokhara Steel Traders",
            template: "<p>Shipper {{shipper_name}} terms</p>",
          },
        }
      );
      expect(createShipper.success).toBe(true);
      expect(createShipper.data?.contractType).toBe("SHIPPER");

      // Create VEHICLE_OWNER template contract (mirrors ContractFormView.tsx)
      const createOwner = await adapter.request<Record<string, unknown>, ContractDto>(
        "POST",
        "order/contract",
        {
          body: {
            type: "vehicle-owner",
            contractType: "VEHICLE_OWNER",
            partyName: "Narayani Carrier Association",
            template: "<p>Owner {{vehicle_owner_name}} terms</p>",
          },
        }
      );
      expect(createOwner.success).toBe(true);
      expect(createOwner.data?.contractType).toBe("VEHICLE_OWNER");

      // Create FIXED_VEHICLE contract (mirrors FixedVehicleContractFormView.tsx)
      const createFixed = await adapter.request<Record<string, unknown>, ContractDto>(
        "POST",
        "order/contract",
        {
          body: {
            type: "fixed-vehicle",
            contractType: "FIXED_VEHICLE",
            partyName: "Fixed Fleet #10",
            vehicleNumbers: [501, 502],
            totalVehicles: 2,
            startDate: "2026-12-29",
            endDate: "2027-12-29",
            template: "<h3>Fixed Retainer</h3><p>{{vehicle_number}}</p>",
          },
        }
      );
      expect(createFixed.success).toBe(true);
      expect(createFixed.data?.contractType).toBe("FIXED_VEHICLE");

      // Create VARIABLE_VEHICLE contract (mirrors VariableVehicleContractFormView.tsx)
      const createVariable = await adapter.request<Record<string, unknown>, ContractDto>(
        "POST",
        "order/contract",
        {
          body: {
            type: "variable-vehicle",
            contractType: "VARIABLE_VEHICLE",
            contractName: "Peak Season Tippers",
            partyName: "Peak Season Tippers",
            vehicleType: 1,
            vehicleTypeId: 1,
            numberOfVehicle: 5,
            totalVehicles: 5,
            template: "<h3>Variable Supply</h3><p>{{vehicle_type}}</p>",
          },
        }
      );
      expect(createVariable.success).toBe(true);
      expect(createVariable.data?.contractType).toBe("VARIABLE_VEHICLE");

      // Verify type filtering parity across all 4 variants
      const allRes = await adapter.request<undefined, Array<Record<string, unknown>>>(
        "GET",
        "order/contract",
        { query: { page: 1, limit: 100 } }
      );
      const list = allRes.data ?? [];

      const byType = (wanted: string) =>
        list.filter(
          (c) =>
            String(c.contractType ?? c.type ?? "")
              .toUpperCase()
              .replace(/-/g, "_") === wanted
        );

      expect(byType("SHIPPER").length).toBeGreaterThanOrEqual(2);
      expect(byType("VEHICLE_OWNER").length).toBeGreaterThanOrEqual(1);
      expect(byType("FIXED_VEHICLE").length).toBeGreaterThanOrEqual(2);
      expect(byType("VARIABLE_VEHICLE").length).toBeGreaterThanOrEqual(2);

      // Update via POST with contractId (used by ContractDetailsView Activate/Terminate and Form edit modes)
      const targetId = createVariable.data!.contractId;
      const terminateRes = await adapter.request<Record<string, unknown>, { updated: boolean; contractId: number }>(
        "POST",
        "order/contract",
        {
          body: { contractId: targetId, status: "TERMINATED" },
        }
      );
      expect(terminateRes.success).toBe(true);
      expect(terminateRes.data).toMatchObject({ updated: true, contractId: targetId });

      const afterTerminate = await adapter.request<undefined, ContractDto>(
        "GET",
        `order/contract/${targetId}`
      );
      expect(afterTerminate.data?.status).toBe("TERMINATED");

      // Update via PUT order/contract/:id
      const putUpdate = await adapter.request<Record<string, unknown>, { updated: boolean }>(
        "PUT",
        `order/contract/${targetId}`,
        { body: { status: "ACTIVE", notes: "Reactivated via PUT" } }
      );
      expect(putUpdate.success).toBe(true);
      expect(putUpdate.data?.updated).toBe(true);

      const afterPut = await adapter.request<undefined, ContractDto>(
        "GET",
        `order/contract/${targetId}`
      );
      expect(afterPut.data?.status).toBe("ACTIVE");
      expect(afterPut.data?.notes).toBe("Reactivated via PUT");
    });

    it("supports order/digital-contract GET, GET/:id, POST, and PUT flows", async () => {
      const adapter = new MockRestAdapter();

      const listRes = await adapter.request<undefined, DigitalContractDto[]>(
        "GET",
        "order/digital-contract"
      );
      expect(listRes.success).toBe(true);
      expect(Array.isArray(listRes.data)).toBe(true);
      expect(listRes.data?.[0]?.version).toBe("2.4");

      const singleRes = await adapter.request<undefined, DigitalContractDto>(
        "GET",
        "order/digital-contract/1"
      );
      expect(singleRes.success).toBe(true);
      expect(singleRes.data?.digitalContractId).toBe(1);

      const postRes = await adapter.request<Record<string, unknown>, DigitalContractDto>(
        "POST",
        "order/digital-contract",
        {
          body: {
            digitalContractId: 1,
            title: "LODBOD Digital Carriage Agreement v2.5",
            version: "2.5",
            isActive: true,
            template: "<h3>Updated</h3><p>{{shipper_name}} -> {{vehicle_owner_name}}</p>",
          },
        }
      );
      expect(postRes.success).toBe(true);
      expect(postRes.data?.version).toBe("2.5");
      expect(postRes.data?.template).toContain("{{shipper_name}}");

      const putRes = await adapter.request<Record<string, unknown>, DigitalContractDto>(
        "PUT",
        "order/digital-contract/1",
        {
          body: {
            title: "LODBOD Digital Carriage Agreement v2.6",
            version: "2.6",
            template: "<p>Final v2.6</p>",
          },
        }
      );
      expect(putRes.success).toBe(true);
      expect(putRes.data?.version).toBe("2.6");

      const verifyGet = await adapter.request<undefined, DigitalContractDto[]>(
        "GET",
        "order/digital-contract"
      );
      expect(verifyGet.data?.[0]?.version).toBe("2.6");
      expect(verifyGet.data?.[0]?.title).toContain("v2.6");
    });

    it("routes contract CRUD through /api/bff/proxy/order/contract and order/digital-contract when authenticated", async () => {
      const { sid, cookieValue } = createSessionRecord(
        { accessToken: `mock.1.${Date.now() + 300_000}`, refreshToken: "ref-1" },
        makeAdminProfile(1)
      );
      createdSids.push(sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      const getContractsReq = new NextRequest(
        "http://localhost:3100/api/bff/proxy/order/contract?type=shipper&page=1&limit=10"
      );
      const getContractsRes = await proxyGet(getContractsReq, {
        params: Promise.resolve({ path: ["order", "contract"] }),
      });
      expect(getContractsRes.status).toBe(200);
      const getContractsJson = await getContractsRes.json();
      expect(getContractsJson.success).toBe(true);
      expect(Array.isArray(getContractsJson.data)).toBe(true);

      const postDigitalReq = new NextRequest(
        "http://localhost:3100/api/bff/proxy/order/digital-contract",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            digitalContractId: 1,
            title: "Proxied Agreement",
            version: "2.7",
            template: "<p>{{bid_price}}</p>",
          }),
        }
      );
      const postDigitalRes = await proxyPost(postDigitalReq, {
        params: Promise.resolve({ path: ["order", "digital-contract"] }),
      });
      expect(postDigitalRes.status).toBe(200);
      const postDigitalJson = await postDigitalRes.json();
      expect(postDigitalJson.success).toBe(true);
      expect(postDigitalJson.data.version).toBe("2.7");
    });
  });

  describe("Postman PUT contract routes (registry, RustRestAdapter, and BFF proxy PUT forwarding)", () => {
    const putOnlyContractRoutes = [
      { pattern: "vehicle/contract-vehicle/:param", concrete: "vehicle/contract-vehicle/501" },
      { pattern: "vehicle/contract/:param", concrete: "vehicle/contract/501" },
      { pattern: "users/contract-owner/:param", concrete: "users/contract-owner/201" },
      { pattern: "order/contract-acknowledge/:param", concrete: "order/contract-acknowledge/601" },
      { pattern: "order/contract-acknowledge/v2/:param", concrete: "order/contract-acknowledge/v2/601" },
    ] as const;

    const shipperContractRoute = {
      pattern: "users/contract-shipper/:param",
      concrete: "users/contract-shipper/101",
    };

    it("catalogs all 6 contract PUT routes in POSTMAN_ENDPOINTS and rejects GET on PUT-only paths", () => {
      for (const route of [...putOnlyContractRoutes, shipperContractRoute]) {
        const entry = POSTMAN_ENDPOINTS.find(
          (e) => e.method === "PUT" && e.pattern === route.pattern
        );
        expect(entry, `Missing PUT ${route.pattern} in POSTMAN_ENDPOINTS`).toBeDefined();
        expect(entry?.isWebhook).toBe(false);
        expect(entry?.auth).toBe("bearer");

        expect(isAllowedPostmanEndpoint("PUT", route.concrete)).toBe(true);
        expect(isAllowedPostmanEndpoint("GET", route.concrete)).toBe(false);
        expect(isAllowedPostmanEndpoint("DELETE", route.concrete)).toBe(false);
      }

      // users/contract-shipper/:param also allows POST per Postman collection
      expect(isAllowedPostmanEndpoint("POST", shipperContractRoute.concrete)).toBe(true);
    });

    it("enforces Postman PUT-only contract in RustRestAdapter without fetch on GET and forwards PUT cleanly", async () => {
      process.env.RUST_API_BASE_URL = POSTMAN_BASE_URL;
      const fetchMock = vi.fn().mockImplementation(async () =>
        new Response(JSON.stringify({ success: true, data: { updated: true }, error: null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
      vi.stubGlobal("fetch", fetchMock);

      const adapter = new RustRestAdapter();

      for (const route of [...putOnlyContractRoutes, shipperContractRoute]) {
        const callsBefore = fetchMock.mock.calls.length;
        const rejectedGet = await adapter.request("GET", route.concrete, {
          ctx: { accessToken: "rust-token" },
        });
        expect(rejectedGet.success).toBe(false);
        expect(rejectedGet.error?.code).toBe("CONTRACT_VIOLATION");
        expect(fetchMock).toHaveBeenCalledTimes(callsBefore);

        const putRes = await adapter.request("PUT", route.concrete, {
          body: { acknowledged: true, contractStatus: "ACTIVE" },
          ctx: { accessToken: "rust-token" },
        });
        expect(putRes.success).toBe(true);
        expect(putRes.data).toEqual({ updated: true });

        const lastCall = fetchMock.mock.calls.at(-1) as [string, RequestInit];
        expect(lastCall[0]).toBe(`${POSTMAN_BASE_URL}/${route.concrete}`);
        expect(lastCall[1].method).toBe("PUT");
        expect((lastCall[1].headers as Record<string, string>).Authorization).toBe(
          "Bearer rust-token"
        );
      }

      expect(fetchMock).toHaveBeenCalledTimes(6);
    });

    it("forwards authenticated PUT and blocks GET/unauthenticated calls on BFF proxy contract routes", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = POSTMAN_BASE_URL;

      const fetchMock = vi.fn().mockImplementation(async () =>
        new Response(JSON.stringify({ success: true, data: { acknowledged: true }, error: null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
      vi.stubGlobal("fetch", fetchMock);

      // Unauthenticated PUT -> 401
      const unauthReq = new NextRequest(
        "http://localhost:3100/api/bff/proxy/vehicle/contract-vehicle/501",
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ contractVehicle: true }),
        }
      );
      const unauthRes = await proxyPut(unauthReq, {
        params: Promise.resolve({ path: ["vehicle", "contract-vehicle", "501"] }),
      });
      expect(unauthRes.status).toBe(401);
      expect(fetchMock).not.toHaveBeenCalled();

      // Authenticate with non-expired JWT so getAuthenticatedBffContext passes without triggering refresh
      const payloadB64 = Buffer.from(
        JSON.stringify({ sub: 1, exp: Math.floor(Date.now() / 1000) + 3600 })
      ).toString("base64url");
      const validRustJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${payloadB64}.sig`;
      const { sid, cookieValue } = createSessionRecord(
        { accessToken: validRustJwt, refreshToken: "ref" },
        makeAdminProfile(1)
      );
      createdSids.push(sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      for (const route of [...putOnlyContractRoutes, shipperContractRoute]) {
        const segs = route.concrete.split("/");

        // GET must fail with 403 CONTRACT_VIOLATION
        const badGetReq = new NextRequest(`http://localhost:3100/api/bff/proxy/${route.concrete}`, {
          method: "GET",
        });
        const badGetRes = await proxyGet(badGetReq, {
          params: Promise.resolve({ path: segs }),
        });
        expect(badGetRes.status).toBe(403);
        const badGetJson = await badGetRes.json();
        expect(badGetJson.error?.code).toBe("CONTRACT_VIOLATION");

        // DELETE must also fail with 403 CONTRACT_VIOLATION
        const badDelReq = new NextRequest(`http://localhost:3100/api/bff/proxy/${route.concrete}`, {
          method: "DELETE",
        });
        const badDelRes = await proxyDelete(badDelReq, {
          params: Promise.resolve({ path: segs }),
        });
        expect(badDelRes.status).toBe(403);

        // Authenticated PUT forwards to Rust upstream
        const putReq = new NextRequest(`http://localhost:3100/api/bff/proxy/${route.concrete}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ acknowledged: true }),
        });
        const putRes = await proxyPut(putReq, {
          params: Promise.resolve({ path: segs }),
        });
        expect(putRes.status).toBe(200);
        const putJson = await putRes.json();
        expect(putJson.success).toBe(true);
        expect(putJson.data).toEqual({ acknowledged: true });
      }

      expect(fetchMock).toHaveBeenCalledTimes(6);
    });
  });

  describe("RichTextEditor SSR dynamic import & {{tag}} insertion contract", () => {
    it("configures next/dynamic with { ssr: false } and renders safely during Node SSR", () => {
      const editorPath = path.join(
        process.cwd(),
        "src",
        "features",
        "contracts",
        "RichTextEditor.tsx"
      );
      const source = fs.readFileSync(editorPath, "utf8");

      expect(source).toMatch(/dynamic\(\(\)\s*=>\s*import\(["']\.\/RichTextEditorInner["']\)/);
      expect(source).toMatch(/ssr:\s*false/);
      expect(source).toContain("const token = `{{${tag}}}`");

      // Node SSR renderToString must not crash on document/window from react-quill-new
      const html = renderToString(
        React.createElement(RichTextEditor, {
          value: "<p>Initial Agreement</p>",
          tags: ["shipper_name", "vehicle_owner_name", "bid_price"],
        })
      );
      expect(html).toContain("{{shipper_name}}");
      expect(html).toContain("{{vehicle_owner_name}}");
      expect(html).toContain("{{bid_price}}");

      // When readOnly is true, clickable tag insertion panel is hidden
      const readOnlyHtml = renderToString(
        React.createElement(RichTextEditor, {
          value: "<p>Readonly</p>",
          tags: ["shipper_name"],
          readOnly: true,
        })
      );
      expect(readOnlyHtml).not.toContain("Tags (click to insert into contract):");
    });

    it("verifies RichTextEditorInner imports react-quill-new and Contract/Digital views supply expected tags", () => {
      const innerPath = path.join(
        process.cwd(),
        "src",
        "features",
        "contracts",
        "RichTextEditorInner.tsx"
      );
      const innerSrc = fs.readFileSync(innerPath, "utf8");
      expect(innerSrc).toContain('from "react-quill-new"');

      const contractFormSrc = fs.readFileSync(
        path.join(process.cwd(), "src", "features", "contracts", "ContractFormView.tsx"),
        "utf8"
      );
      expect(contractFormSrc).toContain("shipper_name");
      expect(contractFormSrc).toContain("vehicle_owner_name");
      expect(contractFormSrc).toContain("contract_start_date");
      expect(contractFormSrc).toContain("contract_end_date");

      const digitalFormSrc = fs.readFileSync(
        path.join(process.cwd(), "src", "features", "contracts", "DigitalContractFormView.tsx"),
        "utf8"
      );
      expect(digitalFormSrc).toContain("shipment_materials");
      expect(digitalFormSrc).toContain("transaction_fee");
      expect(digitalFormSrc).toContain("bid_price");
    });
  });
});
