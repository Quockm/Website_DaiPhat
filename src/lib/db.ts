import sql from 'mssql';

function resolveSqlConfig(dbName: string): sql.config {
  const rawServerStr = process.env.SQL_SERVER_NAME || '';
  const rawHost = (rawServerStr.split(',')[0] || '').trim();
  const port = parseInt((rawServerStr.split(',')[1] || '1433').trim(), 10);

  // Khi web chạy trực tiếp trên VPS Linux, tự động đi qua loopback 127.0.0.1 để tối ưu tốc độ nội bộ
  const vpsPublicIp = (process.env.VPS_PUBLIC_IP || '103.142.27.52').trim();
  const server =
    process.platform === 'linux' && rawHost === vpsPublicIp
      ? '127.0.0.1'
      : rawHost;

  return {
    user: process.env.SQL_USERNAME || 'sa',
    password: process.env.SQL_PASSWORD || '',
    server,
    port,
    database: dbName,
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
}

const pools = new Map<string, Promise<sql.ConnectionPool>>();

function openPool(dbName: string): Promise<sql.ConnectionPool> {
  const pool = new sql.ConnectionPool(resolveSqlConfig(dbName));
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
