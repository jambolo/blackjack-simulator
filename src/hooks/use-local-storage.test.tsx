import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { useLocalStorage } from "@/hooks/use-local-storage";

describe("useLocalStorage", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => cleanup());

  it("returns default when key missing", () => {
    const { result } = renderHook(() => useLocalStorage("k", { a: 0 }));
    expect(result.current[0]).toEqual({ a: 0 });
  });

  it("returns default when unparsable", () => {
    localStorage.setItem("k", "{");
    const { result } = renderHook(() => useLocalStorage("k", { a: 0 }));
    expect(result.current[0]).toEqual({ a: 0 });
  });

  it("returns parsed value without sanitize", () => {
    localStorage.setItem("k", '{"a":1}');
    const { result } = renderHook(() => useLocalStorage("k", { a: 0 }));
    expect(result.current[0]).toEqual({ a: 1 });
  });

  it("uses sanitize result and writes it back", () => {
    localStorage.setItem("k", '{"a":99}');
    const sanitize = vi.fn(() => ({ a: 5 }));
    const { result } = renderHook(() => useLocalStorage("k", { a: 0 }, sanitize));
    expect(sanitize).toHaveBeenCalledWith({ a: 99 });
    expect(result.current[0]).toEqual({ a: 5 });
    expect(localStorage.getItem("k")).toBe(JSON.stringify({ a: 5 }));
  });
});
