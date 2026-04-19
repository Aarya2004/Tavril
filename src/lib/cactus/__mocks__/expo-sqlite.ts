/**
 * Jest manual mock for expo-sqlite.
 * Stubs the async API used by src/lib/database/.
 */

export async function openDatabaseAsync() {
  return {
    execAsync: async () => {},
    getFirstAsync: async () => null,
    getAllAsync: async () => [],
    runAsync: async () => {},
  };
}
