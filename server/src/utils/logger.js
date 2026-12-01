export function logInfo(event, meta = {}) {
  console.log(JSON.stringify({ level: 'info', time: new Date().toISOString(), event, ...meta }));
}

export function logError(event, error, meta = {}) {
  console.error(
    JSON.stringify({
      level: 'error',
      time: new Date().toISOString(),
      event,
      ...(process.env.NODE_ENV !== 'production' && { message: error?.message || String(error) }),
      statusCode: error?.statusCode || 500,
      ...meta,
    }),
  );
}
