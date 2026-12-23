const { createServer } = require('http');
const next = require('next');

const dev = process.env.NODE_ENV !== 'production';
const port = parseInt(process.env.PORT || '8080', 10);
const hostname = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    const httpServer = createServer((req, res) => {
      Promise.resolve(handle(req, res)).catch((err) => {
        console.error('Unhandled request error:', err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Internal Server Error');
        } else if (!res.writableEnded) {
          res.end();
        }
      });
    });

    httpServer.on('error', (err) => {
      console.error('HTTP server error:', err);
      process.exit(1);
    });

    httpServer.listen(port, hostname, () => {
      console.log(`Ready on http://localhost:${port}`);
    });

    let shuttingDown = false;
    const shutdown = (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`Received ${signal}, shutting down gracefully...`);
      const forceTimer = setTimeout(() => {
        console.error('Forced shutdown after timeout.');
        process.exit(1);
      }, 9000);
      forceTimer.unref();

      httpServer.close((err) => {
        clearTimeout(forceTimer);
        if (err) {
          console.error('Error closing HTTP server:', err);
          process.exit(1);
        }
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  })
  .catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
