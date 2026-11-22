// Imported first by tests that load a module which wants a database address at import time but never queries it:
// the address points nowhere (port 9), so any accidental query fails instead of reaching a real database.
process.env.DATABASE_URL ??= "postgresql://none:none@127.0.0.1:9/none";
export {};
