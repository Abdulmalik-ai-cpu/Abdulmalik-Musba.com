const DEFAULT_TEST_DATABASE_URL = 'postgres://portfolio:portfolio@127.0.0.1:5432/portfolio_test';

/** Resolves the integration-test database and refuses anything that is not clearly a test DB. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const databaseName = new URL(url).pathname.replace(/^\//, '');

  if (!/test/i.test(databaseName)) {
    throw new Error(
      `Refusing to run destructive tests against "${databaseName}": the database name must contain "test".`,
    );
  }

  return url;
}
