import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { withLocalDockerUrls } from './src/config/local-docker-env';

const { DATABASE_URL } = withLocalDockerUrls(process.env);

export default defineConfig({
  schema: 'prisma/schema',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Not `env()`: `prisma generate` and `validate` must work without a database.
    url: typeof DATABASE_URL === 'string' ? DATABASE_URL : undefined,
  },
});
