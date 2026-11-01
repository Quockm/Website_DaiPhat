import sql from 'mssql';

const sqlConfig: sql.config = {
  user: process.env.SQL_USERNAME || 'sa',
  password: process.env.SQL_PASSWORD || '',
  server: (process.env.SQL_SERVER_NAME || '').split(',')[0],
  port: parseInt((process.env.SQL_SERVER_NAME || '').split(',')[1] || '1433'),
  options: {
    encrypt: false, // For local dev / non-azure
    trustServerCertificate: true, // true for self-signed certs
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000
  }
};

const pools = new Map<string, Promise<sql.ConnectionPool>>();

function openPool(dbName: string): Promise<sql.ConnectionPool> {
  const pool = new sql.ConnectionPool({
    ...sqlConfig,
    database: dbName,
  });
  const originalClose = pool.close.bind(pool);

  pool.on('error', (err) => {
    console.error(`[db] Connection pool error (${dbName}):`, err);
    pools.delete(dbName);
  });

  pool.close = (() => {
    pools.delete(dbName);
    return originalClose();
  }) as typeof pool.close;

  return pool.connect().then(() => pool).catch((err) => {
    pools.delete(dbName);
    throw err;
  });
}

/**
 * Reuses one pool per database. The promise is stored before connect finishes
 * so parallel requests do not open several pools at once.
 */
export function getDbConnection(dbName: string): Promise<sql.ConnectionPool> {
  let pending = pools.get(dbName);
  if (!pending) {
    pending = openPool(dbName);
    pools.set(dbName, pending);
  }
  return pending;
}
