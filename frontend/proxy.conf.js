const PROXY_CONFIG = [
  {
    context: [
      "/api"
    ],
    target: "http://localhost:3002",
    secure: false,
    changeOrigin: true,
    logLevel: "debug"
  }
];

module.exports = PROXY_CONFIG;
