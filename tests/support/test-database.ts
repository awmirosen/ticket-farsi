const ISOLATED_TEST_DATABASE_PATTERN = /^ticketfarsi_test(?:_[a-z0-9]+)*$/;

/**
 * Refuses to let database-mutating tests run against the application database.
 *
 * npm test scripts provision a temporary ticketfarsi_test_* database, and manual
 * runs must use a database named ticketfarsi_test or ticketfarsi_test_*.
 */
export function assertIsolatedTestDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must point to an isolated ticketfarsi_test* database");
  }

  let databaseName: string;
  try {
    const url = new URL(databaseUrl);
    databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  } catch {
    throw new Error("DATABASE_URL is not a valid PostgreSQL URL");
  }

  if (!ISOLATED_TEST_DATABASE_PATTERN.test(databaseName)) {
    throw new Error(
      `Refusing to run database-mutating tests against "${databaseName}". ` +
        "Use npm run test (temporary isolated database) or a database named ticketfarsi_test*.",
    );
  }
}
