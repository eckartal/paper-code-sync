import { startServer } from "./server.js";

const port = Number(process.env.PORT ?? 4200);

startServer({ port }).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
