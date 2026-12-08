import { Sequelize } from 'sequelize';
import { env } from './env.js';

export function getMysqlDialectOptions() {
  const opts = {};
  if (env.db.ssl) {
    opts.ssl = env.db.ssl;
  }
  if (env.db.allowPublicKeyRetrieval) {
    opts.allowPublicKeyRetrieval = true;
  }
  return opts;
}

export const sequelize = new Sequelize(env.db.name, env.db.user, env.db.password, {
  host: env.db.host,
  port: env.db.port,
  dialect: 'mysql',
  dialectOptions: getMysqlDialectOptions(),
  logging: false,
  pool: {
    max: 10,
    min: 0,
    acquire: 30000,
    idle: 10000,
  },
  define: {
    underscored: true,
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    deletedAt: 'deleted_at',
    charset: 'utf8mb4',
    collate: 'utf8mb4_unicode_ci',
  },
});

export async function connectDatabase() {
  await sequelize.authenticate();
}
