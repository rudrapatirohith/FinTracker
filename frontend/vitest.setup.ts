import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest does not provide Jest's global afterEach automatically. Explicit
// cleanup prevents rendered trees from leaking between component test cases.
afterEach(() => {
  cleanup();
});
