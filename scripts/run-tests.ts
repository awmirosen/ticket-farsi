import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

// Match the application and Prisma CLI environment loading. process.loadEnvFile
// does not overwrite existing variables, so pre-set env vars win and, because
// .env is loaded first, .env wins over .env.local for duplicate keys.
for (const file of [".env", ".env.local"]) {
  if (existsSync(file)) {
    process.loadEnvFile(file);
  }
}

type PgClient = {
  connect(): Promise<void>;
  query(sql: string): Promise<unknown>;
  end(): Promise<void>;
};

type PgModule = {
  Client: new (config: { connectionString: string }) => PgClient;
};

const require = createRequire(import.meta.url);
const { Client } = require("pg") as PgModule;

function quoteIdentifier(identifier: string) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function databaseUrlWithName(baseUrl: string, databaseName: string) {
  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

function runCommand(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { stdio: "inherit", env });

  if (result.error) {
    throw result.error;
  }

  if (result.signal) {
    throw new Error(`Command terminated by signal ${result.signal}`);
  }

  return result.status ?? 1;
}

async function main() {
  const sourceDatabaseUrl = process.env.DATABASE_URL;
  if (!sourceDatabaseUrl) {
    throw new Error("DATABASE_URL is required to provision the test database");
  }

  const databaseName = `ticketfarsi_test_${Date.now()}_${process.pid}`;
  const adminUrl = databaseUrlWithName(sourceDatabaseUrl, "postgres");
  const testDatabaseUrl = databaseUrlWithName(sourceDatabaseUrl, databaseName);
  const adminClient = new Client({ connectionString: adminUrl });
  let created = false;
  let exitCode = 1;

  await adminClient.connect();

  try {
    await adminClient.query(`CREATE DATABASE ${quoteIdentifier(databaseName)} TEMPLATE template0`);
    created = true;

    const testEnv: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
    };

    const prismaCli = require.resolve("prisma/build/index.js");
    exitCode = runCommand(process.execPath, [prismaCli, "migrate", "deploy"], testEnv);

    if (exitCode === 0) {
      const testFiles = process.argv.slice(2);
      exitCode = runCommand(
        process.execPath,
        ["--import", "tsx", "--test", "--test-concurrency=1", ...testFiles],
        testEnv,
      );
    }
  } finally {
    if (created) {
      try {
        await adminClient.query(
          `DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`,
        );
      } catch (error) {
        console.error(`Failed to drop temporary test database ${databaseName}:`, error);
        if (exitCode === 0) {
          exitCode = 1;
        }
      }
    }

    await adminClient.end();
  }

  process.exitCode = exitCode;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
