export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(err, _req, res, _next) {
  if (res.headersSent) return;

  // Mongoose validation error
  if (err?.name === "ValidationError") {
    const messages = Object.values(err.errors || {}).map((e) => e.message);
    return res.status(400).json({ error: messages[0] || "Validation failed" });
  }

  // Mongoose invalid ObjectId
  if (err?.name === "CastError") {
    return res.status(400).json({ error: "Invalid identifier format" });
  }

  // MongoDB duplicate key
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || "field";
    return res.status(409).json({ error: `That ${field} is already in use.` });
  }

  // Payload too large
  if (err?.type === "entity.too.large" || err?.status === 413) {
    return res.status(413).json({ error: "Request payload is too large." });
  }

  const status = err?.status || err?.statusCode || 500;
  const message = status >= 500 ? (err?.message || "Internal server error") : err?.message;
  if (status >= 500) console.error("API Error:", err);
  res.status(status).json({ error: message || "Internal server error" });
}
