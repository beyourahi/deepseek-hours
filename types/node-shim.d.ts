/**
 * Minimal Node ambient declarations for the unit tests.
 *
 * These replace @types/node so `types: []` and zero npm dependencies hold.
 * Only the API surface the tests actually use is declared.
 */

declare module 'node:test' {
  export function test(name: string, fn: () => void): void;
  export function describe(name: string, fn: () => void): void;
}

declare module 'node:assert/strict' {
  interface AssertStrict {
    equal(actual: unknown, expected: unknown, message?: string): void;
    deepEqual(actual: unknown, expected: unknown, message?: string): void;
    ok(value: unknown, message?: string): void;
    throws(
      fn: () => void,
      expected?: ErrorConstructor | RegExp | { name?: string; message?: string | RegExp },
      message?: string
    ): void;
  }

  const assert: AssertStrict;
  export default assert;
}

declare module 'node:vm' {
  export function runInNewContext(
    code: string,
    contextObject?: object
  ): object;

  const vm: {
    runInNewContext: typeof runInNewContext;
  };
  export default vm;
}

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
}
