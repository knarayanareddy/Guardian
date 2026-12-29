import { describe, expect, it } from "vitest";
import {
  isPrivateAddress,
  isSafeHttpUrl,
  isSafeHttpUrlWithDns,
} from "../src/research/urlSafety";

describe("isPrivateAddress", () => {
  it("blocks loopback, private, link-local, metadata and reserved IPv4", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "192.0.2.1",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });

  it("allows public IPv4", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.32.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it("blocks IPv6 loopback, ULA, link-local, mapped, NAT64, docs and multicast", () => {
    for (const ip of [
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "64:ff9b::7f00:1",
      "2001:db8::1",
      "ff02::1",
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });

  it("allows public IPv6", () => {
    expect(isPrivateAddress("2606:4700:4700::1111")).toBe(false);
    expect(isPrivateAddress("2001:4860:4860::8888")).toBe(false);
  });
});

describe("isSafeHttpUrl", () => {
  it("blocks non-http schemes, credentials, local names and private IPs", () => {
    for (const url of [
      "file:///etc/passwd",
      "ftp://example.com/file",
      "http://user:pass@example.com/",
      "http://localhost:8080/",
      "http://foo.localhost/",
      "http://printer.local/",
      "http://intranet/",
      "http://127.0.0.1/",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/",
      "http://[::ffff:127.0.0.1]/",
    ]) {
      expect(isSafeHttpUrl(url).ok, url).toBe(false);
    }
  });

  it("allows normal public URLs", () => {
    expect(isSafeHttpUrl("https://example.com/page").ok).toBe(true);
    expect(isSafeHttpUrl("http://93.184.216.34/").ok).toBe(true);
  });
});

describe("isSafeHttpUrlWithDns", () => {
  it("allows a hostname that resolves only to public addresses", async () => {
    const res = await isSafeHttpUrlWithDns("https://example.com/", async () => [
      { address: "93.184.216.34" },
    ]);
    expect(res.ok).toBe(true);
  });

  it("rejects hostnames that resolve to private addresses", async () => {
    const res = await isSafeHttpUrlWithDns("https://rebind.example/", async () => [
      { address: "93.184.216.34" },
      { address: "127.0.0.1" },
    ]);
    expect(res.ok).toBe(false);
    expect(res.reason).toMatch(/private address/i);
  });

  it("fails closed when DNS resolution fails", async () => {
    const res = await isSafeHttpUrlWithDns("https://nx.example/", async () => {
      throw new Error("ENOTFOUND");
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toMatch(/DNS resolution failed/i);
  });
});
